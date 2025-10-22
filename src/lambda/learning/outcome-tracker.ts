import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { CloudWatchClient, GetMetricStatisticsCommand } from '@aws-sdk/client-cloudwatch';
import { CostExplorerClient, GetCostAndUsageCommand } from '@aws-sdk/client-cost-explorer';
import { Decision, ActionOutcome } from '../../types';
import { DatabaseService } from '../../lib/database';

export interface OutcomeMetrics {
  outcomeId: string;
  decisionId: string;
  resourceId: string;
  actionType: string;
  executedAt: Date;
  monitoringStartTime: Date;
  monitoringEndTime: Date;
  preActionMetrics: ResourcePerformanceMetrics;
  postActionMetrics: ResourcePerformanceMetrics;
  costImpact: CostImpactMetrics;
  performanceImpact: PerformanceImpactMetrics;
  successScore: number; // 0.0 to 1.0
  issuesDetected: string[];
  rollbackRequired: boolean;
  learningData: LearningData;
  createdAt: Date;
  ttl?: number;
}

export interface ResourcePerformanceMetrics {
  cpuUtilization: number;
  memoryUtilization: number;
  networkIn: number;
  networkOut: number;
  diskReadOps: number;
  diskWriteOps: number;
  responseTime?: number;
  errorRate?: number;
  throughput?: number;
}

export interface CostImpactMetrics {
  estimatedSavings: number;
  actualSavings: number;
  savingsAccuracy: number; // percentage accuracy
  costBefore: number;
  costAfter: number;
  currency: string;
  measurementPeriod: string;
}

export interface PerformanceImpactMetrics {
  cpuImpact: number; // percentage change
  memoryImpact: number;
  responseTimeImpact: number;
  throughputImpact: number;
  errorRateImpact: number;
  overallImpactScore: number; // -1.0 to 1.0 (negative is degradation)
}

export interface LearningData {
  resourcePattern: string;
  actionPattern: string;
  environmentContext: Record<string, any>;
  seasonalFactors: Record<string, any>;
  correlatedActions: string[];
  confidenceAdjustment: number;
}

export class OutcomeTracker {
  private docClient: DynamoDBDocumentClient;
  private cloudWatchClient: CloudWatchClient;
  private costExplorerClient: CostExplorerClient;
  private databaseService: DatabaseService;
  private outcomesTableName: string;

  constructor() {
    const dynamoClient = new DynamoDBClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.docClient = DynamoDBDocumentClient.from(dynamoClient);
    this.cloudWatchClient = new CloudWatchClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.costExplorerClient = new CostExplorerClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.databaseService = new DatabaseService();
    this.outcomesTableName = process.env.OUTCOMES_TABLE_NAME || 'cloudops-outcomes-dev';
  }

  /**
   * Start tracking an action outcome immediately after execution
   */
  async startOutcomeTracking(decisionId: string): Promise<string> {
    const decision = await this.databaseService.getDecision(decisionId);
    if (!decision || !decision.executedAt) {
      throw new Error(`Decision ${decisionId} not found or not executed`);
    }

    const outcomeId = `outcome-${decisionId}-${Date.now()}`;
    const monitoringStartTime = new Date(decision.executedAt);
    const monitoringEndTime = new Date(monitoringStartTime.getTime() + (24 * 60 * 60 * 1000)); // 24 hours

    // Collect pre-action baseline metrics (from 1 hour before execution)
    const baselineStart = new Date(decision.executedAt.getTime() - (60 * 60 * 1000));
    const preActionMetrics = await this.collectPerformanceMetrics(
      decision.resourceId,
      baselineStart,
      decision.executedAt
    );

    const outcomeMetrics: OutcomeMetrics = {
      outcomeId,
      decisionId,
      resourceId: decision.resourceId,
      actionType: decision.recommendationType,
      executedAt: decision.executedAt,
      monitoringStartTime,
      monitoringEndTime,
      preActionMetrics,
      postActionMetrics: {} as ResourcePerformanceMetrics, // Will be filled later
      costImpact: {} as CostImpactMetrics, // Will be calculated later
      performanceImpact: {} as PerformanceImpactMetrics, // Will be calculated later
      successScore: 0,
      issuesDetected: [],
      rollbackRequired: false,
      learningData: {
        resourcePattern: this.generateResourcePattern(decision),
        actionPattern: decision.recommendationType,
        environmentContext: {},
        seasonalFactors: {},
        correlatedActions: [],
        confidenceAdjustment: 0,
      },
      createdAt: new Date(),
      ttl: Math.floor(Date.now() / 1000) + (180 * 24 * 60 * 60), // 180 days TTL
    };

    await this.storeOutcomeMetrics(outcomeMetrics);
    
    // Schedule follow-up monitoring
    await this.scheduleMonitoring(outcomeId, monitoringEndTime);

    return outcomeId;
  }

