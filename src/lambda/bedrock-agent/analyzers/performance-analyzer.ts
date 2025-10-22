import { ResourceMetrics, CloudOpsError } from '../../../types';

export interface PerformanceRecommendation {
  type: 'SCALE_UP' | 'SCALE_DOWN' | 'OPTIMIZE_MEMORY' | 'PROVISION_CONCURRENCY' | 'CONNECTION_POOLING' | 'AUTO_SCALING';
  resourceId: string;
  resourceType: string;
  currentPerformance: PerformanceMetrics;
  targetPerformance: PerformanceMetrics;
  confidenceScore: number;
  urgency: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  reasoning: string;
  implementationSteps: string[];
  estimatedImpact: string;
  requiresApproval: boolean;
}

export interface PerformanceMetrics {
  cpuUtilization: number;
  memoryUtilization?: number;
  networkUtilization?: number;
  diskUtilization?: number;
  responseTime?: number;
  throughput?: number;
  errorRate?: number;
}

export interface ScalingRecommendation {
  resourceId: string;
  resourceType: string;
  currentCapacity: number;
  recommendedCapacity: number;
  scalingDirection: 'UP' | 'DOWN';
  scalingFactor: number;
  triggerMetric: string;
  triggerValue: number;
  confidenceScore: number;
}

export interface DatabasePerformanceIssue {
  resourceId: string;
  issueType: 'CONNECTION_LIMIT' | 'SLOW_QUERIES' | 'HIGH_CPU' | 'STORAGE_FULL' | 'DEADLOCKS';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  currentValue: number;
  thresholdValue: number;
  recommendation: string;
  estimatedResolutionTime: number; // minutes
}

export interface LambdaColdStartIssue {
  functionName: string;
  avgColdStartTime: number;
  coldStartFrequency: number;
  memorySize: number;
  runtime: string;
  recommendedSolution: 'PROVISIONED_CONCURRENCY' | 'MEMORY_INCREASE' | 'RUNTIME_OPTIMIZATION';
  estimatedImprovement: number; // milliseconds
}

export class PerformanceAnalyzer {
  private readonly CPU_HIGH_THRESHOLD = 80; // 80% CPU utilization
  private readonly CPU_LOW_THRESHOLD = 20; // 20% CPU utilization
  private readonly MEMORY_HIGH_THRESHOLD = 85; // 85% memory utilization
  private readonly MEMORY_LOW_THRESHOLD = 30; // 30% memory utilization
  private readonly RESPONSE_TIME_THRESHOLD = 2000; // 2 seconds
  private readonly ERROR_RATE_THRESHOLD = 0.05; // 5% error rate
  private readonly LAMBDA_COLD_START_THRESHOLD = 500; // 500ms cold start
  private readonly DB_CONNECTION_THRESHOLD = 0.8; // 80% of max connections

  /**
   * Analyze resources for performance optimization opportunities
   */
  async analyzeResourcesForPerformance(
    resources: ResourceMetrics[]
  ): Promise<PerformanceRecommendation[]> {
    console.log(`Analyzing ${resources.length} resources for performance optimization`);
    
    const recommendations: PerformanceRecommendation[] = [];

    try {
      // Group resources by type for efficient analysis
      const resourcesByType = this.groupResourcesByType(resources);

      // Analyze EC2 instances
      if (resourcesByType.EC2Instance) {
        const ec2Recommendations = await this.analyzeEC2Performance(resourcesByType.EC2Instance);
        recommendations.push(...ec2Recommendations);
      }

      // Analyze RDS instances
      if (resourcesByType.RDSInstance) {
        const rdsRecommendations = await this.analyzeRDSPerformance(resourcesByType.RDSInstance);
        recommendations.push(...rdsRecommendations);
      }

      // Analyze Lambda functions
      if (resourcesByType.LambdaFunction) {
        const lambdaRecommendations = await this.analyzeLambdaPerformance(resourcesByType.LambdaFunction);
        recommendations.push(...lambdaRecommendations);
      }

      // Analyze Auto Scaling Groups
      if (resourcesByType.AutoScalingGroup) {
        const asgRecommendations = await this.analyzeAutoScalingGroups(resourcesByType.AutoScalingGroup);
        recommendations.push(...asgRecommendations);
      }

      // Sort recommendations by urgency and confidence
      recommendations.sort((a, b) => {
        const urgencyOrder = { 'CRITICAL': 4, 'HIGH': 3, 'MEDIUM': 2, 'LOW': 1 };
        const urgencyDiff = urgencyOrder[b.urgency] - urgencyOrder[a.urgency];
        if (urgencyDiff !== 0) return urgencyDiff;
        return b.confidenceScore - a.confidenceScore;
      });

      console.log(`Generated ${recommendations.length} performance optimization recommendations`);
      return recommendations;

    } catch (error) {
      console.error('Error analyzing resources for performance:', error);
      throw new CloudOpsError(
        'Failed to analyze resources for performance optimization',
        'PERFORMANCE_ANALYSIS_ERROR',
        undefined,
        { resourceCount: resources.length }
      );
    }
  }

