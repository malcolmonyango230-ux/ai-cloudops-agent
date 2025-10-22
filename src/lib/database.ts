import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { 
  DynamoDBDocumentClient, 
  PutCommand, 
  GetCommand, 
  QueryCommand, 
  UpdateCommand, 
  DeleteCommand,
  ScanCommand,
  BatchWriteCommand,
  BatchGetCommand
} from '@aws-sdk/lib-dynamodb';
import { 
  ResourceMetrics, 
  Decision, 
  AgentConfiguration, 
  ConfigurationItem,
  ActionOutcome 
} from '../types';

export class DatabaseService {
  private docClient: DynamoDBDocumentClient;
  private metricsTableName: string;
  private decisionsTableName: string;
  private configurationsTableName: string;
  private resourceConfigTableName: string;
  private auditLogTableName: string;

  constructor() {
    const client = new DynamoDBClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.docClient = DynamoDBDocumentClient.from(client);
    
    this.metricsTableName = process.env.METRICS_TABLE_NAME!;
    this.decisionsTableName = process.env.DECISIONS_TABLE_NAME!;
    this.configurationsTableName = process.env.CONFIGURATIONS_TABLE_NAME!;
    this.resourceConfigTableName = process.env.RESOURCE_CONFIG_TABLE_NAME!;
    this.auditLogTableName = process.env.AUDIT_LOG_TABLE_NAME!;
  }

  // Metrics Table Operations
  async putMetrics(metrics: ResourceMetrics): Promise<void> {
    const ttl = Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60); // 30 days TTL
    
    const item = {
      resourceId: metrics.resourceId,
      timestamp: metrics.timestamp.toISOString(),
      resourceType: metrics.resourceType,
      region: metrics.region,
      accountId: metrics.accountId,
      metrics: metrics.metrics,
      tags: metrics.tags,
      costData: metrics.costData,
      ttl,
    };

