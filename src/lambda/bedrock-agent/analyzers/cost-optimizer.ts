import { ResourceMetrics, Decision, CostData, CloudOpsError } from '../../../types';

export interface CostOptimizationRecommendation {
  type: 'DOWNSIZE' | 'TERMINATE' | 'RESERVED_INSTANCE' | 'SPOT_INSTANCE' | 'SCHEDULE_STOP';
  resourceId: string;
  resourceType: string;
  currentCost: number;
  projectedSavings: number;
  confidenceScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  reasoning: string;
  implementationSteps: string[];
  requiresApproval: boolean;
}

export interface UnderutilizedResource {
  resourceId: string;
  resourceType: string;
  avgCpuUtilization: number;
  avgMemoryUtilization?: number;
  avgNetworkUtilization?: number;
  daysAnalyzed: number;
  currentInstanceType?: string;
  recommendedInstanceType?: string;
  monthlyCost: number;
  projectedSavings: number;
}

export interface ReservedInstanceOpportunity {
  instanceType: string;
  region: string;
  availabilityZone?: string;
  currentOnDemandCost: number;
  reservedInstanceCost: number;
  potentialSavings: number;
  paybackPeriod: number;
  utilizationPattern: 'STEADY' | 'PREDICTABLE' | 'VARIABLE';
  recommendedTerm: '1_YEAR' | '3_YEAR';
  recommendedPayment: 'NO_UPFRONT' | 'PARTIAL_UPFRONT' | 'ALL_UPFRONT';
}

export interface SpotInstanceOpportunity {
  resourceId: string;
  currentInstanceType: string;
  workloadType: string;
  faultTolerance: 'HIGH' | 'MEDIUM' | 'LOW';
  spotSavings: number;
  interruptionRisk: number;
  suitabilityScore: number;
  migrationComplexity: 'LOW' | 'MEDIUM' | 'HIGH';
}

export class CostOptimizationAnalyzer {
  private readonly CPU_UNDERUTILIZATION_THRESHOLD = 20; // 20% CPU utilization
  private readonly MEMORY_UNDERUTILIZATION_THRESHOLD = 30; // 30% memory utilization
  private readonly ANALYSIS_PERIOD_DAYS = 7;
  private readonly MIN_MONTHLY_COST_FOR_RI = 100; // $100 minimum monthly cost for RI recommendations
  private readonly SPOT_INTERRUPTION_THRESHOLD = 0.1; // 10% interruption rate threshold

  /**
   * Analyze resources for cost optimization opportunities
   */
  async analyzeResourcesForCostOptimization(
    resources: ResourceMetrics[]
  ): Promise<CostOptimizationRecommendation[]> {
    console.log(`Analyzing ${resources.length} resources for cost optimization`);
    
    const recommendations: CostOptimizationRecommendation[] = [];

    try {
      // Group resources by type for efficient analysis
      const resourcesByType = this.groupResourcesByType(resources);

      // Analyze EC2 instances
      if (resourcesByType.EC2Instance) {
        const ec2Recommendations = await this.analyzeEC2Instances(resourcesByType.EC2Instance);
        recommendations.push(...ec2Recommendations);
      }

      // Analyze RDS instances
      if (resourcesByType.RDSInstance) {
        const rdsRecommendations = await this.analyzeRDSInstances(resourcesByType.RDSInstance);
        recommendations.push(...rdsRecommendations);
      }

      // Analyze Lambda functions
      if (resourcesByType.LambdaFunction) {
        const lambdaRecommendations = await this.analyzeLambdaFunctions(resourcesByType.LambdaFunction);
        recommendations.push(...lambdaRecommendations);
      }

      // Sort recommendations by projected savings (highest first)
      recommendations.sort((a, b) => b.projectedSavings - a.projectedSavings);

      console.log(`Generated ${recommendations.length} cost optimization recommendations`);
      return recommendations;

    } catch (error) {
      console.error('Error analyzing resources for cost optimization:', error);
      throw new CloudOpsError(
        'Failed to analyze resources for cost optimization',
        'COST_ANALYSIS_ERROR',
        undefined,
        { resourceCount: resources.length }
      );
    }
  }

