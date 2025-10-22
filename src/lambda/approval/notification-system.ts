import { Handler, Context } from 'aws-lambda';
import { 
  SNSClient, 
  PublishCommand,
  CreateTopicCommand,
  SubscribeCommand,
  SetTopicAttributesCommand,
  ListSubscriptionsByTopicCommand
} from '@aws-sdk/client-sns';
import { 
  SESClient,
  SendEmailCommand,
  SendTemplatedEmailCommand
} from '@aws-sdk/client-ses';
import { 
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand
} from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import { CloudOpsError } from '../../types';

// Notification event interface
interface NotificationEvent {
  operation: 'SEND_APPROVAL_REQUEST' | 'SEND_ESCALATION' | 'SEND_DECISION' | 'SEND_TIMEOUT_WARNING';
  approvalId: string;
  approvalLevel: 'STANDARD' | 'ELEVATED' | 'EXECUTIVE';
  recipients?: string[];
  templateData?: Record<string, any>;
  urgency?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  escalationReason?: string;
}

interface NotificationResult {
  success: boolean;
  messageId?: string;
  recipients: string[];
  deliveryMethod: 'SNS' | 'EMAIL' | 'SLACK';
  error?: string;
}

interface NotificationTemplate {
  subject: string;
  htmlBody: string;
  textBody: string;
  slackBlocks?: any[];
}

interface ApprovalNotificationData {
  approvalId: string;
  workflowId: string;
  action: any;
  resourceId: string;
  riskLevel: string;
  estimatedImpact: string;
  requester: string;
  urgency: string;
  approvalLevel: string;
  timeoutAt: string;
  approvalUrl: string;
  denyUrl: string;
}

// AWS clients
const snsClient = new SNSClient({ region: process.env.AWS_REGION });
const sesClient = new SESClient({ region: process.env.AWS_REGION });
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });

// Environment variables
const APPROVAL_TABLE = process.env.APPROVAL_TABLE || 'cloudops-approvals';
const NOTIFICATION_CONFIG_TABLE = process.env.NOTIFICATION_CONFIG_TABLE || 'cloudops-notification-config';
const APPROVAL_BASE_URL = process.env.APPROVAL_BASE_URL || 'https://cloudops-approval.example.com';
const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@cloudops.example.com';