  /**
   * Analyze CPU and memory utilization patterns
   */
  async analyzeCPUAndMemoryUtilization(resources: ResourceMetrics[]): Promise<ScalingRecommendation[]> {
    const recommendations: ScalingRecommendation[] = [];

    for (const resource of resources) {
      const cpuUtilization = resource.metrics['CPUUtilization'] || 0;
      const memoryUtilization = resource.metrics['MemoryUtilization'] || 0;

      // Analyze CPU utilization
      if (cpuUtilization > this.CPU_HIGH_THRESHOLD) {
        recommendations.push({
          resourceId: resource.resourceId,
          resourceType: resource.resourceType,
          currentCapacity: this.getCurrentCapacity(resource),
          recommendedCapacity: this.calculateRecommendedCapacity(resource, 'UP'),
          scalingDirection: 'UP',
          scalingFactor: this.calculateScalingFactor(cpuUtilization, this.CPU_HIGH_THRESHOLD),
          triggerMetric: 'CPUUtilization',
          triggerValue: cpuUtilization,
          confidenceScore: this.calculateConfidenceScore(cpuUtilization, this.CPU_HIGH_THRESHOLD)
        });
      } else if (cpuUtilization < this.CPU_LOW_THRESHOLD) {
        recommendations.push({
          resourceId: resource.resourceId,
          resourceType: resource.resourceType,
          currentCapacity: this.getCurrentCapacity(resource),
          recommendedCapacity: this.calculateRecommendedCapacity(resource, 'DOWN'),
          scalingDirection: 'DOWN',
          scalingFactor: this.calculateScalingFactor(cpuUtilization, this.CPU_LOW_THRESHOLD),
          triggerMetric: 'CPUUtilization',
          triggerValue: cpuUtilization,
          confidenceScore: this.calculateConfidenceScore(this.CPU_LOW_THRESHOLD, cpuUtilization)
        });
      }

      // Analyze memory utilization
      if (memoryUtilization > this.MEMORY_HIGH_THRESHOLD) {
        recommendations.push({
          resourceId: resource.resourceId,
          resourceType: resource.resourceType,
          currentCapacity: this.getCurrentCapacity(resource),
          recommendedCapacity: this.calculateRecommendedCapacity(resource, 'UP'),
          scalingDirection: 'UP',
          scalingFactor: this.calculateScalingFactor(memoryUtilization, this.MEMORY_HIGH_THRESHOLD),
          triggerMetric: 'MemoryUtilization',
          triggerValue: memoryUtilization,
          confidenceScore: this.calculateConfidenceScore(memoryUtilization, this.MEMORY_HIGH_THRESHOLD)
        });
      }
    }

    return recommendations;
  }

