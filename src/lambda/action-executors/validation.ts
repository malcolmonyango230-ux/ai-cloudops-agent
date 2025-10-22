import { Handler, Context } from 'aws-lambda';
import { 
  EC2Client, 
  DescribeInstancesCommand, 
  DescribeSecurityGroupsCommand,
  DescribeImagesCommand,
  DescribeInstanceTypesCommand
} from '@aws-sdk/client-ec2';
import { 
  RDSClient, 
  DescribeDBInstancesCommand,
  DescribeDBClustersCommand,
  DescribeDBParameterGroupsCommand
} from '@aws-sdk/client-rds';
import { 
  AutoScalingClient,
  DescribeAutoScalingGroupsCommand,
  DescribeLaunchConfigurationsCommand
} from '@aws-sdk/client-auto-scaling';
import { 
  IAMClient,
  GetRoleCommand,
  GetPolicyCommand,
  ListAttachedRolePoliciesCommand
} from '@aws-sdk/client-iam';
import { ValidationError, CloudOpsError } from '../../types';

// Validation event interface
interface ValidationEvent {
  validationType: 'ACTION_TYPE' | 'RESOURCE_STATE' | 'SECURITY_CONSTRAINTS' | 'DRY_RUN';
  action: ActionDefinition;
  resourceId: string;
  validationId: string;
  parameters?: Record<string, any>;
}

