import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';
import { S3 } from '@aws-sdk/client-s3';
import { 
  CrossAccountReport,
  ConsolidatedMetrics,
  CrossAccountRecommendation,
  ReportSummary,
  ReportDetail,
  AccountConfiguration,
  ResourceMetrics,
  Decision,
  HealthIssue
} from '../types';
import { StructuredLogger } from '../lambda/monitoring/structured-logger';
import { CrossAccountManager } from './cross-account-manager';

export interface ReportGenerationOptions {
  reportType: 'COST_OPTIMIZATION' | 'PERFORMANCE' | 'SECURITY' | 'COMPLIANCE';
  accounts?: string[];
  environments?: string[];
  startDate?: Date;
  endDate?: Date;
  includeRecommendations?: boolean;
  aggregationLevel?: 'ACCOUNT' | 'ENVIRONMENT' | 'ORGANIZATION';
}

export interface MetricAggregationResult {
  totalValue: number;
  averageValue: number;
  minValue: number;
  maxValue: number;
  count: number;
  breakdown: Array<{
    accountId: string;
    environment: string;
    value: number;
    percentage: number;
  }>;
}

export class ConsolidatedReportingService {
  private dynamoClient: DynamoDBDocument;
  private s3Client: S3;
  private crossAccountManager: CrossAccountManager;
  private logger: StructuredLogger;

  constructor() {
    this.dynamoClient = DynamoDBDocument.from(new DynamoDB({}));
    this.s3Client = new S3({});
    this.crossAccountManager = new CrossAccountManager();
    this.logger = new StructuredLogger('ConsolidatedReporting');
  }