  /**
   * Identify underutilized EC2 instances
   */
  async identifyUnderutilizedInstances(resources: ResourceMetrics[]): Promise<UnderutilizedResource[]> {
    const underutilizedResources: UnderutilizedResource[] = [];

    for (const resource of resources) {
      if (resource.resourceType !== 'EC2Instance') continue;

      const cpuUtilization = resource.metrics['CPUUtilization'] || 0;
      const memoryUtilization = resource.metrics['MemoryUtilization'];
      const networkIn = resource.metrics['NetworkIn'] || 0;
      const networkOut = resource.metrics['NetworkOut'] || 0;
      const networkUtilization = (networkIn + networkOut) / (1024 * 1024); // Convert to MB

      // Check if resource is underutilized
      if (cpuUtilization < this.CPU_UNDERUTILIZATION_THRESHOLD) {
        const monthlyCost = resource.costData?.monthlyProjection || 0;
        
        // Calculate potential savings based on downsizing
        const currentInstanceType = resource.tags['InstanceType'] || 'unknown';
        const recommendedInstanceType = this.recommendSmallerInstanceType(currentInstanceType, cpuUtilization);
        const projectedSavings = this.calculateDownsizingSavings(currentInstanceType, recommendedInstanceType, monthlyCost);

        underutilizedResources.push({
          resourceId: resource.resourceId,
          resourceType: resource.resourceType,
          avgCpuUtilization: cpuUtilization,
          avgMemoryUtilization: memoryUtilization,
          avgNetworkUtilization: networkUtilization,
          daysAnalyzed: this.ANALYSIS_PERIOD_DAYS,
          currentInstanceType,
          recommendedInstanceType,
          monthlyCost,
          projectedSavings
        });
      }
    }

    return underutilizedResources;
  }

  /**
   * Detect Reserved Instance opportunities
   */
  async detectReservedInstanceOpportunities(resources: ResourceMetrics[]): Promise<ReservedInstanceOpportunity[]> {
    const opportunities: ReservedInstanceOpportunity[] = [];
    const instanceTypeUsage = new Map<string, { count: number; totalCost: number; region: string }>();

    // Aggregate usage by instance type
    for (const resource of resources) {
      if (resource.resourceType !== 'EC2Instance') continue;
      
      const instanceType = resource.tags['InstanceType'] || 'unknown';
      const monthlyCost = resource.costData?.monthlyProjection || 0;
      
      if (monthlyCost < this.MIN_MONTHLY_COST_FOR_RI) continue;

      const key = `${instanceType}-${resource.region}`;
      const existing = instanceTypeUsage.get(key) || { count: 0, totalCost: 0, region: resource.region };
      
      instanceTypeUsage.set(key, {
        count: existing.count + 1,
        totalCost: existing.totalCost + monthlyCost,
        region: resource.region
      });
    }

    // Analyze each instance type for RI opportunities
    for (const [key, usage] of instanceTypeUsage) {
      const [instanceType, region] = key.split('-');
      
      // Only recommend RI for steady usage patterns
      if (usage.count >= 1 && usage.totalCost >= this.MIN_MONTHLY_COST_FOR_RI) {
        const riCost = usage.totalCost * 0.7; // Assume 30% savings with RI
        const potentialSavings = usage.totalCost - riCost;
        const paybackPeriod = 12; // Assume 1-year RI

        opportunities.push({
          instanceType,
          region,
          currentOnDemandCost: usage.totalCost,
          reservedInstanceCost: riCost,
          potentialSavings,
          paybackPeriod,
          utilizationPattern: this.determineUtilizationPattern(usage.count),
          recommendedTerm: potentialSavings > 500 ? '3_YEAR' : '1_YEAR',
          recommendedPayment: potentialSavings > 1000 ? 'ALL_UPFRONT' : 'PARTIAL_UPFRONT'
        });
      }
    }

    return opportunities.sort((a, b) => b.potentialSavings - a.potentialSavings);
  }

  /**
   * Analyze Spot Instance suitability
   */
  async analyzeSpotInstanceSuitability(resources: ResourceMetrics[]): Promise<SpotInstanceOpportunity[]> {
    const opportunities: SpotInstanceOpportunity[] = [];

    for (const resource of resources) {
      if (resource.resourceType !== 'EC2Instance') continue;

      const instanceType = resource.tags['InstanceType'] || 'unknown';
      const workloadType = this.determineWorkloadType(resource);
      const faultTolerance = this.assessFaultTolerance(resource);
      
      // Calculate spot savings (typically 50-90% savings)
      const monthlyCost = resource.costData?.monthlyProjection || 0;
      const spotSavings = monthlyCost * 0.7; // Assume 70% savings
      
      // Assess interruption risk based on instance type and region
      const interruptionRisk = this.calculateInterruptionRisk(instanceType, resource.region);
      
      // Calculate suitability score
      const suitabilityScore = this.calculateSpotSuitabilityScore(
        faultTolerance,
        workloadType,
        interruptionRisk
      );

      // Only recommend if suitability score is high enough
      if (suitabilityScore > 0.6 && interruptionRisk < this.SPOT_INTERRUPTION_THRESHOLD) {
        opportunities.push({
          resourceId: resource.resourceId,
          currentInstanceType: instanceType,
          workloadType,
          faultTolerance,
          spotSavings,
          interruptionRisk,
          suitabilityScore,
          migrationComplexity: this.assessMigrationComplexity(resource)
        });
      }
    }

    return opportunities.sort((a, b) => b.suitabilityScore - a.suitabilityScore);
  }

