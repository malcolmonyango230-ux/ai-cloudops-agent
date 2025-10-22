import { Handler, Context } from 'aws-lambda';
import { 
  CloudWatchClient,
  PutMetricDataCommand,
  MetricDatum
} from '@aws-sdk/client-cloudwatch';
import { 
  DynamoDBClient,
  PutItemCommand,
  UpdateItemCommand,
  GetItemCommand
} from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import { CloudOpsError } from '../../types';

// Metrics event interface
interface MetricsEvent {
  operation: 'RECORD_SUCCESS' | 'RECORD_FAILURE' | 'RECORD_ROLLBACK_SUCCESS' | 'RECORD_ROLLBACK_FAILURE' | 'RECORD_WORKFLOW_SUCCESS' | 'RECORD_WORKFLOW_FAILURE';
  executionId?: string;
  workflowId?: string;
  rollbackId?: string;
  action?: ActionDefinition;
  result?: any;
  error?: string;
  duration?: number;
  resourceId?: string;
  validationResult?: any;
  approvalResult?: any;
  executionResult?: any;
}

interface ActionDefinition {
  type: string;
  operation: string;
  parameters: Record<string, any>;
}

interface MetricsResult {
  success: boolean;
  metricsRecorded: string[];
  error?: string;
}

interface ExecutionMetrics {
  executionId: string;
  workflowId?: string;
  action: ActionDefinition;
  resourceId: string;
  status: 'SUCCESS' | 'FAILURE' | 'ROLLBACK_SUCCESS' | 'ROLLBACK_FAILURE';
  startTime: string;
  endTime: string;
  duration: number;
  errorMessage?: string;
  costImpact?: number;
  performanceImpact?: string;
  rollbackRequired?: boolean;
  rollbackSuccess?: boolean;
  approvalRequired?: boolean;
  approvalDuration?: number;
  validationDuration?: number;
  executionDuration?: number;
}

interface WorkflowMetrics {
  workflowId: string;
  action: ActionDefinition;
  resourceId: string;
  status: 'SUCCESS' | 'FAILURE';
  startTime: string;
  endTime: string;
  totalDuration: number;
  validationDuration?: number;
  approvalDuration?: number;
  executionDuration?: number;
  stepsCompleted: number;
  stepsTotal: number;
  errorMessage?: string;
}

// AWS clients
const cloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });

// Environment variables
const METRICS_TABLE = process.env.METRICS_TABLE || 'cloudops-execution-metrics';
const WORKFLOW_METRICS_TABLE = process.env.WORKFLOW_METRICS_TABLE || 'cloudops-workflow-metrics';
const CLOUDWATCH_NAMESPACE = process.env.CLOUDWATCH_NAMESPACE || 'CloudOps/Agent';