  /**
   * Monitor database connection limits
   */
  async monitorDatabaseConnectionLimits(resources: ResourceMetrics[]): Promise<DatabasePerformanceIssue[]> {
    const issues: DatabasePerformanceIssue[] = [];

    for (const resource of resources) {
      if (resource.resourceType !== 'RDSInstance') continue;

      const currentConnections = resource.metrics['DatabaseConnections'] || 0;
      const maxConnections = this.getMaxConnections(resource);
      const connectionUtilization = currentConnections / maxConnections;

      if (connectionUtilization > this.DB_CONNECTION_THRESHOLD) {
        issues.push({
          resourceId: resource.resourceId,
          issueType: 'CONNECTION_LIMIT',
          severity: connectionUtilization > 0.95 ? 'CRITICAL' : 'HIGH',
          currentValue: currentConnections,
          thresholdValue: maxConnections * this.DB_CONNECTION_THRESHOLD,
          recommendation: this.generateConnectionLimitRecommendation(connectionUtilization),
          estimatedResolutionTime: 30
        });
      }

      // Check for slow queries
      const avgQueryTime = resource.metrics['ReadLatency'] || 0;
      if (avgQueryTime > 0.1) { // 100ms threshold
        issues.push({
          resourceId: resource.resourceId,
          issueType: 'SLOW_QUERIES',
          severity: avgQueryTime > 1 ? 'HIGH' : 'MEDIUM',
          currentValue: avgQueryTime * 1000, // Convert to milliseconds
          thresholdValue: 100,
          recommendation: 'Optimize slow queries, add indexes, or consider read replicas',
          estimatedResolutionTime: 60
        });
      }

      // Check CPU utilization for databases
      const dbCpuUtilization = resource.metrics['CPUUtilization'] || 0;
      if (dbCpuUtilization > 80) {
        issues.push({
          resourceId: resource.resourceId,
          issueType: 'HIGH_CPU',
          severity: dbCpuUtilization > 95 ? 'CRITICAL' : 'HIGH',
          currentValue: dbCpuUtilization,
          thresholdValue: 80,
          recommendation: 'Scale up instance class or optimize queries',
          estimatedResolutionTime: 15
        });
      }

      // Check storage utilization
      const storageUtilization = resource.metrics['FreeStorageSpace'] || 100;
      if (storageUtilization < 20) {
        issues.push({
          resourceId: resource.resourceId,
          issueType: 'STORAGE_FULL',
          severity: storageUtilization < 10 ? 'CRITICAL' : 'HIGH',
          currentValue: storageUtilization,
          thresholdValue: 20,
          recommendation: 'Increase storage size or implement data archival',
          estimatedResolutionTime: 45
        });
      }
    }

    return issues.sort((a, b) => {
      const severityOrder = { 'CRITICAL': 4, 'HIGH': 3, 'MEDIUM': 2, 'LOW': 1 };
      return severityOrder[b.severity] - severityOrder[a.severity];
    });
  }

  /**
   * Detect Lambda cold start issues and optimization opportunities
   */
  async detectLambdaColdStartIssues(resources: ResourceMetrics[]): Promise<LambdaColdStartIssue[]> {
    const issues: LambdaColdStartIssue[] = [];

    for (const resource of resources) {
      if (resource.resourceType !== 'LambdaFunction') continue;

      const initDuration = resource.metrics['InitDuration'] || 0;
      const invocations = resource.metrics['Invocations'] || 0;
      const errors = resource.metrics['Errors'] || 0;
      const memorySize = parseInt(resource.tags['MemorySize'] || '128');
      const runtime = resource.tags['Runtime'] || 'unknown';

      // Calculate cold start frequency (simplified)
      const coldStartFrequency = this.estimateColdStartFrequency(invocations, initDuration);

      if (initDuration > this.LAMBDA_COLD_START_THRESHOLD && coldStartFrequency > 0.1) {
        const recommendedSolution = this.recommendColdStartSolution(
          initDuration,
          memorySize,
          runtime,
          invocations
        );

        const estimatedImprovement = this.calculateColdStartImprovement(
          initDuration,
          recommendedSolution,
          memorySize
        );

        issues.push({
          functionName: resource.resourceId,
          avgColdStartTime: initDuration,
          coldStartFrequency,
          memorySize,
          runtime,
          recommendedSolution,
          estimatedImprovement
        });
      }
    }

    return issues.sort((a, b) => b.avgColdStartTime - a.avgColdStartTime);
  }

