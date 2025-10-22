import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';
import { CloudWatch } from '@aws-sdk/client-cloudwatch';
import { SNS } from '@aws-sdk/client-sns';
import { 
  EnvironmentBoundary,
  AccountConfiguration,
  EnvironmentPolicyViolationError 
} from '../types';
import { StructuredLogger } from '../lambda/monitoring/structured-logger';

export interface IsolationViolation {
  violationId: string;
  timestamp: Date;
  sourceEnvironment: string;
  targetEnvironment: string;
  interactionType: string;
  resourceId: string;
  accountId: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  actionTaken: string;
  resolved: boolean;
}

export interface EnvironmentMetrics {
  environment: string;
  accountId: string;
  resourceCount: number;
  activeConnections: number;
  crossEnvironmentInteractions: number;
  violationCount: number;
  lastUpdated: Date;
}

export class EnvironmentIsolationService {
  private dynamoClient: DynamoDBDocument;
  private cloudWatchClient: CloudWatch;
  private snsClient: SNS;
  private logger: StructuredLogger;

  constructor() {
    this.dynamoClient = DynamoDBDocument.from(new DynamoDB({}));
    this.cloudWatchClient = new CloudWatch({});
    this.snsClient = new SNS({});
    this.logger = new StructuredLogger('EnvironmentIsolation');
  }

  /**
   * Monitor and enforce environment boundaries
   */
  async enforceEnvironmentBoundary(
    sourceEnvironment: string,
    targetEnvironment: string,
    interactionType: string,
    resourceId: string,
    accountId: string,
    metadata: Record<string, any> = {}
  ): Promise<{ allowed: boolean; reason?: string; actionTaken?: string }> {
    try {
      // Get boundary configuration
      const boundary = await this.getEnvironmentBoundary(sourceEnvironment, targetEnvironment);
      
      if (!boundary) {
        // No specific boundary rule - apply default isolation based on environment types
        const defaultResult = this.applyDefaultIsolation(sourceEnvironment, targetEnvironment, interactionType);
        
        if (!defaultResult.allowed) {
          await this.recordViolation({
            sourceEnvironment,
            targetEnvironment,
            interactionType,
            resourceId,
            accountId,
            severity: 'MEDIUM',
            description: `Default isolation policy blocked interaction: ${defaultResult.reason}`,
            actionTaken: 'BLOCKED_BY_DEFAULT_POLICY'
          });
        }

        return defaultResult;
      }

      // Check if interaction is explicitly denied
      if (boundary.deniedInteractions.includes(interactionType) || 
          boundary.deniedInteractions.includes('*')) {
        
        const violation = await this.recordViolation({
          sourceEnvironment,
          targetEnvironment,
          interactionType,
          resourceId,
          accountId,
          severity: this.getSeverityForIsolationLevel(boundary.isolationLevel),
          description: `Interaction '${interactionType}' is explicitly denied by boundary policy`,
          actionTaken: 'BLOCKED_BY_BOUNDARY_POLICY'
        });

        if (boundary.alertOnViolation) {
          await this.sendViolationAlert(violation, boundary);
        }

        return {
          allowed: false,
          reason: `Interaction '${interactionType}' is denied by environment boundary policy`,
          actionTaken: 'BLOCKED'
        };
      }

      // Check if interaction is in allowed list (if not empty)
      if (boundary.allowedInteractions.length > 0 &&
          !boundary.allowedInteractions.includes(interactionType) &&
          !boundary.allowedInteractions.includes('*')) {
        
        const violation = await this.recordViolation({
          sourceEnvironment,
          targetEnvironment,
          interactionType,
          resourceId,
          accountId,
          severity: this.getSeverityForIsolationLevel(boundary.isolationLevel),
          description: `Interaction '${interactionType}' is not in allowed list`,
          actionTaken: 'BLOCKED_BY_ALLOWLIST'
        });

        if (boundary.alertOnViolation) {
          await this.sendViolationAlert(violation, boundary);
        }

        return {
          allowed: false,
          reason: `Interaction '${interactionType}' is not allowed by environment boundary policy`,
          actionTaken: 'BLOCKED'
        };
      }

      // Log the allowed interaction if monitoring is enabled
      if (boundary.monitoringEnabled) {
        await this.logEnvironmentInteraction({
          sourceEnvironment,
          targetEnvironment,
          interactionType,
          resourceId,
          accountId,
          boundaryId: boundary.boundaryId,
          metadata
        });
      }

      // Update metrics
      await this.updateEnvironmentMetrics(sourceEnvironment, accountId, 'INTERACTION');
      await this.updateEnvironmentMetrics(targetEnvironment, accountId, 'INTERACTION');

      return { allowed: true, actionTaken: 'ALLOWED' };

    } catch (error) {
      this.logger.error('Failed to enforce environment boundary', {
        sourceEnvironment,
        targetEnvironment,
        interactionType,
        resourceId,
        accountId,
        error: error instanceof Error ? error.message : String(error)
      });

      // Fail secure - deny by default on errors
      return {
        allowed: false,
        reason: 'Environment boundary enforcement error - failing secure',
        actionTaken: 'BLOCKED_BY_ERROR'
      };
    }
  }

