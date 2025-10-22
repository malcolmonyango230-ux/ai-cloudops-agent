import { Handler, Context } from 'aws-lambda';
import { 
  CostExplorerClient, 
  GetCostAndUsageCommand,
  GetUsageReportCommand,
  GetReservationCoverageCommand,
  GetReservationPurchaseRecommendationCommand,
  GetReservationUtilizationCommand,
  Dimension,
  Granularity,
  GroupDefinition,
  MetricType
} from '@aws-sdk/client-cost-explorer';
import { DatabaseService } from '../../lib/database';
import { SchemaValidator } from '../../lib/schema-validator';
import { 
  ScheduledEvent, 
  CostData,
  DetailedCostData,
  CostBreakdown,
  CostTrend,
  CostForecast,
  ResourceMetrics,
  CloudOpsError 
} from '../../types';

interface CostDataPoint {
  timePeriod: {
    start: string;
    end: string;
  };
  total: Record<string, { amount: string; unit: string }>;
  groups?: Array<{
    keys: string[];
    metrics: Record<string, { amount: string; unit: string }>;
  }>;
}

interface ResourceCostInfo {
  resourceId: string;
  resourceType: string;
  service: string;
  region: string;
  accountId: string;
  costData: DetailedCostData;
  tags: Record<string, string>;
}

export class CostCollector {
  private costExplorerClient: CostExplorerClient;
  private dbService: DatabaseService;
  private region: string;
  private accountId: string;

  // Service mapping for different resource types
  private static readonly SERVICE_MAPPING: Record<string, string> = {
    'EC2Instance': 'Amazon Elastic Compute Cloud - Compute',
    'RDSInstance': 'Amazon Relational Database Service',
    'LambdaFunction': 'AWS Lambda',
    'S3Bucket': 'Amazon Simple Storage Service',
    'ECSService': 'Amazon EC2 Container Service',
    'ECSCluster': 'Amazon EC2 Container Service'
  };

  // Cost metrics to collect
  private static readonly COST_METRICS: MetricType[] = [
    'BlendedCost',
    'UnblendedCost',
    'UsageQuantity',
    'NormalizedUsageAmount'
  ];

  constructor() {
    this.region = process.env.AWS_REGION || 'us-east-1';
    this.accountId = process.env.AWS_ACCOUNT_ID || 'unknown';
    
    this.costExplorerClient = new CostExplorerClient({ region: 'us-east-1' }); // Cost Explorer is only in us-east-1
    this.dbService = new DatabaseService();
  }

  async collectCostData(): Promise<void> {
    console.log('Starting cost data collection...');
    
    try {
      // Collect cost data for different time periods
      const dailyCosts = await this.collectDailyCosts();
      const monthlyCosts = await this.collectMonthlyCosts();
      const serviceCosts = await this.collectServiceCosts();
      const reservationData = await this.collectReservationData();
      
      // Process and store cost data
      await this.processCostData(dailyCosts, monthlyCosts, serviceCosts, reservationData);
      
      console.log('Cost data collection completed successfully');
      
    } catch (error) {
      console.error('Error collecting cost data:', error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new CloudOpsError(
        'Failed to collect cost data',
        'COST_COLLECTION_ERROR',
        undefined,
        { error: errorMessage }
      );
    }
  }

  private async collectDailyCosts(): Promise<CostDataPoint[]> {
    console.log('Collecting daily cost data...');
    
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30); // Last 30 days
    
    const command = new GetCostAndUsageCommand({
      TimePeriod: {
        Start: startDate.toISOString().split('T')[0],
        End: endDate.toISOString().split('T')[0]
      },
      Granularity: Granularity.DAILY,
      Metrics: CostCollector.COST_METRICS,
      GroupBy: [
        {
          Type: 'DIMENSION',
          Key: 'SERVICE'
        },
        {
          Type: 'DIMENSION',
          Key: 'REGION'
        }
      ]
    });
    
    const result = await this.costExplorerClient.send(command);
    return result.ResultsByTime || [];
  }

  private async collectMonthlyCosts(): Promise<CostDataPoint[]> {
    console.log('Collecting monthly cost data...');
    
    const endDate = new Date();
    const startDate = new Date();
    startDate.setMonth(startDate.getMonth() - 12); // Last 12 months
    
    const command = new GetCostAndUsageCommand({
      TimePeriod: {
        Start: startDate.toISOString().split('T')[0],
        End: endDate.toISOString().split('T')[0]
      },
      Granularity: Granularity.MONTHLY,
      Metrics: CostCollector.COST_METRICS,
      GroupBy: [
        {
          Type: 'DIMENSION',
          Key: 'SERVICE'
        }
      ]
    });
    
    const result = await this.costExplorerClient.send(command);
    return result.ResultsByTime || [];
  }

