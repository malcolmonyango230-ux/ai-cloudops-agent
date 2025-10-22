import { CostExplorerClient, GetCostAndUsageCommand, GetUsageReportCommand } from '@aws-sdk/client-cost-explorer';
import { EC2Client, DescribeInstancesCommand } from '@aws-sdk/client-ec2';
import { RDSClient, DescribeDBInstancesCommand } from '@aws-sdk/client-rds';
import { Decision } from '../../types';

export interface CostSavingsAnalysis {
  decisionId: string;
  resourceId: string;
  actionType: string;
  estimatedSavings: number;
  actualSavings: number;
  savingsAccuracy: number;
  costBreakdown: CostBreakdown;
  projectedAnnualSavings: number;
  roi: number; // Return on investment
  paybackPeriod: number; // Days to recover any implementation costs
  currency: string;
  analysisDate: Date;
}

export interface CostBreakdown {
  computeCosts: CostComponent;
  storageCosts: CostComponent;
  networkCosts: CostComponent;
  otherCosts: CostComponent;
  totalBefore: number;
  totalAfter: number;
  totalSavings: number;
}

export interface CostComponent {
  before: number;
  after: number;
  savings: number;
  percentage: number;
}

export class CostSavingsCalculator {
  private costExplorerClient: CostExplorerClient;
  private ec2Client: EC2Client;
  private rdsClient: RDSClient;