  /**
   * Get environment boundary configuration
   */
  private async getEnvironmentBoundary(
    sourceEnvironment: string,
    targetEnvironment: string
  ): Promise<EnvironmentBoundary | null> {
    try {
      const response = await this.dynamoClient.get({
        TableName: process.env.BOUNDARIES_TABLE_NAME!,
        Key: {
          pk: `BOUNDARY#${sourceEnvironment}`,
          sk: `TARGET#${targetEnvironment}`
        }
      });

      if (!response.Item) {
        return null;
      }

      const { pk, sk, gsi1pk, gsi1sk, ...boundary } = response.Item;
      return boundary as EnvironmentBoundary;
    } catch (error) {
      this.logger.error('Failed to get environment boundary', {
        sourceEnvironment,
        targetEnvironment,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    }
  }

  /**
   * Apply default isolation rules when no specific boundary exists
   */
  private applyDefaultIsolation(
    sourceEnvironment: string,
    targetEnvironment: string,
    interactionType: string
  ): { allowed: boolean; reason?: string } {
    // Production isolation rules
    if (targetEnvironment === 'production') {
      if (sourceEnvironment === 'development') {
        return {
          allowed: false,
          reason: 'Development environment cannot interact with production'
        };
      }
      
      if (sourceEnvironment === 'sandbox') {
        return {
          allowed: false,
          reason: 'Sandbox environment cannot interact with production'
        };
      }

      // Only staging can interact with production for specific operations
      if (sourceEnvironment === 'staging') {
        const allowedStagingToProduction = [
          'READ_METRICS',
          'DEPLOY_APPLICATION',
          'HEALTH_CHECK'
        ];
        
        if (!allowedStagingToProduction.includes(interactionType)) {
          return {
            allowed: false,
            reason: `Staging can only perform limited operations on production: ${allowedStagingToProduction.join(', ')}`
          };
        }
      }
    }

    // Staging isolation rules
    if (targetEnvironment === 'staging') {
      if (sourceEnvironment === 'development') {
        const allowedDevToStaging = [
          'DEPLOY_APPLICATION',
          'READ_METRICS',
          'RUN_TESTS'
        ];
        
        if (!allowedDevToStaging.includes(interactionType)) {
          return {
            allowed: false,
            reason: `Development can only perform limited operations on staging: ${allowedDevToStaging.join(', ')}`
          };
        }
      }
    }

    // Default allow for same environment or development/sandbox interactions
    return { allowed: true };
  }

  /**
   * Record an isolation violation
   */
  private async recordViolation(params: {
    sourceEnvironment: string;
    targetEnvironment: string;
    interactionType: string;
    resourceId: string;
    accountId: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    description: string;
    actionTaken: string;
  }): Promise<IsolationViolation> {
    const violation: IsolationViolation = {
      violationId: `violation-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date(),
      sourceEnvironment: params.sourceEnvironment,
      targetEnvironment: params.targetEnvironment,
      interactionType: params.interactionType,
      resourceId: params.resourceId,
      accountId: params.accountId,
      severity: params.severity,
      description: params.description,
      actionTaken: params.actionTaken,
      resolved: false
    };

    try {
      await this.dynamoClient.put({
        TableName: process.env.VIOLATIONS_TABLE_NAME!,
        Item: {
          ...violation,
          pk: `VIOLATION#${violation.violationId}`,
          sk: 'METADATA',
          gsi1pk: `ACCOUNT#${params.accountId}`,
          gsi1sk: violation.timestamp.toISOString(),
          gsi2pk: `ENV#${params.sourceEnvironment}`,
          gsi2sk: violation.timestamp.toISOString(),
          ttl: Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60) // 90 days retention
        }
      });