export const handler: Handler<NotificationEvent, NotificationResult> = async (event, context: Context) => {
  console.log('Notification system invoked:', JSON.stringify(event, null, 2));
  
  try {
    switch (event.operation) {
      case 'SEND_APPROVAL_REQUEST':
        return await sendApprovalRequest(event);
      case 'SEND_ESCALATION':
        return await sendEscalationNotification(event);
      case 'SEND_DECISION':
        return await sendDecisionNotification(event);
      case 'SEND_TIMEOUT_WARNING':
        return await sendTimeoutWarning(event);
      default:
        throw new CloudOpsError(`Unsupported notification operation: ${event.operation}`, 'UNSUPPORTED_OPERATION');
    }
  } catch (error) {
    console.error('Notification system error:', error);
    return {
      success: false,
      recipients: [],
      deliveryMethod: 'SNS',
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
};

async function sendApprovalRequest(event: NotificationEvent): Promise<NotificationResult> {
  const { approvalId, approvalLevel, recipients, urgency } = event;
  
  // Get approval record
  const approvalRecord = await getApprovalRecord(approvalId);
  if (!approvalRecord) {
    throw new CloudOpsError(`Approval record ${approvalId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  // Get notification configuration for approval level
  const notificationConfig = await getNotificationConfig(approvalLevel);
  const targetRecipients = recipients || notificationConfig.recipients;
  
  // Prepare notification data
  const notificationData: ApprovalNotificationData = {
    approvalId,
    workflowId: approvalRecord.workflowId,
    action: approvalRecord.action,
    resourceId: approvalRecord.resourceId,
    riskLevel: approvalRecord.riskLevel,
    estimatedImpact: approvalRecord.estimatedImpact,
    requester: approvalRecord.requester,
    urgency: urgency || 'MEDIUM',
    approvalLevel,
    timeoutAt: approvalRecord.timeoutAt,
    approvalUrl: `${APPROVAL_BASE_URL}/approve/${approvalId}`,
    denyUrl: `${APPROVAL_BASE_URL}/deny/${approvalId}`
  };
  
  // Generate notification template
  const template = generateApprovalRequestTemplate(notificationData);
  
  // Send notifications based on configuration
  const results = await Promise.allSettled([
    sendEmailNotification(targetRecipients, template, notificationData),
    sendSlackNotification(notificationConfig.slackWebhook, template, notificationData),
    sendSNSNotification(notificationConfig.snsTopicArn, template, notificationData)
  ]);
  
  const successfulDeliveries = results.filter(result => result.status === 'fulfilled').length;
  
  return {
    success: successfulDeliveries > 0,
    recipients: targetRecipients,
    deliveryMethod: 'EMAIL', // Primary method
    messageId: `approval-request-${approvalId}`
  };
}

async function sendEscalationNotification(event: NotificationEvent): Promise<NotificationResult> {
  const { approvalId, approvalLevel, escalationReason } = event;
  
  // Get approval record
  const approvalRecord = await getApprovalRecord(approvalId);
  if (!approvalRecord) {
    throw new CloudOpsError(`Approval record ${approvalId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  // Get notification configuration for escalated level
  const notificationConfig = await getNotificationConfig(approvalLevel);
  
  // Prepare escalation notification data
  const notificationData = {
    ...approvalRecord,
    escalationReason: escalationReason || 'Approval timeout',
    escalatedAt: new Date().toISOString(),
    approvalUrl: `${APPROVAL_BASE_URL}/approve/${approvalId}`,
    denyUrl: `${APPROVAL_BASE_URL}/deny/${approvalId}`
  };
  
  // Generate escalation template
  const template = generateEscalationTemplate(notificationData);
  
  // Send escalation notifications
  const results = await Promise.allSettled([
    sendEmailNotification(notificationConfig.recipients, template, notificationData),
    sendSlackNotification(notificationConfig.slackWebhook, template, notificationData),
    sendSNSNotification(notificationConfig.snsTopicArn, template, notificationData)
  ]);
  
  const successfulDeliveries = results.filter(result => result.status === 'fulfilled').length;
  
  return {
    success: successfulDeliveries > 0,
    recipients: notificationConfig.recipients,
    deliveryMethod: 'EMAIL',
    messageId: `escalation-${approvalId}`
  };
}

async function sendDecisionNotification(event: NotificationEvent): Promise<NotificationResult> {
  const { approvalId, templateData } = event;
  
  // Get approval record
  const approvalRecord = await getApprovalRecord(approvalId);
  if (!approvalRecord) {
    throw new CloudOpsError(`Approval record ${approvalId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  // Get notification configuration
  const notificationConfig = await getNotificationConfig(approvalRecord.approvalLevel);
  
  // Prepare decision notification data
  const notificationData = {
    ...approvalRecord,
    ...templateData,
    decidedAt: new Date().toISOString()
  };
  
  // Generate decision template
  const template = generateDecisionTemplate(notificationData);
  
  // Send decision notifications
  const results = await Promise.allSettled([
    sendEmailNotification(notificationConfig.recipients, template, notificationData),
    sendSlackNotification(notificationConfig.slackWebhook, template, notificationData),
    sendSNSNotification(notificationConfig.snsTopicArn, template, notificationData)
  ]);
  
  const successfulDeliveries = results.filter(result => result.status === 'fulfilled').length;
  
  return {
    success: successfulDeliveries > 0,
    recipients: notificationConfig.recipients,
    deliveryMethod: 'EMAIL',
    messageId: `decision-${approvalId}`
  };
}

async function sendTimeoutWarning(event: NotificationEvent): Promise<NotificationResult> {
  const { approvalId, approvalLevel } = event;
  
  // Get approval record
  const approvalRecord = await getApprovalRecord(approvalId);
  if (!approvalRecord) {
    throw new CloudOpsError(`Approval record ${approvalId} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  // Get notification configuration
  const notificationConfig = await getNotificationConfig(approvalLevel);
  
  // Calculate time remaining
  const timeoutAt = new Date(approvalRecord.timeoutAt);
  const now = new Date();
  const minutesRemaining = Math.floor((timeoutAt.getTime() - now.getTime()) / (1000 * 60));
  
  // Prepare timeout warning data
  const notificationData = {
    ...approvalRecord,
    minutesRemaining,
    timeoutAt: approvalRecord.timeoutAt,
    approvalUrl: `${APPROVAL_BASE_URL}/approve/${approvalId}`,
    denyUrl: `${APPROVAL_BASE_URL}/deny/${approvalId}`
  };
  
  // Generate timeout warning template
  const template = generateTimeoutWarningTemplate(notificationData);
  
  // Send timeout warning notifications
  const results = await Promise.allSettled([
    sendEmailNotification(notificationConfig.recipients, template, notificationData),
    sendSlackNotification(notificationConfig.slackWebhook, template, notificationData)
  ]);
  
  const successfulDeliveries = results.filter(result => result.status === 'fulfilled').length;
  
  return {
    success: successfulDeliveries > 0,
    recipients: notificationConfig.recipients,
    deliveryMethod: 'EMAIL',
    messageId: `timeout-warning-${approvalId}`
  };
}

// Helper functions
async function getApprovalRecord(approvalId: string): Promise<any> {
  const command = new GetItemCommand({
    TableName: APPROVAL_TABLE,
    Key: marshall({ approvalId })
  });
  
  try {
    const response = await dynamoClient.send(command);
    return response.Item ? unmarshall(response.Item) : null;
  } catch (error) {
    console.error('Error getting approval record:', error);
    return null;
  }
}

async function getNotificationConfig(approvalLevel: string): Promise<any> {
  const command = new GetItemCommand({
    TableName: NOTIFICATION_CONFIG_TABLE,
    Key: marshall({ approvalLevel })
  });
  
  try {
    const response = await dynamoClient.send(command);
    if (response.Item) {
      return unmarshall(response.Item);
    }
  } catch (error) {
    console.error('Error getting notification config:', error);
  }
  
  // Return default configuration
  return {
    recipients: ['admin@example.com'],
    snsTopicArn: process.env[`${approvalLevel}_APPROVAL_TOPIC_ARN`],
    slackWebhook: process.env.SLACK_WEBHOOK_URL
  };
}

async function sendEmailNotification(recipients: string[], template: NotificationTemplate, data: any): Promise<void> {
  for (const recipient of recipients) {
    const command = new SendEmailCommand({
      Source: FROM_EMAIL,
      Destination: {
        ToAddresses: [recipient]
      },
      Message: {
        Subject: {
          Data: template.subject,
          Charset: 'UTF-8'
        },
        Body: {
          Html: {
            Data: template.htmlBody,
            Charset: 'UTF-8'
          },
          Text: {
            Data: template.textBody,
            Charset: 'UTF-8'
          }
        }
      }
    });
    
    await sesClient.send(command);
  }
}

async function sendSlackNotification(webhookUrl: string | undefined, template: NotificationTemplate, data: any): Promise<void> {
  if (!webhookUrl || !template.slackBlocks) return;
  
  const payload = {
    text: template.subject,
    blocks: template.slackBlocks
  };
  
  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  
  if (!response.ok) {
    throw new Error(`Slack notification failed: ${response.statusText}`);
  }
}

async function sendSNSNotification(topicArn: string | undefined, template: NotificationTemplate, data: any): Promise<void> {
  if (!topicArn) return;
  
  const command = new PublishCommand({
    TopicArn: topicArn,
    Subject: template.subject,
    Message: template.textBody
  });
  
  await snsClient.send(command);
}

// Template generators
function generateApprovalRequestTemplate(data: ApprovalNotificationData): NotificationTemplate {
  const urgencyEmoji = {
    'CRITICAL': '🚨',
    'HIGH': '⚠️',
    'MEDIUM': '📋',
    'LOW': 'ℹ️'
  }[data.urgency] || '📋';
  
  const subject = `${urgencyEmoji} CloudOps Approval Required - ${data.action.operation} on ${data.resourceId}`;
  
  const htmlBody = `
    <html>
      <body>
        <h2>${subject}</h2>
        <p><strong>Approval ID:</strong> ${data.approvalId}</p>
        <p><strong>Action:</strong> ${data.action.operation} (${data.action.type})</p>
        <p><strong>Resource:</strong> ${data.resourceId}</p>
        <p><strong>Risk Level:</strong> ${data.riskLevel}</p>
        <p><strong>Estimated Impact:</strong> ${data.estimatedImpact}</p>
        <p><strong>Requested by:</strong> ${data.requester}</p>
        <p><strong>Urgency:</strong> ${data.urgency}</p>
        <p><strong>Approval Level:</strong> ${data.approvalLevel}</p>
        <p><strong>Timeout:</strong> ${new Date(data.timeoutAt).toLocaleString()}</p>
        
        <div style="margin: 20px 0;">
          <a href="${data.approvalUrl}" style="background-color: #28a745; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; margin-right: 10px;">✅ APPROVE</a>
          <a href="${data.denyUrl}" style="background-color: #dc3545; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">❌ DENY</a>
        </div>
        
        <h3>Action Details:</h3>
        <pre>${JSON.stringify(data.action.parameters, null, 2)}</pre>
      </body>
    </html>
  `;
  
  const textBody = `
CloudOps Approval Required

Approval ID: ${data.approvalId}
Action: ${data.action.operation} (${data.action.type})
Resource: ${data.resourceId}
Risk Level: ${data.riskLevel}
Estimated Impact: ${data.estimatedImpact}
Requested by: ${data.requester}
Urgency: ${data.urgency}
Approval Level: ${data.approvalLevel}
Timeout: ${new Date(data.timeoutAt).toLocaleString()}

Approve: ${data.approvalUrl}
Deny: ${data.denyUrl}

Action Details:
${JSON.stringify(data.action.parameters, null, 2)}
  `;
  
  const slackBlocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `${urgencyEmoji} CloudOps Approval Required`
      }
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*Action:* ${data.action.operation}`
        },
        {
          type: 'mrkdwn',
          text: `*Resource:* ${data.resourceId}`
        },
        {
          type: 'mrkdwn',
          text: `*Risk Level:* ${data.riskLevel}`
        },
        {
          type: 'mrkdwn',
          text: `*Urgency:* ${data.urgency}`
        }
      ]
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Estimated Impact:* ${data.estimatedImpact}\n*Requested by:* ${data.requester}\n*Timeout:* ${new Date(data.timeoutAt).toLocaleString()}`
      }
    },
    {
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: '✅ Approve'
          },
          style: 'primary',
          url: data.approvalUrl
        },
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: '❌ Deny'
          },
          style: 'danger',
          url: data.denyUrl
        }
      ]
    }
  ];
  
  return {
    subject,
    htmlBody,
    textBody,
    slackBlocks
  };
}

