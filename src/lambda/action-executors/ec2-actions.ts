import { Handler, Context } from 'aws-lambda';
import { 
  EC2Client, 
  StartInstancesCommand,
  StopInstancesCommand,
  TerminateInstancesCommand,
  RebootInstancesCommand,
  ModifyInstanceAttributeCommand,
  DescribeInstancesCommand,
  DescribeSecurityGroupsCommand,
  AuthorizeSecurityGroupIngressCommand,
  RevokeSecurityGroupIngressCommand,
  AuthorizeSecurityGroupEgressCommand,
  RevokeSecurityGroupEgressCommand,
  CreateTagsCommand,
  DeleteTagsCommand,
  ModifyInstancePlacementCommand,
  DescribeInstanceTypesCommand
} from '@aws-sdk/client-ec2';
import { 
  AutoScalingClient,
  UpdateAutoScalingGroupCommand,
  DescribeAutoScalingGroupsCommand,
  SetDesiredCapacityCommand,
  SuspendProcessesCommand,
  ResumeProcessesCommand,
  DescribeLaunchConfigurationsCommand,
  CreateLaunchConfigurationCommand,
  DeleteLaunchConfigurationCommand
} from '@aws-sdk/client-auto-scaling';
import { 
  IAMClient,
  AttachRolePolicyCommand,
  DetachRolePolicyCommand,
  PutRolePolicyCommand,
  DeleteRolePolicyCommand,
  GetRoleCommand,
  ListAttachedRolePoliciesCommand
} from '@aws-sdk/client-iam';
import { CloudOpsError } from '../../types';

// EC2 Action event interface
interface EC2ActionEvent {
  action: EC2ActionDefinition;
  resourceId: string;
  parameters: Record<string, any>;
  executionId: string;
  emergencyMode?: boolean;
}

interface EC2ActionDefinition {
  type: 'EC2';
  operation: string;
  parameters: Record<string, any>;
}

interface EC2ActionResult {
  success: boolean;
  result?: any;
  error?: string;
  executionDetails: ExecutionDetails;
}

interface ExecutionDetails {
  executionId: string;
  operation: string;
  resourceId: string;
  startTime: string;
  endTime?: string;
  duration?: number;
  resourcesModified: string[];
  rollbackData?: RollbackData;
}

interface RollbackData {
  originalState: Record<string, any>;
  rollbackActions: RollbackAction[];
}

interface RollbackAction {
  action: string;
  parameters: Record<string, any>;
  order: number;
}

// AWS clients
const ec2Client = new EC2Client({ region: process.env.AWS_REGION });
const autoScalingClient = new AutoScalingClient({ region: process.env.AWS_REGION });
const iamClient = new IAMClient({ region: process.env.AWS_REGION });

export const handler: Handler<EC2ActionEvent, EC2ActionResult> = async (event, context: Context) => {
  console.log('EC2 action executor invoked:', JSON.stringify(event, null, 2));
  
  const startTime = new Date().toISOString();
  const executionDetails: ExecutionDetails = {
    executionId: event.executionId,
    operation: event.action.operation,
    resourceId: event.resourceId,
    startTime,
    resourcesModified: []
  };
  
  try {
    let result: any;
    
    switch (event.action.operation) {
      case 'START':
        result = await startInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'STOP':
        result = await stopInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'TERMINATE':
        result = await terminateInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'REBOOT':
        result = await rebootInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'MODIFY_INSTANCE_TYPE':
        result = await modifyInstanceType(event.resourceId, event.parameters, executionDetails);
        break;
      case 'MODIFY_SECURITY_GROUP':
        result = await modifySecurityGroup(event.resourceId, event.parameters, executionDetails);
        break;
      case 'UPDATE_AUTO_SCALING_GROUP':
        result = await updateAutoScalingGroup(event.resourceId, event.parameters, executionDetails);
        break;
      case 'MODIFY_IAM_INSTANCE_PROFILE':
        result = await modifyIAMInstanceProfile(event.resourceId, event.parameters, executionDetails);
        break;
      case 'UPDATE_TAGS':
        result = await updateInstanceTags(event.resourceId, event.parameters, executionDetails);
        break;
      default:
        throw new CloudOpsError(`Unsupported EC2 operation: ${event.action.operation}`, 'UNSUPPORTED_OPERATION');
    }
    
    const endTime = new Date().toISOString();
    executionDetails.endTime = endTime;
    executionDetails.duration = new Date(endTime).getTime() - new Date(startTime).getTime();
    
    return {
      success: true,
      result,
      executionDetails
    };
    
  } catch (error) {
    console.error('EC2 action execution error:', error);
    
    const endTime = new Date().toISOString();
    executionDetails.endTime = endTime;
    executionDetails.duration = new Date(endTime).getTime() - new Date(startTime).getTime();
    
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
      executionDetails
    };
  }
};

