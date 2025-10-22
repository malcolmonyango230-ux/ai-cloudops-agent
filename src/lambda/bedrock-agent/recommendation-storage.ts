import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { 
  DynamoDBDocumentClient, 
  PutCommand, 
  GetCommand, 
  QueryCommand, 
  UpdateCommand,
  BatchWriteCommand,
  ScanCommand
} from '@aws-sdk/lib-dynamodb';
import { Decision, QueryOptions, BatchOperationResult, CloudOpsError } from '../../types';

export interface DecisionFilter {
  resourceId?: string;
  status?: 'PENDING' | 'APPROVED' | 'EXECUTED' | 'REJECTED';
  riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  recommendationType?: string;
  requiresApproval?: boolean;
  createdAfter?: Date;
  createdBefore?: Date;
  minConfidenceScore?: number;
  maxConfidenceScore?: number;
}

export interface DecisionHistory {
  decisionId: string;
  changes: DecisionChange[];
  totalChanges: number;
}

export interface DecisionChange {
  timestamp: Date;
  field: string;
  oldValue: any;
  newValue: any;
  changedBy: string;
  reason?: string;
}

export interface DecisionMetrics {
  totalDecisions: number;
  statusDistribution: Record<string, number>;
  riskLevelDistribution: Record<string, number>;
  recommendationTypeDistribution: Record<string, number>;
  averageConfidenceScore: number;
  totalPotentialSavings: number;
  approvalRate: number;
  executionRate: number;
}

export interface RecommendationTrackingResult {
  decisions: Decision[];
  nextToken?: string;
  totalCount?: number;
  metrics?: DecisionMetrics;
}

/**
 * Recommendation Storage and Tracking Service
 * Handles DynamoDB operations for storing decisions and recommendations
 * Provides recommendation status tracking and history
 * Creates recommendation retrieval and filtering APIs
 */
export class RecommendationStorageService {
  private dynamoClient: DynamoDBDocumentClient;
  private decisionsTableName: string;
  private auditTableName: string;

  constructor() {
    const client = new DynamoDBClient({
      region: process.env.AWS_REGION || 'us-east-1'
    });
    this.dynamoClient = DynamoDBDocumentClient.from(client);
    
    const environment = process.env.ENVIRONMENT || 'dev';
    this.decisionsTableName = `cloudops-decisions-${environment}`;
    this.auditTableName = `cloudops-audit-logs-${environment}`;
  }

  /**
   * Store a new decision in DynamoDB
   */
  async storeDecision(decision: Decision): Promise<void> {
    console.log(`Storing decision ${decision.decisionId} for resource ${decision.resourceId}`);

    try {
      // Add TTL (180 days from creation)
      const ttl = Math.floor((decision.createdAt.getTime() + (180 * 24 * 60 * 60 * 1000)) / 1000);
      
      const item = {
        ...decision,
        createdAt: decision.createdAt.toISOString(),
        executedAt: decision.executedAt?.toISOString(),
        requiresApproval: decision.requiresApproval.toString(), // Convert to string for GSI
        ttl
      };

      const command = new PutCommand({
        TableName: this.decisionsTableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(decisionId)' // Prevent overwrites
      });

      await this.dynamoClient.send(command);

      // Log the storage action
      await this.logDecisionAction(decision.decisionId, 'DECISION_CREATED', 'system', {
        resourceId: decision.resourceId,
        recommendationType: decision.recommendationType,
        riskLevel: decision.riskLevel
      });

      console.log(`Successfully stored decision ${decision.decisionId}`);

    } catch (error) {
      console.error(`Error storing decision ${decision.decisionId}:`, error);
      throw new CloudOpsError(
        'Failed to store decision',
        'STORAGE_ERROR',
        decision.resourceId,
        { decisionId: decision.decisionId }
      );
    }
  }