    await this.docClient.send(new PutCommand({
      TableName: this.metricsTableName,
      Item: item,
    }));
  }

  async getMetrics(resourceId: string, timestamp: string): Promise<ResourceMetrics | null> {
    const result = await this.docClient.send(new GetCommand({
      TableName: this.metricsTableName,
      Key: { resourceId, timestamp },
    }));

    if (!result.Item) return null;

    return {
      resourceId: result.Item.resourceId,
      timestamp: new Date(result.Item.timestamp),
      resourceType: result.Item.resourceType,
      region: result.Item.region,
      accountId: result.Item.accountId,
      metrics: result.Item.metrics,
      tags: result.Item.tags,
      costData: result.Item.costData,
    };
  }

  async queryMetricsByResource(
    resourceId: string, 
    startTime?: Date, 
    endTime?: Date,
    limit?: number
  ): Promise<ResourceMetrics[]> {
    let keyConditionExpression = 'resourceId = :resourceId';
    const expressionAttributeValues: any = {
      ':resourceId': resourceId,
    };

    if (startTime && endTime) {
      keyConditionExpression += ' AND #timestamp BETWEEN :startTime AND :endTime';
      expressionAttributeValues[':startTime'] = startTime.toISOString();
      expressionAttributeValues[':endTime'] = endTime.toISOString();
    } else if (startTime) {
      keyConditionExpression += ' AND #timestamp >= :startTime';
      expressionAttributeValues[':startTime'] = startTime.toISOString();
    }

    const result = await this.docClient.send(new QueryCommand({
      TableName: this.metricsTableName,
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeNames: {
        '#timestamp': 'timestamp',
      },
      ExpressionAttributeValues: expressionAttributeValues,
      ScanIndexForward: false, // Most recent first
      Limit: limit,
    }));

    return (result.Items || []).map(item => ({
      resourceId: item.resourceId,
      timestamp: new Date(item.timestamp),
      resourceType: item.resourceType,
      region: item.region,
      accountId: item.accountId,
      metrics: item.metrics,
      tags: item.tags,
      costData: item.costData,
    }));
  }

  async queryMetricsByResourceType(
    resourceType: string,
    startTime?: Date,
    endTime?: Date,
    limit?: number
  ): Promise<ResourceMetrics[]> {
    let keyConditionExpression = 'resourceType = :resourceType';
    const expressionAttributeValues: any = {
      ':resourceType': resourceType,
    };

    if (startTime && endTime) {
      keyConditionExpression += ' AND #timestamp BETWEEN :startTime AND :endTime';
      expressionAttributeValues[':startTime'] = startTime.toISOString();
      expressionAttributeValues[':endTime'] = endTime.toISOString();
    }

    const result = await this.docClient.send(new QueryCommand({
      TableName: this.metricsTableName,
      IndexName: 'ResourceTypeTimestampIndex',
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeNames: {
        '#timestamp': 'timestamp',
      },
      ExpressionAttributeValues: expressionAttributeValues,
      ScanIndexForward: false,
      Limit: limit,
    }));

    return (result.Items || []).map(item => ({
      resourceId: item.resourceId,
      timestamp: new Date(item.timestamp),
      resourceType: item.resourceType,
      region: item.region,
      accountId: item.accountId,
      metrics: item.metrics,
      tags: item.tags,
      costData: item.costData,
    }));
  }

  // Decisions Table Operations
  async putDecision(decision: Decision): Promise<void> {
    const item = {
      decisionId: decision.decisionId,
      resourceId: decision.resourceId,
      recommendationType: decision.recommendationType,
      confidenceScore: decision.confidenceScore,
      riskLevel: decision.riskLevel,
      estimatedSavings: decision.estimatedSavings,
      estimatedImpact: decision.estimatedImpact,
      requiresApproval: decision.requiresApproval ? 'true' : 'false', // String for GSI
      createdAt: decision.createdAt.toISOString(),
      approvedBy: decision.approvedBy,
      executedAt: decision.executedAt?.toISOString(),
      outcome: decision.outcome,
      status: decision.executedAt ? 'EXECUTED' : decision.approvedBy ? 'APPROVED' : 'PENDING',
    };

    await this.docClient.send(new PutCommand({
      TableName: this.decisionsTableName,
      Item: item,
    }));
  }

  async getDecision(decisionId: string): Promise<Decision | null> {
    const result = await this.docClient.send(new GetCommand({
      TableName: this.decisionsTableName,
      Key: { decisionId },
    }));

    if (!result.Item) return null;

    return {
      decisionId: result.Item.decisionId,
      resourceId: result.Item.resourceId,
      recommendationType: result.Item.recommendationType,
      confidenceScore: result.Item.confidenceScore,
      riskLevel: result.Item.riskLevel,
      estimatedSavings: result.Item.estimatedSavings,
      estimatedImpact: result.Item.estimatedImpact,
      requiresApproval: result.Item.requiresApproval === 'true',
      createdAt: new Date(result.Item.createdAt),
      approvedBy: result.Item.approvedBy,
      executedAt: result.Item.executedAt ? new Date(result.Item.executedAt) : undefined,
      outcome: result.Item.outcome,
    };
  }

  async queryDecisionsByResource(resourceId: string, limit?: number): Promise<Decision[]> {
    const result = await this.docClient.send(new QueryCommand({
      TableName: this.decisionsTableName,
      IndexName: 'ResourceDecisionsIndex',
      KeyConditionExpression: 'resourceId = :resourceId',
      ExpressionAttributeValues: {
        ':resourceId': resourceId,
      },
      ScanIndexForward: false,
      Limit: limit,
    }));

    return (result.Items || []).map(item => ({
      decisionId: item.decisionId,
      resourceId: item.resourceId,
      recommendationType: item.recommendationType,
      confidenceScore: item.confidenceScore,
      riskLevel: item.riskLevel,
      estimatedSavings: item.estimatedSavings,
      estimatedImpact: item.estimatedImpact,
      requiresApproval: item.requiresApproval === 'true',
      createdAt: new Date(item.createdAt),
      approvedBy: item.approvedBy,
      executedAt: item.executedAt ? new Date(item.executedAt) : undefined,
      outcome: item.outcome,
    }));
  }

  async queryPendingApprovals(limit?: number): Promise<Decision[]> {
    const result = await this.docClient.send(new QueryCommand({
      TableName: this.decisionsTableName,
      IndexName: 'ApprovalRequiredIndex',
      KeyConditionExpression: 'requiresApproval = :requiresApproval',
      FilterExpression: 'attribute_not_exists(approvedBy)',
      ExpressionAttributeValues: {
        ':requiresApproval': 'true',
      },
      ScanIndexForward: false,
      Limit: limit,
    }));

    return (result.Items || []).map(item => ({
      decisionId: item.decisionId,
      resourceId: item.resourceId,
      recommendationType: item.recommendationType,
      confidenceScore: item.confidenceScore,
      riskLevel: item.riskLevel,
      estimatedSavings: item.estimatedSavings,
      estimatedImpact: item.estimatedImpact,
      requiresApproval: item.requiresApproval === 'true',
      createdAt: new Date(item.createdAt),
      approvedBy: item.approvedBy,
      executedAt: item.executedAt ? new Date(item.executedAt) : undefined,
      outcome: item.outcome,
    }));
  }

  async updateDecisionApproval(decisionId: string, approvedBy: string): Promise<void> {
    await this.docClient.send(new UpdateCommand({
      TableName: this.decisionsTableName,
      Key: { decisionId },
      UpdateExpression: 'SET approvedBy = :approvedBy, #status = :status',
      ExpressionAttributeNames: {
        '#status': 'status',
      },
      ExpressionAttributeValues: {
        ':approvedBy': approvedBy,
        ':status': 'APPROVED',
      },
    }));
  }

  async updateDecisionExecution(decisionId: string, outcome: ActionOutcome): Promise<void> {
    await this.docClient.send(new UpdateCommand({
      TableName: this.decisionsTableName,
      Key: { decisionId },
      UpdateExpression: 'SET executedAt = :executedAt, outcome = :outcome, #status = :status',
      ExpressionAttributeNames: {
        '#status': 'status',
      },
      ExpressionAttributeValues: {
        ':executedAt': new Date().toISOString(),
        ':outcome': outcome,
        ':status': 'EXECUTED',
      },
    }));
  }

  // Configuration Table Operations
  async putConfiguration(config: AgentConfiguration): Promise<void> {
    const item = {
      accountId: config.accountId,
      configType: 'AGENT_CONFIG',
      environment: config.environment,
      automationLevel: config.automationLevel,
      costThreshold: config.costThreshold,
      performanceThreshold: config.performanceThreshold,
      securityPolicies: config.securityPolicies,
      notificationSettings: config.notificationSettings,
      approvalWorkflows: config.approvalWorkflows,
      lastModified: new Date().toISOString(),
      version: '1.0',
    };

    await this.docClient.send(new PutCommand({
      TableName: this.configurationsTableName,
      Item: item,
    }));
  }

  async getConfiguration(accountId: string): Promise<AgentConfiguration | null> {
    const result = await this.docClient.send(new GetCommand({
      TableName: this.configurationsTableName,
      Key: { 
        accountId, 
        configType: 'AGENT_CONFIG' 
      },
    }));

    if (!result.Item) return null;

    return {
      accountId: result.Item.accountId,
      environment: result.Item.environment,
      automationLevel: result.Item.automationLevel,
      costThreshold: result.Item.costThreshold,
      performanceThreshold: result.Item.performanceThreshold,
      securityPolicies: result.Item.securityPolicies,
      notificationSettings: result.Item.notificationSettings,
      approvalWorkflows: result.Item.approvalWorkflows,
    };
  }

  // Resource Configuration Table Operations
  async putResourceConfig(config: ConfigurationItem): Promise<void> {
    const ttl = Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60); // 90 days TTL
    
    const item = {
      resourceId: config.resourceId,
      configurationStateId: config.configurationStateId,
      resourceType: config.resourceType,
      configuration: config.configuration,
      configurationItemStatus: config.configurationItemStatus,
      resourceCreationTime: config.resourceCreationTime?.toISOString(),
      tags: config.tags,
      lastModified: new Date().toISOString(),
      accountId: config.configuration.accountId || 'unknown',
      region: config.configuration.awsRegion || 'unknown',
      complianceStatus: 'COMPLIANT', // Default, will be updated by compliance checks
      ttl,
    };

    await this.docClient.send(new PutCommand({
      TableName: this.resourceConfigTableName,
      Item: item,
    }));
  }

  async getResourceConfig(resourceId: string, configurationStateId: string): Promise<ConfigurationItem | null> {
    const result = await this.docClient.send(new GetCommand({
      TableName: this.resourceConfigTableName,
      Key: { resourceId, configurationStateId },
    }));

    if (!result.Item) return null;

    return {
      resourceId: result.Item.resourceId,
      resourceType: result.Item.resourceType,
      configuration: result.Item.configuration,
      configurationItemStatus: result.Item.configurationItemStatus,
      configurationStateId: result.Item.configurationStateId,
      resourceCreationTime: result.Item.resourceCreationTime ? new Date(result.Item.resourceCreationTime) : undefined,
      tags: result.Item.tags,
    };
  }

  // Audit Log Operations
  async putAuditLog(logEntry: {
    logId: string;
    actionType: string;
    resourceId: string;
    userId: string;
    details: any;
    success: boolean;
  }): Promise<void> {
    const ttl = Math.floor(Date.now() / 1000) + (365 * 24 * 60 * 60); // 1 year TTL
    
    const item = {
      logId: logEntry.logId,
      timestamp: new Date().toISOString(),
      actionType: logEntry.actionType,
      resourceId: logEntry.resourceId,
      userId: logEntry.userId,
      details: logEntry.details,
      success: logEntry.success,
      ttl,
    };

    await this.docClient.send(new PutCommand({
      TableName: this.auditLogTableName,
      Item: item,
    }));
  }

  async queryAuditLogsByResource(resourceId: string, limit?: number): Promise<any[]> {
    const result = await this.docClient.send(new QueryCommand({
      TableName: this.auditLogTableName,
      IndexName: 'ResourceTimestampIndex',
      KeyConditionExpression: 'resourceId = :resourceId',
      ExpressionAttributeValues: {
        ':resourceId': resourceId,
      },
      ScanIndexForward: false,
      Limit: limit,
    }));

    return result.Items || [];
  }

  async queryAuditLogsByAction(actionType: string, limit?: number): Promise<any[]> {
    const result = await this.docClient.send(new QueryCommand({
      TableName: this.auditLogTableName,
      IndexName: 'ActionTypeTimestampIndex',
      KeyConditionExpression: 'actionType = :actionType',
      ExpressionAttributeValues: {
        ':actionType': actionType,
      },
      ScanIndexForward: false,
      Limit: limit,
    }));

    return result.Items || [];
  }

  // Batch Operations
  async batchPutMetrics(metricsList: ResourceMetrics[]): Promise<void> {
    const ttl = Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60); // 30 days TTL
    
    const requests = metricsList.map(metrics => ({
      PutRequest: {
        Item: {
          resourceId: metrics.resourceId,
          timestamp: metrics.timestamp.toISOString(),
          resourceType: metrics.resourceType,
          region: metrics.region,
          accountId: metrics.accountId,
          metrics: metrics.metrics,
          tags: metrics.tags,
          costData: metrics.costData,
          ttl,
        },
      },
    }));

    // DynamoDB batch write has a limit of 25 items
    const chunks = this.chunkArray(requests, 25);
    
    for (const chunk of chunks) {
      await this.docClient.send(new BatchWriteCommand({
        RequestItems: {
          [this.metricsTableName]: chunk,
        },
      }));
    }
  }

  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }
}