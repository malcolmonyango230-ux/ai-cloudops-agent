import { 
  CloudWatchClient,
  PutMetricDataCommand,
  PutAnomalyDetectorCommand,
  PutDashboardCommand,
  MetricDatum,
  AnomalyDetector,
  DashboardBody
} from '@aws-sdk/client-cloudwatch';
import { 
  CloudWatchEventsClient,
  PutRuleCommand,
  PutTargetsCommand,
  Target
} from '@aws-sdk/client-cloudwatch-events';

// Custom metrics interface
export interface AgentMetrics {
  decisionAccuracy: number;
  responseTime: number;
  errorRate: number;
  costSavings: number;
  actionsExecuted: number;
  rollbacksRequired: number;
  approvalsPending: number;
  systemHealth: number;
}

export interface MetricConfiguration {
  metricName: string;
  namespace: string;
  dimensions: Array<{ name: string; value: string }>;
  unit: string;
  alarmThreshold?: number;
  comparisonOperator?: string;
  evaluationPeriods?: number;
  treatMissingData?: string;
}

export class CloudWatchMetricsManager {
  private cloudWatchClient: CloudWatchClient;
  private eventsClient: CloudWatchEventsClient;
  private namespace: string;

  constructor(region: string = process.env.AWS_REGION || 'us-east-1') {
    this.cloudWatchClient = new CloudWatchClient({ region });
    this.eventsClient = new CloudWatchEventsClient({ region });
    this.namespace = process.env.CLOUDWATCH_NAMESPACE || 'CloudOps/Agent';
  }

  /**
   * Publish custom metrics for agent performance
   */
  async publishAgentMetrics(metrics: AgentMetrics, dimensions: Record<string, string> = {}): Promise<void> {
    const metricData: MetricDatum[] = [
      {
        MetricName: 'DecisionAccuracy',
        Value: metrics.decisionAccuracy,
        Unit: 'Percent',
        Dimensions: this.buildDimensions({ Type: 'Performance', ...dimensions }),
        Timestamp: new Date()
      },
      {
        MetricName: 'ResponseTime',
        Value: metrics.responseTime,
        Unit: 'Milliseconds',
        Dimensions: this.buildDimensions({ Type: 'Performance', ...dimensions }),
        Timestamp: new Date()
      },
      {
        MetricName: 'ErrorRate',
        Value: metrics.errorRate,
        Unit: 'Percent',
        Dimensions: this.buildDimensions({ Type: 'Reliability', ...dimensions }),
        Timestamp: new Date()
      },
      {
        MetricName: 'CostSavings',
        Value: metrics.costSavings,
        Unit: 'None',
        Dimensions: this.buildDimensions({ Type: 'Cost', ...dimensions }),
        Timestamp: new Date()
      },
      {
        MetricName: 'ActionsExecuted',
        Value: metrics.actionsExecuted,
        Unit: 'Count',
        Dimensions: this.buildDimensions({ Type: 'Operations', ...dimensions }),
        Timestamp: new Date()
      },
      {
        MetricName: 'RollbacksRequired',
        Value: metrics.rollbacksRequired,
        Unit: 'Count',
        Dimensions: this.buildDimensions({ Type: 'Reliability', ...dimensions }),
        Timestamp: new Date()
      },
      {
        MetricName: 'ApprovalsPending',
        Value: metrics.approvalsPending,
        Unit: 'Count',
        Dimensions: this.buildDimensions({ Type: 'Operations', ...dimensions }),
        Timestamp: new Date()
      },
      {
        MetricName: 'SystemHealth',
        Value: metrics.systemHealth,
        Unit: 'Percent',
        Dimensions: this.buildDimensions({ Type: 'Health', ...dimensions }),
        Timestamp: new Date()
      }
    ];

    await this.publishMetrics(metricData);
  }

  /**
   * Publish decision-specific metrics
   */
  async publishDecisionMetrics(
    decisionType: string,
    confidence: number,
    executionTime: number,
    success: boolean,
    costImpact?: number
  ): Promise<void> {
    const metricData: MetricDatum[] = [
      {
        MetricName: 'DecisionConfidence',
        Value: confidence,
        Unit: 'Percent',
        Dimensions: this.buildDimensions({ 
          DecisionType: decisionType,
          Type: 'Decision'
        }),
        Timestamp: new Date()
      },
      {
        MetricName: 'DecisionExecutionTime',
        Value: executionTime,
        Unit: 'Milliseconds',
        Dimensions: this.buildDimensions({ 
          DecisionType: decisionType,
          Type: 'Performance'
        }),
        Timestamp: new Date()
      },
      {
        MetricName: 'DecisionSuccess',
        Value: success ? 1 : 0,
        Unit: 'Count',
        Dimensions: this.buildDimensions({ 
          DecisionType: decisionType,
          Type: 'Success'
        }),
        Timestamp: new Date()
      }
    ];

    if (costImpact !== undefined) {
      metricData.push({
        MetricName: 'DecisionCostImpact',
        Value: costImpact,
        Unit: 'None',
        Dimensions: this.buildDimensions({ 
          DecisionType: decisionType,
          Type: 'Cost'
        }),
        Timestamp: new Date()
      });
    }

    await this.publishMetrics(metricData);
  }