  /**
   * Store multiple decisions in batch
   */
  async storeDecisionsBatch(decisions: Decision[]): Promise<BatchOperationResult> {
    console.log(`Storing batch of ${decisions.length} decisions`);

    const result: BatchOperationResult = {
      processedCount: 0,
      failedCount: 0,
      errors: [],
      unprocessedItems: []
    };

    try {
      // Process in batches of 25 (DynamoDB limit)
      const batchSize = 25;
      const batches = [];
      
      for (let i = 0; i < decisions.length; i += batchSize) {
        batches.push(decisions.slice(i, i + batchSize));
      }

      for (const batch of batches) {
        const writeRequests = batch.map(decision => {
          const ttl = Math.floor((decision.createdAt.getTime() + (180 * 24 * 60 * 60 * 1000)) / 1000);
          
          return {
            PutRequest: {
              Item: {
                ...decision,
                createdAt: decision.createdAt.toISOString(),
                executedAt: decision.executedAt?.toISOString(),
                requiresApproval: decision.requiresApproval.toString(),
                ttl
              }
            }
          };
        });

        const command = new BatchWriteCommand({
          RequestItems: {
            [this.decisionsTableName]: writeRequests
          }
        });

        const response = await this.dynamoClient.send(command);
        
        result.processedCount += batch.length - (response.UnprocessedItems?.[this.decisionsTableName]?.length || 0);
        
        if (response.UnprocessedItems?.[this.decisionsTableName]) {
          result.unprocessedItems?.push(...response.UnprocessedItems[this.decisionsTableName]);
        }
      }

      result.failedCount = decisions.length - result.processedCount;
      console.log(`Batch storage completed: ${result.processedCount} processed, ${result.failedCount} failed`);

      return result;

    } catch (error) {
      console.error('Error in batch decision storage:', error);
      result.errors.push(error instanceof Error ? error.message : 'Unknown error');
      result.failedCount = decisions.length;
      return result;
    }
  }

  /**
   * Retrieve a decision by ID
   */
  async getDecision(decisionId: string): Promise<Decision | null> {
    try {
      const command = new GetCommand({
        TableName: this.decisionsTableName,
        Key: { decisionId }
      });

      const response = await this.dynamoClient.send(command);
      
      if (!response.Item) {
        return null;
      }

      return this.convertDynamoItemToDecision(response.Item);

    } catch (error) {
      console.error(`Error retrieving decision ${decisionId}:`, error);
      throw new CloudOpsError(
        'Failed to retrieve decision',
        'RETRIEVAL_ERROR',
        undefined,
        { decisionId }
      );
    }
  }

  /**
   * Get decisions for a specific resource
   */
  async getDecisionsByResource(
    resourceId: string,
    options: QueryOptions = {}
  ): Promise<RecommendationTrackingResult> {
    try {
      const command = new QueryCommand({
        TableName: this.decisionsTableName,
        IndexName: 'ResourceDecisionsIndex',
        KeyConditionExpression: 'resourceId = :resourceId',
        ExpressionAttributeValues: {
          ':resourceId': resourceId
        },
        ScanIndexForward: options.scanIndexForward ?? false, // Most recent first
        Limit: options.limit,
        ExclusiveStartKey: options.startKey
      });

      const response = await this.dynamoClient.send(command);
      
      const decisions = (response.Items || []).map(item => this.convertDynamoItemToDecision(item));

      return {
        decisions,
        nextToken: response.LastEvaluatedKey ? JSON.stringify(response.LastEvaluatedKey) : undefined,
        totalCount: response.Count
      };

    } catch (error) {
      console.error(`Error retrieving decisions for resource ${resourceId}:`, error);
      throw new CloudOpsError(
        'Failed to retrieve resource decisions',
        'RETRIEVAL_ERROR',
        resourceId
      );
    }
  }

  /**
   * Get decisions by status
   */
  async getDecisionsByStatus(
    status: 'PENDING' | 'APPROVED' | 'EXECUTED' | 'REJECTED',
    options: QueryOptions = {}
  ): Promise<RecommendationTrackingResult> {
    try {
      const command = new QueryCommand({
        TableName: this.decisionsTableName,
        IndexName: 'StatusCreatedAtIndex',
        KeyConditionExpression: '#status = :status',
        ExpressionAttributeNames: {
          '#status': 'status'
        },
        ExpressionAttributeValues: {
          ':status': status
        },
        ScanIndexForward: options.scanIndexForward ?? false,
        Limit: options.limit,
        ExclusiveStartKey: options.startKey
      });

      const response = await this.dynamoClient.send(command);
      
      const decisions = (response.Items || []).map(item => this.convertDynamoItemToDecision(item));

      return {
        decisions,
        nextToken: response.LastEvaluatedKey ? JSON.stringify(response.LastEvaluatedKey) : undefined,
        totalCount: response.Count
      };

    } catch (error) {
      console.error(`Error retrieving decisions by status ${status}:`, error);
      throw new CloudOpsError(
        'Failed to retrieve decisions by status',
        'RETRIEVAL_ERROR',
        undefined,
        { status }
      );
    }
  }

