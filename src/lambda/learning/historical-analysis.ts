import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { OutcomeMetrics, CostSavingsAnalysis, PerformanceImpactAssessment } from './outcome-tracker';

export interface HistoricalAnalysis {
  analysisId: string;
  timeRange: {
    start: Date;
    end: Date;
    periodDays: number;
  };
  totalActions: number;
  successfulActions: number;
  failedActions: number;
  overallSuccessRate: number;
  totalCostSavings: number;
  averagePerformanceScore: number;
  actionTypeBreakdown: ActionTypeAnalysis[];
  resourceTypeBreakdown: ResourceTypeAnalysis[];
  trends: TrendAnalysis;
  insights: AnalysisInsight[];
  recommendations: string[];
  generatedAt: Date;
}

export interface ActionTypeAnalysis {
  actionType: string;
  totalCount: number;
  successCount: number;
  successRate: number;
  averageSuccessScore: number;
  totalSavings: number;
  averagePerformanceImpact: number;
  commonIssues: string[];
  recommendedImprovements: string[];
}

export interface ResourceTypeAnalysis {
  resourceType: string;
  totalActions: number;
  successRate: number;
  averageSavings: number;
  averagePerformanceScore: number;
  mostSuccessfulActions: string[];
  problematicActions: string[];
}

export interface TrendAnalysis {
  successRateTrend: TrendData[];
  costSavingsTrend: TrendData[];
  performanceTrend: TrendData[];
  volumeTrend: TrendData[];
  seasonalPatterns: SeasonalPattern[];
}

export interface TrendData {
  period: string;
  value: number;
  change: number; // percentage change from previous period
}

export interface SeasonalPattern {
  pattern: string;
  description: string;
  impact: number;
  confidence: number;
}

export interface AnalysisInsight {
  category: 'PERFORMANCE' | 'COST' | 'RELIABILITY' | 'PATTERN' | 'ANOMALY';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  description: string;
  evidence: string[];
  actionable: boolean;
  recommendation?: string;
}

export class HistoricalAnalysisService {
  private docClient: DynamoDBDocumentClient;
  private outcomesTableName: string;
  private analysisTableName: string;

  constructor() {
    const dynamoClient = new DynamoDBClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.docClient = DynamoDBDocumentClient.from(dynamoClient);
    this.outcomesTableName = process.env.OUTCOMES_TABLE_NAME || 'cloudops-outcomes-dev';
    this.analysisTableName = process.env.ANALYSIS_TABLE_NAME || 'cloudops-analysis-dev';
  }