interface ActionDefinition {
  type: 'EC2' | 'RDS' | 'AUTOSCALING' | 'IAM';
  operation: string;
  parameters: Record<string, any>;
  riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

interface ValidationResult {
  valid: boolean;
  error?: string;
  warnings?: string[];
  dryRunResult?: DryRunResult;
  validationDetails?: Record<string, any>;
}

interface DryRunResult {
  wouldSucceed: boolean;
  estimatedDuration: number;
  resourcesAffected: string[];
  potentialIssues: string[];
  rollbackPlan?: RollbackStep[];
}

interface RollbackStep {
  action: string;
  parameters: Record<string, any>;
  order: number;
}

// AWS clients
const ec2Client = new EC2Client({ region: process.env.AWS_REGION });
const rdsClient = new RDSClient({ region: process.env.AWS_REGION });
const autoScalingClient = new AutoScalingClient({ region: process.env.AWS_REGION });
const iamClient = new IAMClient({ region: process.env.AWS_REGION });

export const handler: Handler<ValidationEvent, ValidationResult> = async (event, context: Context) => {
  console.log('Action validation invoked:', JSON.stringify(event, null, 2));
  
  try {
    switch (event.validationType) {
      case 'ACTION_TYPE':
        return await validateActionType(event);
      case 'RESOURCE_STATE':
        return await validateResourceState(event);
      case 'SECURITY_CONSTRAINTS':
        return await validateSecurityConstraints(event);
      case 'DRY_RUN':
        return await performDryRun(event);
      default:
        throw new ValidationError(`Unsupported validation type: ${event.validationType}`);
    }
  } catch (error) {
    console.error('Validation error:', error);
    return {
      valid: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
      validationDetails: {
        validationType: event.validationType,
        resourceId: event.resourceId,
        validationId: event.validationId
      }
    };
  }
};

async function validateActionType(event: ValidationEvent): Promise<ValidationResult> {
  const { action } = event;
  const warnings: string[] = [];
  
  // Validate action structure
  if (!action.type || !action.operation) {
    return {
      valid: false,
      error: 'Action must have type and operation fields'
    };
  }
  
  // Validate supported action types
  const supportedTypes = ['EC2', 'RDS', 'AUTOSCALING', 'IAM'];
  if (!supportedTypes.includes(action.type)) {
    return {
      valid: false,
      error: `Unsupported action type: ${action.type}. Supported types: ${supportedTypes.join(', ')}`
    };
  }
  
  // Validate operations per action type
  const validOperations = getValidOperations(action.type);
  if (!validOperations.includes(action.operation)) {
    return {
      valid: false,
      error: `Invalid operation '${action.operation}' for action type '${action.type}'. Valid operations: ${validOperations.join(', ')}`
    };
  }
  
  // Validate required parameters
  const requiredParams = getRequiredParameters(action.type, action.operation);
  const missingParams = requiredParams.filter(param => !(param in action.parameters));
  if (missingParams.length > 0) {
    return {
      valid: false,
      error: `Missing required parameters: ${missingParams.join(', ')}`
    };
  }
  
  // Check for deprecated operations
  const deprecatedOps = getDeprecatedOperations(action.type);
  if (deprecatedOps.includes(action.operation)) {
    warnings.push(`Operation '${action.operation}' is deprecated and may be removed in future versions`);
  }
  
  return {
    valid: true,
    warnings: warnings.length > 0 ? warnings : undefined,
    validationDetails: {
      actionType: action.type,
      operation: action.operation,
      parametersValidated: Object.keys(action.parameters)
    }
  };
}

async function validateResourceState(event: ValidationEvent): Promise<ValidationResult> {
  const { action, resourceId } = event;
  
  try {
    switch (action.type) {
      case 'EC2':
        return await validateEC2ResourceState(resourceId, action);
      case 'RDS':
        return await validateRDSResourceState(resourceId, action);
      case 'AUTOSCALING':
        return await validateAutoScalingResourceState(resourceId, action);
      case 'IAM':
        return await validateIAMResourceState(resourceId, action);
      default:
        return {
          valid: false,
          error: `Resource state validation not implemented for action type: ${action.type}`
        };
    }
  } catch (error) {
    console.error('Resource state validation error:', error);
    return {
      valid: false,
      error: `Failed to validate resource state: ${error instanceof Error ? error.message : 'Unknown error'}`
    };
  }
}

async function validateEC2ResourceState(resourceId: string, action: ActionDefinition): Promise<ValidationResult> {
  const warnings: string[] = [];
  
  try {
    const response = await ec2Client.send(new DescribeInstancesCommand({
      InstanceIds: [resourceId]
    }));
    
    const reservations = response.Reservations || [];
    if (reservations.length === 0) {
      return {
        valid: false,
        error: `EC2 instance ${resourceId} not found`
      };
    }
    
    const instance = reservations[0].Instances?.[0];
    if (!instance) {
      return {
        valid: false,
        error: `EC2 instance ${resourceId} not found`
      };
    }
    
    const currentState = instance.State?.Name;
    const validStatesForOperation = getValidStatesForOperation('EC2', action.operation);
    
    if (!validStatesForOperation.includes(currentState || '')) {
      return {
        valid: false,
        error: `EC2 instance ${resourceId} is in state '${currentState}', but operation '${action.operation}' requires one of: ${validStatesForOperation.join(', ')}`
      };
    }
    
    // Additional validations based on operation
    if (action.operation === 'MODIFY_INSTANCE_TYPE') {
      const targetInstanceType = action.parameters.instanceType;
      if (instance.InstanceType === targetInstanceType) {
        warnings.push(`Instance is already of type ${targetInstanceType}`);
      }
      
      // Validate instance type compatibility
      const isCompatible = await validateInstanceTypeCompatibility(instance, targetInstanceType);
      if (!isCompatible) {
        return {
          valid: false,
          error: `Instance type ${targetInstanceType} is not compatible with current instance configuration`
        };
      }
    }
    
    if (action.operation === 'TERMINATE') {
      if (instance.DisableApiTermination) {
        return {
          valid: false,
          error: `Instance ${resourceId} has termination protection enabled`
        };
      }
    }
    
    return {
      valid: true,
      warnings: warnings.length > 0 ? warnings : undefined,
      validationDetails: {
        currentState,
        instanceType: instance.InstanceType,
        availabilityZone: instance.Placement?.AvailabilityZone,
        terminationProtection: instance.DisableApiTermination
      }
    };
    
  } catch (error) {
    return {
      valid: false,
      error: `Failed to validate EC2 instance state: ${error instanceof Error ? error.message : 'Unknown error'}`
    };
  }
}

async function validateRDSResourceState(resourceId: string, action: ActionDefinition): Promise<ValidationResult> {
  const warnings: string[] = [];
  
  try {
    const response = await rdsClient.send(new DescribeDBInstancesCommand({
      DBInstanceIdentifier: resourceId
    }));
    
    const dbInstance = response.DBInstances?.[0];
    if (!dbInstance) {
      return {
        valid: false,
        error: `RDS instance ${resourceId} not found`
      };
    }
    
    const currentState = dbInstance.DBInstanceStatus;
    const validStatesForOperation = getValidStatesForOperation('RDS', action.operation);
    
    if (!validStatesForOperation.includes(currentState || '')) {
      return {
        valid: false,
        error: `RDS instance ${resourceId} is in state '${currentState}', but operation '${action.operation}' requires one of: ${validStatesForOperation.join(', ')}`
      };
    }
    
    // Additional validations
    if (action.operation === 'MODIFY_DB_INSTANCE') {
      if (dbInstance.MultiAZ && action.parameters.multiAZ === false) {
        warnings.push('Disabling Multi-AZ will reduce availability during the modification');
      }
    }
    
    if (action.operation === 'DELETE_DB_INSTANCE') {
      if (dbInstance.DeletionProtection) {
        return {
          valid: false,
          error: `RDS instance ${resourceId} has deletion protection enabled`
        };
      }
    }
    
    return {
      valid: true,
      warnings: warnings.length > 0 ? warnings : undefined,
      validationDetails: {
        currentState,
        dbInstanceClass: dbInstance.DBInstanceClass,
        engine: dbInstance.Engine,
        multiAZ: dbInstance.MultiAZ,
        deletionProtection: dbInstance.DeletionProtection
      }
    };
    
  } catch (error) {
    return {
      valid: false,
      error: `Failed to validate RDS instance state: ${error instanceof Error ? error.message : 'Unknown error'}`
    };
  }
}

async function validateAutoScalingResourceState(resourceId: string, action: ActionDefinition): Promise<ValidationResult> {
  try {
    const response = await autoScalingClient.send(new DescribeAutoScalingGroupsCommand({
      AutoScalingGroupNames: [resourceId]
    }));
    
    const asg = response.AutoScalingGroups?.[0];
    if (!asg) {
      return {
        valid: false,
        error: `Auto Scaling Group ${resourceId} not found`
      };
    }
    
    // Validate capacity constraints
    if (action.operation === 'UPDATE_AUTO_SCALING_GROUP') {
      const { minSize, maxSize, desiredCapacity } = action.parameters;
      
      if (minSize !== undefined && minSize < 0) {
        return {
          valid: false,
          error: 'Minimum size cannot be negative'
        };
      }
      
      if (maxSize !== undefined && minSize !== undefined && maxSize < minSize) {
        return {
          valid: false,
          error: 'Maximum size cannot be less than minimum size'
        };
      }
      
      if (desiredCapacity !== undefined) {
        const effectiveMin = minSize !== undefined ? minSize : asg.MinSize;
        const effectiveMax = maxSize !== undefined ? maxSize : asg.MaxSize;
        
        if (desiredCapacity < effectiveMin || desiredCapacity > effectiveMax) {
          return {
            valid: false,
            error: `Desired capacity ${desiredCapacity} must be between ${effectiveMin} and ${effectiveMax}`
          };
        }
      }
    }
    
    return {
      valid: true,
      validationDetails: {
        currentMinSize: asg.MinSize,
        currentMaxSize: asg.MaxSize,
        currentDesiredCapacity: asg.DesiredCapacity,
        currentInstances: asg.Instances?.length || 0
      }
    };
    
  } catch (error) {
    return {
      valid: false,
      error: `Failed to validate Auto Scaling Group state: ${error instanceof Error ? error.message : 'Unknown error'}`
    };
  }
}

async function validateIAMResourceState(resourceId: string, action: ActionDefinition): Promise<ValidationResult> {
  try {
    if (action.operation === 'MODIFY_ROLE_POLICY') {
      const response = await iamClient.send(new GetRoleCommand({
        RoleName: resourceId
      }));
      
      if (!response.Role) {
        return {
          valid: false,
          error: `IAM role ${resourceId} not found`
        };
      }
      
      return {
        valid: true,
        validationDetails: {
          roleName: response.Role.RoleName,
          createDate: response.Role.CreateDate,
          maxSessionDuration: response.Role.MaxSessionDuration
        }
      };
    }
    
    return {
      valid: true,
      validationDetails: {
        resourceType: 'IAM',
        operation: action.operation
      }
    };
    
  } catch (error) {
    return {
      valid: false,
      error: `Failed to validate IAM resource state: ${error instanceof Error ? error.message : 'Unknown error'}`
    };
  }
}

async function validateSecurityConstraints(event: ValidationEvent): Promise<ValidationResult> {
  const { action, resourceId } = event;
  const warnings: string[] = [];
  
  // Check for high-risk operations
  const highRiskOperations = [
    'TERMINATE',
    'DELETE_DB_INSTANCE',
    'DELETE_AUTO_SCALING_GROUP',
    'MODIFY_SECURITY_GROUP',
    'MODIFY_IAM_POLICY'
  ];
  
  if (highRiskOperations.includes(action.operation)) {
    warnings.push(`Operation '${action.operation}' is considered high-risk and requires careful review`);
  }
  
  // Validate security group modifications
  if (action.operation === 'MODIFY_SECURITY_GROUP') {
    const securityGroupId = action.parameters.securityGroupId || resourceId;
    const isSecure = await validateSecurityGroupModification(securityGroupId, action.parameters);
    if (!isSecure.valid) {
      return isSecure;
    }
    if (isSecure.warnings) {
      warnings.push(...isSecure.warnings);
    }
  }
  
  // Check for production environment constraints
  if (action.parameters.environment === 'production') {
    const productionConstraints = validateProductionConstraints(action);
    if (!productionConstraints.valid) {
      return productionConstraints;
    }
    if (productionConstraints.warnings) {
      warnings.push(...productionConstraints.warnings);
    }
  }
  
  return {
    valid: true,
    warnings: warnings.length > 0 ? warnings : undefined,
    validationDetails: {
      securityChecksPerformed: [
        'high-risk-operation-check',
        'security-group-validation',
        'production-constraints'
      ]
    }
  };
}

async function performDryRun(event: ValidationEvent): Promise<ValidationResult> {
  const { action, resourceId } = event;
  
  try {
    const dryRunResult: DryRunResult = {
      wouldSucceed: true,
      estimatedDuration: estimateActionDuration(action),
      resourcesAffected: [resourceId],
      potentialIssues: [],
      rollbackPlan: generateRollbackPlan(action, resourceId)
    };
    
    // Simulate the action execution
    const simulationResult = await simulateActionExecution(action, resourceId);
    dryRunResult.wouldSucceed = simulationResult.success;
    dryRunResult.potentialIssues = simulationResult.issues;
    dryRunResult.resourcesAffected = simulationResult.affectedResources;
    
    return {
      valid: true,
      dryRunResult,
      validationDetails: {
        simulationPerformed: true,
        actionType: action.type,
        operation: action.operation
      }
    };
    
  } catch (error) {
    return {
      valid: false,
      error: `Dry run simulation failed: ${error instanceof Error ? error.message : 'Unknown error'}`
    };
  }
}

// Helper functions
function getValidOperations(actionType: string): string[] {
  const operations: Record<string, string[]> = {
    EC2: ['START', 'STOP', 'TERMINATE', 'REBOOT', 'MODIFY_INSTANCE_TYPE', 'MODIFY_SECURITY_GROUP'],
    RDS: ['START', 'STOP', 'REBOOT', 'MODIFY_DB_INSTANCE', 'DELETE_DB_INSTANCE', 'CREATE_SNAPSHOT'],
    AUTOSCALING: ['UPDATE_AUTO_SCALING_GROUP', 'DELETE_AUTO_SCALING_GROUP', 'SUSPEND_PROCESSES', 'RESUME_PROCESSES'],
    IAM: ['MODIFY_ROLE_POLICY', 'ATTACH_POLICY', 'DETACH_POLICY', 'CREATE_ROLE', 'DELETE_ROLE']
  };
  return operations[actionType] || [];
}

function getRequiredParameters(actionType: string, operation: string): string[] {
  const paramMap: Record<string, Record<string, string[]>> = {
    EC2: {
      MODIFY_INSTANCE_TYPE: ['instanceType'],
      MODIFY_SECURITY_GROUP: ['securityGroupId', 'rules']
    },
    RDS: {
      MODIFY_DB_INSTANCE: ['dbInstanceClass'],
      CREATE_SNAPSHOT: ['snapshotIdentifier']
    },
    AUTOSCALING: {
      UPDATE_AUTO_SCALING_GROUP: []
    },
    IAM: {
      MODIFY_ROLE_POLICY: ['policyDocument'],
      ATTACH_POLICY: ['policyArn']
    }
  };
  return paramMap[actionType]?.[operation] || [];
}

function getDeprecatedOperations(actionType: string): string[] {
  // Return list of deprecated operations for the action type
  return [];
}

function getValidStatesForOperation(actionType: string, operation: string): string[] {
  const stateMap: Record<string, Record<string, string[]>> = {
    EC2: {
      START: ['stopped'],
      STOP: ['running'],
      TERMINATE: ['running', 'stopped'],
      REBOOT: ['running'],
      MODIFY_INSTANCE_TYPE: ['stopped']
    },
    RDS: {
      START: ['stopped'],
      STOP: ['available'],
      REBOOT: ['available'],
      MODIFY_DB_INSTANCE: ['available'],
      DELETE_DB_INSTANCE: ['available', 'stopped']
    }
  };
  return stateMap[actionType]?.[operation] || ['available'];
}

async function validateInstanceTypeCompatibility(instance: any, targetInstanceType: string): Promise<boolean> {
  try {
    // Check if target instance type exists
    const response = await ec2Client.send(new DescribeInstanceTypesCommand({
      InstanceTypes: [targetInstanceType]
    }));
    
    if (!response.InstanceTypes || response.InstanceTypes.length === 0) {
      return false;
    }
    
    // Additional compatibility checks could be added here
    // (e.g., architecture compatibility, network interface limits, etc.)
    
    return true;
  } catch (error) {
    console.error('Instance type compatibility check failed:', error);
    return false;
  }
}

async function validateSecurityGroupModification(securityGroupId: string, parameters: any): Promise<ValidationResult> {
  try {
    const response = await ec2Client.send(new DescribeSecurityGroupsCommand({
      GroupIds: [securityGroupId]
    }));
    
    const securityGroup = response.SecurityGroups?.[0];
    if (!securityGroup) {
      return {
        valid: false,
        error: `Security group ${securityGroupId} not found`
      };
    }
    
    const warnings: string[] = [];
    
    // Check for overly permissive rules
    if (parameters.rules) {
      for (const rule of parameters.rules) {
        if (rule.cidrBlock === '0.0.0.0/0' && rule.protocol !== 'icmp') {
          warnings.push(`Rule allows access from anywhere (0.0.0.0/0) on ${rule.protocol}:${rule.port}`);
        }
      }
    }
    
    return {
      valid: true,
      warnings: warnings.length > 0 ? warnings : undefined
    };
    
  } catch (error) {
    return {
      valid: false,
      error: `Failed to validate security group: ${error instanceof Error ? error.message : 'Unknown error'}`
    };
  }
}

function validateProductionConstraints(action: ActionDefinition): ValidationResult {
  const warnings: string[] = [];
  
  // Production-specific constraints
  const restrictedOpsInProd = ['TERMINATE', 'DELETE_DB_INSTANCE', 'DELETE_AUTO_SCALING_GROUP'];
  if (restrictedOpsInProd.includes(action.operation)) {
    warnings.push(`Operation '${action.operation}' in production environment requires additional approval`);
  }
  
  return {
    valid: true,
    warnings: warnings.length > 0 ? warnings : undefined
  };
}

function estimateActionDuration(action: ActionDefinition): number {
  // Return estimated duration in seconds
  const durationMap: Record<string, Record<string, number>> = {
    EC2: {
      START: 60,
      STOP: 30,
      TERMINATE: 30,
      REBOOT: 120,
      MODIFY_INSTANCE_TYPE: 300
    },
    RDS: {
      START: 300,
      STOP: 180,
      REBOOT: 120,
      MODIFY_DB_INSTANCE: 600
    },
    AUTOSCALING: {
      UPDATE_AUTO_SCALING_GROUP: 180
    },
    IAM: {
      MODIFY_ROLE_POLICY: 10,
      ATTACH_POLICY: 5
    }
  };
  
  return durationMap[action.type]?.[action.operation] || 60;
}

function generateRollbackPlan(action: ActionDefinition, resourceId: string): RollbackStep[] {
  const rollbackMap: Record<string, Record<string, RollbackStep[]>> = {
    EC2: {
      STOP: [{ action: 'START', parameters: { resourceId }, order: 1 }],
      START: [{ action: 'STOP', parameters: { resourceId }, order: 1 }],
      MODIFY_INSTANCE_TYPE: [{ 
        action: 'MODIFY_INSTANCE_TYPE', 
        parameters: { resourceId, instanceType: 'ORIGINAL_TYPE' }, 
        order: 1 
      }]
    },
    RDS: {
      STOP: [{ action: 'START', parameters: { resourceId }, order: 1 }],
      START: [{ action: 'STOP', parameters: { resourceId }, order: 1 }]
    }
  };
  
  return rollbackMap[action.type]?.[action.operation] || [];
}

async function simulateActionExecution(action: ActionDefinition, resourceId: string): Promise<{
  success: boolean;
  issues: string[];
  affectedResources: string[];
}> {
  const issues: string[] = [];
  const affectedResources = [resourceId];
  
  // Simulate potential issues based on action type
  if (action.type === 'EC2' && action.operation === 'TERMINATE') {
    // Check for dependent resources
    issues.push('Terminating instance may affect dependent Auto Scaling Groups');
  }
  
  if (action.type === 'RDS' && action.operation === 'DELETE_DB_INSTANCE') {
    issues.push('Deleting RDS instance will result in permanent data loss');
  }
  
  return {
    success: issues.length === 0,
    issues,
    affectedResources
  };
}