export const handler: Handler<MetricsEvent, MetricsResult> = async (event, context: Context) => {
  console.log('Metrics recorder invoked:', JSON.stringify(event, null, 2));
  
  try {
    const metricsRecorded: string[] = [];
    
    switch (event.operation) {
      case 'RECORD_SUCCESS':
        await recordExecutionSuccess(event);
        metricsRecorded.push('execution_success');
        break;
      case 'RECORD_FAILURE':
        await recordExecutionFailure(event);
        metricsRecorded.push('execution_failure');
        break;
      case 'RECORD_ROLLBACK_SUCCESS':
        await recordRollbackSuccess(event);
        metricsRecorded.push('rollback_success');
        break;
      case 'RECORD_ROLLBACK_FAILURE':
        await recordRollbackFailure(event);
        metricsRecorded.push('rollback_failure');
        break;
      case 'RECORD_WORKFLOW_SUCCESS':
        await recordWorkflowSuccess(event);
        metricsRecorded.push('workflow_success');
        break;
      case 'RECORD_WORKFLOW_FAILURE':
        await recordWorkflowFailure(event);
        metricsRecorded.push('workflow_failure');
        break;
      default:
        throw new CloudOpsError(`Unsupported metrics operation: ${event.operation}`, 'UNSUPPORTED_OPERATION');
    }
    
    return {
      success: true,
      metricsRecorded
    };
    
  } catch (error) {
    console.error('Metrics recording error:', error);
    return {
      success: false,
      metricsRecorded: [],
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
};

async function recordExecutionSuccess(event: MetricsEvent): Promise<void> {
  const { executionId, action, result, resourceId } = event;
  
  if (!executionId || !action || !resourceId) {
    throw new CloudOpsError('ExecutionId, action, and resourceId are required', 'MISSING_PARAMETERS');
  }
  
  const endTime = new Date().toISOString();
  const duration = result?.executionDetails?.duration || 0;
  
  const executionMetrics: ExecutionMetrics = {
    executionId,
    action,
    resourceId,
    status: 'SUCCESS',
    startTime: result?.executionDetails?.startTime || endTime,
    endTime,
    duration,
    costImpact: calculateCostImpact(action, result),
    performanceImpact: calculatePerformanceImpact(action, result),
    rollbackRequired: false,
    approvalRequired: result?.approvalRequired || false
  };
  
  // Store execution metrics
  await storeExecutionMetrics(executionMetrics);
  
  // Send CloudWatch metrics
  await sendCloudWatchMetrics([
    {
      MetricName: 'ExecutionSuccess',
      Value: 1,
      Unit: 'Count',
      Dimensions: [
        { Name: 'ActionType', Value: action.type },
        { Name: 'Operation', Value: action.operation }
      ]
    },
    {
      MetricName: 'ExecutionDuration',
      Value: duration,
      Unit: 'Milliseconds',
      Dimensions: [
        { Name: 'ActionType', Value: action.type },
        { Name: 'Operation', Value: action.operation }
      ]
    }
  ]);
  
  // Record cost savings if applicable
  if (executionMetrics.costImpact && executionMetrics.costImpact > 0) {
    await sendCloudWatchMetrics([
      {
        MetricName: 'CostSavings',
        Value: executionMetrics.costImpact,
        Unit: 'None',
        Dimensions: [
          { Name: 'ActionType', Value: action.type },
          { Name: 'Operation', Value: action.operation }
        ]
      }
    ]);
  }
}

async function recordExecutionFailure(event: MetricsEvent): Promise<void> {
  const { executionId, action, error, resourceId, duration } = event;
  
  if (!executionId || !action || !resourceId) {
    throw new CloudOpsError('ExecutionId, action, and resourceId are required', 'MISSING_PARAMETERS');
  }
  
  const endTime = new Date().toISOString();
  
  const executionMetrics: ExecutionMetrics = {
    executionId,
    action,
    resourceId,
    status: 'FAILURE',
    startTime: new Date(Date.now() - (duration || 0)).toISOString(),
    endTime,
    duration: duration || 0,
    errorMessage: error,
    rollbackRequired: true
  };
  
  // Store execution metrics
  await storeExecutionMetrics(executionMetrics);
  
  // Send CloudWatch metrics
  await sendCloudWatchMetrics([
    {
      MetricName: 'ExecutionFailure',
      Value: 1,
      Unit: 'Count',
      Dimensions: [
        { Name: 'ActionType', Value: action.type },
        { Name: 'Operation', Value: action.operation },
        { Name: 'ErrorType', Value: categorizeError(error || '') }
      ]
    },
    {
      MetricName: 'ExecutionDuration',
      Value: duration || 0,
      Unit: 'Milliseconds',
      Dimensions: [
        { Name: 'ActionType', Value: action.type },
        { Name: 'Operation', Value: action.operation },
        { Name: 'Status', Value: 'FAILURE' }
      ]
    }
  ]);
}

async function recordRollbackSuccess(event: MetricsEvent): Promise<void> {
  const { rollbackId, executionId, resourceId, result } = event;
  
  if (!rollbackId || !executionId) {
    throw new CloudOpsError('RollbackId and executionId are required', 'MISSING_PARAMETERS');
  }
  
  // Update execution metrics with rollback success
  if (executionId) {
    await updateExecutionMetrics(executionId, {
      rollbackSuccess: true,
      status: 'ROLLBACK_SUCCESS'
    });
  }
  
  // Send CloudWatch metrics
  await sendCloudWatchMetrics([
    {
      MetricName: 'RollbackSuccess',
      Value: 1,
      Unit: 'Count',
      Dimensions: [
        { Name: 'ResourceId', Value: resourceId || 'unknown' }
      ]
    }
  ]);
}

async function recordRollbackFailure(event: MetricsEvent): Promise<void> {
  const { rollbackId, executionId, resourceId, error } = event;
  
  if (!rollbackId || !executionId) {
    throw new CloudOpsError('RollbackId and executionId are required', 'MISSING_PARAMETERS');
  }
  
  // Update execution metrics with rollback failure
  if (executionId) {
    await updateExecutionMetrics(executionId, {
      rollbackSuccess: false,
      status: 'ROLLBACK_FAILURE',
      errorMessage: error
    });
  }
  
  // Send CloudWatch metrics
  await sendCloudWatchMetrics([
    {
      MetricName: 'RollbackFailure',
      Value: 1,
      Unit: 'Count',
      Dimensions: [
        { Name: 'ResourceId', Value: resourceId || 'unknown' },
        { Name: 'ErrorType', Value: categorizeError(error || '') }
      ]
    }
  ]);
}

async function recordWorkflowSuccess(event: MetricsEvent): Promise<void> {
  const { workflowId, action, resourceId, validationResult, approvalResult, executionResult } = event;
  
  if (!workflowId || !action || !resourceId) {
    throw new CloudOpsError('WorkflowId, action, and resourceId are required', 'MISSING_PARAMETERS');
  }
  
  const endTime = new Date().toISOString();
  const validationDuration = validationResult?.duration || 0;
  const approvalDuration = approvalResult?.duration || 0;
  const executionDuration = executionResult?.duration || 0;
  const totalDuration = validationDuration + approvalDuration + executionDuration;
  
  const workflowMetrics: WorkflowMetrics = {
    workflowId,
    action,
    resourceId,
    status: 'SUCCESS',
    startTime: new Date(Date.now() - totalDuration).toISOString(),
    endTime,
    totalDuration,
    validationDuration,
    approvalDuration,
    executionDuration,
    stepsCompleted: 3, // validation, approval, execution
    stepsTotal: 3
  };
  
  // Store workflow metrics
  await storeWorkflowMetrics(workflowMetrics);
  
  // Send CloudWatch metrics
  await sendCloudWatchMetrics([
    {
      MetricName: 'WorkflowSuccess',
      Value: 1,
      Unit: 'Count',
      Dimensions: [
        { Name: 'ActionType', Value: action.type },
        { Name: 'Operation', Value: action.operation }
      ]
    },
    {
      MetricName: 'WorkflowDuration',
      Value: totalDuration,
      Unit: 'Milliseconds',
      Dimensions: [
        { Name: 'ActionType', Value: action.type },
        { Name: 'Operation', Value: action.operation }
      ]
    },
    {
      MetricName: 'ValidationDuration',
      Value: validationDuration,
      Unit: 'Milliseconds'
    },
    {
      MetricName: 'ApprovalDuration',
      Value: approvalDuration,
      Unit: 'Milliseconds'
    },
    {
      MetricName: 'ExecutionDuration',
      Value: executionDuration,
      Unit: 'Milliseconds'
    }
  ]);
}

async function recordWorkflowFailure(event: MetricsEvent): Promise<void> {
  const { workflowId, action, resourceId, error } = event;
  
  if (!workflowId || !action || !resourceId) {
    throw new CloudOpsError('WorkflowId, action, and resourceId are required', 'MISSING_PARAMETERS');
  }
  
  const endTime = new Date().toISOString();
  
  const workflowMetrics: WorkflowMetrics = {
    workflowId,
    action,
    resourceId,
    status: 'FAILURE',
    startTime: endTime, // We don't have start time for failures
    endTime,
    totalDuration: 0,
    stepsCompleted: 0,
    stepsTotal: 3,
    errorMessage: error
  };
  
  // Store workflow metrics
  await storeWorkflowMetrics(workflowMetrics);
  
  // Send CloudWatch metrics
  await sendCloudWatchMetrics([
    {
      MetricName: 'WorkflowFailure',
      Value: 1,
      Unit: 'Count',
      Dimensions: [
        { Name: 'ActionType', Value: action.type },
        { Name: 'Operation', Value: action.operation },
        { Name: 'ErrorType', Value: categorizeError(error || '') }
      ]
    }
  ]);
}

// Helper functions
async function storeExecutionMetrics(metrics: ExecutionMetrics): Promise<void> {
  const command = new PutItemCommand({
    TableName: METRICS_TABLE,
    Item: marshall({
      ...metrics,
      ttl: Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60) // 30 days TTL
    })
  });
  
  await dynamoClient.send(command);
}

async function storeWorkflowMetrics(metrics: WorkflowMetrics): Promise<void> {
  const command = new PutItemCommand({
    TableName: WORKFLOW_METRICS_TABLE,
    Item: marshall({
      ...metrics,
      ttl: Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60) // 30 days TTL
    })
  });
  
  await dynamoClient.send(command);
}

