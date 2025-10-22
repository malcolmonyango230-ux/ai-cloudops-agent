import { Handler, Context } from 'aws-lambda';
import { 
  DynamoDBClient,
  PutItemCommand,
  GetItemCommand,
  UpdateItemCommand
} from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import { 
  EC2Client, 
  DescribeInstancesCommand,
  StartInstancesCommand,
  StopInstancesCommand,
  ModifyInstanceAttributeCommand
} from '@aws-sdk/client-ec2';
import { 
  RDSClient, 
  DescribeDBInstancesCommand,
  ModifyDBInstanceCommand
} from '@aws-sdk/client-rds';
import { CloudOpsError } from '../../types';

// Rollback event interface
interface RollbackEvent {
  operation: 'CAPTURE_STATE' | 'EXECUTE_ROLLBACK' | 'VALIDATE_ROLLBACK_DATA' | 'DETERMINE_STRATEGY';
  resourceId: string;
  action?: ActionDefinition;
  executionId: string;
  rollbackSnapshot?: RollbackSnapshot;
  rollbackData?: any;
  rollbackId?: string;
}

interface ActionDefinition {
  type: string;
  operation: string;
  parameters: Record<string, any>;
}

interface RollbackResult {
  success: boolean;
  rollbackSnapshot?: RollbackSnapshot;
  rollbackStrategy?: RollbackStrategy;
  error?: string;
  valid?: boolean;
  rollbackId?: string;
}

interface RollbackSnapshot {
  snapshotId: string;
  resourceId: string;
  resourceType: string;
  capturedAt: string;
  originalState: Record<string, any>;
  rollbackActions: RollbackAction[];
  metadata: Record<string, any>;
}

interface RollbackAction {
  action: string;
  parameters: Record<string, any>;
  order: number;
  reversible: boolean;
}

interface RollbackStrategy {
  type: 'STATE_RESTORATION' | 'CONFIGURATION_REVERT' | 'RESOURCE_RECREATION' | 'PARTIAL_ROLLBACK';
  steps: RollbackStep[];
  estimatedDuration: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  requiresDowntime: boolean;
}

interface RollbackStep {
  stepId: string;
  action: string;
  parameters: Record<string, any>;
  order: number;
  dependencies: string[];
  rollbackable: boolean;
}

// AWS clients
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });
const ec2Client = new EC2Client({ region: process.env.AWS_REGION });
const rdsClient = new RDSClient({ region: process.env.AWS_REGION });

// Environment variables
const ROLLBACK_TABLE = process.env.ROLLBACK_TABLE || 'cloudops-rollback-snapshots';