  /**
   * Publish system health metrics
   */
  async publishSystemHealthMetrics(
    componentName: string,
    healthScore: number,
    errorCount: number,
    latency: number
  ): Promise<void> {
    const metricData: MetricDatum[] = [
      {
        MetricName: 'ComponentHealth',
        Value: healthScore,
        Unit: 'Percent',
        Dimensions: this.buildDimensions({ 
          Component: componentName,
          Type: 'Health'
        }),
        Timestamp: new Date()
      },
      {
        MetricName: 'ComponentErrors',
        Value: errorCount,
        Unit: 'Count',
        Dimensions: this.buildDimensions({ 
          Component: componentName,
          Type: 'Errors'
        }),
        Timestamp: new Date()
      },
      {
        MetricName: 'ComponentLatency',
        Value: latency,
        Unit: 'Milliseconds',
        Dimensions: this.buildDimensions({ 
          Component: componentName,
          Type: 'Performance'
        }),
        Timestamp: new Date()
      }
    ];

    await this.publishMetrics(metricData);
  }

  /**
   * Create CloudWatch alarms for system monitoring
   */
  async createSystemAlarms(): Promise<void> {
    const alarmConfigurations = [
      {
        AlarmName: 'CloudOps-Agent-High-Error-Rate',
        MetricName: 'ErrorRate',
        Threshold: 5.0,
        ComparisonOperator: 'GreaterThanThreshold',
        AlarmDescription: 'CloudOps Agent error rate is above 5%',
        TreatMissingData: 'notBreaching'
      },
      {
        AlarmName: 'CloudOps-Agent-Low-Decision-Accuracy',
        MetricName: 'DecisionAccuracy',
        Threshold: 80.0,
        ComparisonOperator: 'LessThanThreshold',
        AlarmDescription: 'CloudOps Agent decision accuracy is below 80%',
        TreatMissingData: 'breaching'
      },
      {
        AlarmName: 'CloudOps-Agent-High-Response-Time',
        MetricName: 'ResponseTime',
        Threshold: 30000,
        ComparisonOperator: 'GreaterThanThreshold',
        AlarmDescription: 'CloudOps Agent response time is above 30 seconds',
        TreatMissingData: 'notBreaching'
      },
      {
        AlarmName: 'CloudOps-Agent-System-Health-Low',
        MetricName: 'SystemHealth',
        Threshold: 70.0,
        ComparisonOperator: 'LessThanThreshold',
        AlarmDescription: 'CloudOps Agent system health is below 70%',
        TreatMissingData: 'breaching'
      },
      {
        AlarmName: 'CloudOps-Agent-High-Rollback-Rate',
        MetricName: 'RollbacksRequired',
        Threshold: 3,
        ComparisonOperator: 'GreaterThanThreshold',
        AlarmDescription: 'CloudOps Agent rollback rate is unusually high',
        TreatMissingData: 'notBreaching'
      }
    ];

    for (const config of alarmConfigurations) {
      await this.createAlarm(config);
    }
  }

  /**
   * Create anomaly detectors for intelligent monitoring
   */
  async createAnomalyDetectors(): Promise<void> {
    const detectorConfigurations = [
      {
        MetricName: 'DecisionAccuracy',
        Stat: 'Average'
      },
      {
        MetricName: 'ResponseTime',
        Stat: 'Average'
      },
      {
        MetricName: 'CostSavings',
        Stat: 'Sum'
      },
      {
        MetricName: 'ActionsExecuted',
        Stat: 'Sum'
      }
    ];

    for (const config of detectorConfigurations) {
      const detector: AnomalyDetector = {
        Namespace: this.namespace,
        MetricName: config.MetricName,
        Stat: config.Stat,
        Dimensions: []
      };

      const command = new PutAnomalyDetectorCommand({
        ...detector
      });

      try {
        await this.cloudWatchClient.send(command);
        console.log(`Created anomaly detector for ${config.MetricName}`);
      } catch (error) {
        console.error(`Failed to create anomaly detector for ${config.MetricName}:`, error);
      }
    }
  }