async function updateExecutionMetrics(executionId: string, updates: Partial<ExecutionMetrics>): Promise<void> {
  const updateExpression = [];
  const expressionAttributeNames: Record<string, string> = {};
  const expressionAttributeValues: Record<string, any> = {};
  
  for (const [key, value] of Object.entries(updates)) {
    updateExpression.push(`#${key} = :${key}`);
    expressionAttributeNames[`#${key}`] = key;
    expressionAttributeValues[`:${key}`] = value;
  }
  
  const command = new UpdateItemCommand({
    TableName: METRICS_TABLE,
    Key: marshall({ executionId }),
    UpdateExpression: `SET ${updateExpression.join(', ')}`,
    ExpressionAttributeNames: expressionAttributeNames,
    ExpressionAttributeValues: marshall(expressionAttributeValues)
  });
  
  await dynamoClient.send(command);
}

async function sendCloudWatchMetrics(metrics: MetricDatum[]): Promise<void> {
  const command = new PutMetricDataCommand({
    Namespace: CLOUDWATCH_NAMESPACE,
    MetricData: metrics.map(metric => ({
      ...metric,
      Timestamp: new Date()
    }))
  });
  
  await cloudWatchClient.send(command);
}

function calculateCostImpact(action: ActionDefinition, result: any): number | undefined {
  // Calculate cost impact based on action type and result
  switch (action.type) {
    case 'EC2':
      if (action.operation === 'STOP' || action.operation === 'TERMINATE') {
        // Estimate cost savings from stopping/terminating instances
        return estimateEC2CostSavings(action, result);
      }
      break;
    case 'RDS':
      if (action.operation === 'STOP') {
        // Estimate cost savings from stopping RDS instances
        return estimateRDSCostSavings(action, result);
      }
      break;
  }
  
  return undefined;
}