  /**
   * Generate comprehensive historical analysis
   */
  async generateHistoricalAnalysis(
    startDate: Date,
    endDate: Date,
    resourceType?: string,
    actionType?: string
  ): Promise<HistoricalAnalysis> {
    const analysisId = `analysis-${Date.now()}`;
    const periodDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));

    // Collect all outcome data for the period
    const outcomes = await this.getOutcomesForPeriod(startDate, endDate, resourceType, actionType);

    // Calculate basic metrics
    const totalActions = outcomes.length;
    const successfulActions = outcomes.filter(o => o.successScore > 0.5).length;
    const failedActions = totalActions - successfulActions;
    const overallSuccessRate = totalActions > 0 ? (successfulActions / totalActions) * 100 : 0;

    // Calculate cost and performance metrics
    const totalCostSavings = outcomes.reduce((sum, o) => sum + (o.costImpact.actualSavings || 0), 0);
    const averagePerformanceScore = outcomes.length > 0 
      ? outcomes.reduce((sum, o) => sum + o.successScore, 0) / outcomes.length * 100
      : 0;

    // Generate breakdowns
    const actionTypeBreakdown = this.generateActionTypeBreakdown(outcomes);
    const resourceTypeBreakdown = this.generateResourceTypeBreakdown(outcomes);

    // Analyze trends
    const trends = await this.analyzeTrends(outcomes, startDate, endDate);

    // Generate insights
    const insights = this.generateInsights(outcomes, trends, actionTypeBreakdown);

    // Generate recommendations
    const recommendations = this.generateRecommendations(insights, actionTypeBreakdown, trends);

    const analysis: HistoricalAnalysis = {
      analysisId,
      timeRange: {
        start: startDate,
        end: endDate,
        periodDays,
      },
      totalActions,
      successfulActions,
      failedActions,
      overallSuccessRate,
      totalCostSavings,
      averagePerformanceScore,
      actionTypeBreakdown,
      resourceTypeBreakdown,
      trends,
      insights,
      recommendations,
      generatedAt: new Date(),
    };

    // Store analysis for future reference
    await this.storeAnalysis(analysis);

    return analysis;
  }

  /**
   * Get outcomes for a specific time period
   */
  private async getOutcomesForPeriod(
    startDate: Date,
    endDate: Date,
    resourceType?: string,
    actionType?: string
  ): Promise<OutcomeMetrics[]> {
    const outcomes: OutcomeMetrics[] = [];

    try {
      // Query outcomes table with time range filter
      let filterExpression = '#executedAt BETWEEN :startDate AND :endDate';
      const expressionAttributeValues: any = {
        ':startDate': startDate.toISOString(),
        ':endDate': endDate.toISOString(),
      };
      const expressionAttributeNames: any = {
        '#executedAt': 'executedAt',
      };

      if (resourceType) {
        filterExpression += ' AND contains(resourceId, :resourceType)';
        expressionAttributeValues[':resourceType'] = resourceType;
      }

      if (actionType) {
        filterExpression += ' AND actionType = :actionType';
        expressionAttributeValues[':actionType'] = actionType;
      }

      const response = await this.docClient.send(new ScanCommand({
        TableName: this.outcomesTableName,
        FilterExpression: filterExpression,
        ExpressionAttributeValues: expressionAttributeValues,
        ExpressionAttributeNames: expressionAttributeNames,
      }));

      if (response.Items) {
        for (const item of response.Items) {
          outcomes.push({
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
          });
        }
      }
    } catch (error) {
      console.error('Error fetching outcomes for period:', error);
    }

    return outcomes;
  }

  /**
   * Generate action type breakdown analysis
   */
  private generateActionTypeBreakdown(outcomes: OutcomeMetrics[]): ActionTypeAnalysis[] {
    const actionTypes = new Map<string, OutcomeMetrics[]>();

    // Group outcomes by action type
    outcomes.forEach(outcome => {
      if (!actionTypes.has(outcome.actionType)) {
        actionTypes.set(outcome.actionType, []);
      }
      actionTypes.get(outcome.actionType)!.push(outcome);
    });

    const breakdown: ActionTypeAnalysis[] = [];

    actionTypes.forEach((actionOutcomes, actionType) => {
      const totalCount = actionOutcomes.length;
      const successCount = actionOutcomes.filter(o => o.successScore > 0.5).length;
      const successRate = (successCount / totalCount) * 100;
      const averageSuccessScore = actionOutcomes.reduce((sum, o) => sum + o.successScore, 0) / totalCount;
      const totalSavings = actionOutcomes.reduce((sum, o) => sum + (o.costImpact.actualSavings || 0), 0);
      const averagePerformanceImpact = actionOutcomes.reduce((sum, o) => sum + o.performanceImpact.overallImpactScore, 0) / totalCount;

      // Identify common issues
      const allIssues = actionOutcomes.flatMap(o => o.issuesDetected);
      const issueFrequency = new Map<string, number>();
      allIssues.forEach(issue => {
        issueFrequency.set(issue, (issueFrequency.get(issue) || 0) + 1);
      });
      const commonIssues = Array.from(issueFrequency.entries())
        .filter(([_, count]) => count >= totalCount * 0.2) // Issues affecting 20% or more
        .map(([issue, _]) => issue);

      // Generate recommendations
      const recommendedImprovements = this.generateActionTypeRecommendations(
        actionType,
        successRate,
        commonIssues,
        averagePerformanceImpact
      );

      breakdown.push({
        actionType,
        totalCount,
        successCount,
        successRate,
        averageSuccessScore,
        totalSavings,
        averagePerformanceImpact,
        commonIssues,
        recommendedImprovements,
      });
    });

    return breakdown.sort((a, b) => b.totalCount - a.totalCount);
  }

  /**
   * Generate resource type breakdown analysis
   */
  private generateResourceTypeBreakdown(outcomes: OutcomeMetrics[]): ResourceTypeAnalysis[] {
    const resourceTypes = new Map<string, OutcomeMetrics[]>();

    // Group outcomes by resource type (inferred from resource ID)
    outcomes.forEach(outcome => {
      const resourceType = this.inferResourceType(outcome.resourceId);
      if (!resourceTypes.has(resourceType)) {
        resourceTypes.set(resourceType, []);
      }
      resourceTypes.get(resourceType)!.push(outcome);
    });

    const breakdown: ResourceTypeAnalysis[] = [];

    resourceTypes.forEach((resourceOutcomes, resourceType) => {
      const totalActions = resourceOutcomes.length;
      const successfulActions = resourceOutcomes.filter(o => o.successScore > 0.5).length;
      const successRate = (successfulActions / totalActions) * 100;
      const averageSavings = resourceOutcomes.reduce((sum, o) => sum + (o.costImpact.actualSavings || 0), 0) / totalActions;
      const averagePerformanceScore = resourceOutcomes.reduce((sum, o) => sum + o.successScore, 0) / totalActions * 100;

      // Identify most successful and problematic actions
      const actionTypeSuccess = new Map<string, { total: number; successful: number }>();
      resourceOutcomes.forEach(outcome => {
        if (!actionTypeSuccess.has(outcome.actionType)) {
          actionTypeSuccess.set(outcome.actionType, { total: 0, successful: 0 });
        }
        const stats = actionTypeSuccess.get(outcome.actionType)!;
        stats.total++;
        if (outcome.successScore > 0.5) stats.successful++;
      });

      const mostSuccessfulActions = Array.from(actionTypeSuccess.entries())
        .filter(([_, stats]) => stats.total >= 3) // At least 3 attempts
        .sort((a, b) => (b[1].successful / b[1].total) - (a[1].successful / a[1].total))
        .slice(0, 3)
        .map(([actionType, _]) => actionType);

      const problematicActions = Array.from(actionTypeSuccess.entries())
        .filter(([_, stats]) => stats.total >= 3 && (stats.successful / stats.total) < 0.5)
        .map(([actionType, _]) => actionType);

      breakdown.push({
        resourceType,
        totalActions,
        successRate,
        averageSavings,
        averagePerformanceScore,
        mostSuccessfulActions,
        problematicActions,
      });
    });

    return breakdown.sort((a, b) => b.totalActions - a.totalActions);
  }

  /**
   * Analyze trends over time
   */
  private async analyzeTrends(
    outcomes: OutcomeMetrics[],
    startDate: Date,
    endDate: Date
  ): Promise<TrendAnalysis> {
    // Group outcomes by week for trend analysis
    const weeklyData = this.groupOutcomesByWeek(outcomes, startDate, endDate);

    const successRateTrend = this.calculateSuccessRateTrend(weeklyData);
    const costSavingsTrend = this.calculateCostSavingsTrend(weeklyData);
    const performanceTrend = this.calculatePerformanceTrend(weeklyData);
    const volumeTrend = this.calculateVolumeTrend(weeklyData);
    const seasonalPatterns = this.identifySeasonalPatterns(outcomes);

    return {
      successRateTrend,
      costSavingsTrend,
      performanceTrend,
      volumeTrend,
      seasonalPatterns,
    };
  }

  /**
   * Generate actionable insights from the analysis
   */
  private generateInsights(
    outcomes: OutcomeMetrics[],
    trends: TrendAnalysis,
    actionTypeBreakdown: ActionTypeAnalysis[]
  ): AnalysisInsight[] {
    const insights: AnalysisInsight[] = [];

    // Performance insights
    const lowPerformanceActions = actionTypeBreakdown.filter(a => a.successRate < 70);
    if (lowPerformanceActions.length > 0) {
      insights.push({
        category: 'PERFORMANCE',
        severity: 'WARNING',
        title: 'Low Success Rate Actions Identified',
        description: `${lowPerformanceActions.length} action types have success rates below 70%`,
        evidence: lowPerformanceActions.map(a => `${a.actionType}: ${a.successRate.toFixed(1)}%`),
        actionable: true,
        recommendation: 'Review and improve decision criteria for these action types',
      });
    }

    // Cost insights
    const totalSavings = outcomes.reduce((sum, o) => sum + (o.costImpact.actualSavings || 0), 0);
    if (totalSavings < 0) {
      insights.push({
        category: 'COST',
        severity: 'CRITICAL',
        title: 'Net Cost Increase Detected',
        description: `Actions resulted in net cost increase of $${Math.abs(totalSavings).toFixed(2)}`,
        evidence: ['Negative total savings across all actions'],
        actionable: true,
        recommendation: 'Review cost estimation algorithms and action selection criteria',
      });
    }

    // Trend insights
    const recentSuccessRate = trends.successRateTrend.slice(-2);
    if (recentSuccessRate.length >= 2 && recentSuccessRate[1].change < -10) {
      insights.push({
        category: 'PATTERN',
        severity: 'WARNING',
        title: 'Declining Success Rate Trend',
        description: 'Success rate has declined significantly in recent periods',
        evidence: [`Success rate change: ${recentSuccessRate[1].change.toFixed(1)}%`],
        actionable: true,
        recommendation: 'Investigate recent changes in decision-making algorithms or infrastructure',
      });
    }

    // Reliability insights
    const rollbackRate = outcomes.filter(o => o.rollbackRequired).length / outcomes.length * 100;
    if (rollbackRate > 15) {
      insights.push({
        category: 'RELIABILITY',
        severity: 'WARNING',
        title: 'High Rollback Rate',
        description: `${rollbackRate.toFixed(1)}% of actions required rollback`,
        evidence: [`${outcomes.filter(o => o.rollbackRequired).length} out of ${outcomes.length} actions`],
        actionable: true,
        recommendation: 'Improve pre-action validation and risk assessment',
      });
    }

    // Anomaly detection
    const anomalies = this.detectAnomalies(outcomes);
    if (anomalies.length > 0) {
      insights.push({
        category: 'ANOMALY',
        severity: 'INFO',
        title: 'Performance Anomalies Detected',
        description: `${anomalies.length} unusual patterns identified in action outcomes`,
        evidence: anomalies,
        actionable: false,
      });
    }

    return insights;
  }

  /**
   * Generate recommendations based on analysis
   */
  private generateRecommendations(
    insights: AnalysisInsight[],
    actionTypeBreakdown: ActionTypeAnalysis[],
    trends: TrendAnalysis
  ): string[] {
    const recommendations: string[] = [];

    // Add actionable insights as recommendations
    insights
      .filter(insight => insight.actionable && insight.recommendation)
      .forEach(insight => recommendations.push(insight.recommendation!));

    // Add general recommendations based on patterns
    const bestPerformingAction = actionTypeBreakdown
      .filter(a => a.totalCount >= 5)
      .sort((a, b) => b.successRate - a.successRate)[0];

    if (bestPerformingAction) {
      recommendations.push(
        `Consider prioritizing ${bestPerformingAction.actionType} actions (${bestPerformingAction.successRate.toFixed(1)}% success rate)`
      );
    }

    // Trend-based recommendations
    if (trends.costSavingsTrend.length >= 2) {
      const recentTrend = trends.costSavingsTrend.slice(-2);
      if (recentTrend[1].change > 20) {
        recommendations.push('Cost savings are trending upward - consider expanding automation scope');
      } else if (recentTrend[1].change < -20) {
        recommendations.push('Cost savings are declining - review and update cost optimization strategies');
      }
    }

    return recommendations.length > 0 ? recommendations : ['Continue monitoring and collecting data for better insights'];
  }

  /**
   * Helper methods
   */
  private inferResourceType(resourceId: string): string {
    if (resourceId.startsWith('i-')) return 'EC2';
    if (resourceId.startsWith('db-')) return 'RDS';
    if (resourceId.startsWith('vol-')) return 'EBS';
    if (resourceId.includes('lambda')) return 'Lambda';
    if (resourceId.includes('ecs')) return 'ECS';
    return 'Unknown';
  }

  private generateActionTypeRecommendations(
    actionType: string,
    successRate: number,
    commonIssues: string[],
    averagePerformanceImpact: number
  ): string[] {
    const recommendations: string[] = [];

    if (successRate < 70) {
      recommendations.push('Improve pre-action validation and risk assessment');
    }

    if (commonIssues.length > 0) {
      recommendations.push(`Address common issues: ${commonIssues.slice(0, 2).join(', ')}`);
    }

    if (averagePerformanceImpact < -0.2) {
      recommendations.push('Review performance impact thresholds and monitoring');
    }

    return recommendations;
  }

  private groupOutcomesByWeek(
    outcomes: OutcomeMetrics[],
    startDate: Date,
    endDate: Date
  ): Map<string, OutcomeMetrics[]> {
    const weeklyData = new Map<string, OutcomeMetrics[]>();

    outcomes.forEach(outcome => {
      const weekStart = this.getWeekStart(outcome.executedAt);
      const weekKey = weekStart.toISOString().split('T')[0];
      
      if (!weeklyData.has(weekKey)) {
        weeklyData.set(weekKey, []);
      }
      weeklyData.get(weekKey)!.push(outcome);
    });

    return weeklyData;
  }

  private getWeekStart(date: Date): Date {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day;
    return new Date(d.setDate(diff));
  }

  private calculateSuccessRateTrend(weeklyData: Map<string, OutcomeMetrics[]>): TrendData[] {
    const trend: TrendData[] = [];
    let previousRate = 0;

    Array.from(weeklyData.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([week, outcomes]) => {
        const successRate = outcomes.filter(o => o.successScore > 0.5).length / outcomes.length * 100;
        const change = previousRate > 0 ? ((successRate - previousRate) / previousRate) * 100 : 0;
        
        trend.push({
          period: week,
          value: successRate,
          change,
        });
        
        previousRate = successRate;
      });

    return trend;
  }

  private calculateCostSavingsTrend(weeklyData: Map<string, OutcomeMetrics[]>): TrendData[] {
    const trend: TrendData[] = [];
    let previousSavings = 0;

    Array.from(weeklyData.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([week, outcomes]) => {
        const totalSavings = outcomes.reduce((sum, o) => sum + (o.costImpact.actualSavings || 0), 0);
        const change = previousSavings !== 0 ? ((totalSavings - previousSavings) / Math.abs(previousSavings)) * 100 : 0;
        
        trend.push({
          period: week,
          value: totalSavings,
          change,
        });
        
        previousSavings = totalSavings;
      });

    return trend;
  }

  private calculatePerformanceTrend(weeklyData: Map<string, OutcomeMetrics[]>): TrendData[] {
    const trend: TrendData[] = [];
    let previousScore = 0;

    Array.from(weeklyData.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([week, outcomes]) => {
        const averageScore = outcomes.reduce((sum, o) => sum + o.successScore, 0) / outcomes.length * 100;
        const change = previousScore > 0 ? ((averageScore - previousScore) / previousScore) * 100 : 0;
        
        trend.push({
          period: week,
          value: averageScore,
          change,
        });
        
        previousScore = averageScore;
      });

    return trend;
  }

  private calculateVolumeTrend(weeklyData: Map<string, OutcomeMetrics[]>): TrendData[] {
    const trend: TrendData[] = [];
    let previousVolume = 0;

    Array.from(weeklyData.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([week, outcomes]) => {
        const volume = outcomes.length;
        const change = previousVolume > 0 ? ((volume - previousVolume) / previousVolume) * 100 : 0;
        
        trend.push({
          period: week,
          value: volume,
          change,
        });
        
        previousVolume = volume;
      });

    return trend;
  }

  private identifySeasonalPatterns(outcomes: OutcomeMetrics[]): SeasonalPattern[] {
    // Simplified seasonal pattern detection
    const patterns: SeasonalPattern[] = [];

    // Group by day of week
    const dayOfWeekData = new Map<number, OutcomeMetrics[]>();
    outcomes.forEach(outcome => {
      const dayOfWeek = outcome.executedAt.getDay();
      if (!dayOfWeekData.has(dayOfWeek)) {
        dayOfWeekData.set(dayOfWeek, []);
      }
      dayOfWeekData.get(dayOfWeek)!.push(outcome);
    });

    // Analyze day of week patterns
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const averageSuccessRate = outcomes.filter(o => o.successScore > 0.5).length / outcomes.length;

    dayOfWeekData.forEach((dayOutcomes, dayOfWeek) => {
      const daySuccessRate = dayOutcomes.filter(o => o.successScore > 0.5).length / dayOutcomes.length;
      const impact = (daySuccessRate - averageSuccessRate) * 100;
      
      if (Math.abs(impact) > 10 && dayOutcomes.length >= 5) {
        patterns.push({
          pattern: `${dayNames[dayOfWeek]} Pattern`,
          description: `Actions on ${dayNames[dayOfWeek]} show ${impact > 0 ? 'better' : 'worse'} than average performance`,
          impact,
          confidence: Math.min(0.9, dayOutcomes.length / 20), // Higher confidence with more data
        });
      }
    });

    return patterns;
  }

  private detectAnomalies(outcomes: OutcomeMetrics[]): string[] {
    const anomalies: string[] = [];

    // Detect unusually high or low success scores
    const successScores = outcomes.map(o => o.successScore);
    const mean = successScores.reduce((sum, score) => sum + score, 0) / successScores.length;
    const stdDev = Math.sqrt(successScores.reduce((sum, score) => sum + Math.pow(score - mean, 2), 0) / successScores.length);

    const outliers = outcomes.filter(o => Math.abs(o.successScore - mean) > 2 * stdDev);
    if (outliers.length > 0) {
      anomalies.push(`${outliers.length} outcomes with unusual success scores detected`);
    }

    // Detect unusual cost impacts
    const costImpacts = outcomes.map(o => o.costImpact.actualSavings || 0);
    const costMean = costImpacts.reduce((sum, cost) => sum + cost, 0) / costImpacts.length;
    const costStdDev = Math.sqrt(costImpacts.reduce((sum, cost) => sum + Math.pow(cost - costMean, 2), 0) / costImpacts.length);

    const costOutliers = outcomes.filter(o => Math.abs((o.costImpact.actualSavings || 0) - costMean) > 2 * costStdDev);
    if (costOutliers.length > 0) {
      anomalies.push(`${costOutliers.length} outcomes with unusual cost impacts detected`);
    }

    return anomalies;
  }

  private async storeAnalysis(analysis: HistoricalAnalysis): Promise<void> {
    try {
      const item = {
        analysisId: analysis.analysisId,
        timeRange: {
          start: analysis.timeRange.start.toISOString(),
          end: analysis.timeRange.end.toISOString(),
          periodDays: analysis.timeRange.periodDays,
        },
        totalActions: analysis.totalActions,
        successfulActions: analysis.successfulActions,
        failedActions: analysis.failedActions,
        overallSuccessRate: analysis.overallSuccessRate,
        totalCostSavings: analysis.totalCostSavings,
        averagePerformanceScore: analysis.averagePerformanceScore,
        actionTypeBreakdown: analysis.actionTypeBreakdown,
        resourceTypeBreakdown: analysis.resourceTypeBreakdown,
        trends: analysis.trends,
        insights: analysis.insights,
        recommendations: analysis.recommendations,
        generatedAt: analysis.generatedAt.toISOString(),
        ttl: Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60), // 90 days TTL
      };

      await this.docClient.send(new QueryCommand({
        TableName: this.analysisTableName,
        Item: item,
      }));
    } catch (error) {
      console.error('Error storing historical analysis:', error);
    }
  }
}