  private async collectServiceCosts(): Promise<CostDataPoint[]> {
    console.log('Collecting service-level cost data...');
    
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 7); // Last 7 days
    
    const command = new GetCostAndUsageCommand({
      TimePeriod: {
        Start: startDate.toISOString().split('T')[0],
        End: endDate.toISOString().split('T')[0]
      },
      Granularity: Granularity.DAILY,
      Metrics: CostCollector.COST_METRICS,
      GroupBy: [
        {
          Type: 'DIMENSION',
          Key: 'SERVICE'
        },
        {
          Type: 'DIMENSION',
          Key: 'USAGE_TYPE'
        },
        {
          Type: 'DIMENSION',
          Key: 'INSTANCE_TYPE'
        }
      ]
    });
    
    const result = await this.costExplorerClient.send(command);
    return result.ResultsByTime || [];
  }

  private async collectReservationData(): Promise<any> {
    console.log('Collecting reservation data...');
    
    try {
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 30);
      
      // Get reservation coverage
      const coverageCommand = new GetReservationCoverageCommand({
        TimePeriod: {
          Start: startDate.toISOString().split('T')[0],
          End: endDate.toISOString().split('T')[0]
        },
        Granularity: Granularity.MONTHLY
      });
      
      const coverage = await this.costExplorerClient.send(coverageCommand);
      
      // Get reservation utilization
      const utilizationCommand = new GetReservationUtilizationCommand({
        TimePeriod: {
          Start: startDate.toISOString().split('T')[0],
          End: endDate.toISOString().split('T')[0]
        },
        Granularity: Granularity.MONTHLY
      });
      
      const utilization = await this.costExplorerClient.send(utilizationCommand);
      
      // Get purchase recommendations
      const recommendationCommand = new GetReservationPurchaseRecommendationCommand({
        Service: 'Amazon Elastic Compute Cloud - Compute',
        LookbackPeriodInDays: 'THIRTY_DAYS',
        TermInYears: 'ONE_YEAR',
        PaymentOption: 'PARTIAL_UPFRONT'
      });
      
      const recommendations = await this.costExplorerClient.send(recommendationCommand);
      
      return {
        coverage: coverage.CoveragesByTime || [],
        utilization: utilization.UtilizationsByTime || [],
        recommendations: recommendations.Recommendations || []
      };
      
    } catch (error) {
      console.error('Error collecting reservation data:', error);
      return {
        coverage: [],
        utilization: [],
        recommendations: []
      };
    }
  }

  private async processCostData(
    dailyCosts: CostDataPoint[],
    monthlyCosts: CostDataPoint[],
    serviceCosts: CostDataPoint[],
    reservationData: any
  ): Promise<void> {
    console.log('Processing cost data...');
    
    // Process daily costs and create trends
    const costTrends = this.calculateCostTrends(dailyCosts);
    
    // Process monthly costs for forecasting
    const costForecasts = this.calculateCostForecasts(monthlyCosts);
    
    // Process service costs for breakdown
    const serviceBreakdowns = this.calculateServiceBreakdowns(serviceCosts);
    
    // Create resource-level cost data
    const resourceCosts = await this.createResourceCostData(
      serviceCosts,
      costTrends,
      costForecasts,
      serviceBreakdowns
    );
    
    // Store cost data
    await this.storeCostData(resourceCosts);
    
    // Store reservation insights
    await this.storeReservationInsights(reservationData);
    
    console.log(`Processed cost data for ${resourceCosts.length} resources`);
  }

  private calculateCostTrends(dailyCosts: CostDataPoint[]): CostTrend[] {
    const trends: CostTrend[] = [];
    
    // Group costs by service and calculate trends
    const serviceGroups: Record<string, CostDataPoint[]> = {};
    
    for (const costPoint of dailyCosts) {
      if (costPoint.groups) {
        for (const group of costPoint.groups) {
          const service = group.keys[0] || 'Unknown';
          if (!serviceGroups[service]) {
            serviceGroups[service] = [];
          }
          serviceGroups[service].push(costPoint);
        }
      }
    }
    
    // Calculate trends for each service
    for (const [service, costs] of Object.entries(serviceGroups)) {
      if (costs.length >= 2) {
        const latestCost = this.extractCostAmount(costs[costs.length - 1]);
        const previousCost = this.extractCostAmount(costs[costs.length - 2]);
        
        const changePercent = previousCost > 0 
          ? ((latestCost - previousCost) / previousCost) * 100 
          : 0;
        
        trends.push({
          period: costs[costs.length - 1].timePeriod.start,
          amount: latestCost,
          changePercent
        });
      }
    }
    
    return trends;
  }

  private calculateCostForecasts(monthlyCosts: CostDataPoint[]): CostForecast[] {
    const forecasts: CostForecast[] = [];
    
    if (monthlyCosts.length >= 3) {
      // Simple linear regression for forecasting
      const amounts = monthlyCosts.map(cost => this.extractCostAmount(cost));
      const avgGrowth = this.calculateAverageGrowth(amounts);
      
      const lastAmount = amounts[amounts.length - 1];
      const nextMonthForecast = lastAmount * (1 + avgGrowth);
      
      forecasts.push({
        period: this.getNextMonthPeriod(),
        predictedAmount: nextMonthForecast,
        confidence: this.calculateForecastConfidence(amounts),
        factors: ['Historical trend', 'Seasonal patterns']
      });
    }
    
    return forecasts;
  }

  private calculateServiceBreakdowns(serviceCosts: CostDataPoint[]): CostBreakdown[] {
    const breakdowns: CostBreakdown[] = [];
    const serviceTotals: Record<string, number> = {};
    let totalCost = 0;
    
    // Calculate totals by service
    for (const costPoint of serviceCosts) {
      if (costPoint.groups) {
        for (const group of costPoint.groups) {
          const service = group.keys[0] || 'Unknown';
          const amount = this.extractCostAmount({ total: group.metrics });
          
          serviceTotals[service] = (serviceTotals[service] || 0) + amount;
          totalCost += amount;
        }
      }
    }
    
    // Create breakdowns with percentages
    for (const [service, amount] of Object.entries(serviceTotals)) {
      breakdowns.push({
        service,
        amount,
        percentage: totalCost > 0 ? (amount / totalCost) * 100 : 0,
        unit: 'USD'
      });
    }
    
    return breakdowns.sort((a, b) => b.amount - a.amount);
  }

  private async createResourceCostData(
    serviceCosts: CostDataPoint[],
    trends: CostTrend[],
    forecasts: CostForecast[],
    breakdowns: CostBreakdown[]
  ): Promise<ResourceCostInfo[]> {
    const resourceCosts: ResourceCostInfo[] = [];
    
    // Get existing metrics to associate cost data with resources
    const existingMetrics = await this.getRecentResourceMetrics();
    
    for (const metrics of existingMetrics) {
      const service = CostCollector.SERVICE_MAPPING[metrics.resourceType];
      if (!service) continue;
      
      // Find relevant cost data for this resource
      const relevantBreakdown = breakdowns.filter(b => 
        b.service.includes(service.split(' - ')[0])
      );
      
      const dailyCost = this.estimateDailyCostForResource(
        metrics,
        serviceCosts,
        relevantBreakdown
      );
      
      const detailedCostData: DetailedCostData = {
        dailyCost,
        monthlyProjection: dailyCost * 30,
        currency: 'USD',
        usageType: this.inferUsageType(metrics),
        costBreakdown: relevantBreakdown,
        trends,
        forecasts
      };
      
      resourceCosts.push({
        resourceId: metrics.resourceId,
        resourceType: metrics.resourceType,
        service,
        region: metrics.region,
        accountId: metrics.accountId,
        costData: detailedCostData,
        tags: metrics.tags
      });
    }
    
    return resourceCosts;
  }

  private async getRecentResourceMetrics(): Promise<ResourceMetrics[]> {
    // This would typically query the metrics table for recent data
    // For now, return empty array - in real implementation, this would
    // query DynamoDB for recent metrics
    return [];
  }

  private estimateDailyCostForResource(
    metrics: ResourceMetrics,
    serviceCosts: CostDataPoint[],
    breakdowns: CostBreakdown[]
  ): number {
    // Simplified cost estimation based on resource type and usage
    const baselineCosts: Record<string, number> = {
      'EC2Instance': 2.50, // Average daily cost for t3.medium
      'RDSInstance': 5.00, // Average daily cost for db.t3.medium
      'LambdaFunction': 0.10, // Average daily cost for Lambda
      'S3Bucket': 0.50 // Average daily cost for S3
    };
    
    const baseCost = baselineCosts[metrics.resourceType] || 1.00;
    
    // Adjust based on actual usage metrics
    let adjustmentFactor = 1.0;
    
    if (metrics.metrics.cpuUtilization) {
      // Higher CPU utilization might indicate higher costs
      adjustmentFactor *= (metrics.metrics.cpuUtilization / 50); // Normalize around 50%
    }
    
    return baseCost * adjustmentFactor;
  }

  private inferUsageType(metrics: ResourceMetrics): string {
    // Infer usage type based on resource type and metrics
    const usageTypes: Record<string, string> = {
      'EC2Instance': 'BoxUsage:t3.medium', // Default, would be better to get from instance metadata
      'RDSInstance': 'InstanceUsage:db.t3.medium',
      'LambdaFunction': 'Request',
      'S3Bucket': 'StandardStorage'
    };
    
    return usageTypes[metrics.resourceType] || 'Unknown';
  }

  private async storeCostData(resourceCosts: ResourceCostInfo[]): Promise<void> {
    console.log(`Storing cost data for ${resourceCosts.length} resources...`);
    
    for (const resourceCost of resourceCosts) {
      try {
        // Update existing metrics with cost data or create new entries
        const resourceMetrics: ResourceMetrics = {
          resourceId: resourceCost.resourceId,
          resourceType: resourceCost.resourceType,
          timestamp: new Date(),
          region: resourceCost.region,
          accountId: resourceCost.accountId,
          metrics: {}, // Would include cost-related metrics
          tags: resourceCost.tags,
          costData: {
            dailyCost: resourceCost.costData.dailyCost,
            monthlyProjection: resourceCost.costData.monthlyProjection,
            currency: resourceCost.costData.currency,
            usageType: resourceCost.costData.usageType
          }
        };
        
        const validatedMetrics = SchemaValidator.validateResourceMetrics(resourceMetrics);
        await this.dbService.putMetrics(validatedMetrics);
        
      } catch (error) {
        console.error(`Error storing cost data for ${resourceCost.resourceId}:`, error);
        // Continue with other resources
      }
    }
  }

  private async storeReservationInsights(reservationData: any): Promise<void> {
    console.log('Storing reservation insights...');
    
    try {
      // Store reservation insights as audit log entries
      const logId = `reservation-insights-${Date.now()}`;
      
      await this.dbService.putAuditLog({
        logId,
        actionType: 'RESERVATION_ANALYSIS',
        resourceId: 'account-wide',
        userId: 'system:cost-collector',
        details: {
          coverage: reservationData.coverage,
          utilization: reservationData.utilization,
          recommendations: reservationData.recommendations,
          analysisDate: new Date().toISOString()
        },
        success: true
      });
      
    } catch (error) {
      console.error('Error storing reservation insights:', error);
    }
  }

  private extractCostAmount(costData: any): number {
    if (costData.total && costData.total.BlendedCost) {
      return parseFloat(costData.total.BlendedCost.amount) || 0;
    }
    return 0;
  }

  private calculateAverageGrowth(amounts: number[]): number {
    if (amounts.length < 2) return 0;
    
    let totalGrowth = 0;
    let validPeriods = 0;
    
    for (let i = 1; i < amounts.length; i++) {
      if (amounts[i - 1] > 0) {
        const growth = (amounts[i] - amounts[i - 1]) / amounts[i - 1];
        totalGrowth += growth;
        validPeriods++;
      }
    }
    
    return validPeriods > 0 ? totalGrowth / validPeriods : 0;
  }

  private calculateForecastConfidence(amounts: number[]): number {
    // Simple confidence calculation based on variance
    if (amounts.length < 3) return 0.5;
    
    const mean = amounts.reduce((sum, val) => sum + val, 0) / amounts.length;
    const variance = amounts.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / amounts.length;
    const stdDev = Math.sqrt(variance);
    
    // Lower variance = higher confidence
    const coefficientOfVariation = mean > 0 ? stdDev / mean : 1;
    return Math.max(0.1, Math.min(0.9, 1 - coefficientOfVariation));
  }

  private getNextMonthPeriod(): string {
    const nextMonth = new Date();
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    return nextMonth.toISOString().split('T')[0].substring(0, 7); // YYYY-MM format
  }
}

export const handler: Handler<ScheduledEvent, void> = async (event: ScheduledEvent, context: Context) => {
  console.log('Cost collector triggered:', JSON.stringify(event, null, 2));
  console.log('Lambda context:', {
    functionName: context.functionName,
    functionVersion: context.functionVersion,
    remainingTimeInMillis: context.getRemainingTimeInMillis()
  });
  
  const collector = new CostCollector();
  
  try {
    await collector.collectCostData();
    console.log('Cost data collection completed successfully');
  } catch (error) {
    console.error('Cost data collection failed:', error);
    throw error; // Re-throw to trigger Lambda error handling
  }
};