import { Handler, Context } from 'aws-lambda';
import { 
  CloudWatchClient,
  PutMetricAlarmCommand,
  DeleteAlarmsCommand,
  DescribeAlarmsCommand,
  EnableAlarmActionsCommand,
  DisableAlarmActionsCommand
} from '@aws-sdk/client-cloudwatch';
import { CloudOpsError } from '../../types';

// Alarm management event interface
interface AlarmEvent {
  operation: 'CREATE_ALARMS' | 'UPDATE_ALARMS' | 'DELETE_ALARMS' | 'ENABLE_ALARMS' | 'DISABLE_ALARMS';
  alarmNames?: string[];
  configuration?: AlarmConfiguration;
}

interface AlarmConfiguration {
  environment: string;
  snsTopicArn: string;
  thresholds: {
    errorRate: number;
    decisionAccuracy: number;
    responseTime: number;
    systemHealth: number;
    rollbackRate: number;
  };
}

interface AlarmResult {
  success: boolean;
  alarmsProcessed: string[];
  error?: string;
}

// AWS client
const cloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION });

// Environment variables
const CLOUDWATCH_NAMESPACE = process.env.CLOUDWATCH_NAMESPACE || 'CloudOps/Agent';
const DEFAULT_SNS_TOPIC = process.env.ALARM_SNS_TOPIC_ARN;