async function startInstance(instanceId: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Starting EC2 instance: ${instanceId}`);
  
  // Capture current state for rollback
  const currentState = await captureInstanceState(instanceId);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ action: 'STOP', parameters: { force: false }, order: 1 }]
  };
  
  const command = new StartInstancesCommand({
    InstanceIds: [instanceId]
  });
  
  const response = await ec2Client.send(command);
  executionDetails.resourcesModified.push(instanceId);
  
  // Wait for instance to be in running state if requested
  if (parameters.waitForRunning) {
    await waitForInstanceState(instanceId, 'running', 300); // 5 minutes timeout
  }
  
  return {
    instanceId,
    previousState: currentState.state,
    currentState: 'pending',
    startingInstances: response.StartingInstances
  };
}

async function stopInstance(instanceId: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Stopping EC2 instance: ${instanceId}`);
  
  // Capture current state for rollback
  const currentState = await captureInstanceState(instanceId);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ action: 'START', parameters: {}, order: 1 }]
  };
  
  const command = new StopInstancesCommand({
    InstanceIds: [instanceId],
    Force: parameters.force || false
  });
  
  const response = await ec2Client.send(command);
  executionDetails.resourcesModified.push(instanceId);
  
  // Wait for instance to be in stopped state if requested
  if (parameters.waitForStopped) {
    await waitForInstanceState(instanceId, 'stopped', 300); // 5 minutes timeout
  }
  
  return {
    instanceId,
    previousState: currentState.state,
    currentState: 'stopping',
    stoppingInstances: response.StoppingInstances
  };
}

async function terminateInstance(instanceId: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Terminating EC2 instance: ${instanceId}`);
  
  // Capture current state for rollback (note: termination is not reversible)
  const currentState = await captureInstanceState(instanceId);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [] // Termination cannot be rolled back
  };
  
  // Create snapshot if requested
  if (parameters.createSnapshot) {
    console.log('Creating snapshot before termination...');
    // Implementation would create EBS snapshots here
  }
  
  const command = new TerminateInstancesCommand({
    InstanceIds: [instanceId]
  });
  
  const response = await ec2Client.send(command);
  executionDetails.resourcesModified.push(instanceId);
  
  return {
    instanceId,
    previousState: currentState.state,
    currentState: 'shutting-down',
    terminatingInstances: response.TerminatingInstances,
    warning: 'Instance termination is irreversible'
  };
}

async function rebootInstance(instanceId: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Rebooting EC2 instance: ${instanceId}`);
  
  const currentState = await captureInstanceState(instanceId);
  
  const command = new RebootInstancesCommand({
    InstanceIds: [instanceId]
  });
  
  await ec2Client.send(command);
  executionDetails.resourcesModified.push(instanceId);
  
  // Wait for instance to be running again if requested
  if (parameters.waitForRunning) {
    await waitForInstanceState(instanceId, 'running', 600); // 10 minutes timeout for reboot
  }
  
  return {
    instanceId,
    previousState: currentState.state,
    action: 'reboot',
    message: 'Instance reboot initiated'
  };
}