export const handler: Handler<RollbackEvent, RollbackResult> = async (event, context: Context) => {
  console.log('Rollback manager invoked:', JSON.stringify(event, null, 2));
  
  try {
    switch (event.operation) {
      case 'CAPTURE_STATE':
        return await captureResourceState(event);
      case 'EXECUTE_ROLLBACK':
        return await executeRollback(event);
      case 'VALIDATE_ROLLBACK_DATA':
        return await validateRollbackData(event);
      case 'DETERMINE_STRATEGY':
        return await determineRollbackStrategy(event);
      default:
        throw new CloudOpsError(`Unsupported rollback operation: ${event.operation}`, 'UNSUPPORTED_OPERATION');
    }
  } catch (error) {
    console.error('Rollback manager error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
};

async function captureResourceState(event: RollbackEvent): Promise<RollbackResult> {
  const { resourceId, action, executionId } = event;
  
  if (!action) {
    throw new CloudOpsError('Action is required for state capture', 'MISSING_PARAMETERS');
  }
  
  const snapshotId = `snapshot-${executionId}-${Date.now()}`;
  
  let originalState: Record<string, any> = {};
  let rollbackActions: RollbackAction[] = [];
  
  // Capture state based on resource type
  switch (action.type) {
    case 'EC2':
      const ec2State = await captureEC2State(resourceId, action);
      originalState = ec2State.state;
      rollbackActions = ec2State.rollbackActions;
      break;
    case 'RDS':
      const rdsState = await captureRDSState(resourceId, action);
      originalState = rdsState.state;
      rollbackActions = rdsState.rollbackActions;
      break;
    case 'AUTOSCALING':
      const asgState = await captureAutoScalingState(resourceId, action);
      originalState = asgState.state;
      rollbackActions = asgState.rollbackActions;
      break;
    default:
      throw new CloudOpsError(`Unsupported resource type for rollback: ${action.type}`, 'UNSUPPORTED_RESOURCE_TYPE');
  }
  
  const rollbackSnapshot: RollbackSnapshot = {
    snapshotId,
    resourceId,
    resourceType: action.type,
    capturedAt: new Date().toISOString(),
    originalState,
    rollbackActions,
    metadata: {
      executionId,
      originalAction: action,
      captureMethod: 'automated'
    }
  };
  
  // Store rollback snapshot
  await storeRollbackSnapshot(rollbackSnapshot);
  
  return {
    success: true,
    rollbackSnapshot
  };
}

async function executeRollback(event: RollbackEvent): Promise<RollbackResult> {
  const { executionId, resourceId, rollbackSnapshot } = event;
  
  if (!rollbackSnapshot) {
    throw new CloudOpsError('Rollback snapshot is required for rollback execution', 'MISSING_PARAMETERS');
  }
  
  const rollbackId = `rollback-${executionId}-${Date.now()}`;
  
  try {
    // Execute rollback actions in order
    const results = [];
    
    for (const rollbackAction of rollbackSnapshot.rollbackActions.sort((a, b) => a.order - b.order)) {
      console.log(`Executing rollback action: ${rollbackAction.action}`);
      
      const actionResult = await executeRollbackAction(
        resourceId,
        rollbackSnapshot.resourceType,
        rollbackAction,
        rollbackSnapshot.originalState
      );
      
      results.push({
        action: rollbackAction.action,
        success: actionResult.success,
        error: actionResult.error
      });
      
      if (!actionResult.success && rollbackAction.reversible) {
        console.error(`Rollback action failed: ${rollbackAction.action}`, actionResult.error);
        // Continue with other actions even if one fails
      }
    }
    
    // Update rollback record
    await updateRollbackRecord(rollbackId, {
      status: 'COMPLETED',
      results,
      completedAt: new Date().toISOString()
    });
    
    const allSuccessful = results.every(r => r.success);
    
    return {
      success: allSuccessful,
      rollbackId,
      error: allSuccessful ? undefined : 'Some rollback actions failed'
    };
    
  } catch (error) {
    await updateRollbackRecord(rollbackId, {
      status: 'FAILED',
      error: error instanceof Error ? error.message : 'Unknown error',
      completedAt: new Date().toISOString()
    });
    
    throw error;
  }
}

async function validateRollbackData(event: RollbackEvent): Promise<RollbackResult> {
  const { rollbackData, resourceId } = event;
  
  if (!rollbackData) {
    return {
      success: false,
      valid: false,
      error: 'No rollback data provided'
    };
  }
  
  // Validate rollback data structure
  const requiredFields = ['snapshotId', 'resourceId', 'resourceType', 'originalState', 'rollbackActions'];
  const missingFields = requiredFields.filter(field => !(field in rollbackData));
  
  if (missingFields.length > 0) {
    return {
      success: false,
      valid: false,
      error: `Missing required fields: ${missingFields.join(', ')}`
    };
  }
  
  // Validate resource ID matches
  if (rollbackData.resourceId !== resourceId) {
    return {
      success: false,
      valid: false,
      error: 'Resource ID mismatch in rollback data'
    };
  }
  
  // Validate rollback actions
  if (!Array.isArray(rollbackData.rollbackActions) || rollbackData.rollbackActions.length === 0) {
    return {
      success: false,
      valid: false,
      error: 'No valid rollback actions found'
    };
  }
  
  // Check if resource still exists and is in expected state
  const currentResourceExists = await verifyResourceExists(resourceId, rollbackData.resourceType);
  if (!currentResourceExists) {
    return {
      success: false,
      valid: false,
      error: 'Target resource no longer exists'
    };
  }
  
  return {
    success: true,
    valid: true
  };
}

async function determineRollbackStrategy(event: RollbackEvent): Promise<RollbackResult> {
  const { rollbackData, resourceId } = event;
  
  if (!rollbackData) {
    throw new CloudOpsError('Rollback data is required for strategy determination', 'MISSING_PARAMETERS');
  }
  
  const rollbackActions = rollbackData.rollbackActions || [];
  const resourceType = rollbackData.resourceType;
  
  let strategy: RollbackStrategy;
  
  // Determine strategy based on resource type and actions
  if (rollbackActions.length === 1 && rollbackActions[0].action.includes('MODIFY')) {
    // Simple configuration revert
    strategy = {
      type: 'CONFIGURATION_REVERT',
      steps: rollbackActions.map((action, index) => ({
        stepId: `step-${index + 1}`,
        action: action.action,
        parameters: action.parameters,
        order: action.order,
        dependencies: [],
        rollbackable: action.reversible
      })),
      estimatedDuration: 300, // 5 minutes
      riskLevel: 'LOW',
      requiresDowntime: false
    };
  } else if (rollbackActions.some(action => action.action.includes('TERMINATE') || action.action.includes('DELETE'))) {
    // Resource recreation required
    strategy = {
      type: 'RESOURCE_RECREATION',
      steps: rollbackActions.map((action, index) => ({
        stepId: `step-${index + 1}`,
        action: action.action,
        parameters: action.parameters,
        order: action.order,
        dependencies: [],
        rollbackable: false
      })),
      estimatedDuration: 1800, // 30 minutes
      riskLevel: 'HIGH',
      requiresDowntime: true
    };
  } else if (rollbackActions.length > 3) {
    // Complex partial rollback
    strategy = {
      type: 'PARTIAL_ROLLBACK',
      steps: rollbackActions.map((action, index) => ({
        stepId: `step-${index + 1}`,
        action: action.action,
        parameters: action.parameters,
        order: action.order,
        dependencies: index > 0 ? [`step-${index}`] : [],
        rollbackable: action.reversible
      })),
      estimatedDuration: 900, // 15 minutes
      riskLevel: 'MEDIUM',
      requiresDowntime: rollbackActions.some(action => action.action.includes('STOP') || action.action.includes('REBOOT'))
    };
  } else {
    // Simple state restoration
    strategy = {
      type: 'STATE_RESTORATION',
      steps: rollbackActions.map((action, index) => ({
        stepId: `step-${index + 1}`,
        action: action.action,
        parameters: action.parameters,
        order: action.order,
        dependencies: [],
        rollbackable: action.reversible
      })),
      estimatedDuration: 600, // 10 minutes
      riskLevel: 'LOW',
      requiresDowntime: false
    };
  }
  
  return {
    success: true,
    rollbackStrategy: strategy
  };
}

// Helper functions
async function captureEC2State(instanceId: string, action: ActionDefinition): Promise<{ state: any; rollbackActions: RollbackAction[] }> {
  const command = new DescribeInstancesCommand({
    InstanceIds: [instanceId]
  });
  
  const response = await ec2Client.send(command);
  const instance = response.Reservations?.[0]?.Instances?.[0];
  
  if (!instance) {
    throw new CloudOpsError(`EC2 instance ${instanceId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  const state = {
    instanceId: instance.InstanceId,
    state: instance.State?.Name,
    instanceType: instance.InstanceType,
    securityGroups: instance.SecurityGroups,
    iamInstanceProfile: instance.IamInstanceProfile,
    tags: instance.Tags
  };
  
  const rollbackActions: RollbackAction[] = [];
  
  // Generate rollback actions based on the operation
  switch (action.operation) {
    case 'STOP':
      rollbackActions.push({
        action: 'START_INSTANCE',
        parameters: { instanceId },
        order: 1,
        reversible: true
      });
      break;
    case 'START':
      rollbackActions.push({
        action: 'STOP_INSTANCE',
        parameters: { instanceId },
        order: 1,
        reversible: true
      });
      break;
    case 'MODIFY_INSTANCE_TYPE':
      rollbackActions.push({
        action: 'MODIFY_INSTANCE_TYPE',
        parameters: { instanceId, instanceType: instance.InstanceType },
        order: 1,
        reversible: true
      });
      break;
    case 'TERMINATE':
      // Termination is not reversible
      rollbackActions.push({
        action: 'RECREATE_INSTANCE',
        parameters: { 
          imageId: instance.ImageId,
          instanceType: instance.InstanceType,
          securityGroups: instance.SecurityGroups?.map(sg => sg.GroupId),
          subnetId: instance.SubnetId,
          tags: instance.Tags
        },
        order: 1,
        reversible: false
      });
      break;
  }
  
  return { state, rollbackActions };
}

async function captureRDSState(dbInstanceId: string, action: ActionDefinition): Promise<{ state: any; rollbackActions: RollbackAction[] }> {
  const command = new DescribeDBInstancesCommand({
    DBInstanceIdentifier: dbInstanceId
  });
  
  const response = await rdsClient.send(command);
  const dbInstance = response.DBInstances?.[0];
  
  if (!dbInstance) {
    throw new CloudOpsError(`RDS instance ${dbInstanceId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  const state = {
    dbInstanceIdentifier: dbInstance.DBInstanceIdentifier,
    dbInstanceStatus: dbInstance.DBInstanceStatus,
    dbInstanceClass: dbInstance.DBInstanceClass,
    allocatedStorage: dbInstance.AllocatedStorage,
    multiAZ: dbInstance.MultiAZ,
    backupRetentionPeriod: dbInstance.BackupRetentionPeriod
  };
  
  const rollbackActions: RollbackAction[] = [];
  
  // Generate rollback actions based on the operation
  switch (action.operation) {
    case 'STOP':
      rollbackActions.push({
        action: 'START_DB_INSTANCE',
        parameters: { dbInstanceIdentifier: dbInstanceId },
        order: 1,
        reversible: true
      });
      break;
    case 'START':
      rollbackActions.push({
        action: 'STOP_DB_INSTANCE',
        parameters: { dbInstanceIdentifier: dbInstanceId },
        order: 1,
        reversible: true
      });
      break;
    case 'MODIFY_DB_INSTANCE':
      rollbackActions.push({
        action: 'MODIFY_DB_INSTANCE',
        parameters: {
          dbInstanceIdentifier: dbInstanceId,
          dbInstanceClass: dbInstance.DBInstanceClass,
          allocatedStorage: dbInstance.AllocatedStorage,
          multiAZ: dbInstance.MultiAZ
        },
        order: 1,
        reversible: true
      });
      break;
  }
  
  return { state, rollbackActions };
}

async function captureAutoScalingState(asgName: string, action: ActionDefinition): Promise<{ state: any; rollbackActions: RollbackAction[] }> {
  // Implementation for Auto Scaling Group state capture
  const state = {
    autoScalingGroupName: asgName,
    // Add ASG state capture logic
  };
  
  const rollbackActions: RollbackAction[] = [];
  
  return { state, rollbackActions };
}

async function executeRollbackAction(
  resourceId: string,
  resourceType: string,
  rollbackAction: RollbackAction,
  originalState: Record<string, any>
): Promise<{ success: boolean; error?: string }> {
  try {
    switch (resourceType) {
      case 'EC2':
        return await executeEC2RollbackAction(resourceId, rollbackAction, originalState);
      case 'RDS':
        return await executeRDSRollbackAction(resourceId, rollbackAction, originalState);
      default:
        throw new CloudOpsError(`Unsupported resource type for rollback execution: ${resourceType}`, 'UNSUPPORTED_RESOURCE_TYPE');
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function executeEC2RollbackAction(
  instanceId: string,
  rollbackAction: RollbackAction,
  originalState: Record<string, any>
): Promise<{ success: boolean; error?: string }> {
  switch (rollbackAction.action) {
    case 'START_INSTANCE':
      await ec2Client.send(new StartInstancesCommand({
        InstanceIds: [instanceId]
      }));
      break;
    case 'STOP_INSTANCE':
      await ec2Client.send(new StopInstancesCommand({
        InstanceIds: [instanceId]
      }));
      break;
    case 'MODIFY_INSTANCE_TYPE':
      await ec2Client.send(new ModifyInstanceAttributeCommand({
        InstanceId: instanceId,
        InstanceType: {
          Value: rollbackAction.parameters.instanceType
        }
      }));
      break;
    default:
      throw new CloudOpsError(`Unsupported EC2 rollback action: ${rollbackAction.action}`, 'UNSUPPORTED_ACTION');
  }
  
  return { success: true };
}

async function executeRDSRollbackAction(
  dbInstanceId: string,
  rollbackAction: RollbackAction,
  originalState: Record<string, any>
): Promise<{ success: boolean; error?: string }> {
  switch (rollbackAction.action) {
    case 'MODIFY_DB_INSTANCE':
      await rdsClient.send(new ModifyDBInstanceCommand({
        DBInstanceIdentifier: dbInstanceId,
        ...rollbackAction.parameters
      }));
      break;
    default:
      throw new CloudOpsError(`Unsupported RDS rollback action: ${rollbackAction.action}`, 'UNSUPPORTED_ACTION');
  }
  
  return { success: true };
}

async function storeRollbackSnapshot(snapshot: RollbackSnapshot): Promise<void> {
  const command = new PutItemCommand({
    TableName: ROLLBACK_TABLE,
    Item: marshall(snapshot)
  });
  
  await dynamoClient.send(command);
}

async function updateRollbackRecord(rollbackId: string, updates: Record<string, any>): Promise<void> {
  const updateExpression = [];
  const expressionAttributeNames: Record<string, string> = {};
  const expressionAttributeValues: Record<string, any> = {};
  
  for (const [key, value] of Object.entries(updates)) {
    updateExpression.push(`#${key} = :${key}`);
    expressionAttributeNames[`#${key}`] = key;
    expressionAttributeValues[`:${key}`] = value;
  }
  
  const command = new UpdateItemCommand({
    TableName: ROLLBACK_TABLE,
    Key: marshall({ rollbackId }),
    UpdateExpression: `SET ${updateExpression.join(', ')}`,
    ExpressionAttributeNames: expressionAttributeNames,
    ExpressionAttributeValues: marshall(expressionAttributeValues)
  });
  
  await dynamoClient.send(command);
}

async function verifyResourceExists(resourceId: string, resourceType: string): Promise<boolean> {
  try {
    switch (resourceType) {
      case 'EC2':
        const ec2Response = await ec2Client.send(new DescribeInstancesCommand({
          InstanceIds: [resourceId]
        }));
        return ec2Response.Reservations && ec2Response.Reservations.length > 0;
      case 'RDS':
        const rdsResponse = await rdsClient.send(new DescribeDBInstancesCommand({
          DBInstanceIdentifier: resourceId
        }));
        return rdsResponse.DBInstances && rdsResponse.DBInstances.length > 0;
      default:
        return false;
    }
  } catch (error) {
    return false;
  }
}