  /**
   * Generate consolidated report across multiple accounts
   */
  async generateConsolidatedReport(options: ReportGenerationOptions): Promise<CrossAccountReport> {
    const reportId = `report-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const generatedAt = new Date();

    this.logger.info('Starting consolidated report generation', {
      reportId,
      reportType: options.reportType,
      accounts: options.accounts?.length || 'all',
      environments: options.environments?.length || 'all'
    });

    try {
      // Get target accounts
      const targetAccounts = await this.getTargetAccounts(options.accounts, options.environments);
      
      if (targetAccounts.length === 0) {
        throw new Error('No target accounts found for report generation');
      }

      // Collect data from all accounts
      const accountData = await this.collectAccountData(targetAccounts, options);
      
      // Generate summary
      const summary = this.generateReportSummary(accountData, options.reportType);
      
      // Generate details
      const details = this.generateReportDetails(accountData, options.reportType);
      
      // Generate recommendations
      const recommendations = options.includeRecommendations 
        ? await this.generateCrossAccountRecommendations(accountData, options.reportType)
        : [];

      const report: CrossAccountReport = {
        reportId,
        reportType: options.reportType,
        generatedAt,
        accounts: targetAccounts.map(a => a.accountId),
        environments: [...new Set(targetAccounts.map(a => a.environment))],
        summary,
        details,
        recommendations
      };

      // Store report
      await this.storeReport(report);

      // Store report data in S3 for detailed analysis
      await this.storeReportDataInS3(report, accountData);

      this.logger.info('Consolidated report generated successfully', {
        reportId,
        accountCount: targetAccounts.length,
        recommendationCount: recommendations.length,
        totalCost: summary.totalCost,
        totalSavings: summary.totalSavings
      });

      return report;

    } catch (error) {
      this.logger.error('Failed to generate consolidated report', {
        reportId,
        reportType: options.reportType,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Aggregate metrics across accounts
   */
  async aggregateMetrics(
    metricName: string,
    resourceType?: string,
    accounts?: string[],
    environments?: string[],
    startDate?: Date,
    endDate?: Date
  ): Promise<MetricAggregationResult> {
    try {
      const targetAccounts = await this.getTargetAccounts(accounts, environments);
      const metrics: ConsolidatedMetrics[] = [];

      // Collect metrics from all accounts
      for (const account of targetAccounts) {
        const accountMetrics = await this.getAccountMetrics(
          account.accountId,
          account.environment,
          metricName,
          resourceType,
          startDate,
          endDate
        );
        metrics.push(...accountMetrics);
      }

      // Aggregate the metrics
      const values = metrics.map(m => m.aggregatedValue);
      const totalValue = values.reduce((sum, val) => sum + val, 0);
      const averageValue = values.length > 0 ? totalValue / values.length : 0;
      const minValue = values.length > 0 ? Math.min(...values) : 0;
      const maxValue = values.length > 0 ? Math.max(...values) : 0;

      // Create breakdown by account/environment
      const breakdown = targetAccounts.map(account => {
        const accountMetrics = metrics.filter(m => m.accountId === account.accountId);
        const accountTotal = accountMetrics.reduce((sum, m) => sum + m.aggregatedValue, 0);
        
        return {
          accountId: account.accountId,
          environment: account.environment,
          value: accountTotal,
          percentage: totalValue > 0 ? (accountTotal / totalValue) * 100 : 0
        };
      });

      return {
        totalValue,
        averageValue,
        minValue,
        maxValue,
        count: values.length,
        breakdown
      };

    } catch (error) {
      this.logger.error('Failed to aggregate metrics', {
        metricName,
        resourceType,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Get cost optimization savings across accounts
   */
  async getConsolidatedCostSavings(
    accounts?: string[],
    environments?: string[],
    startDate?: Date,
    endDate?: Date
  ): Promise<{
    totalSavings: number;
    potentialSavings: number;
    savingsByAccount: Array<{
      accountId: string;
      environment: string;
      actualSavings: number;
      potentialSavings: number;
      savingsPercentage: number;
    }>;
    savingsByCategory: Array<{
      category: string;
      savings: number;
      percentage: number;
    }>;
  }> {
    try {
      const targetAccounts = await this.getTargetAccounts(accounts, environments);
      let totalSavings = 0;
      let potentialSavings = 0;
      const savingsByAccount: any[] = [];
      const savingsCategories: Record<string, number> = {};

      for (const account of targetAccounts) {
        // Get executed decisions with savings
        const executedDecisions = await this.getExecutedDecisions(
          account.accountId,
          startDate,
          endDate
        );

        // Get pending recommendations
        const pendingRecommendations = await this.getPendingRecommendations(
          account.accountId,
          startDate,
          endDate
        );

        const accountActualSavings = executedDecisions
          .filter(d => d.outcome?.actualSavings)
          .reduce((sum, d) => sum + (d.outcome!.actualSavings || 0), 0);

        const accountPotentialSavings = pendingRecommendations
          .filter(d => d.estimatedSavings)
          .reduce((sum, d) => sum + (d.estimatedSavings || 0), 0);

        totalSavings += accountActualSavings;
        potentialSavings += accountPotentialSavings;

        savingsByAccount.push({
          accountId: account.accountId,
          environment: account.environment,
          actualSavings: accountActualSavings,
          potentialSavings: accountPotentialSavings,
          savingsPercentage: accountActualSavings > 0 ? 
            (accountActualSavings / (accountActualSavings + accountPotentialSavings)) * 100 : 0
        });

        // Categorize savings
        for (const decision of executedDecisions) {
          if (decision.outcome?.actualSavings) {
            const category = this.categorizeSavings(decision.recommendationType);
            savingsCategories[category] = (savingsCategories[category] || 0) + decision.outcome.actualSavings;
          }
        }
      }

      const savingsByCategory = Object.entries(savingsCategories).map(([category, savings]) => ({
        category,
        savings,
        percentage: totalSavings > 0 ? (savings / totalSavings) * 100 : 0
      }));

      return {
        totalSavings,
        potentialSavings,
        savingsByAccount,
        savingsByCategory
      };

    } catch (error) {
      this.logger.error('Failed to get consolidated cost savings', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Create unified dashboard data
   */
  async createUnifiedDashboardData(
    accounts?: string[],
    environments?: string[]
  ): Promise<{
    overview: {
      totalAccounts: number;
      totalResources: number;
      totalCost: number;
      totalSavings: number;
      healthScore: number;
    };
    environmentBreakdown: Array<{
      environment: string;
      accountCount: number;
      resourceCount: number;
      cost: number;
      savings: number;
      healthScore: number;
      criticalIssues: number;
    }>;
    topRecommendations: CrossAccountRecommendation[];
    recentActivity: Array<{
      timestamp: Date;
      accountId: string;
      environment: string;
      action: string;
      status: string;
      impact: string;
    }>;
    alerts: Array<{
      severity: string;
      message: string;
      accountId: string;
      environment: string;
      timestamp: Date;
    }>;
  }> {
    try {
      const targetAccounts = await this.getTargetAccounts(accounts, environments);
      
      // Generate overview
      const costSavings = await this.getConsolidatedCostSavings(accounts, environments);
      const resourceMetrics = await this.aggregateMetrics('ResourceCount', undefined, accounts, environments);
      
      const overview = {
        totalAccounts: targetAccounts.length,
        totalResources: resourceMetrics.totalValue,
        totalCost: costSavings.totalSavings + costSavings.potentialSavings, // Simplified
        totalSavings: costSavings.totalSavings,
        healthScore: await this.calculateOverallHealthScore(targetAccounts)
      };

      // Environment breakdown
      const environmentBreakdown = await this.createEnvironmentBreakdown(targetAccounts);

      // Top recommendations
      const topRecommendations = await this.getTopCrossAccountRecommendations(accounts, environments, 10);

      // Recent activity
      const recentActivity = await this.getRecentActivity(accounts, environments, 20);

      // Alerts
      const alerts = await this.getActiveAlerts(accounts, environments, 50);

      return {
        overview,
        environmentBreakdown,
        topRecommendations,
        recentActivity,
        alerts
      };

    } catch (error) {
      this.logger.error('Failed to create unified dashboard data', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Get target accounts based on filters
   */
  private async getTargetAccounts(
    accountIds?: string[],
    environments?: string[]
  ): Promise<AccountConfiguration[]> {
    const allAccounts = await this.crossAccountManager.listRegisteredAccounts();
    
    return allAccounts.filter(account => {
      if (accountIds && !accountIds.includes(account.accountId)) {
        return false;
      }
      if (environments && !environments.includes(account.environment)) {
        return false;
      }
      return account.isActive;
    });
  }

  /**
   * Collect data from accounts
   */
  private async collectAccountData(
    accounts: AccountConfiguration[],
    options: ReportGenerationOptions
  ): Promise<Map<string, any>> {
    const accountData = new Map();

    for (const account of accounts) {
      try {
        const data: any = {
          account,
          metrics: await this.getAccountMetrics(
            account.accountId,
            account.environment,
            'all',
            undefined,
            options.startDate,
            options.endDate
          ),
          decisions: await this.getExecutedDecisions(
            account.accountId,
            options.startDate,
            options.endDate
          ),
          recommendations: await this.getPendingRecommendations(
            account.accountId,
            options.startDate,
            options.endDate
          )
        };

        // Add report-type specific data
        switch (options.reportType) {
          case 'COST_OPTIMIZATION':
            data.costData = await this.getCostOptimizationData(account.accountId);
            break;
          case 'PERFORMANCE':
            data.performanceData = await this.getPerformanceData(account.accountId);
            break;
          case 'SECURITY':
            data.securityData = await this.getSecurityData(account.accountId);
            break;
          case 'COMPLIANCE':
            data.complianceData = await this.getComplianceData(account.accountId);
            break;
        }

        accountData.set(account.accountId, data);
      } catch (error) {
        this.logger.warn('Failed to collect data for account', {
          accountId: account.accountId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    return accountData;
  }

  /**
   * Generate report summary
   */
  private generateReportSummary(
    accountData: Map<string, any>,
    reportType: string
  ): ReportSummary {
    let totalCost = 0;
    let totalSavings = 0;
    let criticalIssues = 0;
    let optimizationOpportunities = 0;

    for (const [accountId, data] of accountData) {
      // Calculate costs and savings
      const accountSavings = data.decisions
        .filter((d: Decision) => d.outcome?.actualSavings)
        .reduce((sum: number, d: Decision) => sum + (d.outcome!.actualSavings || 0), 0);
      
      const potentialSavings = data.recommendations
        .filter((r: Decision) => r.estimatedSavings)
        .reduce((sum: number, r: Decision) => sum + (r.estimatedSavings || 0), 0);

      totalSavings += accountSavings;
      totalCost += accountSavings + potentialSavings; // Simplified calculation

      // Count issues and opportunities
      criticalIssues += data.recommendations.filter((r: Decision) => r.riskLevel === 'CRITICAL').length;
      optimizationOpportunities += data.recommendations.length;
    }

    return {
      totalAccounts: accountData.size,
      totalResources: Array.from(accountData.values())
        .reduce((sum, data) => sum + data.metrics.length, 0),
      totalCost,
      totalSavings,
      criticalIssues,
      optimizationOpportunities
    };
  }

  /**
   * Generate report details
   */
  private generateReportDetails(
    accountData: Map<string, any>,
    reportType: string
  ): ReportDetail[] {
    const details: ReportDetail[] = [];

    for (const [accountId, data] of accountData) {
      const accountSavings = data.decisions
        .filter((d: Decision) => d.outcome?.actualSavings)
        .reduce((sum: number, d: Decision) => sum + (d.outcome!.actualSavings || 0), 0);

      const potentialSavings = data.recommendations
        .filter((r: Decision) => r.estimatedSavings)
        .reduce((sum: number, r: Decision) => sum + (r.estimatedSavings || 0), 0);

      const issues: HealthIssue[] = data.recommendations
        .filter((r: Decision) => r.riskLevel === 'HIGH' || r.riskLevel === 'CRITICAL')
        .map((r: Decision) => ({
          severity: r.riskLevel as any,
          category: this.categorizeRecommendation(r.recommendationType) as any,
          description: r.estimatedImpact,
          detectedAt: r.createdAt,
          affectedMetrics: [r.resourceId]
        }));

      details.push({
        accountId,
        environment: data.account.environment,
        resourceCount: data.metrics.length,
        cost: accountSavings + potentialSavings,
        savings: accountSavings,
        issues,
        topRecommendations: data.recommendations
          .slice(0, 5)
          .map((r: Decision) => r.recommendationType)
      });
    }

    return details;
  }

  /**
   * Generate cross-account recommendations
   */
  private async generateCrossAccountRecommendations(
    accountData: Map<string, any>,
    reportType: string
  ): Promise<CrossAccountRecommendation[]> {
    const recommendations: CrossAccountRecommendation[] = [];

    // Analyze patterns across accounts
    const allRecommendations = Array.from(accountData.values())
      .flatMap(data => data.recommendations);

    // Group by recommendation type
    const recommendationGroups = new Map<string, Decision[]>();
    for (const rec of allRecommendations) {
      const group = recommendationGroups.get(rec.recommendationType) || [];
      group.push(rec);
      recommendationGroups.set(rec.recommendationType, group);
    }

    // Generate cross-account recommendations
    for (const [type, recs] of recommendationGroups) {
      if (recs.length >= 2) { // Only if pattern exists across multiple accounts
        const totalSavings = recs.reduce((sum, r) => sum + (r.estimatedSavings || 0), 0);
        const avgConfidence = recs.reduce((sum, r) => sum + r.confidenceScore, 0) / recs.length;
        const affectedAccounts = [...new Set(recs.map(r => r.resourceId.split('#')[0]))];

        recommendations.push({
          recommendationId: `cross-${type}-${Date.now()}`,
          type,
          scope: affectedAccounts.length > 1 ? 'CROSS_ACCOUNT' : 'SINGLE_ACCOUNT',
          affectedAccounts,
          estimatedSavings: totalSavings,
          confidenceScore: avgConfidence,
          priority: this.calculatePriority(totalSavings, avgConfidence, recs.length),
          description: `${type} optimization opportunity across ${affectedAccounts.length} accounts`,
          actionRequired: `Implement ${type} optimization across affected accounts`,
          riskAssessment: this.assessCrossAccountRisk(recs)
        });
      }
    }

    return recommendations.sort((a, b) => b.estimatedSavings - a.estimatedSavings);
  }

  /**
   * Store report in DynamoDB
   */
  private async storeReport(report: CrossAccountReport): Promise<void> {
    await this.dynamoClient.put({
      TableName: process.env.REPORTS_TABLE_NAME!,
      Item: {
        ...report,
        pk: `REPORT#${report.reportId}`,
        sk: 'METADATA',
        gsi1pk: `TYPE#${report.reportType}`,
        gsi1sk: report.generatedAt.toISOString(),
        ttl: Math.floor(Date.now() / 1000) + (365 * 24 * 60 * 60) // 1 year retention
      }
    });
  }

  /**
   * Store detailed report data in S3
   */
  private async storeReportDataInS3(
    report: CrossAccountReport,
    accountData: Map<string, any>
  ): Promise<void> {
    const s3Key = `reports/${report.reportType}/${report.reportId}/data.json`;
    
    const detailedData = {
      report,
      accountData: Object.fromEntries(accountData)
    };

    await this.s3Client.putObject({
      Bucket: process.env.REPORTS_BUCKET_NAME!,
      Key: s3Key,
      Body: JSON.stringify(detailedData, null, 2),
      ContentType: 'application/json'
    });
  }

  // Helper methods (simplified implementations)
  private async getAccountMetrics(accountId: string, environment: string, metricName: string, resourceType?: string, startDate?: Date, endDate?: Date): Promise<ConsolidatedMetrics[]> {
    // Simplified implementation - would query actual metrics
    return [];
  }

  private async getExecutedDecisions(accountId: string, startDate?: Date, endDate?: Date): Promise<Decision[]> {
    // Simplified implementation - would query decisions table
    return [];
  }

  private async getPendingRecommendations(accountId: string, startDate?: Date, endDate?: Date): Promise<Decision[]> {
    // Simplified implementation - would query recommendations table
    return [];
  }

  private async getCostOptimizationData(accountId: string): Promise<any> {
    return {};
  }

  private async getPerformanceData(accountId: string): Promise<any> {
    return {};
  }

  private async getSecurityData(accountId: string): Promise<any> {
    return {};
  }

  private async getComplianceData(accountId: string): Promise<any> {
    return {};
  }

  private categorizeSavings(recommendationType: string): string {
    if (recommendationType.includes('EC2')) return 'Compute';
    if (recommendationType.includes('RDS')) return 'Database';
    if (recommendationType.includes('S3')) return 'Storage';
    return 'Other';
  }

  private categorizeRecommendation(recommendationType: string): string {
    if (recommendationType.includes('COST')) return 'COST';
    if (recommendationType.includes('PERFORMANCE')) return 'PERFORMANCE';
    if (recommendationType.includes('SECURITY')) return 'SECURITY';
    return 'COMPLIANCE';
  }

  private calculatePriority(savings: number, confidence: number, count: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    const score = (savings / 1000) + (confidence * 10) + count;
    if (score > 50) return 'CRITICAL';
    if (score > 25) return 'HIGH';
    if (score > 10) return 'MEDIUM';
    return 'LOW';
  }

  private assessCrossAccountRisk(recommendations: Decision[]): string {
    const highRiskCount = recommendations.filter(r => r.riskLevel === 'HIGH' || r.riskLevel === 'CRITICAL').length;
    const riskPercentage = (highRiskCount / recommendations.length) * 100;
    
    if (riskPercentage > 50) return 'High risk - requires careful coordination';
    if (riskPercentage > 25) return 'Medium risk - standard approval process';
    return 'Low risk - can proceed with normal workflow';
  }

  private async calculateOverallHealthScore(accounts: AccountConfiguration[]): Promise<number> {
    // Simplified health score calculation
    return 85;
  }

  private async createEnvironmentBreakdown(accounts: AccountConfiguration[]): Promise<any[]> {
    // Simplified environment breakdown
    return [];
  }

  private async getTopCrossAccountRecommendations(accounts?: string[], environments?: string[], limit?: number): Promise<CrossAccountRecommendation[]> {
    // Simplified implementation
    return [];
  }

  private async getRecentActivity(accounts?: string[], environments?: string[], limit?: number): Promise<any[]> {
    // Simplified implementation
    return [];
  }

  private async getActiveAlerts(accounts?: string[], environments?: string[], limit?: number): Promise<any[]> {
    // Simplified implementation
    return [];
  }
}