  /**
   * Get decisions requiring approval
   */
  async getDecisionsRequiringApproval(
    options: QueryOptions = {}
  ): Promise<RecommendationTrackingResult> {
    try {
      const command = new QueryCommand({
        TableName: this.decisionsTableName,
        IndexName: 'ApprovalRequiredIndex',
        KeyConditionExpression: 'requiresApproval = :requiresApproval',
        FilterExpression: '#status = :pendingStatus',
        ExpressionAttributeNames: {
          '#status': 'status'
        },
        ExpressionAttributeValues: {
          ':requiresApproval': 'true',
          ':pendingStatus': 'PENDING'
        },
        ScanIndexForward: options.scanIndexForward ?? false,
        Limit: options.limit,
        ExclusiveStartKey: options.startKey
      });

      const response = await this.dynamoClient.send(command);
      
      const decisions = (response.Items || []).map(item => this.convertDynamoItemToDecision(item));

      return {
        decisions,
        nextToken: response.LastEvaluatedKey ? JSON.stringify(response.LastEvaluatedKey) : undefined,
        totalCount: response.Count
      };

    } catch (error) {
      console.error('Error retrieving decisions requiring approval:', error);
      throw new CloudOpsError(
        'Failed to retrieve decisions requiring approval',
        'RETRIEVAL_ERROR'
      );
    }
  }

  /**
   * Filter decisions with complex criteria
   */
  async filterDecisions(
    filter: DecisionFilter,
    options: QueryOptions = {}
  ): Promise<RecommendationTrackingResult> {
    try {
      // Build filter expression
      const filterExpressions: string[] = [];
      const expressionAttributeValues: Record<string, any> = {};
      const expressionAttributeNames: Record<string, string> = {};

      if (filter.status) {
        filterExpressions.push('#status = :status');
        expressionAttributeNames['#status'] = 'status';
        expressionAttributeValues[':status'] = filter.status;
      }

      if (filter.riskLevel) {
        filterExpressions.push('riskLevel = :riskLevel');
        expressionAttributeValues[':riskLevel'] = filter.riskLevel;
      }

      if (filter.recommendationType) {
        filterExpressions.push('recommendationType = :recommendationType');
        expressionAttributeValues[':recommendationType'] = filter.recommendationType;
      }

      if (filter.requiresApproval !== undefined) {
        filterExpressions.push('requiresApproval = :requiresApproval');
        expressionAttributeValues[':requiresApproval'] = filter.requiresApproval.toString();
      }

      if (filter.createdAfter) {
        filterExpressions.push('createdAt >= :createdAfter');
        expressionAttributeValues[':createdAfter'] = filter.createdAfter.toISOString();
      }

      if (filter.createdBefore) {
        filterExpressions.push('createdAt <= :createdBefore');
        expressionAttributeValues[':createdBefore'] = filter.createdBefore.toISOString();
      }

      if (filter.minConfidenceScore !== undefined) {
        filterExpressions.push('confidenceScore >= :minConfidence');
        expressionAttributeValues[':minConfidence'] = filter.minConfidenceScore;
      }

      if (filter.maxConfidenceScore !== undefined) {
        filterExpressions.push('confidenceScore <= :maxConfidence');
        expressionAttributeValues[':maxConfidence'] = filter.maxConfidenceScore;
      }

      // Use appropriate index or scan based on filter
      let command;
      
      if (filter.resourceId) {
        // Use ResourceDecisionsIndex
        command = new QueryCommand({
          TableName: this.decisionsTableName,
          IndexName: 'ResourceDecisionsIndex',
          KeyConditionExpression: 'resourceId = :resourceId',
          FilterExpression: filterExpressions.length > 0 ? filterExpressions.join(' AND ') : undefined,
          ExpressionAttributeNames: Object.keys(expressionAttributeNames).length > 0 ? expressionAttributeNames : undefined,
          ExpressionAttributeValues: {
            ':resourceId': filter.resourceId,
            ...expressionAttributeValues
          },
          Limit: options.limit,
          ExclusiveStartKey: options.startKey
        });
      } else {
        // Use scan for complex filters
        command = new ScanCommand({
          TableName: this.decisionsTableName,
          FilterExpression: filterExpressions.length > 0 ? filterExpressions.join(' AND ') : undefined,
          ExpressionAttributeNames: Object.keys(expressionAttributeNames).length > 0 ? expressionAttributeNames : undefined,
          ExpressionAttributeValues: Object.keys(expressionAttributeValues).length > 0 ? expressionAttributeValues : undefined,
          Limit: options.limit,
          ExclusiveStartKey: options.startKey
        });
      }

      const response = await this.dynamoClient.send(command);
      
      const decisions = (response.Items || []).map(item => this.convertDynamoItemToDecision(item));

      return {
        decisions,
        nextToken: response.LastEvaluatedKey ? JSON.stringify(response.LastEvaluatedKey) : undefined,
        totalCount: response.Count
      };

    } catch (error) {
      console.error('Error filtering decisions:', error);
      throw new CloudOpsError(
        'Failed to filter decisions',
        'FILTER_ERROR',
        undefined,
        { filter }
      );
    }
  }