function generateEscalationTemplate(data: any): NotificationTemplate {
  const subject = `🔺 CloudOps Approval Escalated - ${data.action.operation} on ${data.resourceId}`;
  
  const htmlBody = `
    <html>
      <body>
        <h2>${subject}</h2>
        <p><strong>Approval ID:</strong> ${data.approvalId}</p>
        <p><strong>Escalation Reason:</strong> ${data.escalationReason}</p>
        <p><strong>Original Request:</strong> ${new Date(data.createdAt).toLocaleString()}</p>
        <p><strong>Escalated At:</strong> ${new Date(data.escalatedAt).toLocaleString()}</p>
        
        <div style="margin: 20px 0;">
          <a href="${data.approvalUrl}" style="background-color: #28a745; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; margin-right: 10px;">✅ APPROVE</a>
          <a href="${data.denyUrl}" style="background-color: #dc3545; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">❌ DENY</a>
        </div>
      </body>
    </html>
  `;
  
  const textBody = `
CloudOps Approval Escalated

Approval ID: ${data.approvalId}
Escalation Reason: ${data.escalationReason}
Original Request: ${new Date(data.createdAt).toLocaleString()}
Escalated At: ${new Date(data.escalatedAt).toLocaleString()}

Approve: ${data.approvalUrl}
Deny: ${data.denyUrl}
  `;
  
  return {
    subject,
    htmlBody,
    textBody
  };
}