  /**
   * Analyze EC2 instances for cost optimization
   */
  private async analyzeEC2Instances(instances: ResourceMetrics[]): Promise<CostOptimizationRecommendation[]> {
    const recommendations: CostOptimizationRecommendation[] = [];

    // Identify underutilized instances
    const underutilized = await this.identifyUnderutilizedInstances(instances);
    for (const resource of underutilized) {
      recommendations.push({
        type: resource.projectedSavings > resource.monthlyCost * 0.8 ? 'TERMINATE' : 'DOWNSIZE',
        resourceId: resource.resourceId,
        resourceType: resource.resourceType,
        currentCost: resource.monthlyCost,
        projectedSavings: resource.projectedSavings,
        confidenceScore: this.calculateConfidenceScore(resource.avgCpuUtilization, resource.daysAnalyzed),
        riskLevel: resource.avgCpuUtilization < 5 ? 'LOW' : 'MEDIUM',
        reasoning: `Instance shows ${resource.avgCpuUtilization.toFixed(1)}% average CPU utilization over ${resource.daysAnalyzed} days`,
        implementationSteps: this.generateImplementationSteps(resource),
        requiresApproval: resource.monthlyCost > 500 || resource.avgCpuUtilization > 10
      });
    }

    // Detect RI opportunities
    const riOpportunities = await this.detectReservedInstanceOpportunities(instances);
    for (const opportunity of riOpportunities) {
      recommendations.push({
        type: 'RESERVED_INSTANCE',
        resourceId: `${opportunity.instanceType}-${opportunity.region}`,
        resourceType: 'EC2Instance',
        currentCost: opportunity.currentOnDemandCost,
        projectedSavings: opportunity.potentialSavings,
        confidenceScore: 0.9,
        riskLevel: 'LOW',
        reasoning: `Steady usage pattern detected for ${opportunity.instanceType} in ${opportunity.region}`,
        implementationSteps: [
          `Purchase ${opportunity.recommendedTerm} Reserved Instance for ${opportunity.instanceType}`,
          `Choose ${opportunity.recommendedPayment} payment option`,
          'Monitor utilization to ensure optimal usage'
        ],
        requiresApproval: opportunity.potentialSavings > 1000
      });
    }

    // Analyze Spot Instance opportunities
    const spotOpportunities = await this.analyzeSpotInstanceSuitability(instances);
    for (const opportunity of spotOpportunities) {
      recommendations.push({
        type: 'SPOT_INSTANCE',
        resourceId: opportunity.resourceId,
        resourceType: 'EC2Instance',
        currentCost: opportunity.spotSavings / 0.7, // Reverse calculate original cost
        projectedSavings: opportunity.spotSavings,
        confidenceScore: opportunity.suitabilityScore,
        riskLevel: opportunity.faultTolerance === 'HIGH' ? 'LOW' : 'MEDIUM',
        reasoning: `Workload type ${opportunity.workloadType} with ${opportunity.faultTolerance} fault tolerance is suitable for Spot`,
        implementationSteps: [
          'Create Spot Instance request with appropriate interruption handling',
          'Implement graceful shutdown procedures',
          'Set up monitoring for Spot Instance interruptions'
        ],
        requiresApproval: opportunity.migrationComplexity === 'HIGH'
      });
    }

    return recommendations;
  }