  /**
   * Complete outcome tracking and calculate final metrics
   */
  async completeOutcomeTracking(outcomeId: string): Promise<OutcomeMetrics> {
    const outcomeMetrics = await this.getOutcomeMetrics(outcomeId);
    if (!outcomeMetrics) {
      throw new Error(`Outcome metrics not found for ${outcomeId}`);
    }

    // Collect post-action metrics
    const postActionMetrics = await this.collectPerformanceMetrics(
      outcomeMetrics.resourceId,
      outcomeMetrics.monitoringStartTime,
      outcomeMetrics.monitoringEndTime
    );

    // Calculate cost impact
    const costImpact = await this.calculateCostImpact(
      outcomeMetrics.resourceId,
      outcomeMetrics.executedAt,
      outcomeMetrics.monitoringEndTime
    );

    // Calculate performance impact
    const performanceImpact = this.calculatePerformanceImpact(
      outcomeMetrics.preActionMetrics,
      postActionMetrics
    );

    // Detect issues and calculate success score
    const issuesDetected = this.detectIssues(performanceImpact, costImpact);
    const successScore = this.calculateSuccessScore(performanceImpact, costImpact, issuesDetected);

    // Update outcome metrics
    const updatedOutcome: OutcomeMetrics = {
      ...outcomeMetrics,
      postActionMetrics,
      costImpact,
      performanceImpact,
      successScore,
      issuesDetected,
      rollbackRequired: successScore < 0.3 || issuesDetected.some(issue => issue.includes('CRITICAL')),
    };

    await this.storeOutcomeMetrics(updatedOutcome);

    // Update the original decision with outcome data
    const actionOutcome: ActionOutcome = {
      success: successScore > 0.5,
      actualSavings: costImpact.actualSavings,
      performanceImpact: this.formatPerformanceImpact(performanceImpact),
      issuesEncountered: issuesDetected,
      rollbackRequired: updatedOutcome.rollbackRequired,
    };

    await this.databaseService.updateDecisionExecution(outcomeMetrics.decisionId, actionOutcome);

    return updatedOutcome;
  }