function generateDecisionTemplate(data: any): NotificationTemplate {
  const decision = data.status === 'APPROVED' ? 'Approved' : 'Denied';
  const emoji = data.status === 'APPROVED' ? '✅' : '❌';
  
  const subject = `${emoji} CloudOps Approval ${decision} - ${data.action.operation}`;
  
  const htmlBody = `
    <html>
      <body>
        <h2>${subject}</h2>
        <p><strong>Approval ID:</strong> ${data.approvalId}</p>
        <p><strong>Decision:</strong> ${decision}</p>
        <p><strong>Decided by:</strong> ${data.approver}</p>
        <p><strong>Decided at:</strong> ${new Date(data.decidedAt).toLocaleString()}</p>
        ${data.comments ? `<p><strong>Comments:</strong> ${data.comments}</p>` : ''}
        ${data.reason ? `<p><strong>Reason:</strong> ${data.reason}</p>` : ''}
      </body>
    </html>
  `;
  
  const textBody = `
CloudOps Approval ${decision}

Approval ID: ${data.approvalId}
Decision: ${decision}
Decided by: ${data.approver}
Decided at: ${new Date(data.decidedAt).toLocaleString()}
${data.comments ? `Comments: ${data.comments}` : ''}
${data.reason ? `Reason: ${data.reason}` : ''}
  `;
  
  return {
    subject,
    htmlBody,
    textBody
  };
}

function generateTimeoutWarningTemplate(data: any): NotificationTemplate {
  const subject = `⏰ CloudOps Approval Timeout Warning - ${data.minutesRemaining} minutes remaining`;
  
  const htmlBody = `
    <html>
      <body>
        <h2>${subject}</h2>
        <p><strong>Approval ID:</strong> ${data.approvalId}</p>
        <p><strong>Time Remaining:</strong> ${data.minutesRemaining} minutes</p>
        <p><strong>Timeout At:</strong> ${new Date(data.timeoutAt).toLocaleString()}</p>
        
        <div style="margin: 20px 0;">
          <a href="${data.approvalUrl}" style="background-color: #28a745; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; margin-right: 10px;">✅ APPROVE</a>
          <a href="${data.denyUrl}" style="background-color: #dc3545; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">❌ DENY</a>
        </div>
      </body>
    </html>
  `;
  
  const textBody = `
CloudOps Approval Timeout Warning

Approval ID: ${data.approvalId}
Time Remaining: ${data.minutesRemaining} minutes
Timeout At: ${new Date(data.timeoutAt).toLocaleString()}

Approve: ${data.approvalUrl}
Deny: ${data.denyUrl}
  `;
  
  return {
    subject,
    htmlBody,
    textBody
  };
}