  /**
   * Update decision status
   */
  async updateDecisionStatus(
    decisionId: string,
    status: 'PENDING' | 'APPROVED' | 'EXECUTED' | 'REJECTED',
    updatedBy: string,
    additionalFields?: Partial<Decision>
  ): Promise<void> {
    console.log(`Updating decision ${decisionId} status to ${status}`);

    try {
      // Get current decision for audit trail
      const currentDecision = await this.getDecision(decisionId);
      if (!currentDecision) {
        throw new CloudOpsError('Decision not found', 'NOT_FOUND', undefined, { decisionId });
      }

      const updateExpressions: string[] = ['#status = :status'];
      const expressionAttributeNames: Record<string, string> = { '#status': 'status' };
      const expressionAttributeValues: Record<string, any> = { ':status': status };

      // Add timestamp for status changes
      if (status === 'APPROVED') {
        updateExpressions.push('approvedBy = :approvedBy');
        expressionAttributeValues[':approvedBy'] = updatedBy;
      } else if (status === 'EXECUTED') {
        updateExpressions.push('executedAt = :executedAt');
        expressionAttributeValues[':executedAt'] = new Date().toISOString();
      }

      // Add any additional fields
      if (additionalFields) {
        Object.entries(additionalFields).forEach(([key, value]) => {
          if (key !== 'decisionId' && key !== 'status' && value !== undefined) {
            updateExpressions.push(`${key} = :${key}`);
            expressionAttributeValues[`:${key}`] = value;
          }
        });
      }

      const command = new UpdateCommand({
        TableName: this.decisionsTableName,
        Key: { decisionId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: Object.keys(expressionAttributeNames).length > 0 ? expressionAttributeNames : undefined,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(decisionId)'
      });

      await this.dynamoClient.send(command);

      // Log the status change
      await this.logDecisionAction(decisionId, 'STATUS_CHANGED', updatedBy, {
        oldStatus: currentDecision.status,
        newStatus: status,
        resourceId: currentDecision.resourceId
      });

      console.log(`Successfully updated decision ${decisionId} status to ${status}`);

    } catch (error) {
      console.error(`Error updating decision ${decisionId} status:`, error);
      throw new CloudOpsError(
        'Failed to update decision status',
        'UPDATE_ERROR',
        undefined,
        { decisionId, status }
      );
    }
  }

  /**
   * Get decision metrics and analytics
   */
  async getDecisionMetrics(
    filter?: DecisionFilter,
    timeRange?: { start: Date; end: Date }
  ): Promise<DecisionMetrics> {
    try {
      // Get filtered decisions
      const result = await this.filterDecisions(filter || {});
      const decisions = result.decisions;

      // Calculate metrics
      const totalDecisions = decisions.length;
      
      const statusDistribution: Record<string, number> = {};
      const riskLevelDistribution: Record<string, number> = {};
      const recommendationTypeDistribution: Record<string, number> = {};
      
      let totalConfidence = 0;
      let totalPotentialSavings = 0;
      let approvedCount = 0;
      let executedCount = 0;

      decisions.forEach(decision => {
        // Status distribution
        statusDistribution[decision.status || 'PENDING'] = (statusDistribution[decision.status || 'PENDING'] || 0) + 1;
        
        // Risk level distribution
        riskLevelDistribution[decision.riskLevel] = (riskLevelDistribution[decision.riskLevel] || 0) + 1;
        
        // Recommendation type distribution
        recommendationTypeDistribution[decision.recommendationType] = (recommendationTypeDistribution[decision.recommendationType] || 0) + 1;
        
        // Aggregate metrics
        totalConfidence += decision.confidenceScore;
        totalPotentialSavings += decision.estimatedSavings || 0;
        
        if (decision.status === 'APPROVED' || decision.status === 'EXECUTED') {
          approvedCount++;
        }
        if (decision.status === 'EXECUTED') {
          executedCount++;
        }
      });

      const averageConfidenceScore = totalDecisions > 0 ? totalConfidence / totalDecisions : 0;
      const approvalRate = totalDecisions > 0 ? approvedCount / totalDecisions : 0;
      const executionRate = totalDecisions > 0 ? executedCount / totalDecisions : 0;

      return {
        totalDecisions,
        statusDistribution,
        riskLevelDistribution,
        recommendationTypeDistribution,
        averageConfidenceScore: Math.round(averageConfidenceScore * 100) / 100,
        totalPotentialSavings: Math.round(totalPotentialSavings * 100) / 100,
        approvalRate: Math.round(approvalRate * 100) / 100,
        executionRate: Math.round(executionRate * 100) / 100
      };

    } catch (error) {
      console.error('Error calculating decision metrics:', error);
      throw new CloudOpsError(
        'Failed to calculate decision metrics',
        'METRICS_ERROR'
      );
    }
  }

  /**
   * Get decision history and changes
   */
  async getDecisionHistory(decisionId: string): Promise<DecisionHistory> {
    try {
      // Query audit logs for this decision
      const command = new QueryCommand({
        TableName: this.auditTableName,
        IndexName: 'ResourceTimestampIndex',
        KeyConditionExpression: 'resourceId = :decisionId',
        ExpressionAttributeValues: {
          ':decisionId': decisionId
        },
        ScanIndexForward: true // Chronological order
      });

      const response = await this.dynamoClient.send(command);
      
      const changes: DecisionChange[] = (response.Items || []).map(item => ({
        timestamp: new Date(item.timestamp),
        field: item.actionType,
        oldValue: item.details?.oldStatus || item.details?.oldValue,
        newValue: item.details?.newStatus || item.details?.newValue,
        changedBy: item.userId,
        reason: item.details?.reason
      }));

      return {
        decisionId,
        changes,
        totalChanges: changes.length
      };

    } catch (error) {
      console.error(`Error retrieving decision history for ${decisionId}:`, error);
      throw new CloudOpsError(
        'Failed to retrieve decision history',
        'HISTORY_ERROR',
        undefined,
        { decisionId }
      );
    }
  }

  /**
   * Convert DynamoDB item to Decision object
   */
  private convertDynamoItemToDecision(item: any): Decision {
    return {
      decisionId: item.decisionId,
      resourceId: item.resourceId,
      recommendationType: item.recommendationType,
      confidenceScore: item.confidenceScore,
      riskLevel: item.riskLevel,
      estimatedSavings: item.estimatedSavings,
      estimatedImpact: item.estimatedImpact,
      requiresApproval: item.requiresApproval === 'true' || item.requiresApproval === true,
      createdAt: new Date(item.createdAt),
      approvedBy: item.approvedBy,
      executedAt: item.executedAt ? new Date(item.executedAt) : undefined,
      outcome: item.outcome,
      status: item.status || 'PENDING',
      originalConfidence: item.originalConfidence,
      priorityScore: item.priorityScore
    };
  }

  /**
   * Log decision action to audit trail
   */
  private async logDecisionAction(
    decisionId: string,
    actionType: string,
    userId: string,
    details: Record<string, any>
  ): Promise<void> {
    try {
      const logId = `${decisionId}-${Date.now()}`;
      const timestamp = new Date().toISOString();
      const ttl = Math.floor((Date.now() + (365 * 24 * 60 * 60 * 1000)) / 1000); // 1 year TTL

      const command = new PutCommand({
        TableName: this.auditTableName,
        Item: {
          logId,
          timestamp,
          actionType,
          resourceId: decisionId, // Use decisionId as resourceId for audit logs
          userId,
          details,
          success: true,
          ttl
        }
      });

      await this.dynamoClient.send(command);

    } catch (error) {
      console.error('Error logging decision action:', error);
      // Don't throw error for audit logging failures
    }
  }
}