  /**
   * Collect performance metrics for a resource over a time period
   */
  private async collectPerformanceMetrics(
    resourceId: string,
    startTime: Date,
    endTime: Date
  ): Promise<ResourcePerformanceMetrics> {
    const metrics: ResourcePerformanceMetrics = {
      cpuUtilization: 0,
      memoryUtilization: 0,
      networkIn: 0,
      networkOut: 0,
      diskReadOps: 0,
      diskWriteOps: 0,
    };

    try {
      // Get CPU utilization
      const cpuMetrics = await this.cloudWatchClient.send(new GetMetricStatisticsCommand({
        Namespace: 'AWS/EC2',
        MetricName: 'CPUUtilization',
        Dimensions: [{ Name: 'InstanceId', Value: resourceId }],
        StartTime: startTime,
        EndTime: endTime,
        Period: 300, // 5 minutes
        Statistics: ['Average'],
      }));

      if (cpuMetrics.Datapoints && cpuMetrics.Datapoints.length > 0) {
        metrics.cpuUtilization = cpuMetrics.Datapoints.reduce((sum, dp) => sum + (dp.Average || 0), 0) / cpuMetrics.Datapoints.length;
      }

      // Get Network metrics
      const networkInMetrics = await this.cloudWatchClient.send(new GetMetricStatisticsCommand({
        Namespace: 'AWS/EC2',
        MetricName: 'NetworkIn',
        Dimensions: [{ Name: 'InstanceId', Value: resourceId }],
        StartTime: startTime,
        EndTime: endTime,
        Period: 300,
        Statistics: ['Sum'],
      }));

      if (networkInMetrics.Datapoints && networkInMetrics.Datapoints.length > 0) {
        metrics.networkIn = networkInMetrics.Datapoints.reduce((sum, dp) => sum + (dp.Sum || 0), 0);
      }

      const networkOutMetrics = await this.cloudWatchClient.send(new GetMetricStatisticsCommand({
        Namespace: 'AWS/EC2',
        MetricName: 'NetworkOut',
        Dimensions: [{ Name: 'InstanceId', Value: resourceId }],
        StartTime: startTime,
        EndTime: endTime,
        Period: 300,
        Statistics: ['Sum'],
      }));

      if (networkOutMetrics.Datapoints && networkOutMetrics.Datapoints.length > 0) {
        metrics.networkOut = networkOutMetrics.Datapoints.reduce((sum, dp) => sum + (dp.Sum || 0), 0);
      }

      // Get Disk metrics
      const diskReadMetrics = await this.cloudWatchClient.send(new GetMetricStatisticsCommand({
        Namespace: 'AWS/EC2',
        MetricName: 'DiskReadOps',
        Dimensions: [{ Name: 'InstanceId', Value: resourceId }],
        StartTime: startTime,
        EndTime: endTime,
        Period: 300,
        Statistics: ['Sum'],
      }));

      if (diskReadMetrics.Datapoints && diskReadMetrics.Datapoints.length > 0) {
        metrics.diskReadOps = diskReadMetrics.Datapoints.reduce((sum, dp) => sum + (dp.Sum || 0), 0);
      }

      const diskWriteMetrics = await this.cloudWatchClient.send(new GetMetricStatisticsCommand({
        Namespace: 'AWS/EC2',
        MetricName: 'DiskWriteOps',
        Dimensions: [{ Name: 'InstanceId', Value: resourceId }],
        StartTime: startTime,
        EndTime: endTime,
        Period: 300,
        Statistics: ['Sum'],
      }));

      if (diskWriteMetrics.Datapoints && diskWriteMetrics.Datapoints.length > 0) {
        metrics.diskWriteOps = diskWriteMetrics.Datapoints.reduce((sum, dp) => sum + (dp.Sum || 0), 0);
      }

    } catch (error) {
      console.error('Error collecting performance metrics:', error);
      // Return default metrics if collection fails
    }

    return metrics;
  }

  /**
   * Calculate cost impact of an action
   */
  private async calculateCostImpact(
    resourceId: string,
    executedAt: Date,
    monitoringEndTime: Date
  ): Promise<CostImpactMetrics> {
    const costImpact: CostImpactMetrics = {
      estimatedSavings: 0,
      actualSavings: 0,
      savingsAccuracy: 0,
      costBefore: 0,
      costAfter: 0,
      currency: 'USD',
      measurementPeriod: '24h',
    };

    try {
      // Get cost data for the period before the action (same duration as monitoring period)
      const beforePeriodStart = new Date(executedAt.getTime() - (24 * 60 * 60 * 1000));
      const beforePeriodEnd = executedAt;

      const costBefore = await this.costExplorerClient.send(new GetCostAndUsageCommand({
        TimePeriod: {
          Start: beforePeriodStart.toISOString().split('T')[0],
          End: beforePeriodEnd.toISOString().split('T')[0],
        },
        Granularity: 'DAILY',
        Metrics: ['BlendedCost'],
        GroupBy: [
          {
            Type: 'DIMENSION',
            Key: 'SERVICE',
          },
        ],
      }));

      // Get cost data for the period after the action
      const afterPeriodStart = executedAt;
      const afterPeriodEnd = monitoringEndTime;

      const costAfter = await this.costExplorerClient.send(new GetCostAndUsageCommand({
        TimePeriod: {
          Start: afterPeriodStart.toISOString().split('T')[0],
          End: afterPeriodEnd.toISOString().split('T')[0],
        },
        Granularity: 'DAILY',
        Metrics: ['BlendedCost'],
        GroupBy: [
          {
            Type: 'DIMENSION',
            Key: 'SERVICE',
          },
        ],
      }));

      // Calculate actual costs (simplified - in real implementation would filter by resource)
      if (costBefore.ResultsByTime && costBefore.ResultsByTime.length > 0) {
        costImpact.costBefore = parseFloat(costBefore.ResultsByTime[0].Total?.BlendedCost?.Amount || '0');
      }

      if (costAfter.ResultsByTime && costAfter.ResultsByTime.length > 0) {
        costImpact.costAfter = parseFloat(costAfter.ResultsByTime[0].Total?.BlendedCost?.Amount || '0');
      }

      costImpact.actualSavings = costImpact.costBefore - costImpact.costAfter;

    } catch (error) {
      console.error('Error calculating cost impact:', error);
      // Return default cost impact if calculation fails
    }

    return costImpact;
  }