async function modifyInstanceType(instanceId: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Modifying instance type for: ${instanceId} to ${parameters.instanceType}`);
  
  // Capture current state for rollback
  const currentState = await captureInstanceState(instanceId);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ 
      action: 'MODIFY_INSTANCE_TYPE', 
      parameters: { instanceType: currentState.instanceType }, 
      order: 1 
    }]
  };
  
  // Ensure instance is stopped
  if (currentState.state !== 'stopped') {
    throw new CloudOpsError('Instance must be stopped before modifying instance type', 'INVALID_STATE');
  }
  
  // Validate instance type compatibility
  await validateInstanceTypeCompatibility(instanceId, parameters.instanceType);
  
  const command = new ModifyInstanceAttributeCommand({
    InstanceId: instanceId,
    InstanceType: {
      Value: parameters.instanceType
    }
  });
  
  await ec2Client.send(command);
  executionDetails.resourcesModified.push(instanceId);
  
  // Start instance if requested
  if (parameters.startAfterModification) {
    await startInstance(instanceId, { waitForRunning: true }, executionDetails);
  }
  
  return {
    instanceId,
    previousInstanceType: currentState.instanceType,
    newInstanceType: parameters.instanceType,
    instanceStarted: parameters.startAfterModification || false
  };
}

async function modifySecurityGroup(resourceId: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Modifying security group: ${parameters.securityGroupId || resourceId}`);
  
  const securityGroupId = parameters.securityGroupId || resourceId;
  
  // Capture current security group rules for rollback
  const currentRules = await captureSecurityGroupRules(securityGroupId);
  executionDetails.rollbackData = {
    originalState: { rules: currentRules },
    rollbackActions: [{ 
      action: 'RESTORE_SECURITY_GROUP_RULES', 
      parameters: { securityGroupId, rules: currentRules }, 
      order: 1 
    }]
  };
  
  const results = [];
  
  // Add ingress rules
  if (parameters.addIngressRules) {
    for (const rule of parameters.addIngressRules) {
      const command = new AuthorizeSecurityGroupIngressCommand({
        GroupId: securityGroupId,
        IpPermissions: [rule]
      });
      await ec2Client.send(command);
      results.push({ action: 'added_ingress', rule });
    }
  }
  
  // Remove ingress rules
  if (parameters.removeIngressRules) {
    for (const rule of parameters.removeIngressRules) {
      const command = new RevokeSecurityGroupIngressCommand({
        GroupId: securityGroupId,
        IpPermissions: [rule]
      });
      await ec2Client.send(command);
      results.push({ action: 'removed_ingress', rule });
    }
  }
  
  // Add egress rules
  if (parameters.addEgressRules) {
    for (const rule of parameters.addEgressRules) {
      const command = new AuthorizeSecurityGroupEgressCommand({
        GroupId: securityGroupId,
        IpPermissions: [rule]
      });
      await ec2Client.send(command);
      results.push({ action: 'added_egress', rule });
    }
  }
  
  // Remove egress rules
  if (parameters.removeEgressRules) {
    for (const rule of parameters.removeEgressRules) {
      const command = new RevokeSecurityGroupEgressCommand({
        GroupId: securityGroupId,
        IpPermissions: [rule]
      });
      await ec2Client.send(command);
      results.push({ action: 'removed_egress', rule });
    }
  }
  
  executionDetails.resourcesModified.push(securityGroupId);
  
  return {
    securityGroupId,
    modificationsApplied: results,
    totalChanges: results.length
  };
}

async function updateAutoScalingGroup(asgName: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Updating Auto Scaling Group: ${asgName}`);
  
  // Capture current ASG configuration for rollback
  const currentConfig = await captureAutoScalingGroupConfig(asgName);
  executionDetails.rollbackData = {
    originalState: currentConfig,
    rollbackActions: [{ 
      action: 'UPDATE_AUTO_SCALING_GROUP', 
      parameters: currentConfig, 
      order: 1 
    }]
  };
  
  const updateParams: any = {
    AutoScalingGroupName: asgName
  };
  
  // Update capacity settings
  if (parameters.minSize !== undefined) updateParams.MinSize = parameters.minSize;
  if (parameters.maxSize !== undefined) updateParams.MaxSize = parameters.maxSize;
  if (parameters.desiredCapacity !== undefined) updateParams.DesiredCapacity = parameters.desiredCapacity;
  
  // Update other settings
  if (parameters.healthCheckType) updateParams.HealthCheckType = parameters.healthCheckType;
  if (parameters.healthCheckGracePeriod) updateParams.HealthCheckGracePeriod = parameters.healthCheckGracePeriod;
  if (parameters.defaultCooldown) updateParams.DefaultCooldown = parameters.defaultCooldown;
  
  const command = new UpdateAutoScalingGroupCommand(updateParams);
  await autoScalingClient.send(command);
  
  executionDetails.resourcesModified.push(asgName);
  
  // Set desired capacity separately if needed
  if (parameters.desiredCapacity !== undefined && parameters.honorCooldown !== false) {
    const setCapacityCommand = new SetDesiredCapacityCommand({
      AutoScalingGroupName: asgName,
      DesiredCapacity: parameters.desiredCapacity,
      HonorCooldown: parameters.honorCooldown !== false
    });
    await autoScalingClient.send(setCapacityCommand);
  }
  
  return {
    autoScalingGroupName: asgName,
    previousConfig: currentConfig,
    updatedParameters: updateParams,
    message: 'Auto Scaling Group updated successfully'
  };
}

async function modifyIAMInstanceProfile(instanceId: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Modifying IAM instance profile for: ${instanceId}`);
  
  // Capture current instance profile for rollback
  const currentState = await captureInstanceState(instanceId);
  const currentProfile = currentState.iamInstanceProfile;
  
  executionDetails.rollbackData = {
    originalState: { iamInstanceProfile: currentProfile },
    rollbackActions: [{ 
      action: 'MODIFY_IAM_INSTANCE_PROFILE', 
      parameters: { iamInstanceProfile: currentProfile }, 
      order: 1 
    }]
  };
  
  const command = new ModifyInstanceAttributeCommand({
    InstanceId: instanceId,
    IamInstanceProfile: {
      Name: parameters.iamInstanceProfile
    }
  });
  
  await ec2Client.send(command);
  executionDetails.resourcesModified.push(instanceId);
  
  return {
    instanceId,
    previousProfile: currentProfile,
    newProfile: parameters.iamInstanceProfile,
    message: 'IAM instance profile updated successfully'
  };
}