  /**
   * Analyze EC2 instance performance
   */
  private async analyzeEC2Performance(instances: ResourceMetrics[]): Promise<PerformanceRecommendation[]> {
    const recommendations: PerformanceRecommendation[] = [];

    for (const instance of instances) {
      const cpuUtilization = instance.metrics['CPUUtilization'] || 0;
      const memoryUtilization = instance.metrics['MemoryUtilization'] || 0;
      const networkIn = instance.metrics['NetworkIn'] || 0;
      const networkOut = instance.metrics['NetworkOut'] || 0;

      const currentPerformance: PerformanceMetrics = {
        cpuUtilization,
        memoryUtilization,
        networkUtilization: (networkIn + networkOut) / (1024 * 1024) // Convert to MB
      };

      // High CPU utilization - scale up
      if (cpuUtilization > this.CPU_HIGH_THRESHOLD) {
        recommendations.push({
          type: 'SCALE_UP',
          resourceId: instance.resourceId,
          resourceType: instance.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, cpuUtilization: 60 },
          confidenceScore: 0.9,
          urgency: cpuUtilization > 95 ? 'CRITICAL' : 'HIGH',
          reasoning: `CPU utilization at ${cpuUtilization.toFixed(1)}% exceeds threshold of ${this.CPU_HIGH_THRESHOLD}%`,
          implementationSteps: [
            'Create AMI snapshot for rollback',
            'Modify instance type to larger size',
            'Monitor performance for 30 minutes',
            'Verify application performance improvement'
          ],
          estimatedImpact: 'Improved response times and reduced CPU bottlenecks',
          requiresApproval: true
        });
      }

      // High memory utilization
      if (memoryUtilization > this.MEMORY_HIGH_THRESHOLD) {
        recommendations.push({
          type: 'OPTIMIZE_MEMORY',
          resourceId: instance.resourceId,
          resourceType: instance.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, memoryUtilization: 70 },
          confidenceScore: 0.85,
          urgency: memoryUtilization > 95 ? 'CRITICAL' : 'HIGH',
          reasoning: `Memory utilization at ${memoryUtilization.toFixed(1)}% exceeds threshold of ${this.MEMORY_HIGH_THRESHOLD}%`,
          implementationSteps: [
            'Analyze memory usage patterns',
            'Scale to memory-optimized instance type',
            'Implement memory optimization in applications',
            'Monitor memory usage post-optimization'
          ],
          estimatedImpact: 'Reduced memory pressure and improved application stability',
          requiresApproval: true
        });
      }