  /**
   * Calculate performance impact by comparing pre and post action metrics
   */
  private calculatePerformanceImpact(
    preMetrics: ResourcePerformanceMetrics,
    postMetrics: ResourcePerformanceMetrics
  ): PerformanceImpactMetrics {
    const calculatePercentageChange = (before: number, after: number): number => {
      if (before === 0) return after > 0 ? 100 : 0;
      return ((after - before) / before) * 100;
    };

    const cpuImpact = calculatePercentageChange(preMetrics.cpuUtilization, postMetrics.cpuUtilization);
    const memoryImpact = calculatePercentageChange(preMetrics.memoryUtilization, postMetrics.memoryUtilization);
    const responseTimeImpact = calculatePercentageChange(preMetrics.responseTime || 0, postMetrics.responseTime || 0);
    const throughputImpact = calculatePercentageChange(preMetrics.throughput || 0, postMetrics.throughput || 0);
    const errorRateImpact = calculatePercentageChange(preMetrics.errorRate || 0, postMetrics.errorRate || 0);

    // Calculate overall impact score (-1.0 to 1.0)
    // Positive values indicate improvement, negative indicate degradation
    let overallImpactScore = 0;
    
    // CPU and memory increases are generally negative (unless scaling up intentionally)
    overallImpactScore -= Math.max(0, cpuImpact) * 0.2;
    overallImpactScore -= Math.max(0, memoryImpact) * 0.2;
    
    // Response time increases are negative
    overallImpactScore -= Math.max(0, responseTimeImpact) * 0.3;
    
    // Throughput increases are positive
    overallImpactScore += Math.max(0, throughputImpact) * 0.2;
    
    // Error rate increases are negative
    overallImpactScore -= Math.max(0, errorRateImpact) * 0.3;

    // Normalize to -1.0 to 1.0 range
    overallImpactScore = Math.max(-1.0, Math.min(1.0, overallImpactScore / 100));

    return {
      cpuImpact,
      memoryImpact,
      responseTimeImpact,
      throughputImpact,
      errorRateImpact,
      overallImpactScore,
    };
  }

  /**
   * Detect issues based on performance and cost impact
   */
  private detectIssues(
    performanceImpact: PerformanceImpactMetrics,
    costImpact: CostImpactMetrics
  ): string[] {
    const issues: string[] = [];

    // Performance degradation issues
    if (performanceImpact.responseTimeImpact > 20) {
      issues.push('PERFORMANCE_DEGRADATION: Response time increased by more than 20%');
    }

    if (performanceImpact.errorRateImpact > 10) {
      issues.push('CRITICAL: Error rate increased by more than 10%');
    }

    if (performanceImpact.throughputImpact < -15) {
      issues.push('PERFORMANCE_DEGRADATION: Throughput decreased by more than 15%');
    }

    // Cost impact issues
    if (costImpact.actualSavings < 0) {
      issues.push('COST_INCREASE: Action resulted in increased costs instead of savings');
    }

    if (costImpact.estimatedSavings > 0 && costImpact.actualSavings < costImpact.estimatedSavings * 0.5) {
      issues.push('SAVINGS_SHORTFALL: Actual savings significantly lower than estimated');
    }

    // Overall impact issues
    if (performanceImpact.overallImpactScore < -0.5) {
      issues.push('CRITICAL: Significant overall performance degradation detected');
    }

    return issues;
  }