  constructor() {
    this.costExplorerClient = new CostExplorerClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.ec2Client = new EC2Client({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.rdsClient = new RDSClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
  }

  /**
   * Calculate comprehensive cost savings analysis for a decision
   */
  async calculateCostSavings(
    decision: Decision,
    monitoringPeriodDays: number = 7
  ): Promise<CostSavingsAnalysis> {
    if (!decision.executedAt) {
      throw new Error('Decision must be executed to calculate actual savings');
    }

    const endDate = new Date();
    const startDate = new Date(decision.executedAt);
    const preActionEndDate = new Date(decision.executedAt);
    const preActionStartDate = new Date(preActionEndDate.getTime() - (monitoringPeriodDays * 24 * 60 * 60 * 1000));

    // Get cost data for before and after periods
    const beforeCosts = await this.getCostData(preActionStartDate, preActionEndDate, decision.resourceId);
    const afterCosts = await this.getCostData(startDate, endDate, decision.resourceId);

    // Calculate cost breakdown
    const costBreakdown = this.calculateCostBreakdown(beforeCosts, afterCosts);

    // Calculate actual savings
    const actualSavings = costBreakdown.totalSavings;
    const estimatedSavings = decision.estimatedSavings || 0;
    const savingsAccuracy = estimatedSavings > 0 ? (actualSavings / estimatedSavings) * 100 : 0;

    // Project annual savings
    const dailySavings = actualSavings / monitoringPeriodDays;
    const projectedAnnualSavings = dailySavings * 365;

    // Calculate ROI (assuming minimal implementation costs for automated actions)
    const implementationCost = this.estimateImplementationCost(decision.recommendationType);
    const roi = implementationCost > 0 ? (projectedAnnualSavings / implementationCost) * 100 : Infinity;
    const paybackPeriod = implementationCost > 0 ? implementationCost / dailySavings : 0;

    return {
      decisionId: decision.decisionId,
      resourceId: decision.resourceId,
      actionType: decision.recommendationType,
      estimatedSavings,
      actualSavings,
      savingsAccuracy,
      costBreakdown,
      projectedAnnualSavings,
      roi,
      paybackPeriod,
      currency: 'USD',
      analysisDate: new Date(),
    };
  }

  /**
   * Get detailed cost data for a specific time period
   */
  private async getCostData(
    startDate: Date,
    endDate: Date,
    resourceId: string
  ): Promise<any> {
    try {
      const response = await this.costExplorerClient.send(new GetCostAndUsageCommand({
        TimePeriod: {
          Start: startDate.toISOString().split('T')[0],
          End: endDate.toISOString().split('T')[0],
        },
        Granularity: 'DAILY',
        Metrics: ['BlendedCost', 'UsageQuantity'],
        GroupBy: [
          {
            Type: 'DIMENSION',
            Key: 'SERVICE',
          },
          {
            Type: 'DIMENSION',
            Key: 'USAGE_TYPE',
          },
        ],
        // Note: In a real implementation, you'd need to filter by specific resource
        // This is a simplified version
      }));

      return this.processCostExplorerResponse(response);
    } catch (error) {
      console.error('Error fetching cost data:', error);
      return this.getDefaultCostData();
    }
  }

  /**
   * Process Cost Explorer response into structured cost data
   */
  private processCostExplorerResponse(response: any): any {
    const costData = {
      compute: 0,
      storage: 0,
      network: 0,
      other: 0,
      total: 0,
    };

    if (response.ResultsByTime) {
      for (const timeResult of response.ResultsByTime) {
        if (timeResult.Groups) {
          for (const group of timeResult.Groups) {
            const service = group.Keys[0];
            const usageType = group.Keys[1];
            const cost = parseFloat(group.Metrics.BlendedCost.Amount);

            // Categorize costs by service and usage type
            if (service === 'Amazon Elastic Compute Cloud - Compute') {
              costData.compute += cost;
            } else if (service.includes('Storage') || usageType.includes('Storage')) {
              costData.storage += cost;
            } else if (usageType.includes('DataTransfer') || usageType.includes('Network')) {
              costData.network += cost;
            } else {
              costData.other += cost;
            }

            costData.total += cost;
          }
        }
      }
    }

    return costData;
  }

  /**
   * Calculate detailed cost breakdown comparing before and after
   */
  private calculateCostBreakdown(beforeCosts: any, afterCosts: any): CostBreakdown {
    const computeComponent: CostComponent = {
      before: beforeCosts.compute,
      after: afterCosts.compute,
      savings: beforeCosts.compute - afterCosts.compute,
      percentage: beforeCosts.compute > 0 ? ((beforeCosts.compute - afterCosts.compute) / beforeCosts.compute) * 100 : 0,
    };

    const storageComponent: CostComponent = {
      before: beforeCosts.storage,
      after: afterCosts.storage,
      savings: beforeCosts.storage - afterCosts.storage,
      percentage: beforeCosts.storage > 0 ? ((beforeCosts.storage - afterCosts.storage) / beforeCosts.storage) * 100 : 0,
    };

    const networkComponent: CostComponent = {
      before: beforeCosts.network,
      after: afterCosts.network,
      savings: beforeCosts.network - afterCosts.network,
      percentage: beforeCosts.network > 0 ? ((beforeCosts.network - afterCosts.network) / beforeCosts.network) * 100 : 0,
    };

    const otherComponent: CostComponent = {
      before: beforeCosts.other,
      after: afterCosts.other,
      savings: beforeCosts.other - afterCosts.other,
      percentage: beforeCosts.other > 0 ? ((beforeCosts.other - afterCosts.other) / beforeCosts.other) * 100 : 0,
    };

    return {
      computeCosts: computeComponent,
      storageCosts: storageComponent,
      networkCosts: networkComponent,
      otherCosts: otherComponent,
      totalBefore: beforeCosts.total,
      totalAfter: afterCosts.total,
      totalSavings: beforeCosts.total - afterCosts.total,
    };
  }

  /**
   * Estimate implementation cost for different action types
   */
  private estimateImplementationCost(actionType: string): number {
    // These are estimated costs for automated actions
    // In reality, most automated actions have minimal direct costs
    const implementationCosts: Record<string, number> = {
      'DOWNSIZE': 0, // No cost for downsizing
      'TERMINATE': 0, // No cost for termination
      'STOP': 0, // No cost for stopping
      'SCALE_DOWN': 0, // No cost for scaling down
      'OPTIMIZE_STORAGE': 5, // Minimal cost for storage optimization
      'MIGRATE_TO_SPOT': 10, // Small cost for spot instance migration
      'RESERVED_INSTANCE': 0, // RI purchases are investments, not costs
      'SCHEDULE_SCALING': 2, // Minimal cost for scheduling setup
    };

    return implementationCosts[actionType] || 0;
  }

  /**
   * Get default cost data when Cost Explorer is unavailable
   */
  private getDefaultCostData(): any {
    return {
      compute: 0,
      storage: 0,
      network: 0,
      other: 0,
      total: 0,
    };
  }

  /**
   * Calculate cost savings for EC2 instance actions
   */
  async calculateEC2Savings(
    instanceId: string,
    actionType: string,
    beforeInstanceType: string,
    afterInstanceType?: string
  ): Promise<number> {
    try {
      const instanceDetails = await this.ec2Client.send(new DescribeInstancesCommand({
        InstanceIds: [instanceId],
      }));

      if (!instanceDetails.Reservations || instanceDetails.Reservations.length === 0) {
        return 0;
      }

      const instance = instanceDetails.Reservations[0].Instances?.[0];
      if (!instance) {
        return 0;
      }

      // Get pricing for instance types (simplified - would use AWS Pricing API in reality)
      const beforeHourlyCost = this.getInstanceHourlyCost(beforeInstanceType);
      const afterHourlyCost = afterInstanceType ? this.getInstanceHourlyCost(afterInstanceType) : 0;

      // Calculate daily savings
      const hourlySavings = beforeHourlyCost - afterHourlyCost;
      const dailySavings = hourlySavings * 24;

      return dailySavings;
    } catch (error) {
      console.error('Error calculating EC2 savings:', error);
      return 0;
    }
  }

  /**
   * Get estimated hourly cost for an instance type (simplified pricing)
   */
  private getInstanceHourlyCost(instanceType: string): number {
    // Simplified pricing - in reality would use AWS Pricing API
    const pricingMap: Record<string, number> = {
      't3.nano': 0.0052,
      't3.micro': 0.0104,
      't3.small': 0.0208,
      't3.medium': 0.0416,
      't3.large': 0.0832,
      't3.xlarge': 0.1664,
      't3.2xlarge': 0.3328,
      'm5.large': 0.096,
      'm5.xlarge': 0.192,
      'm5.2xlarge': 0.384,
      'm5.4xlarge': 0.768,
      'c5.large': 0.085,
      'c5.xlarge': 0.17,
      'c5.2xlarge': 0.34,
      'r5.large': 0.126,
      'r5.xlarge': 0.252,
    };

    return pricingMap[instanceType] || 0.1; // Default fallback
  }

  /**
   * Calculate cost savings for RDS instance actions
   */
  async calculateRDSSavings(
    dbInstanceId: string,
    actionType: string,
    beforeInstanceClass: string,
    afterInstanceClass?: string
  ): Promise<number> {
    try {
      const dbDetails = await this.rdsClient.send(new DescribeDBInstancesCommand({
        DBInstanceIdentifier: dbInstanceId,
      }));

      if (!dbDetails.DBInstances || dbDetails.DBInstances.length === 0) {
        return 0;
      }

      const dbInstance = dbDetails.DBInstances[0];

      // Get pricing for DB instance classes (simplified)
      const beforeHourlyCost = this.getDBInstanceHourlyCost(beforeInstanceClass);
      const afterHourlyCost = afterInstanceClass ? this.getDBInstanceHourlyCost(afterInstanceClass) : 0;

      // Calculate daily savings
      const hourlySavings = beforeHourlyCost - afterHourlyCost;
      const dailySavings = hourlySavings * 24;

      return dailySavings;
    } catch (error) {
      console.error('Error calculating RDS savings:', error);
      return 0;
    }
  }

  /**
   * Get estimated hourly cost for a DB instance class (simplified pricing)
   */
  private getDBInstanceHourlyCost(instanceClass: string): number {
    // Simplified pricing - in reality would use AWS Pricing API
    const pricingMap: Record<string, number> = {
      'db.t3.micro': 0.017,
      'db.t3.small': 0.034,
      'db.t3.medium': 0.068,
      'db.t3.large': 0.136,
      'db.t3.xlarge': 0.272,
      'db.m5.large': 0.192,
      'db.m5.xlarge': 0.384,
      'db.m5.2xlarge': 0.768,
      'db.r5.large': 0.24,
      'db.r5.xlarge': 0.48,
    };

    return pricingMap[instanceClass] || 0.2; // Default fallback
  }

  /**
   * Generate cost savings report
   */
  generateSavingsReport(analysis: CostSavingsAnalysis): string {
    const report = `
Cost Savings Analysis Report
============================

Decision ID: ${analysis.decisionId}
Resource ID: ${analysis.resourceId}
Action Type: ${analysis.actionType}
Analysis Date: ${analysis.analysisDate.toISOString()}

SAVINGS SUMMARY
---------------
Estimated Savings: $${analysis.estimatedSavings.toFixed(2)}
Actual Savings: $${analysis.actualSavings.toFixed(2)}
Accuracy: ${analysis.savingsAccuracy.toFixed(1)}%
Projected Annual Savings: $${analysis.projectedAnnualSavings.toFixed(2)}

COST BREAKDOWN
--------------
Compute Costs:
  Before: $${analysis.costBreakdown.computeCosts.before.toFixed(2)}
  After: $${analysis.costBreakdown.computeCosts.after.toFixed(2)}
  Savings: $${analysis.costBreakdown.computeCosts.savings.toFixed(2)} (${analysis.costBreakdown.computeCosts.percentage.toFixed(1)}%)

Storage Costs:
  Before: $${analysis.costBreakdown.storageCosts.before.toFixed(2)}
  After: $${analysis.costBreakdown.storageCosts.after.toFixed(2)}
  Savings: $${analysis.costBreakdown.storageCosts.savings.toFixed(2)} (${analysis.costBreakdown.storageCosts.percentage.toFixed(1)}%)

Network Costs:
  Before: $${analysis.costBreakdown.networkCosts.before.toFixed(2)}
  After: $${analysis.costBreakdown.networkCosts.after.toFixed(2)}
  Savings: $${analysis.costBreakdown.networkCosts.savings.toFixed(2)} (${analysis.costBreakdown.networkCosts.percentage.toFixed(1)}%)

INVESTMENT ANALYSIS
-------------------
ROI: ${analysis.roi === Infinity ? 'Infinite' : analysis.roi.toFixed(1) + '%'}
Payback Period: ${analysis.paybackPeriod.toFixed(1)} days

TOTAL SAVINGS: $${analysis.costBreakdown.totalSavings.toFixed(2)}
`;

    return report;
  }
}