      // Low utilization - scale down
      if (cpuUtilization < this.CPU_LOW_THRESHOLD && memoryUtilization < this.MEMORY_LOW_THRESHOLD) {
        recommendations.push({
          type: 'SCALE_DOWN',
          resourceId: instance.resourceId,
          resourceType: instance.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, cpuUtilization: 40, memoryUtilization: 50 },
          confidenceScore: 0.8,
          urgency: 'LOW',
          reasoning: `Low resource utilization: CPU ${cpuUtilization.toFixed(1)}%, Memory ${memoryUtilization.toFixed(1)}%`,
          implementationSteps: [
            'Create AMI snapshot for rollback',
            'Modify instance type to smaller size',
            'Monitor performance for 24 hours',
            'Rollback if performance degrades'
          ],
          estimatedImpact: 'Cost savings while maintaining adequate performance',
          requiresApproval: false
        });
      }
    }

    return recommendations;
  }

  /**
   * Analyze RDS instance performance
   */
  private async analyzeRDSPerformance(instances: ResourceMetrics[]): Promise<PerformanceRecommendation[]> {
    const recommendations: PerformanceRecommendation[] = [];

    for (const instance of instances) {
      const cpuUtilization = instance.metrics['CPUUtilization'] || 0;
      const connections = instance.metrics['DatabaseConnections'] || 0;
      const readLatency = instance.metrics['ReadLatency'] || 0;
      const writeLatency = instance.metrics['WriteLatency'] || 0;

      const maxConnections = this.getMaxConnections(instance);
      const connectionUtilization = (connections / maxConnections) * 100;

      const currentPerformance: PerformanceMetrics = {
        cpuUtilization,
        responseTime: (readLatency + writeLatency) * 1000, // Convert to milliseconds
        throughput: connections
      };

      // High connection utilization
      if (connectionUtilization > 80) {
        recommendations.push({
          type: 'CONNECTION_POOLING',
          resourceId: instance.resourceId,
          resourceType: instance.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, throughput: connections * 0.7 },
          confidenceScore: 0.9,
          urgency: connectionUtilization > 95 ? 'CRITICAL' : 'HIGH',
          reasoning: `Database connections at ${connectionUtilization.toFixed(1)}% of maximum capacity`,
          implementationSteps: [
            'Implement connection pooling in applications',
            'Configure optimal pool sizes',
            'Monitor connection usage patterns',
            'Consider read replicas for read-heavy workloads'
          ],
          estimatedImpact: 'Improved connection efficiency and reduced connection errors',
          requiresApproval: false
        });
      }

      // High CPU on database
      if (cpuUtilization > 80) {
        recommendations.push({
          type: 'SCALE_UP',
          resourceId: instance.resourceId,
          resourceType: instance.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, cpuUtilization: 60 },
          confidenceScore: 0.85,
          urgency: cpuUtilization > 95 ? 'CRITICAL' : 'HIGH',
          reasoning: `Database CPU utilization at ${cpuUtilization.toFixed(1)}% indicates performance bottleneck`,
          implementationSteps: [
            'Create database snapshot',
            'Scale to larger instance class',
            'Monitor query performance',
            'Optimize slow queries if needed'
          ],
          estimatedImpact: 'Improved query performance and reduced response times',
          requiresApproval: true
        });
      }

      // High latency
      if (readLatency > 0.05 || writeLatency > 0.1) { // 50ms read, 100ms write thresholds
        recommendations.push({
          type: 'OPTIMIZE_MEMORY',
          resourceId: instance.resourceId,
          resourceType: instance.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, responseTime: 25 },
          confidenceScore: 0.75,
          urgency: 'MEDIUM',
          reasoning: `High database latency: Read ${(readLatency * 1000).toFixed(1)}ms, Write ${(writeLatency * 1000).toFixed(1)}ms`,
          implementationSteps: [
            'Analyze slow query logs',
            'Add missing database indexes',
            'Consider memory-optimized instance type',
            'Implement query optimization'
          ],
          estimatedImpact: 'Reduced query response times and improved application performance',
          requiresApproval: false
        });
      }
    }

    return recommendations;
  }

  /**
   * Analyze Lambda function performance
   */
  private async analyzeLambdaPerformance(functions: ResourceMetrics[]): Promise<PerformanceRecommendation[]> {
    const recommendations: PerformanceRecommendation[] = [];

    for (const func of functions) {
      const duration = func.metrics['Duration'] || 0;
      const initDuration = func.metrics['InitDuration'] || 0;
      const memoryUtilization = func.metrics['MemoryUtilization'] || 0;
      const errors = func.metrics['Errors'] || 0;
      const invocations = func.metrics['Invocations'] || 0;

      const errorRate = invocations > 0 ? errors / invocations : 0;
      const memorySize = parseInt(func.tags['MemorySize'] || '128');

      const currentPerformance: PerformanceMetrics = {
        cpuUtilization: memoryUtilization, // Lambda doesn't expose CPU directly
        memoryUtilization,
        responseTime: duration,
        errorRate
      };

      // Cold start issues
      if (initDuration > this.LAMBDA_COLD_START_THRESHOLD) {
        recommendations.push({
          type: 'PROVISION_CONCURRENCY',
          resourceId: func.resourceId,
          resourceType: func.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, responseTime: duration - initDuration },
          confidenceScore: 0.8,
          urgency: initDuration > 2000 ? 'HIGH' : 'MEDIUM',
          reasoning: `Cold start time of ${initDuration.toFixed(0)}ms exceeds threshold`,
          implementationSteps: [
            'Configure provisioned concurrency',
            'Set appropriate concurrency level based on traffic patterns',
            'Monitor cold start metrics',
            'Adjust concurrency as needed'
          ],
          estimatedImpact: `Reduced cold start latency by ~${initDuration.toFixed(0)}ms`,
          requiresApproval: false
        });
      }

      // Memory optimization
      if (memoryUtilization < 50 && memorySize > 128) {
        const recommendedMemory = Math.max(128, Math.ceil(memorySize * (memoryUtilization / 100)));
        recommendations.push({
          type: 'OPTIMIZE_MEMORY',
          resourceId: func.resourceId,
          resourceType: func.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, memoryUtilization: 70 },
          confidenceScore: 0.7,
          urgency: 'LOW',
          reasoning: `Memory utilization at ${memoryUtilization.toFixed(1)}% suggests over-provisioning`,
          implementationSteps: [
            `Reduce memory allocation from ${memorySize}MB to ${recommendedMemory}MB`,
            'Monitor function performance',
            'Adjust memory if performance degrades'
          ],
          estimatedImpact: 'Cost savings through right-sizing memory allocation',
          requiresApproval: false
        });
      }

      // High error rate
      if (errorRate > this.ERROR_RATE_THRESHOLD) {
        recommendations.push({
          type: 'OPTIMIZE_MEMORY',
          resourceId: func.resourceId,
          resourceType: func.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, errorRate: 0.01 },
          confidenceScore: 0.6,
          urgency: errorRate > 0.1 ? 'HIGH' : 'MEDIUM',
          reasoning: `Error rate of ${(errorRate * 100).toFixed(1)}% exceeds threshold`,
          implementationSteps: [
            'Analyze CloudWatch logs for error patterns',
            'Increase memory allocation if timeout errors',
            'Fix application code issues',
            'Implement proper error handling'
          ],
          estimatedImpact: 'Improved function reliability and reduced error rates',
          requiresApproval: false
        });
      }
    }

    return recommendations;
  }

  /**
   * Analyze Auto Scaling Groups
   */
  private async analyzeAutoScalingGroups(asgs: ResourceMetrics[]): Promise<PerformanceRecommendation[]> {
    const recommendations: PerformanceRecommendation[] = [];

    for (const asg of asgs) {
      const desiredCapacity = asg.metrics['DesiredCapacity'] || 0;
      const currentCapacity = asg.metrics['CurrentCapacity'] || 0;
      const avgCpuUtilization = asg.metrics['CPUUtilization'] || 0;

      const currentPerformance: PerformanceMetrics = {
        cpuUtilization: avgCpuUtilization,
        throughput: currentCapacity
      };

      // Auto Scaling Group not scaling properly
      if (avgCpuUtilization > 80 && currentCapacity === desiredCapacity) {
        recommendations.push({
          type: 'AUTO_SCALING',
          resourceId: asg.resourceId,
          resourceType: asg.resourceType,
          currentPerformance,
          targetPerformance: { ...currentPerformance, cpuUtilization: 60 },
          confidenceScore: 0.85,
          urgency: 'HIGH',
          reasoning: `ASG not scaling despite high CPU utilization (${avgCpuUtilization.toFixed(1)}%)`,
          implementationSteps: [
            'Review Auto Scaling policies and thresholds',
            'Adjust scaling policies for faster response',
            'Increase maximum capacity if needed',
            'Monitor scaling behavior'
          ],
          estimatedImpact: 'Improved application responsiveness during traffic spikes',
          requiresApproval: false
        });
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

  private getCurrentCapacity(resource: ResourceMetrics): number {
    // Simplified capacity calculation based on instance type
    const instanceType = resource.tags['InstanceType'] || 'unknown';
    const sizeFactors: Record<string, number> = {
      'nano': 1, 'micro': 2, 'small': 4, 'medium': 8, 
      'large': 16, 'xlarge': 32, '2xlarge': 64
    };
    
    const size = instanceType.split('.')[1] || 'medium';
    return sizeFactors[size] || 8;
  }

  private calculateRecommendedCapacity(resource: ResourceMetrics, direction: 'UP' | 'DOWN'): number {
    const currentCapacity = this.getCurrentCapacity(resource);
    const scalingFactor = direction === 'UP' ? 2 : 0.5;
    return Math.max(1, Math.round(currentCapacity * scalingFactor));
  }

  private calculateScalingFactor(currentValue: number, threshold: number): number {
    return Math.abs(currentValue - threshold) / threshold;
  }

  private calculateConfidenceScore(value1: number, value2: number): number {
    const ratio = Math.abs(value1 - value2) / Math.max(value1, value2);
    return Math.min(1, ratio);
  }

  private getMaxConnections(resource: ResourceMetrics): number {
    // Simplified max connections calculation based on instance class
    const instanceClass = resource.tags['DBInstanceClass'] || 'db.t3.micro';
    const connectionLimits: Record<string, number> = {
      'db.t3.micro': 20,
      'db.t3.small': 45,
      'db.t3.medium': 90,
      'db.t3.large': 180,
      'db.t3.xlarge': 360,
      'db.t3.2xlarge': 720
    };
    
    return connectionLimits[instanceClass] || 100;
  }

  private generateConnectionLimitRecommendation(utilization: number): string {
    if (utilization > 0.95) {
      return 'Immediate action required: Scale up instance or implement connection pooling';
    } else if (utilization > 0.9) {
      return 'Implement connection pooling and monitor usage patterns';
    } else {
      return 'Consider connection pooling optimization';
    }
  }

  private estimateColdStartFrequency(invocations: number, initDuration: number): number {
    // Simplified cold start frequency estimation
    if (invocations === 0) return 0;
    
    // Assume cold starts occur when function hasn't been invoked for 15 minutes
    const estimatedColdStarts = Math.max(1, Math.floor(invocations / 10));
    return estimatedColdStarts / invocations;
  }

  private recommendColdStartSolution(
    initDuration: number,
    memorySize: number,
    runtime: string,
    invocations: number
  ): 'PROVISIONED_CONCURRENCY' | 'MEMORY_INCREASE' | 'RUNTIME_OPTIMIZATION' {
    // High invocation rate - use provisioned concurrency
    if (invocations > 1000) {
      return 'PROVISIONED_CONCURRENCY';
    }
    
    // Low memory and high init duration - increase memory
    if (memorySize < 512 && initDuration > 1000) {
      return 'MEMORY_INCREASE';
    }
    
    // Runtime-specific optimizations
    if (runtime.includes('java') || runtime.includes('dotnet')) {
      return 'PROVISIONED_CONCURRENCY';
    }
    
    return 'RUNTIME_OPTIMIZATION';
  }

  private calculateColdStartImprovement(
    currentInitDuration: number,
    solution: 'PROVISIONED_CONCURRENCY' | 'MEMORY_INCREASE' | 'RUNTIME_OPTIMIZATION',
    memorySize: number
  ): number {
    switch (solution) {
      case 'PROVISIONED_CONCURRENCY':
        return currentInitDuration * 0.95; // 95% improvement
      case 'MEMORY_INCREASE':
        const memoryFactor = Math.min(2, 1024 / memorySize);
        return currentInitDuration * (1 - 0.3 * memoryFactor); // Up to 60% improvement
      case 'RUNTIME_OPTIMIZATION':
        return currentInitDuration * 0.3; // 30% improvement
      default:
        return 0;
    }
  }
}