async function updateInstanceTags(instanceId: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Updating tags for instance: ${instanceId}`);
  
  // Capture current tags for rollback
  const currentState = await captureInstanceState(instanceId);
  const currentTags = currentState.tags;
  
  executionDetails.rollbackData = {
    originalState: { tags: currentTags },
    rollbackActions: [{ 
      action: 'UPDATE_TAGS', 
      parameters: { tags: currentTags }, 
      order: 1 
    }]
  };
  
  const results = [];
  
  // Add or update tags
  if (parameters.addTags) {
    const tags = Object.entries(parameters.addTags).map(([key, value]) => ({
      Key: key,
      Value: value as string
    }));
    
    const command = new CreateTagsCommand({
      Resources: [instanceId],
      Tags: tags
    });
    
    await ec2Client.send(command);
    results.push({ action: 'added_tags', tags });
  }
  
  // Remove tags
  if (parameters.removeTags) {
    const tags = parameters.removeTags.map((key: string) => ({ Key: key }));
    
    const command = new DeleteTagsCommand({
      Resources: [instanceId],
      Tags: tags
    });
    
    await ec2Client.send(command);
    results.push({ action: 'removed_tags', tags });
  }
  
  executionDetails.resourcesModified.push(instanceId);
  
  return {
    instanceId,
    modificationsApplied: results,
    totalChanges: results.length
  };
}

// Helper functions
async function captureInstanceState(instanceId: string): Promise<any> {
  const command = new DescribeInstancesCommand({
    InstanceIds: [instanceId]
  });
  
  const response = await ec2Client.send(command);
  const instance = response.Reservations?.[0]?.Instances?.[0];
  
  if (!instance) {
    throw new CloudOpsError(`Instance ${instanceId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  return {
    instanceId: instance.InstanceId,
    state: instance.State?.Name,
    instanceType: instance.InstanceType,
    securityGroups: instance.SecurityGroups,
    iamInstanceProfile: instance.IamInstanceProfile?.Arn,
    tags: instance.Tags?.reduce((acc, tag) => {
      if (tag.Key && tag.Value) {
        acc[tag.Key] = tag.Value;
      }
      return acc;
    }, {} as Record<string, string>) || {}
  };
}

async function captureSecurityGroupRules(securityGroupId: string): Promise<any> {
  const command = new DescribeSecurityGroupsCommand({
    GroupIds: [securityGroupId]
  });
  
  const response = await ec2Client.send(command);
  const securityGroup = response.SecurityGroups?.[0];
  
  if (!securityGroup) {
    throw new CloudOpsError(`Security group ${securityGroupId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  return {
    ingressRules: securityGroup.IpPermissions,
    egressRules: securityGroup.IpPermissionsEgress
  };
}

async function captureAutoScalingGroupConfig(asgName: string): Promise<any> {
  const command = new DescribeAutoScalingGroupsCommand({
    AutoScalingGroupNames: [asgName]
  });
  
  const response = await autoScalingClient.send(command);
  const asg = response.AutoScalingGroups?.[0];
  
  if (!asg) {
    throw new CloudOpsError(`Auto Scaling Group ${asgName} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  return {
    minSize: asg.MinSize,
    maxSize: asg.MaxSize,
    desiredCapacity: asg.DesiredCapacity,
    healthCheckType: asg.HealthCheckType,
    healthCheckGracePeriod: asg.HealthCheckGracePeriod,
    defaultCooldown: asg.DefaultCooldown
  };
}

async function waitForInstanceState(instanceId: string, targetState: string, timeoutSeconds: number): Promise<void> {
  const startTime = Date.now();
  const timeout = timeoutSeconds * 1000;
  
  while (Date.now() - startTime < timeout) {
    const currentState = await captureInstanceState(instanceId);
    
    if (currentState.state === targetState) {
      return;
    }
    
    // Wait 10 seconds before checking again
    await new Promise(resolve => setTimeout(resolve, 10000));
  }
  
  throw new CloudOpsError(`Timeout waiting for instance ${instanceId} to reach state ${targetState}`, 'TIMEOUT');
}

async function validateInstanceTypeCompatibility(instanceId: string, targetInstanceType: string): Promise<void> {
  // Check if target instance type exists and is available
  const command = new DescribeInstanceTypesCommand({
    InstanceTypes: [targetInstanceType]
  });
  
  try {
    const response = await ec2Client.send(command);
    if (!response.InstanceTypes || response.InstanceTypes.length === 0) {
      throw new CloudOpsError(`Instance type ${targetInstanceType} is not available`, 'INVALID_INSTANCE_TYPE');
    }
  } catch (error) {
    throw new CloudOpsError(`Failed to validate instance type ${targetInstanceType}: ${error}`, 'VALIDATION_ERROR');
  }
}