function calculatePerformanceImpact(action: ActionDefinition, result: any): string {
  // Calculate performance impact based on action type
  switch (action.type) {
    case 'EC2':
      if (action.operation === 'MODIFY_INSTANCE_TYPE') {
        return 'Instance type change may affect performance';
      }
      if (action.operation === 'STOP') {
        return 'Service unavailable during stop';
      }
      break;
    case 'RDS':
      if (action.operation === 'MODIFY_DB_INSTANCE') {
        return 'Database performance may be affected during modification';
      }
      break;
  }
  
  return 'No significant performance impact expected';
}

function estimateEC2CostSavings(action: ActionDefinition, result: any): number {
  // Simplified cost estimation - in reality, this would use AWS Pricing API
  const instanceTypeHourlyCost: Record<string, number> = {
    't3.micro': 0.0104,
    't3.small': 0.0208,
    't3.medium': 0.0416,
    't3.large': 0.0832,
    'm5.large': 0.096,
    'm5.xlarge': 0.192
  };
  
  const instanceType = result?.previousInstanceType || 't3.small';
  const hourlyCost = instanceTypeHourlyCost[instanceType] || 0.05;
  
  // Assume 24 hours of savings for stopped instances
  return hourlyCost * 24;
}

function estimateRDSCostSavings(action: ActionDefinition, result: any): number {
  // Simplified RDS cost estimation
  const dbInstanceClassHourlyCost: Record<string, number> = {
    'db.t3.micro': 0.017,
    'db.t3.small': 0.034,
    'db.t3.medium': 0.068,
    'db.m5.large': 0.192
  };
  
  const dbInstanceClass = result?.previousConfig?.dbInstanceClass || 'db.t3.small';
  const hourlyCost = dbInstanceClassHourlyCost[dbInstanceClass] || 0.05;
  
  // Assume 24 hours of savings for stopped instances
  return hourlyCost * 24;
}

function categorizeError(error: string): string {
  if (error.includes('timeout') || error.includes('Timeout')) {
    return 'TIMEOUT';
  }
  if (error.includes('permission') || error.includes('Unauthorized')) {
    return 'PERMISSION';
  }
  if (error.includes('not found') || error.includes('NotFound')) {
    return 'RESOURCE_NOT_FOUND';
  }
  if (error.includes('validation') || error.includes('Invalid')) {
    return 'VALIDATION';
  }
  if (error.includes('throttle') || error.includes('Throttling')) {
    return 'THROTTLING';
  }
  
  return 'UNKNOWN';
}