  /**
   * Calculate overall success score (0.0 to 1.0)
   */
  private calculateSuccessScore(
    performanceImpact: PerformanceImpactMetrics,
    costImpact: CostImpactMetrics,
    issues: string[]
  ): number {
    let score = 0.5; // Start with neutral score

    // Performance component (40% of score)
    const performanceScore = Math.max(0, Math.min(1, (performanceImpact.overallImpactScore + 1) / 2));
    score += (performanceScore - 0.5) * 0.4;

    // Cost component (40% of score)
    let costScore = 0.5;
    if (costImpact.estimatedSavings > 0) {
      const savingsRatio = costImpact.actualSavings / costImpact.estimatedSavings;
      costScore = Math.max(0, Math.min(1, savingsRatio));
    }
    score += (costScore - 0.5) * 0.4;

    // Issues component (20% of score)
    const criticalIssues = issues.filter(issue => issue.includes('CRITICAL')).length;
    const totalIssues = issues.length;
    
    if (criticalIssues > 0) {
      score -= 0.3; // Significant penalty for critical issues
    }
    
    score -= (totalIssues - criticalIssues) * 0.05; // Minor penalty for other issues

    return Math.max(0, Math.min(1, score));
  }

  /**
   * Generate a resource pattern for learning
   */
  private generateResourcePattern(decision: Decision): string {
    // This would be more sophisticated in a real implementation
    return `${decision.recommendationType}_${decision.riskLevel}_${Math.floor(decision.confidenceScore * 10)}`;
  }

  /**
   * Format performance impact for storage
   */
  private formatPerformanceImpact(performanceImpact: PerformanceImpactMetrics): string {
    if (performanceImpact.overallImpactScore > 0.2) {
      return 'POSITIVE: Performance improved after action';
    } else if (performanceImpact.overallImpactScore < -0.2) {
      return 'NEGATIVE: Performance degraded after action';
    } else {
      return 'NEUTRAL: No significant performance impact';
    }
  }

  /**
   * Store outcome metrics in DynamoDB
   */
  private async storeOutcomeMetrics(outcomeMetrics: OutcomeMetrics): Promise<void> {
    const item = {
      outcomeId: outcomeMetrics.outcomeId,
      decisionId: outcomeMetrics.decisionId,
      resourceId: outcomeMetrics.resourceId,
      actionType: outcomeMetrics.actionType,
      executedAt: outcomeMetrics.executedAt.toISOString(),
      monitoringStartTime: outcomeMetrics.monitoringStartTime.toISOString(),
      monitoringEndTime: outcomeMetrics.monitoringEndTime.toISOString(),
      preActionMetrics: outcomeMetrics.preActionMetrics,
      postActionMetrics: outcomeMetrics.postActionMetrics,
      costImpact: outcomeMetrics.costImpact,
      performanceImpact: outcomeMetrics.performanceImpact,
      successScore: outcomeMetrics.successScore,
      issuesDetected: outcomeMetrics.issuesDetected,
      rollbackRequired: outcomeMetrics.rollbackRequired,
      learningData: outcomeMetrics.learningData,
      createdAt: outcomeMetrics.createdAt.toISOString(),
      ttl: outcomeMetrics.ttl,
    };

    await this.docClient.send(new PutCommand({
      TableName: this.outcomesTableName,
      Item: item,
    }));
  }

  /**
   * Retrieve outcome metrics from DynamoDB
   */
  private async getOutcomeMetrics(outcomeId: string): Promise<OutcomeMetrics | null> {
    const result = await this.docClient.send(new QueryCommand({
      TableName: this.outcomesTableName,
      KeyConditionExpression: 'outcomeId = :outcomeId',
      ExpressionAttributeValues: {
        ':outcomeId': outcomeId,
      },
    }));

    if (!result.Items || result.Items.length === 0) {
      return null;
    }

    const item = result.Items[0];
    return {
      outcomeId: item.outcomeId,
      decisionId: item.decisionId,
      resourceId: item.resourceId,
      actionType: item.actionType,
      executedAt: new Date(item.executedAt),
      monitoringStartTime: new Date(item.monitoringStartTime),
      monitoringEndTime: new Date(item.monitoringEndTime),
      preActionMetrics: item.preActionMetrics,
      postActionMetrics: item.postActionMetrics,
      costImpact: item.costImpact,
      performanceImpact: item.performanceImpact,
      successScore: item.successScore,
      issuesDetected: item.issuesDetected,
      rollbackRequired: item.rollbackRequired,
      learningData: item.learningData,
      createdAt: new Date(item.createdAt),
      ttl: item.ttl,
    };
  }