      // Send CloudWatch metric
      await this.cloudWatchClient.putMetricData({
        Namespace: 'CloudOps/EnvironmentIsolation',
        MetricData: [{
          MetricName: 'IsolationViolations',
          Value: 1,
          Unit: 'Count',
          Dimensions: [
            { Name: 'SourceEnvironment', Value: params.sourceEnvironment },
            { Name: 'TargetEnvironment', Value: params.targetEnvironment },
            { Name: 'Severity', Value: params.severity },
            { Name: 'AccountId', Value: params.accountId }
          ],
          Timestamp: violation.timestamp
        }]
      });

      this.logger.warn('Environment isolation violation recorded', {
        violationId: violation.violationId,
        sourceEnvironment: params.sourceEnvironment,
        targetEnvironment: params.targetEnvironment,
        severity: params.severity,
        interactionType: params.interactionType
      });

      return violation;
    } catch (error) {
      this.logger.error('Failed to record isolation violation', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Log environment interaction for monitoring
   */
  private async logEnvironmentInteraction(params: {
    sourceEnvironment: string;
    targetEnvironment: string;
    interactionType: string;
    resourceId: string;
    accountId: string;
    boundaryId: string;
    metadata: Record<string, any>;
  }): Promise<void> {
    try {
      const interaction = {
        interactionId: `interaction-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        timestamp: new Date(),
        ...params
      };

      await this.dynamoClient.put({
        TableName: process.env.INTERACTIONS_TABLE_NAME!,
        Item: {
          ...interaction,
          pk: `INTERACTION#${interaction.interactionId}`,
          sk: 'METADATA',
          gsi1pk: `ACCOUNT#${params.accountId}`,
          gsi1sk: interaction.timestamp.toISOString(),
          ttl: Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60) // 30 days retention
        }
      });

      this.logger.info('Environment interaction logged', {
        interactionId: interaction.interactionId,
        sourceEnvironment: params.sourceEnvironment,
        targetEnvironment: params.targetEnvironment,
        interactionType: params.interactionType
      });
    } catch (error) {
      this.logger.warn('Failed to log environment interaction', {
        error: error instanceof Error ? error.message : String(error)
      });
      // Don't throw - logging failure shouldn't block the interaction
    }
  }

  /**
   * Send violation alert
   */
  private async sendViolationAlert(
    violation: IsolationViolation,
    boundary: EnvironmentBoundary
  ): Promise<void> {
    try {
      const message = {
        violationId: violation.violationId,
        timestamp: violation.timestamp,
        severity: violation.severity,
        sourceEnvironment: violation.sourceEnvironment,
        targetEnvironment: violation.targetEnvironment,
        interactionType: violation.interactionType,
        resourceId: violation.resourceId,
        accountId: violation.accountId,
        description: violation.description,
        actionTaken: violation.actionTaken,
        boundaryId: boundary.boundaryId,
        isolationLevel: boundary.isolationLevel
      };

      await this.snsClient.publish({
        TopicArn: process.env.ISOLATION_ALERTS_TOPIC_ARN!,
        Subject: `Environment Isolation Violation - ${violation.severity}`,
        Message: JSON.stringify(message, null, 2),
        MessageAttributes: {
          severity: {
            DataType: 'String',
            StringValue: violation.severity
          },
          sourceEnvironment: {
            DataType: 'String',
            StringValue: violation.sourceEnvironment
          },
          targetEnvironment: {
            DataType: 'String',
            StringValue: violation.targetEnvironment
          }
        }
      });

      this.logger.info('Violation alert sent', {
        violationId: violation.violationId,
        severity: violation.severity
      });
    } catch (error) {
      this.logger.error('Failed to send violation alert', {
        violationId: violation.violationId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  /**
   * Update environment metrics
   */
  private async updateEnvironmentMetrics(
    environment: string,
    accountId: string,
    metricType: 'INTERACTION' | 'VIOLATION' | 'RESOURCE_COUNT'
  ): Promise<void> {
    try {
      const now = new Date();
      const updateExpression = metricType === 'INTERACTION' 
        ? 'ADD crossEnvironmentInteractions :inc SET lastUpdated = :timestamp'
        : metricType === 'VIOLATION'
        ? 'ADD violationCount :inc SET lastUpdated = :timestamp'
        : 'ADD resourceCount :inc SET lastUpdated = :timestamp';

      await this.dynamoClient.update({
        TableName: process.env.ENVIRONMENT_METRICS_TABLE_NAME!,
        Key: {
          pk: `ENV#${environment}`,
          sk: `ACCOUNT#${accountId}`
        },
        UpdateExpression: updateExpression,
        ExpressionAttributeValues: {
          ':inc': 1,
          ':timestamp': now
        }
      });
    } catch (error) {
      this.logger.warn('Failed to update environment metrics', {
        environment,
        accountId,
        metricType,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  /**
   * Get severity based on isolation level
   */
  private getSeverityForIsolationLevel(isolationLevel: string): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    switch (isolationLevel) {
      case 'STRICT':
        return 'CRITICAL';
      case 'MODERATE':
        return 'HIGH';
      case 'PERMISSIVE':
        return 'MEDIUM';
      default:
        return 'MEDIUM';
    }
  }

  /**
   * Get violations for an account or environment
   */
  async getViolations(
    accountId?: string,
    environment?: string,
    limit: number = 50
  ): Promise<IsolationViolation[]> {
    try {
      let params: any;

      if (accountId) {
        params = {
          TableName: process.env.VIOLATIONS_TABLE_NAME!,
          IndexName: 'GSI1',
          KeyConditionExpression: 'gsi1pk = :pk',
          ExpressionAttributeValues: {
            ':pk': `ACCOUNT#${accountId}`
          },
          ScanIndexForward: false,
          Limit: limit
        };
      } else if (environment) {
        params = {
          TableName: process.env.VIOLATIONS_TABLE_NAME!,
          IndexName: 'GSI2',
          KeyConditionExpression: 'gsi2pk = :pk',
          ExpressionAttributeValues: {
            ':pk': `ENV#${environment}`
          },
          ScanIndexForward: false,
          Limit: limit
        };
      } else {
        params = {
          TableName: process.env.VIOLATIONS_TABLE_NAME!,
          FilterExpression: 'begins_with(pk, :prefix)',
          ExpressionAttributeValues: {
            ':prefix': 'VIOLATION#'
          },
          Limit: limit
        };
      }

      const response = await this.dynamoClient.query(params);
      
      return (response.Items || []).map(item => {
        const { pk, sk, gsi1pk, gsi1sk, gsi2pk, gsi2sk, ttl, ...violation } = item;
        return violation as IsolationViolation;
      });
    } catch (error) {
      this.logger.error('Failed to get violations', {
        accountId,
        environment,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Resolve a violation
   */
  async resolveViolation(violationId: string, resolvedBy: string): Promise<void> {
    try {
      await this.dynamoClient.update({
        TableName: process.env.VIOLATIONS_TABLE_NAME!,
        Key: {
          pk: `VIOLATION#${violationId}`,
          sk: 'METADATA'
        },
        UpdateExpression: 'SET resolved = :resolved, resolvedBy = :resolvedBy, resolvedAt = :resolvedAt',
        ExpressionAttributeValues: {
          ':resolved': true,
          ':resolvedBy': resolvedBy,
          ':resolvedAt': new Date()
        }
      });

      this.logger.info('Violation resolved', {
        violationId,
        resolvedBy
      });
    } catch (error) {
      this.logger.error('Failed to resolve violation', {
        violationId,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }
}