  /**
   * Analyze RDS instances for cost optimization
   */
  private async analyzeRDSInstances(instances: ResourceMetrics[]): Promise<CostOptimizationRecommendation[]> {
    const recommendations: CostOptimizationRecommendation[] = [];

    for (const instance of instances) {
      const cpuUtilization = instance.metrics['CPUUtilization'] || 0;
      const connectionCount = instance.metrics['DatabaseConnections'] || 0;
      const monthlyCost = instance.costData?.monthlyProjection || 0;

      // Check for underutilized RDS instances
      if (cpuUtilization < 15 && connectionCount < 10) {
        const projectedSavings = monthlyCost * 0.5; // Assume 50% savings from downsizing

        recommendations.push({
          type: 'DOWNSIZE',
          resourceId: instance.resourceId,
          resourceType: instance.resourceType,
          currentCost: monthlyCost,
          projectedSavings,
          confidenceScore: 0.8,
          riskLevel: 'MEDIUM',
          reasoning: `RDS instance shows ${cpuUtilization.toFixed(1)}% CPU and ${connectionCount} connections`,
          implementationSteps: [
            'Create snapshot of current RDS instance',
            'Modify instance class to smaller size',
            'Monitor performance after change',
            'Rollback if performance degrades'
          ],
          requiresApproval: true
        });
      }
    }

    return recommendations;
  }

  /**
   * Analyze Lambda functions for cost optimization
   */
  private async analyzeLambdaFunctions(functions: ResourceMetrics[]): Promise<CostOptimizationRecommendation[]> {
    const recommendations: CostOptimizationRecommendation[] = [];

    for (const func of functions) {
      const invocations = func.metrics['Invocations'] || 0;
      const duration = func.metrics['Duration'] || 0;
      const memory = func.metrics['MemoryUtilization'] || 0;
      const monthlyCost = func.costData?.monthlyProjection || 0;

      // Check for over-provisioned Lambda functions
      if (memory < 50 && duration > 0) {
        const currentMemory = parseInt(func.tags['MemorySize'] || '128');
        const recommendedMemory = Math.max(128, Math.ceil(currentMemory * (memory / 100)));
        const projectedSavings = monthlyCost * (1 - recommendedMemory / currentMemory);

        if (projectedSavings > 10) {
          recommendations.push({
            type: 'DOWNSIZE',
            resourceId: func.resourceId,
            resourceType: func.resourceType,
            currentCost: monthlyCost,
            projectedSavings,
            confidenceScore: 0.7,
            riskLevel: 'LOW',
            reasoning: `Lambda function using ${memory.toFixed(1)}% of allocated memory`,
            implementationSteps: [
              `Reduce memory allocation from ${currentMemory}MB to ${recommendedMemory}MB`,
              'Monitor function performance and error rates',
              'Adjust memory if needed based on performance'
            ],
            requiresApproval: false
          });
        }
      }
    }

    return recommendations;
  }

  // Helper methods
  private groupResourcesByType(resources: ResourceMetrics[]): Record<string, ResourceMetrics[]> {
    return resources.reduce((acc, resource) => {
      if (!acc[resource.resourceType]) {
        acc[resource.resourceType] = [];
      }
      acc[resource.resourceType].push(resource);
      return acc;
    }, {} as Record<string, ResourceMetrics[]>);
  }

  private recommendSmallerInstanceType(currentType: string, cpuUtilization: number): string {
    // Simplified instance type recommendation logic
    const instanceSizes = ['nano', 'micro', 'small', 'medium', 'large', 'xlarge', '2xlarge'];
    const currentSize = currentType.split('.')[1] || 'medium';
    const currentIndex = instanceSizes.indexOf(currentSize);
    
    if (cpuUtilization < 5 && currentIndex > 1) {
      return currentType.replace(currentSize, instanceSizes[currentIndex - 2]);
    } else if (cpuUtilization < 15 && currentIndex > 0) {
      return currentType.replace(currentSize, instanceSizes[currentIndex - 1]);
    }
    
    return currentType;
  }

  private calculateDownsizingSavings(currentType: string, recommendedType: string, currentCost: number): number {
    // Simplified cost calculation - in reality, this would use AWS pricing API
    const sizingFactor = this.getInstanceSizingFactor(currentType, recommendedType);
    return currentCost * (1 - sizingFactor);
  }

  private getInstanceSizingFactor(currentType: string, recommendedType: string): number {
    // Simplified sizing factor calculation
    const currentSize = currentType.split('.')[1] || 'medium';
    const recommendedSize = recommendedType.split('.')[1] || 'medium';
    
    const sizeFactors: Record<string, number> = {
      'nano': 0.1, 'micro': 0.2, 'small': 0.4, 'medium': 0.6, 
      'large': 0.8, 'xlarge': 1.0, '2xlarge': 1.5
    };
    
    return (sizeFactors[recommendedSize] || 0.6) / (sizeFactors[currentSize] || 0.6);
  }