  /**
   * Create operational dashboard
   */
  async createOperationalDashboard(): Promise<void> {
    const dashboardBody: DashboardBody = {
      widgets: [
        {
          type: "metric",
          x: 0,
          y: 0,
          width: 12,
          height: 6,
          properties: {
            metrics: [
              [this.namespace, "SystemHealth"],
              [".", "DecisionAccuracy"],
              [".", "ErrorRate"]
            ],
            period: 300,
            stat: "Average",
            region: process.env.AWS_REGION || "us-east-1",
            title: "System Health Overview",
            yAxis: {
              left: {
                min: 0,
                max: 100
              }
            }
          }
        },
        {
          type: "metric",
          x: 12,
          y: 0,
          width: 12,
          height: 6,
          properties: {
            metrics: [
              [this.namespace, "ResponseTime"],
              [".", "DecisionExecutionTime"]
            ],
            period: 300,
            stat: "Average",
            region: process.env.AWS_REGION || "us-east-1",
            title: "Performance Metrics",
            yAxis: {
              left: {
                min: 0
              }
            }
          }
        },
        {
          type: "metric",
          x: 0,
          y: 6,
          width: 12,
          height: 6,
          properties: {
            metrics: [
              [this.namespace, "ActionsExecuted"],
              [".", "RollbacksRequired"],
              [".", "ApprovalsPending"]
            ],
            period: 300,
            stat: "Sum",
            region: process.env.AWS_REGION || "us-east-1",
            title: "Operations Metrics"
          }
        },
        {
          type: "metric",
          x: 12,
          y: 6,
          width: 12,
          height: 6,
          properties: {
            metrics: [
              [this.namespace, "CostSavings"],
              [".", "DecisionCostImpact"]
            ],
            period: 300,
            stat: "Sum",
            region: process.env.AWS_REGION || "us-east-1",
            title: "Cost Impact"
          }
        },
        {
          type: "log",
          x: 0,
          y: 12,
          width: 24,
          height: 6,
          properties: {
            query: `SOURCE '/aws/lambda/cloudops-agent'\n| fields @timestamp, @message\n| filter @message like /ERROR/\n| sort @timestamp desc\n| limit 100`,
            region: process.env.AWS_REGION || "us-east-1",
            title: "Recent Errors",
            view: "table"
          }
        }
      ]
    };

    const command = new PutDashboardCommand({
      DashboardName: 'CloudOps-Agent-Operations',
      DashboardBody: JSON.stringify(dashboardBody)
    });

    try {
      await this.cloudWatchClient.send(command);
      console.log('Created operational dashboard');
    } catch (error) {
      console.error('Failed to create dashboard:', error);
      throw error;
    }
  }

  /**
   * Private helper methods
   */
  private buildDimensions(dimensions: Record<string, string>) {
    return Object.entries(dimensions).map(([name, value]) => ({
      Name: name,
      Value: value
    }));
  }

  private async publishMetrics(metricData: MetricDatum[]): Promise<void> {
    // CloudWatch has a limit of 20 metrics per request
    const chunks = this.chunkArray(metricData, 20);
    
    for (const chunk of chunks) {
      const command = new PutMetricDataCommand({
        Namespace: this.namespace,
        MetricData: chunk
      });

      try {
        await this.cloudWatchClient.send(command);
      } catch (error) {
        console.error('Failed to publish metrics:', error);
        throw error;
      }
    }
  }

  private async createAlarm(config: any): Promise<void> {
    const { CloudWatchClient, PutMetricAlarmCommand } = await import('@aws-sdk/client-cloudwatch');
    
    const command = new PutMetricAlarmCommand({
      AlarmName: config.AlarmName,
      AlarmDescription: config.AlarmDescription,
      MetricName: config.MetricName,
      Namespace: this.namespace,
      Statistic: 'Average',
      Period: 300,
      EvaluationPeriods: 2,
      Threshold: config.Threshold,
      ComparisonOperator: config.ComparisonOperator,
      TreatMissingData: config.TreatMissingData,
      AlarmActions: [
        process.env.ALARM_SNS_TOPIC_ARN || `arn:aws:sns:${process.env.AWS_REGION}:${process.env.AWS_ACCOUNT_ID}:cloudops-alarms`
      ]
    });

    try {
      await this.cloudWatchClient.send(command);
      console.log(`Created alarm: ${config.AlarmName}`);
    } catch (error) {
      console.error(`Failed to create alarm ${config.AlarmName}:`, error);
    }
  }

  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }
}

// Utility function to calculate system health score
export function calculateSystemHealthScore(
  errorRate: number,
  responseTime: number,
  decisionAccuracy: number,
  rollbackRate: number
): number {
  // Weighted health score calculation
  const errorScore = Math.max(0, 100 - (errorRate * 10)); // 10% penalty per 1% error rate
  const responseScore = Math.max(0, 100 - Math.max(0, (responseTime - 5000) / 1000)); // Penalty after 5s
  const accuracyScore = decisionAccuracy;
  const rollbackScore = Math.max(0, 100 - (rollbackRate * 20)); // 20% penalty per rollback

  // Weighted average: accuracy is most important, then errors, then response time, then rollbacks
  return Math.round(
    (accuracyScore * 0.4) + 
    (errorScore * 0.3) + 
    (responseScore * 0.2) + 
    (rollbackScore * 0.1)
  );
}