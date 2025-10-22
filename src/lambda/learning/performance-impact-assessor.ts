import { CloudWatchClient, GetMetricStatisticsCommand, GetMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import { ApplicationInsightsClient, DescribeApplicationCommand } from '@aws-sdk/client-applicationinsights';
import { Decision } from '../../types';

export interface PerformanceImpactAssessment {
  decisionId: string;
  resourceId: string;
  actionType: string;
  assessmentPeriod: {
    start: Date;
    end: Date;
    durationHours: number;
  };
  baselineMetrics: PerformanceMetrics;
  postActionMetrics: PerformanceMetrics;
  impactAnalysis: ImpactAnalysis;
  performanceScore: number; // 0-100, higher is better
  recommendations: string[];
  alertsTriggered: Alert[];
  assessmentDate: Date;
}

export interface PerformanceMetrics {
  cpu: MetricStatistics;
  memory: MetricStatistics;
  disk: DiskMetrics;
  network: NetworkMetrics;
  application: ApplicationMetrics;
  database?: DatabaseMetrics;
}

export interface MetricStatistics {
  average: number;
  maximum: number;
  minimum: number;
  p95: number;
  p99: number;
  standardDeviation: number;
  dataPoints: number;
}

export interface DiskMetrics {
  readOps: MetricStatistics;
  writeOps: MetricStatistics;
  readThroughput: MetricStatistics;
  writeThroughput: MetricStatistics;
  utilization: MetricStatistics;
}

export interface NetworkMetrics {
  inbound: MetricStatistics;
  outbound: MetricStatistics;
  packetsIn: MetricStatistics;
  packetsOut: MetricStatistics;
  latency?: MetricStatistics;
}

export interface ApplicationMetrics {
  responseTime: MetricStatistics;
  throughput: MetricStatistics;
  errorRate: MetricStatistics;
  availability: number; // percentage
  concurrentUsers?: MetricStatistics;
}

export interface DatabaseMetrics {
  connections: MetricStatistics;
  queryDuration: MetricStatistics;
  lockWaits: MetricStatistics;
  bufferHitRatio: MetricStatistics;
}

export interface ImpactAnalysis {
  cpuImpact: ImpactMetric;
  memoryImpact: ImpactMetric;
  diskImpact: ImpactMetric;
  networkImpact: ImpactMetric;
  applicationImpact: ImpactMetric;
  overallImpact: OverallImpact;
}

export interface ImpactMetric {
  percentageChange: number;
  absoluteChange: number;
  significance: 'NEGLIGIBLE' | 'MINOR' | 'MODERATE' | 'SIGNIFICANT' | 'CRITICAL';
  direction: 'IMPROVED' | 'DEGRADED' | 'NEUTRAL';
  confidence: number; // 0-1
}

export interface OverallImpact {
  score: number; // -100 to 100, positive is improvement
  category: 'MAJOR_IMPROVEMENT' | 'IMPROVEMENT' | 'NEUTRAL' | 'DEGRADATION' | 'MAJOR_DEGRADATION';
  primaryFactors: string[];
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

export interface Alert {
  metric: string;
  threshold: number;
  actualValue: number;
  severity: 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
  timestamp: Date;
  description: string;
}

export class PerformanceImpactAssessor {
  private cloudWatchClient: CloudWatchClient;
  private appInsightsClient: ApplicationInsightsClient;

  constructor() {
    this.cloudWatchClient = new CloudWatchClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.appInsightsClient = new ApplicationInsightsClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
  }

  /**
   * Assess performance impact of a decision
   */
  async assessPerformanceImpact(
    decision: Decision,
    monitoringHours: number = 24
  ): Promise<PerformanceImpactAssessment> {
    if (!decision.executedAt) {
      throw new Error('Decision must be executed to assess performance impact');
    }

    const executionTime = decision.executedAt;
    const assessmentEnd = new Date(executionTime.getTime() + (monitoringHours * 60 * 60 * 1000));
    const baselineStart = new Date(executionTime.getTime() - (monitoringHours * 60 * 60 * 1000));

    // Collect baseline metrics (before action)
    const baselineMetrics = await this.collectPerformanceMetrics(
      decision.resourceId,
      baselineStart,
      executionTime
    );

    // Collect post-action metrics
    const postActionMetrics = await this.collectPerformanceMetrics(
      decision.resourceId,
      executionTime,
      assessmentEnd
    );

    // Analyze impact
    const impactAnalysis = this.analyzeImpact(baselineMetrics, postActionMetrics);

    // Calculate performance score
    const performanceScore = this.calculatePerformanceScore(impactAnalysis);

    // Generate recommendations
    const recommendations = this.generateRecommendations(impactAnalysis, decision);

    // Check for alerts
    const alertsTriggered = this.checkForAlerts(postActionMetrics, decision.resourceId);

    return {
      decisionId: decision.decisionId,
      resourceId: decision.resourceId,
      actionType: decision.recommendationType,
      assessmentPeriod: {
        start: baselineStart,
        end: assessmentEnd,
        durationHours: monitoringHours,
      },
      baselineMetrics,
      postActionMetrics,
      impactAnalysis,
      performanceScore,
      recommendations,
      alertsTriggered,
      assessmentDate: new Date(),
    };
  }

  /**
   * Collect comprehensive performance metrics for a resource
   */
  private async collectPerformanceMetrics(
    resourceId: string,
    startTime: Date,
    endTime: Date
  ): Promise<PerformanceMetrics> {
    const metrics: PerformanceMetrics = {
      cpu: await this.getMetricStatistics('AWS/EC2', 'CPUUtilization', resourceId, startTime, endTime),
      memory: await this.getMetricStatistics('CWAgent', 'mem_used_percent', resourceId, startTime, endTime),
      disk: {
        readOps: await this.getMetricStatistics('AWS/EC2', 'DiskReadOps', resourceId, startTime, endTime),
        writeOps: await this.getMetricStatistics('AWS/EC2', 'DiskWriteOps', resourceId, startTime, endTime),
        readThroughput: await this.getMetricStatistics('AWS/EC2', 'DiskReadBytes', resourceId, startTime, endTime),
        writeThroughput: await this.getMetricStatistics('AWS/EC2', 'DiskWriteBytes', resourceId, startTime, endTime),
        utilization: await this.getMetricStatistics('CWAgent', 'disk_used_percent', resourceId, startTime, endTime),
      },
      network: {
        inbound: await this.getMetricStatistics('AWS/EC2', 'NetworkIn', resourceId, startTime, endTime),
        outbound: await this.getMetricStatistics('AWS/EC2', 'NetworkOut', resourceId, startTime, endTime),
        packetsIn: await this.getMetricStatistics('AWS/EC2', 'NetworkPacketsIn', resourceId, startTime, endTime),
        packetsOut: await this.getMetricStatistics('AWS/EC2', 'NetworkPacketsOut', resourceId, startTime, endTime),
      },
      application: {
        responseTime: await this.getMetricStatistics('AWS/ApplicationELB', 'TargetResponseTime', resourceId, startTime, endTime),
        throughput: await this.getMetricStatistics('AWS/ApplicationELB', 'RequestCount', resourceId, startTime, endTime),
        errorRate: await this.getMetricStatistics('AWS/ApplicationELB', 'HTTPCode_Target_5XX_Count', resourceId, startTime, endTime),
        availability: await this.calculateAvailability(resourceId, startTime, endTime),
      },
    };

    // Add database metrics if it's a database resource
    if (resourceId.startsWith('db-') || resourceId.includes('rds')) {
      metrics.database = {
        connections: await this.getMetricStatistics('AWS/RDS', 'DatabaseConnections', resourceId, startTime, endTime),
        queryDuration: await this.getMetricStatistics('AWS/RDS', 'ReadLatency', resourceId, startTime, endTime),
        lockWaits: await this.getMetricStatistics('AWS/RDS', 'DeadlockCount', resourceId, startTime, endTime),
        bufferHitRatio: await this.getMetricStatistics('AWS/RDS', 'BufferCacheHitRatio', resourceId, startTime, endTime),
      };
    }

    return metrics;
  }

  /**
   * Get statistical data for a specific metric
   */
  private async getMetricStatistics(
    namespace: string,
    metricName: string,
    resourceId: string,
    startTime: Date,
    endTime: Date
  ): Promise<MetricStatistics> {
    try {
      const response = await this.cloudWatchClient.send(new GetMetricStatisticsCommand({
        Namespace: namespace,
        MetricName: metricName,
        Dimensions: [
          {
            Name: this.getDimensionName(namespace),
            Value: resourceId,
          },
        ],
        StartTime: startTime,
        EndTime: endTime,
        Period: 300, // 5 minutes
        Statistics: ['Average', 'Maximum', 'Minimum'],
        ExtendedStatistics: ['p95', 'p99'],
      }));

      if (!response.Datapoints || response.Datapoints.length === 0) {
        return this.getDefaultMetricStatistics();
      }

      const datapoints = response.Datapoints;
      const values = datapoints.map(dp => dp.Average || 0);
      
      return {
        average: values.reduce((sum, val) => sum + val, 0) / values.length,
        maximum: Math.max(...datapoints.map(dp => dp.Maximum || 0)),
        minimum: Math.min(...datapoints.map(dp => dp.Minimum || 0)),
        p95: datapoints.reduce((sum, dp) => sum + (dp.ExtendedStatistics?.p95 || 0), 0) / datapoints.length,
        p99: datapoints.reduce((sum, dp) => sum + (dp.ExtendedStatistics?.p99 || 0), 0) / datapoints.length,
        standardDeviation: this.calculateStandardDeviation(values),
        dataPoints: datapoints.length,
      };
    } catch (error) {
      console.error(`Error getting metric statistics for ${metricName}:`, error);
      return this.getDefaultMetricStatistics();
    }
  }

  /**
   * Get dimension name based on namespace
   */
  private getDimensionName(namespace: string): string {
    const dimensionMap: Record<string, string> = {
      'AWS/EC2': 'InstanceId',
      'AWS/RDS': 'DBInstanceIdentifier',
      'AWS/ApplicationELB': 'LoadBalancer',
      'AWS/Lambda': 'FunctionName',
      'CWAgent': 'InstanceId',
    };

    return dimensionMap[namespace] || 'InstanceId';
  }

  /**
   * Calculate availability percentage
   */
  private async calculateAvailability(
    resourceId: string,
    startTime: Date,
    endTime: Date
  ): Promise<number> {
    try {
      // Get status check metrics
      const statusCheckResponse = await this.cloudWatchClient.send(new GetMetricStatisticsCommand({
        Namespace: 'AWS/EC2',
        MetricName: 'StatusCheckFailed',
        Dimensions: [{ Name: 'InstanceId', Value: resourceId }],
        StartTime: startTime,
        EndTime: endTime,
        Period: 300,
        Statistics: ['Sum'],
      }));

      if (!statusCheckResponse.Datapoints || statusCheckResponse.Datapoints.length === 0) {
        return 100; // Assume 100% if no data
      }

      const totalChecks = statusCheckResponse.Datapoints.length;
      const failedChecks = statusCheckResponse.Datapoints.reduce((sum, dp) => sum + (dp.Sum || 0), 0);
      
      return ((totalChecks - failedChecks) / totalChecks) * 100;
    } catch (error) {
      console.error('Error calculating availability:', error);
      return 100; // Default to 100% if calculation fails
    }
  }

  /**
   * Analyze impact between baseline and post-action metrics
   */
  private analyzeImpact(
    baseline: PerformanceMetrics,
    postAction: PerformanceMetrics
  ): ImpactAnalysis {
    const cpuImpact = this.calculateImpactMetric(baseline.cpu.average, postAction.cpu.average, 'cpu');
    const memoryImpact = this.calculateImpactMetric(baseline.memory.average, postAction.memory.average, 'memory');
    
    const diskImpact = this.calculateImpactMetric(
      (baseline.disk.readOps.average + baseline.disk.writeOps.average),
      (postAction.disk.readOps.average + postAction.disk.writeOps.average),
      'disk'
    );

    const networkImpact = this.calculateImpactMetric(
      (baseline.network.inbound.average + baseline.network.outbound.average),
      (postAction.network.inbound.average + postAction.network.outbound.average),
      'network'
    );

    const applicationImpact = this.calculateApplicationImpact(baseline.application, postAction.application);

    const overallImpact = this.calculateOverallImpact([cpuImpact, memoryImpact, diskImpact, networkImpact, applicationImpact]);

    return {
      cpuImpact,
      memoryImpact,
      diskImpact,
      networkImpact,
      applicationImpact,
      overallImpact,
    };
  }

  /**
   * Calculate impact metric for a specific performance dimension
   */
  private calculateImpactMetric(
    baselineValue: number,
    postActionValue: number,
    metricType: string
  ): ImpactMetric {
    const percentageChange = baselineValue > 0 ? ((postActionValue - baselineValue) / baselineValue) * 100 : 0;
    const absoluteChange = postActionValue - baselineValue;

    // Determine significance based on percentage change
    let significance: ImpactMetric['significance'];
    const absPercentage = Math.abs(percentageChange);
    
    if (absPercentage < 5) significance = 'NEGLIGIBLE';
    else if (absPercentage < 15) significance = 'MINOR';
    else if (absPercentage < 30) significance = 'MODERATE';
    else if (absPercentage < 50) significance = 'SIGNIFICANT';
    else significance = 'CRITICAL';

    // Determine direction based on metric type and change
    let direction: ImpactMetric['direction'];
    if (Math.abs(percentageChange) < 2) {
      direction = 'NEUTRAL';
    } else if (metricType === 'cpu' || metricType === 'memory') {
      // For CPU and memory, lower is generally better
      direction = percentageChange < 0 ? 'IMPROVED' : 'DEGRADED';
    } else if (metricType === 'responseTime') {
      // For response time, lower is better
      direction = percentageChange < 0 ? 'IMPROVED' : 'DEGRADED';
    } else {
      // For throughput and other metrics, higher might be better
      direction = percentageChange > 0 ? 'IMPROVED' : 'DEGRADED';
    }

    // Calculate confidence based on data availability and consistency
    const confidence = this.calculateConfidence(baselineValue, postActionValue, significance);

    return {
      percentageChange,
      absoluteChange,
      significance,
      direction,
      confidence,
    };
  }

  /**
   * Calculate application-specific impact
   */
  private calculateApplicationImpact(
    baseline: ApplicationMetrics,
    postAction: ApplicationMetrics
  ): ImpactMetric {
    // Weighted impact calculation for application metrics
    const responseTimeImpact = this.calculateImpactMetric(baseline.responseTime.average, postAction.responseTime.average, 'responseTime');
    const throughputImpact = this.calculateImpactMetric(baseline.throughput.average, postAction.throughput.average, 'throughput');
    const errorRateImpact = this.calculateImpactMetric(baseline.errorRate.average, postAction.errorRate.average, 'errorRate');
    const availabilityImpact = this.calculateImpactMetric(baseline.availability, postAction.availability, 'availability');

    // Weighted average (response time and availability are most important)
    const weightedPercentageChange = (
      responseTimeImpact.percentageChange * 0.3 +
      throughputImpact.percentageChange * 0.2 +
      errorRateImpact.percentageChange * 0.2 +
      availabilityImpact.percentageChange * 0.3
    );

    const weightedAbsoluteChange = (
      responseTimeImpact.absoluteChange * 0.3 +
      throughputImpact.absoluteChange * 0.2 +
      errorRateImpact.absoluteChange * 0.2 +
      availabilityImpact.absoluteChange * 0.3
    );

    // Determine overall significance (take the highest)
    const significances = [responseTimeImpact, throughputImpact, errorRateImpact, availabilityImpact]
      .map(impact => impact.significance);
    const significance = this.getHighestSignificance(significances);

    // Determine overall direction
    const improvements = [responseTimeImpact, throughputImpact, errorRateImpact, availabilityImpact]
      .filter(impact => impact.direction === 'IMPROVED').length;
    const degradations = [responseTimeImpact, throughputImpact, errorRateImpact, availabilityImpact]
      .filter(impact => impact.direction === 'DEGRADED').length;

    let direction: ImpactMetric['direction'];
    if (improvements > degradations) direction = 'IMPROVED';
    else if (degradations > improvements) direction = 'DEGRADED';
    else direction = 'NEUTRAL';

    const confidence = Math.min(
      responseTimeImpact.confidence,
      throughputImpact.confidence,
      errorRateImpact.confidence,
      availabilityImpact.confidence
    );

    return {
      percentageChange: weightedPercentageChange,
      absoluteChange: weightedAbsoluteChange,
      significance,
      direction,
      confidence,
    };
  }

  /**
   * Calculate overall impact across all metrics
   */
  private calculateOverallImpact(impacts: ImpactMetric[]): OverallImpact {
    // Calculate weighted score (-100 to 100)
    let score = 0;
    const weights = [0.25, 0.2, 0.15, 0.15, 0.25]; // CPU, Memory, Disk, Network, Application

    impacts.forEach((impact, index) => {
      const weight = weights[index] || 0.2;
      let impactScore = 0;

      if (impact.direction === 'IMPROVED') {
        impactScore = Math.min(50, Math.abs(impact.percentageChange));
      } else if (impact.direction === 'DEGRADED') {
        impactScore = -Math.min(50, Math.abs(impact.percentageChange));
      }

      score += impactScore * weight;
    });

    // Determine category
    let category: OverallImpact['category'];
    if (score > 20) category = 'MAJOR_IMPROVEMENT';
    else if (score > 5) category = 'IMPROVEMENT';
    else if (score > -5) category = 'NEUTRAL';
    else if (score > -20) category = 'DEGRADATION';
    else category = 'MAJOR_DEGRADATION';

    // Identify primary factors
    const primaryFactors = impacts
      .map((impact, index) => ({ impact, metric: ['CPU', 'Memory', 'Disk', 'Network', 'Application'][index] }))
      .filter(item => item.impact.significance === 'SIGNIFICANT' || item.impact.significance === 'CRITICAL')
      .map(item => `${item.metric}: ${item.impact.direction} (${item.impact.percentageChange.toFixed(1)}%)`);

    // Determine risk level
    let riskLevel: OverallImpact['riskLevel'];
    const criticalImpacts = impacts.filter(impact => impact.significance === 'CRITICAL').length;
    const significantImpacts = impacts.filter(impact => impact.significance === 'SIGNIFICANT').length;

    if (criticalImpacts > 0 || score < -30) riskLevel = 'CRITICAL';
    else if (significantImpacts > 1 || score < -15) riskLevel = 'HIGH';
    else if (significantImpacts > 0 || score < -5) riskLevel = 'MEDIUM';
    else riskLevel = 'LOW';

    return {
      score,
      category,
      primaryFactors,
      riskLevel,
    };
  }

  /**
   * Calculate performance score (0-100)
   */
  private calculatePerformanceScore(impactAnalysis: ImpactAnalysis): number {
    const baseScore = 50; // Neutral starting point
    const overallScore = impactAnalysis.overallImpact.score;
    
    // Convert overall impact score (-100 to 100) to performance score (0-100)
    const performanceScore = baseScore + (overallScore / 2);
    
    return Math.max(0, Math.min(100, performanceScore));
  }

  /**
   * Generate recommendations based on impact analysis
   */
  private generateRecommendations(
    impactAnalysis: ImpactAnalysis,
    decision: Decision
  ): string[] {
    const recommendations: string[] = [];

    // CPU recommendations
    if (impactAnalysis.cpuImpact.direction === 'DEGRADED' && impactAnalysis.cpuImpact.significance !== 'NEGLIGIBLE') {
      recommendations.push('Consider scaling up CPU resources or optimizing application CPU usage');
    }

    // Memory recommendations
    if (impactAnalysis.memoryImpact.direction === 'DEGRADED' && impactAnalysis.memoryImpact.significance !== 'NEGLIGIBLE') {
      recommendations.push('Monitor memory usage closely and consider increasing memory allocation');
    }

    // Application recommendations
    if (impactAnalysis.applicationImpact.direction === 'DEGRADED') {
      recommendations.push('Review application performance metrics and consider rollback if degradation continues');
    }

    // Overall recommendations
    if (impactAnalysis.overallImpact.riskLevel === 'CRITICAL') {
      recommendations.push('URGENT: Consider immediate rollback due to critical performance degradation');
    } else if (impactAnalysis.overallImpact.riskLevel === 'HIGH') {
      recommendations.push('Monitor closely and prepare rollback plan if performance does not improve');
    }

    // Positive recommendations
    if (impactAnalysis.overallImpact.category === 'MAJOR_IMPROVEMENT') {
      recommendations.push('Excellent results! Consider applying similar optimizations to other resources');
    } else if (impactAnalysis.overallImpact.category === 'IMPROVEMENT') {
      recommendations.push('Good performance improvement observed. Continue monitoring for stability');
    }

    return recommendations.length > 0 ? recommendations : ['Continue monitoring performance metrics'];
  }

  /**
   * Check for performance alerts
   */
  private checkForAlerts(metrics: PerformanceMetrics, resourceId: string): Alert[] {
    const alerts: Alert[] = [];

    // CPU alerts
    if (metrics.cpu.average > 80) {
      alerts.push({
        metric: 'CPU Utilization',
        threshold: 80,
        actualValue: metrics.cpu.average,
        severity: metrics.cpu.average > 90 ? 'CRITICAL' : 'WARNING',
        timestamp: new Date(),
        description: `High CPU utilization detected on ${resourceId}`,
      });
    }

    // Memory alerts
    if (metrics.memory.average > 85) {
      alerts.push({
        metric: 'Memory Utilization',
        threshold: 85,
        actualValue: metrics.memory.average,
        severity: metrics.memory.average > 95 ? 'CRITICAL' : 'WARNING',
        timestamp: new Date(),
        description: `High memory utilization detected on ${resourceId}`,
      });
    }

    // Application alerts
    if (metrics.application.errorRate.average > 5) {
      alerts.push({
        metric: 'Error Rate',
        threshold: 5,
        actualValue: metrics.application.errorRate.average,
        severity: metrics.application.errorRate.average > 10 ? 'CRITICAL' : 'ERROR',
        timestamp: new Date(),
        description: `High error rate detected for ${resourceId}`,
      });
    }

    // Availability alerts
    if (metrics.application.availability < 99) {
      alerts.push({
        metric: 'Availability',
        threshold: 99,
        actualValue: metrics.application.availability,
        severity: metrics.application.availability < 95 ? 'CRITICAL' : 'WARNING',
        timestamp: new Date(),
        description: `Low availability detected for ${resourceId}`,
      });
    }

    return alerts;
  }

  /**
   * Helper methods
   */
  private getDefaultMetricStatistics(): MetricStatistics {
    return {
      average: 0,
      maximum: 0,
      minimum: 0,
      p95: 0,
      p99: 0,
      standardDeviation: 0,
      dataPoints: 0,
    };
  }

  private calculateStandardDeviation(values: number[]): number {
    if (values.length === 0) return 0;
    
    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const squaredDiffs = values.map(val => Math.pow(val - mean, 2));
    const avgSquaredDiff = squaredDiffs.reduce((sum, val) => sum + val, 0) / values.length;
    
    return Math.sqrt(avgSquaredDiff);
  }

  private calculateConfidence(
    baselineValue: number,
    postActionValue: number,
    significance: ImpactMetric['significance']
  ): number {
    // Base confidence on data availability and significance
    let confidence = 0.7; // Base confidence

    if (baselineValue > 0 && postActionValue > 0) {
      confidence += 0.2; // Higher confidence with actual data
    }

    // Adjust based on significance
    switch (significance) {
      case 'CRITICAL':
      case 'SIGNIFICANT':
        confidence += 0.1;
        break;
      case 'NEGLIGIBLE':
        confidence -= 0.2;
        break;
    }

    return Math.max(0.1, Math.min(1.0, confidence));
  }

  private getHighestSignificance(significances: ImpactMetric['significance'][]): ImpactMetric['significance'] {
    const order = ['NEGLIGIBLE', 'MINOR', 'MODERATE', 'SIGNIFICANT', 'CRITICAL'];
    let highest = 'NEGLIGIBLE';
    
    for (const sig of significances) {
      if (order.indexOf(sig) > order.indexOf(highest)) {
        highest = sig;
      }
    }
    
    return highest;
  }
}