export const handler: Handler<AlarmEvent, AlarmResult> = async (event, context: Context) => {
  console.log('Alarm manager invoked:', JSON.stringify(event, null, 2));
  
  try {
    const alarmsProcessed: string[] = [];
    
    switch (event.operation) {
      case 'CREATE_ALARMS':
        const createdAlarms = await createSystemAlarms(event.configuration);
        alarmsProcessed.push(...createdAlarms);
        break;
      case 'UPDATE_ALARMS':
        const updatedAlarms = await updateSystemAlarms(event.configuration);
        alarmsProcessed.push(...updatedAlarms);
        break;
      case 'DELETE_ALARMS':
        if (event.alarmNames) {
          await deleteAlarms(event.alarmNames);
          alarmsProcessed.push(...event.alarmNames);
        }
        break;
      case 'ENABLE_ALARMS':
        if (event.alarmNames) {
          await enableAlarms(event.alarmNames);
          alarmsProcessed.push(...event.alarmNames);
        }
        break;
      case 'DISABLE_ALARMS':
        if (event.alarmNames) {
          await disableAlarms(event.alarmNames);
          alarmsProcessed.push(...event.alarmNames);
        }
        break;
      default:
        throw new CloudOpsError(`Unsupported alarm operation: ${event.operation}`, 'UNSUPPORTED_OPERATION');
    }
    
    return {
      success: true,
      alarmsProcessed
    };
    
  } catch (error) {
    console.error('Alarm management error:', error);
    return {
      success: false,
      alarmsProcessed: [],
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
};

async function createSystemAlarms(config?: AlarmConfiguration): Promise<string[]> {
  const environment = config?.environment || 'production';
  const snsTopicArn = config?.snsTopicArn || DEFAULT_SNS_TOPIC;
  const thresholds = config?.thresholds || getDefaultThresholds();
  
  const alarmConfigurations = [
    {
      AlarmName: `CloudOps-Agent-High-Error-Rate-${environment}`,
      AlarmDescription: `CloudOps Agent error rate is above ${thresholds.errorRate}% in ${environment}`,
      MetricName: 'ErrorRate',
      Threshold: thresholds.errorRate,
      ComparisonOperator: 'GreaterThanThreshold',
      TreatMissingData: 'notBreaching',
      Dimensions: [
        { Name: 'Environment', Value: environment },
        { Name: 'Type', Value: 'Reliability' }
      ]
    },
    {
      AlarmName: `CloudOps-Agent-Low-Decision-Accuracy-${environment}`,
      AlarmDescription: `CloudOps Agent decision accuracy is below ${thresholds.decisionAccuracy}% in ${environment}`,
      MetricName: 'DecisionAccuracy',
      Threshold: thresholds.decisionAccuracy,
      ComparisonOperator: 'LessThanThreshold',
      TreatMissingData: 'breaching',
      Dimensions: [
        { Name: 'Environment', Value: environment },
        { Name: 'Type', Value: 'Performance' }
      ]
    },
    {
      AlarmName: `CloudOps-Agent-High-Response-Time-${environment}`,
      AlarmDescription: `CloudOps Agent response time is above ${thresholds.responseTime}ms in ${environment}`,
      MetricName: 'ResponseTime',
      Threshold: thresholds.responseTime,
      ComparisonOperator: 'GreaterThanThreshold',
      TreatMissingData: 'notBreaching',
      Dimensions: [
        { Name: 'Environment', Value: environment },
        { Name: 'Type', Value: 'Performance' }
      ]
    },
    {
      AlarmName: `CloudOps-Agent-System-Health-Low-${environment}`,
      AlarmDescription: `CloudOps Agent system health is below ${thresholds.systemHealth}% in ${environment}`,
      MetricName: 'SystemHealth',
      Threshold: thresholds.systemHealth,
      ComparisonOperator: 'LessThanThreshold',
      TreatMissingData: 'breaching',
      Dimensions: [
        { Name: 'Environment', Value: environment },
        { Name: 'Type', Value: 'Health' }
      ]
    },
    {
      AlarmName: `CloudOps-Agent-High-Rollback-Rate-${environment}`,
      AlarmDescription: `CloudOps Agent rollback rate is above ${thresholds.rollbackRate} in ${environment}`,
      MetricName: 'RollbacksRequired',
      Threshold: thresholds.rollbackRate,
      ComparisonOperator: 'GreaterThanThreshold',
      TreatMissingData: 'notBreaching',
      Dimensions: [
        { Name: 'Environment', Value: environment },
        { Name: 'Type', Value: 'Reliability' }
      ]
    },
    {
      AlarmName: `CloudOps-Agent-Decision-Execution-Slow-${environment}`,
      AlarmDescription: `CloudOps Agent decision execution is taking too long in ${environment}`,
      MetricName: 'DecisionExecutionTime',
      Threshold: 60000, // 60 seconds
      ComparisonOperator: 'GreaterThanThreshold',
      TreatMissingData: 'notBreaching',
      Dimensions: [
        { Name: 'Environment', Value: environment },
        { Name: 'Type', Value: 'Performance' }
      ]
    },
    {
      AlarmName: `CloudOps-Agent-Component-Health-Critical-${environment}`,
      AlarmDescription: `CloudOps Agent component health is critically low in ${environment}`,
      MetricName: 'ComponentHealth',
      Threshold: 50,
      ComparisonOperator: 'LessThanThreshold',
      TreatMissingData: 'breaching',
      Dimensions: [
        { Name: 'Environment', Value: environment },
        { Name: 'Type', Value: 'Health' }
      ]
    }
  ];

  const createdAlarms: string[] = [];

  for (const alarmConfig of alarmConfigurations) {
    try {
      const command = new PutMetricAlarmCommand({
        AlarmName: alarmConfig.AlarmName,
        AlarmDescription: alarmConfig.AlarmDescription,
        MetricName: alarmConfig.MetricName,
        Namespace: CLOUDWATCH_NAMESPACE,
        Statistic: 'Average',
        Period: 300, // 5 minutes
        EvaluationPeriods: 2,
        DatapointsToAlarm: 2,
        Threshold: alarmConfig.Threshold,
        ComparisonOperator: alarmConfig.ComparisonOperator,
        TreatMissingData: alarmConfig.TreatMissingData,
        Dimensions: alarmConfig.Dimensions,
        AlarmActions: snsTopicArn ? [snsTopicArn] : [],
        OKActions: snsTopicArn ? [snsTopicArn] : [],
        Tags: [
          { Key: 'Service', Value: 'CloudOps-Agent' },
          { Key: 'Environment', Value: environment },
          { Key: 'ManagedBy', Value: 'CloudOps-Agent' }
        ]
      });

      await cloudWatchClient.send(command);
      createdAlarms.push(alarmConfig.AlarmName);
      console.log(`Created alarm: ${alarmConfig.AlarmName}`);
    } catch (error) {
      console.error(`Failed to create alarm ${alarmConfig.AlarmName}:`, error);
      throw error;
    }
  }

  return createdAlarms;
}

async function updateSystemAlarms(config?: AlarmConfiguration): Promise<string[]> {
  // For updates, we'll recreate the alarms with new configuration
  const existingAlarms = await getExistingAlarms();
  
  if (existingAlarms.length > 0) {
    await deleteAlarms(existingAlarms);
  }
  
  return await createSystemAlarms(config);
}

async function deleteAlarms(alarmNames: string[]): Promise<void> {
  const command = new DeleteAlarmsCommand({
    AlarmNames: alarmNames
  });

  try {
    await cloudWatchClient.send(command);
    console.log(`Deleted alarms: ${alarmNames.join(', ')}`);
  } catch (error) {
    console.error('Failed to delete alarms:', error);
    throw error;
  }
}

async function enableAlarms(alarmNames: string[]): Promise<void> {
  const command = new EnableAlarmActionsCommand({
    AlarmNames: alarmNames
  });

  try {
    await cloudWatchClient.send(command);
    console.log(`Enabled alarms: ${alarmNames.join(', ')}`);
  } catch (error) {
    console.error('Failed to enable alarms:', error);
    throw error;
  }
}

async function disableAlarms(alarmNames: string[]): Promise<void> {
  const command = new DisableAlarmActionsCommand({
    AlarmNames: alarmNames
  });

  try {
    await cloudWatchClient.send(command);
    console.log(`Disabled alarms: ${alarmNames.join(', ')}`);
  } catch (error) {
    console.error('Failed to disable alarms:', error);
    throw error;
  }
}

async function getExistingAlarms(): Promise<string[]> {
  const command = new DescribeAlarmsCommand({
    AlarmNamePrefix: 'CloudOps-Agent-'
  });

  try {
    const response = await cloudWatchClient.send(command);
    return response.MetricAlarms?.map(alarm => alarm.AlarmName!).filter(Boolean) || [];
  } catch (error) {
    console.error('Failed to describe alarms:', error);
    return [];
  }
}

function getDefaultThresholds() {
  return {
    errorRate: 5.0,
    decisionAccuracy: 80.0,
    responseTime: 30000,
    systemHealth: 70.0,
    rollbackRate: 3
  };
}

// Composite alarm creation for complex conditions
async function createCompositeAlarms(environment: string, snsTopicArn?: string): Promise<string[]> {
  const { PutCompositeAlarmCommand } = await import('@aws-sdk/client-cloudwatch');
  
  const compositeAlarms = [
    {
      AlarmName: `CloudOps-Agent-System-Critical-${environment}`,
      AlarmDescription: `CloudOps Agent system is in critical state in ${environment}`,
      AlarmRule: `(ALARM("CloudOps-Agent-High-Error-Rate-${environment}") OR ALARM("CloudOps-Agent-System-Health-Low-${environment}")) AND ALARM("CloudOps-Agent-High-Rollback-Rate-${environment}")`,
      ActionsEnabled: true,
      AlarmActions: snsTopicArn ? [snsTopicArn] : [],
      OKActions: snsTopicArn ? [snsTopicArn] : []
    },
    {
      AlarmName: `CloudOps-Agent-Performance-Degraded-${environment}`,
      AlarmDescription: `CloudOps Agent performance is degraded in ${environment}`,
      AlarmRule: `ALARM("CloudOps-Agent-High-Response-Time-${environment}") AND ALARM("CloudOps-Agent-Low-Decision-Accuracy-${environment}")`,
      ActionsEnabled: true,
      AlarmActions: snsTopicArn ? [snsTopicArn] : [],
      OKActions: snsTopicArn ? [snsTopicArn] : []
    }
  ];

  const createdAlarms: string[] = [];

  for (const alarmConfig of compositeAlarms) {
    try {
      const command = new PutCompositeAlarmCommand(alarmConfig);
      await cloudWatchClient.send(command);
      createdAlarms.push(alarmConfig.AlarmName);
      console.log(`Created composite alarm: ${alarmConfig.AlarmName}`);
    } catch (error) {
      console.error(`Failed to create composite alarm ${alarmConfig.AlarmName}:`, error);
    }
  }

  return createdAlarms;
}