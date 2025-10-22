import { Handler, Context } from 'aws-lambda';
import { 
  SNSClient, 
  PublishCommand,
  CreateTopicCommand,
  SubscribeCommand,
  SetTopicAttributesCommand
} from '@aws-sdk/client-sns';
import { 
  DynamoDBClient,
  PutItemCommand,
  GetItemCommand,
  UpdateItemCommand,
  QueryCommand
} from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import { CloudOpsError } from '../../types';

// Approval workflow event interface
interface ApprovalWorkflowEvent {
  operation: 'DETERMINE_APPROVAL_LEVEL' | 'DETERMINE_APPROVAL_REQUIREMENT' | 'HANDLE_TIMEOUT' | 'PROCESS_RESPONSE';
  action?: ActionDefinition;
  resourceId?: string;
  riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  estimatedImpact?: string;
  urgency?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  approvalId?: string;
  approvalLevel?: string;
  validationResult?: any;
  workflowId?: string;
  response?: ApprovalResponse;
}

interface ActionDefinition {
  type: string;
  operation: string;
  parameters: Record<string, any>;
}

interface ApprovalResponse {
  approved: boolean;
  approver: string;
  comments?: string;
  reason?: string;
  timestamp: string;
}

interface ApprovalWorkflowResult {
  required?: boolean;
  level?: 'NONE' | 'STANDARD' | 'ELEVATED' | 'EXECUTIVE';
  riskLevel?: string;
  estimatedImpact?: string;
  action?: 'ESCALATE' | 'DENY' | 'AUTO_APPROVE';
  approvalRecord?: ApprovalRecord;
}

interface ApprovalRecord {
  approvalId: string;
  workflowId: string;
  action: ActionDefinition;
  resourceId: string;
  riskLevel: string;
  estimatedImpact: string;
  requester: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'TIMEOUT' | 'ESCALATED';
  approvalLevel: string;
  createdAt: string;
  updatedAt?: string;
  approver?: string;
  comments?: string;
  timeoutAt: string;
  escalationHistory: EscalationRecord[];
}

interface EscalationRecord {
  fromLevel: string;
  toLevel: string;
  reason: string;
  timestamp: string;
}

// AWS clients
const snsClient = new SNSClient({ region: process.env.AWS_REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });

// Environment variables
const APPROVAL_TABLE = process.env.APPROVAL_TABLE || 'cloudops-approvals';
const STANDARD_APPROVAL_TOPIC = process.env.STANDARD_APPROVAL_TOPIC_ARN;
const ELEVATED_APPROVAL_TOPIC = process.env.ELEVATED_APPROVAL_TOPIC_ARN;
const EXECUTIVE_APPROVAL_TOPIC = process.env.EXECUTIVE_APPROVAL_TOPIC_ARN;

export const handler: Handler<ApprovalWorkflowEvent, ApprovalWorkflowResult> = async (event, context: Context) => {
  console.log('Approval workflow invoked:', JSON.stringify(event, null, 2));
  
  try {
    switch (event.operation) {
      case 'DETERMINE_APPROVAL_LEVEL':
        return await determineApprovalLevel(event);
      case 'DETERMINE_APPROVAL_REQUIREMENT':
        return await determineApprovalRequirement(event);
      case 'HANDLE_TIMEOUT':
        return await handleApprovalTimeout(event);
      case 'PROCESS_RESPONSE':
        return await processApprovalResponse(event);
      default:
        throw new CloudOpsError(`Unsupported approval operation: ${event.operation}`, 'UNSUPPORTED_OPERATION');
    }
  } catch (error) {
    console.error('Approval workflow error:', error);
    throw error;
  }
};