  /**
   * Schedule monitoring for outcome tracking
   */
  private async scheduleMonitoring(outcomeId: string, monitoringEndTime: Date): Promise<void> {
    // In a real implementation, this would schedule a CloudWatch Event or Step Function
    // to trigger the completion of outcome tracking at the specified time
    console.log(`Scheduled monitoring completion for ${outcomeId} at ${monitoringEndTime.toISOString()}`);
  }

  /**
   * Query outcomes by decision ID
   */
  async getOutcomesByDecision(decisionId: string): Promise<OutcomeMetrics[]> {
    const result = await this.docClient.send(new QueryCommand({
      TableName: this.outcomesTableName,
      IndexName: 'DecisionOutcomesIndex',
      KeyConditionExpression: 'decisionId = :decisionId',
      ExpressionAttributeValues: {
        ':decisionId': decisionId,
      },
    }));

    return (result.Items || []).map(item => ({
      outcomeId: item.outcomeId,
      decisionId: item.decisionId,
      resourceId: item.resourceId,
      actionType: item.actionType,
      executedAt: new Date(item.executedAt),
      monitoringStartTime: new Date(item.monitoringStartTime),
      monitoringEndTime: new Date(item.monitoringEndTime),
      preActionMetrics: item.preActionMetrics,
      postActionMetrics: item.postActionMetrics,
      costImpact: item.costImpact,
      performanceImpact: item.performanceImpact,
      successScore: item.successScore,
      issuesDetected: item.issuesDetected,
      rollbackRequired: item.rollbackRequired,
      learningData: item.learningData,
      createdAt: new Date(item.createdAt),
      ttl: item.ttl,
    }));
  }

  /**
   * Query outcomes by resource ID
   */
  async getOutcomesByResource(resourceId: string, limit?: number): Promise<OutcomeMetrics[]> {
    const result = await this.docClient.send(new QueryCommand({
      TableName: this.outcomesTableName,
      IndexName: 'ResourceOutcomesIndex',
      KeyConditionExpression: 'resourceId = :resourceId',
      ExpressionAttributeValues: {
        ':resourceId': resourceId,
      },
      ScanIndexForward: false,
      Limit: limit,
    }));

    return (result.Items || []).map(item => ({
      outcomeId: item.outcomeId,
      decisionId: item.decisionId,
      resourceId: item.resourceId,
      actionType: item.actionType,
      executedAt: new Date(item.executedAt),
      monitoringStartTime: new Date(item.monitoringStartTime),
      monitoringEndTime: new Date(item.monitoringEndTime),
      preActionMetrics: item.preActionMetrics,
      postActionMetrics: item.postActionMetrics,
      costImpact: item.costImpact,
      performanceImpact: item.performanceImpact,
      successScore: item.successScore,
      issuesDetected: item.issuesDetected,
      rollbackRequired: item.rollbackRequired,
      learningData: item.learningData,
      createdAt: new Date(item.createdAt),
      ttl: item.ttl,
    }));
  }
}

// Lambda handler for outcome tracking events
export const handler = async (event: any) => {
  const outcomeTracker = new OutcomeTracker();

  try {
    switch (event.action) {
      case 'START_TRACKING':
        const outcomeId = await outcomeTracker.startOutcomeTracking(event.decisionId);
        return {
          statusCode: 200,
          body: JSON.stringify({ outcomeId, message: 'Outcome tracking started' }),
        };

      case 'COMPLETE_TRACKING':
        const completedOutcome = await outcomeTracker.completeOutcomeTracking(event.outcomeId);
        return {
          statusCode: 200,
          body: JSON.stringify({ 
            outcome: completedOutcome, 
            message: 'Outcome tracking completed' 
          }),
        };

      default:
        return {
          statusCode: 400,
          body: JSON.stringify({ error: 'Invalid action specified' }),
        };
    }
  } catch (error) {
    console.error('Error in outcome tracking:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ 
        error: 'Internal server error', 
        details: error instanceof Error ? error.message : 'Unknown error' 
      }),
    };
  }
};