  private determineUtilizationPattern(instanceCount: number): 'STEADY' | 'PREDICTABLE' | 'VARIABLE' {
    if (instanceCount >= 3) return 'STEADY';
    if (instanceCount >= 2) return 'PREDICTABLE';
    return 'VARIABLE';
  }

  private determineWorkloadType(resource: ResourceMetrics): string {
    // Analyze tags and metrics to determine workload type
    const environment = resource.tags['Environment'] || 'unknown';
    const application = resource.tags['Application'] || 'unknown';
    
    if (application.includes('batch') || application.includes('processing')) {
      return 'BATCH_PROCESSING';
    } else if (application.includes('web') || application.includes('api')) {
      return 'WEB_APPLICATION';
    } else if (environment === 'development' || environment === 'test') {
      return 'DEVELOPMENT';
    }
    
    return 'GENERAL_PURPOSE';
  }

  private assessFaultTolerance(resource: ResourceMetrics): 'HIGH' | 'MEDIUM' | 'LOW' {
    const environment = resource.tags['Environment'] || '';
    const application = resource.tags['Application'] || '';
    
    if (environment === 'production' && !application.includes('batch')) {
      return 'LOW';
    } else if (environment === 'staging' || application.includes('batch')) {
      return 'HIGH';
    }
    
    return 'MEDIUM';
  }

  private calculateInterruptionRisk(instanceType: string, region: string): number {
    // Simplified interruption risk calculation
    // In reality, this would use historical Spot pricing data
    const baseRisk = 0.05; // 5% base interruption risk
    
    // Larger instances typically have lower interruption rates
    if (instanceType.includes('xlarge')) {
      return baseRisk * 0.5;
    } else if (instanceType.includes('large')) {
      return baseRisk * 0.7;
    }
    
    return baseRisk;
  }

  private calculateSpotSuitabilityScore(
    faultTolerance: 'HIGH' | 'MEDIUM' | 'LOW',
    workloadType: string,
    interruptionRisk: number
  ): number {
    let score = 0.5; // Base score
    
    // Fault tolerance factor
    if (faultTolerance === 'HIGH') score += 0.3;
    else if (faultTolerance === 'MEDIUM') score += 0.1;
    else score -= 0.2;
    
    // Workload type factor
    if (workloadType === 'BATCH_PROCESSING') score += 0.3;
    else if (workloadType === 'DEVELOPMENT') score += 0.2;
    else if (workloadType === 'WEB_APPLICATION') score -= 0.1;
    
    // Interruption risk factor
    score -= interruptionRisk * 2;
    
    return Math.max(0, Math.min(1, score));
  }

  private assessMigrationComplexity(resource: ResourceMetrics): 'LOW' | 'MEDIUM' | 'HIGH' {
    const hasEBS = resource.tags['EBSOptimized'] === 'true';
    const hasElasticIP = resource.tags['ElasticIP'] === 'true';
    const environment = resource.tags['Environment'] || '';
    
    if (environment === 'production' || hasElasticIP) {
      return 'HIGH';
    } else if (hasEBS) {
      return 'MEDIUM';
    }
    
    return 'LOW';
  }

  private calculateConfidenceScore(cpuUtilization: number, daysAnalyzed: number): number {
    let confidence = 0.5; // Base confidence
    
    // Lower CPU utilization increases confidence
    if (cpuUtilization < 5) confidence += 0.3;
    else if (cpuUtilization < 10) confidence += 0.2;
    else if (cpuUtilization < 20) confidence += 0.1;
    
    // More days of analysis increases confidence
    if (daysAnalyzed >= 14) confidence += 0.2;
    else if (daysAnalyzed >= 7) confidence += 0.1;
    
    return Math.min(1, confidence);
  }

  private generateImplementationSteps(resource: UnderutilizedResource): string[] {
    const steps = [];
    
    if (resource.projectedSavings > resource.monthlyCost * 0.8) {
      steps.push('Create AMI snapshot for backup');
      steps.push('Terminate underutilized instance');
      steps.push('Monitor for any dependent services');
    } else {
      steps.push('Create AMI snapshot for rollback');
      steps.push(`Modify instance type from ${resource.currentInstanceType} to ${resource.recommendedInstanceType}`);
      steps.push('Monitor performance for 24 hours');
      steps.push('Rollback if performance issues occur');
    }
    
    return steps;
  }
}