async function determineApprovalLevel(event: ApprovalWorkflowEvent): Promise<ApprovalWorkflowResult> {
  const { action, resourceId, riskLevel, estimatedImpact } = event;
  
  if (!action || !resourceId) {
    throw new CloudOpsError('Action and resourceId are required for approval level determination', 'MISSING_PARAMETERS');
  }
  
  // Determine approval level based on risk and impact
  let approvalLevel: 'NONE' | 'STANDARD' | 'ELEVATED' | 'EXECUTIVE' = 'NONE';
  
  // High-risk operations always require approval
  const highRiskOperations = [
    'TERMINATE', 'DELETE_DB_INSTANCE', 'DELETE_AUTO_SCALING_GROUP', 
    'MODIFY_SECURITY_GROUP', 'MODIFY_IAM_POLICY'
  ];
  
  if (highRiskOperations.includes(action.operation)) {
    approvalLevel = 'ELEVATED';
  }
  
  // Risk level based escalation
  switch (riskLevel) {
    case 'CRITICAL':
      approvalLevel = 'EXECUTIVE';
      break;
    case 'HIGH':
      approvalLevel = approvalLevel === 'NONE' ? 'ELEVATED' : approvalLevel;
      break;
    case 'MEDIUM':
      approvalLevel = approvalLevel === 'NONE' ? 'STANDARD' : approvalLevel;
      break;
    case 'LOW':
      // Keep current level or set to NONE if not already elevated
      break;
  }
  
  // Production environment requires higher approval
  if (action.parameters?.environment === 'production') {
    if (approvalLevel === 'NONE') approvalLevel = 'STANDARD';
    else if (approvalLevel === 'STANDARD') approvalLevel = 'ELEVATED';
  }
  
  // Cost impact considerations
  if (estimatedImpact && estimatedImpact.includes('$')) {
    const costMatch = estimatedImpact.match(/\$(\d+(?:,\d{3})*(?:\.\d{2})?)/);
    if (costMatch) {
      const cost = parseFloat(costMatch[1].replace(/,/g, ''));
      if (cost > 10000) approvalLevel = 'EXECUTIVE';
      else if (cost > 1000) approvalLevel = approvalLevel === 'NONE' ? 'ELEVATED' : approvalLevel;
      else if (cost > 100) approvalLevel = approvalLevel === 'NONE' ? 'STANDARD' : approvalLevel;
    }
  }
  
  return {
    level: approvalLevel,
    riskLevel: riskLevel || 'MEDIUM',
    estimatedImpact: estimatedImpact || 'Unknown impact'
  };
}

async function determineApprovalRequirement(event: ApprovalWorkflowEvent): Promise<ApprovalWorkflowResult> {
  const { action, resourceId, validationResult, urgency } = event;
  
  if (!action || !resourceId) {
    throw new CloudOpsError('Action and resourceId are required for approval requirement determination', 'MISSING_PARAMETERS');
  }
  
  // Get approval level
  const approvalLevelResult = await determineApprovalLevel(event);
  
  // Check if approval is required
  const required = approvalLevelResult.level !== 'NONE';
  
  // Emergency situations might bypass approval
  if (urgency === 'CRITICAL' && validationResult?.emergencyOverride) {
    return {
      required: false,
      level: 'NONE',
      riskLevel: approvalLevelResult.riskLevel,
      estimatedImpact: approvalLevelResult.estimatedImpact
    };
  }
  
  return {
    required,
    level: approvalLevelResult.level,
    riskLevel: approvalLevelResult.riskLevel,
    estimatedImpact: approvalLevelResult.estimatedImpact
  };
}

async function handleApprovalTimeout(event: ApprovalWorkflowEvent): Promise<ApprovalWorkflowResult> {
  const { approvalId, approvalLevel, action, urgency } = event;
  
  if (!approvalId) {
    throw new CloudOpsError('ApprovalId is required for timeout handling', 'MISSING_PARAMETERS');
  }
  
  // Get approval record
  const approvalRecord = await getApprovalRecord(approvalId);
  if (!approvalRecord) {
    throw new CloudOpsError(`Approval record ${approvalId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  let timeoutAction: 'ESCALATE' | 'DENY' | 'AUTO_APPROVE' = 'DENY';
  
  // Determine timeout action based on urgency and approval level
  if (urgency === 'CRITICAL') {
    timeoutAction = 'AUTO_APPROVE';
  } else if (urgency === 'HIGH') {
    // Escalate if possible, otherwise auto-approve
    if (approvalLevel === 'STANDARD') {
      timeoutAction = 'ESCALATE';
    } else if (approvalLevel === 'ELEVATED') {
      timeoutAction = 'ESCALATE';
    } else {
      timeoutAction = 'AUTO_APPROVE';
    }
  } else {
    // For medium and low urgency, deny on timeout
    timeoutAction = 'DENY';
  }
  
  // Update approval record
  await updateApprovalRecord(approvalId, {
    status: timeoutAction === 'AUTO_APPROVE' ? 'APPROVED' : 
            timeoutAction === 'ESCALATE' ? 'ESCALATED' : 'DENIED',
    updatedAt: new Date().toISOString(),
    approver: 'SYSTEM_TIMEOUT',
    comments: `Timeout action: ${timeoutAction}`
  });
  
  return {
    action: timeoutAction
  };
}

async function processApprovalResponse(event: ApprovalWorkflowEvent): Promise<ApprovalWorkflowResult> {
  const { approvalId, response } = event;
  
  if (!approvalId || !response) {
    throw new CloudOpsError('ApprovalId and response are required', 'MISSING_PARAMETERS');
  }
  
  // Update approval record
  await updateApprovalRecord(approvalId, {
    status: response.approved ? 'APPROVED' : 'DENIED',
    updatedAt: new Date().toISOString(),
    approver: response.approver,
    comments: response.comments,
    reason: response.reason
  });
  
  // Send notification about the decision
  await sendApprovalDecisionNotification(approvalId, response);
  
  return {
    approvalRecord: await getApprovalRecord(approvalId)
  };
}

async function getApprovalRecord(approvalId: string): Promise<ApprovalRecord | null> {
  const command = new GetItemCommand({
    TableName: APPROVAL_TABLE,
    Key: marshall({ approvalId })
  });
  
  try {
    const response = await dynamoClient.send(command);
    return response.Item ? unmarshall(response.Item) as ApprovalRecord : null;
  } catch (error) {
    console.error('Error getting approval record:', error);
    return null;
  }
}

async function updateApprovalRecord(approvalId: string, updates: Partial<ApprovalRecord>): Promise<void> {
  const updateExpression = [];
  const expressionAttributeNames: Record<string, string> = {};
  const expressionAttributeValues: Record<string, any> = {};
  
  for (const [key, value] of Object.entries(updates)) {
    updateExpression.push(`#${key} = :${key}`);
    expressionAttributeNames[`#${key}`] = key;
    expressionAttributeValues[`:${key}`] = value;
  }
  
  const command = new UpdateItemCommand({
    TableName: APPROVAL_TABLE,
    Key: marshall({ approvalId }),
    UpdateExpression: `SET ${updateExpression.join(', ')}`,
    ExpressionAttributeNames: expressionAttributeNames,
    ExpressionAttributeValues: marshall(expressionAttributeValues)
  });
  
  await dynamoClient.send(command);
}

async function sendApprovalDecisionNotification(approvalId: string, response: ApprovalResponse): Promise<void> {
  const approvalRecord = await getApprovalRecord(approvalId);
  if (!approvalRecord) return;
  
  const message = {
    approvalId,
    decision: response.approved ? 'APPROVED' : 'DENIED',
    approver: response.approver,
    action: approvalRecord.action,
    resourceId: approvalRecord.resourceId,
    comments: response.comments,
    reason: response.reason,
    timestamp: response.timestamp
  };
  
  // Send to appropriate notification topic
  const topicArn = getNotificationTopicForLevel(approvalRecord.approvalLevel);
  if (topicArn) {
    const command = new PublishCommand({
      TopicArn: topicArn,
      Message: JSON.stringify(message, null, 2),
      Subject: `CloudOps Approval ${response.approved ? 'Granted' : 'Denied'} - ${approvalRecord.action.operation}`
    });
    
    await snsClient.send(command);
  }
}

function getNotificationTopicForLevel(approvalLevel: string): string | undefined {
  switch (approvalLevel) {
    case 'STANDARD':
      return STANDARD_APPROVAL_TOPIC;
    case 'ELEVATED':
      return ELEVATED_APPROVAL_TOPIC;
    case 'EXECUTIVE':
      return EXECUTIVE_APPROVAL_TOPIC;
    default:
      return undefined;
  }
}

// Export helper functions for use in other modules
export async function createApprovalRequest(
  workflowId: string,
  action: ActionDefinition,
  resourceId: string,
  riskLevel: string,
  estimatedImpact: string,
  requester: string,
  approvalLevel: string
): Promise<string> {
  const approvalId = `approval-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const timeoutMinutes = getTimeoutForLevel(approvalLevel);
  
  const approvalRecord: ApprovalRecord = {
    approvalId,
    workflowId,
    action,
    resourceId,
    riskLevel,
    estimatedImpact,
    requester,
    status: 'PENDING',
    approvalLevel,
    createdAt: new Date().toISOString(),
    timeoutAt: new Date(Date.now() + timeoutMinutes * 60 * 1000).toISOString(),
    escalationHistory: []
  };
  
  // Store approval record
  const command = new PutItemCommand({
    TableName: APPROVAL_TABLE,
    Item: marshall(approvalRecord)
  });
  
  await dynamoClient.send(command);
  
  return approvalId;
}

function getTimeoutForLevel(approvalLevel: string): number {
  switch (approvalLevel) {
    case 'STANDARD':
      return 60; // 1 hour
    case 'ELEVATED':
      return 30; // 30 minutes
    case 'EXECUTIVE':
      return 120; // 2 hours
    default:
      return 60;
  }
}