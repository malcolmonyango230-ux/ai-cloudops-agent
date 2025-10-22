import { Handler, Context } from 'aws-lambda';
import { 
  CloudWatchClient, 
  GetMetricDataCommand, 
  ListMetricsCommand,
  MetricDataQuery,
  MetricDataResult
} from '@aws-sdk/client-cloudwatch';
import { 
  EC2Client, 
  DescribeInstancesCommand,
  DescribeInstancesResult 
} from '@aws-sdk/client-ec2';
import { 
  RDSClient, 
  DescribeDBInstancesCommand,
  DescribeDBInstancesResult 
} from '@aws-sdk/client-rds';
import { DatabaseService } from '../../lib/database';
import { SchemaValidator } from '../../lib/schema-validator';
import { DataRetentionManager } from '../../lib/data-retention';
import { 
  ResourceMetrics, 
  ScheduledEvent, 
  CloudWatchMetric,
  CostData,
  CloudOpsError 
} from '../../types';

interface MetricConfig {
  namespace: string;
  metricName: string;
  dimensions: string[];
  statistic: string;
  unit?: string;
}

interface ResourceInfo {
  resourceId: string;
  resourceType: string;
  region: string;
  accountId: string;
  tags: Record<string, string>;
}

export class MetricsCollector {
  private cloudWatchClient: CloudWatchClient;
  private ec2Client: EC2Client;
  private rdsClient: RDSClient;
  private dbService: DatabaseService;
  private region: string;
  private accountId: string;

  // Metric configurations for different resource types
  private static readonly METRIC_CONFIGS: Record<string, MetricConfig[]> = {
    'EC2Instance': [
      {
        namespace: 'AWS/EC2',
        metricName: 'CPUUtilization',
        dimensions: ['InstanceId'],
        statistic: 'Average',
        unit: 'Percent'
      },
      {
        namespace: 'AWS/EC2',
        metricName: 'NetworkIn',
        dimensions: ['InstanceId'],
        statistic: 'Sum',
        unit: 'Bytes'
      },
      {
        namespace: 'AWS/EC2',
        metricName: 'NetworkOut',
        dimensions: ['InstanceId'],
        statistic: 'Sum',
        unit: 'Bytes'
      },
      {
        namespace: 'AWS/EC2',
        metricName: 'DiskReadBytes',
        dimensions: ['InstanceId'],
        statistic: 'Sum',
        unit: 'Bytes'
      },
      {
        namespace: 'AWS/EC2',
        metricName: 'DiskWriteBytes',
        dimensions: ['InstanceId'],
        statistic: 'Sum',
        unit: 'Bytes'
      }
    ],
    'RDSInstance': [
      {
        namespace: 'AWS/RDS',
        metricName: 'CPUUtilization',
        dimensions: ['DBInstanceIdentifier'],
        statistic: 'Average',
        unit: 'Percent'
      },
      {
        namespace: 'AWS/RDS',
        metricName: 'DatabaseConnections',
        dimensions: ['DBInstanceIdentifier'],
        statistic: 'Average',
        unit: 'Count'
      },
      {
        namespace: 'AWS/RDS',
        metricName: 'FreeableMemory',
        dimensions: ['DBInstanceIdentifier'],
        statistic: 'Average',
        unit: 'Bytes'
      },
      {
        namespace: 'AWS/RDS',
        metricName: 'FreeStorageSpace',
        dimensions: ['DBInstanceIdentifier'],
        statistic: 'Average',
        unit: 'Bytes'
      },
      {
        namespace: 'AWS/RDS',
        metricName: 'ReadLatency',
        dimensions: ['DBInstanceIdentifier'],
        statistic: 'Average',
        unit: 'Seconds'
      },
      {
        namespace: 'AWS/RDS',
        metricName: 'WriteLatency',
        dimensions: ['DBInstanceIdentifier'],
        statistic: 'Average',
        unit: 'Seconds'
      }
    ],
    'LambdaFunction': [
      {
        namespace: 'AWS/Lambda',
        metricName: 'Duration',
        dimensions: ['FunctionName'],
        statistic: 'Average',
        unit: 'Milliseconds'
      },
      {
        namespace: 'AWS/Lambda',
        metricName: 'Invocations',
        dimensions: ['FunctionName'],
        statistic: 'Sum',
        unit: 'Count'
      },
      {
        namespace: 'AWS/Lambda',
        metricName: 'Errors',
        dimensions: ['FunctionName'],
        statistic: 'Sum',
        unit: 'Count'
      },
      {
        namespace: 'AWS/Lambda',
        metricName: 'Throttles',
        dimensions: ['FunctionName'],
        statistic: 'Sum',
        unit: 'Count'
      },
      {
        namespace: 'AWS/Lambda',
        metricName: 'ConcurrentExecutions',
        dimensions: ['FunctionName'],
        statistic: 'Maximum',
        unit: 'Count'
      }
    ]
  };

  constructor() {
    this.region = process.env.AWS_REGION || 'us-east-1';
    this.accountId = process.env.AWS_ACCOUNT_ID || 'unknown';
    
    this.cloudWatchClient = new CloudWatchClient({ region: this.region });
    this.ec2Client = new EC2Client({ region: this.region });
    this.rdsClient = new RDSClient({ region: this.region });
    this.dbService = new DatabaseService();
  }

  async collectMetrics(): Promise<void> {
    console.log('Starting metrics collection...');
    
    try {
      // Collect metrics for different resource types
      const ec2Metrics = await this.collectEC2Metrics();
      const rdsMetrics = await this.collectRDSMetrics();
      const lambdaMetrics = await this.collectLambdaMetrics();
      
      // Combine all metrics
      const allMetrics = [...ec2Metrics, ...rdsMetrics, ...lambdaMetrics];
      
      if (allMetrics.length > 0) {
        // Store metrics in batches
        await this.storeMetricsBatch(allMetrics);
        console.log(`Successfully collected and stored ${allMetrics.length} metric records`);
      } else {
        console.log('No metrics collected');
      }
      
    } catch (error) {
      console.error('Error collecting metrics:', error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new CloudOpsError(
        'Failed to collect metrics',
        'METRICS_COLLECTION_ERROR',
        undefined,
        { error: errorMessage }
      );
    }
  }

  private async collectEC2Metrics(): Promise<ResourceMetrics[]> {
    console.log('Collecting EC2 metrics...');
    
    try {
      // Get all EC2 instances
      const instances = await this.getEC2Instances();
      const metrics: ResourceMetrics[] = [];
      
      for (const instance of instances) {
        try {
          const instanceMetrics = await this.getResourceMetrics(
            instance,
            'EC2Instance'
          );
          metrics.push(instanceMetrics);
        } catch (error) {
          console.error(`Error collecting metrics for EC2 instance ${instance.resourceId}:`, error);
          // Continue with other instances
        }
      }
      
      console.log(`Collected metrics for ${metrics.length} EC2 instances`);
      return metrics;
      
    } catch (error) {
      console.error('Error collecting EC2 metrics:', error);
      return [];
    }
  }

  private async collectRDSMetrics(): Promise<ResourceMetrics[]> {
    console.log('Collecting RDS metrics...');
    
    try {
      // Get all RDS instances
      const instances = await this.getRDSInstances();
      const metrics: ResourceMetrics[] = [];
      
      for (const instance of instances) {
        try {
          const instanceMetrics = await this.getResourceMetrics(
            instance,
            'RDSInstance'
          );
          metrics.push(instanceMetrics);
        } catch (error) {
          console.error(`Error collecting metrics for RDS instance ${instance.resourceId}:`, error);
          // Continue with other instances
        }
      }
      
      console.log(`Collected metrics for ${metrics.length} RDS instances`);
      return metrics;
      
    } catch (error) {
      console.error('Error collecting RDS metrics:', error);
      return [];
    }
  }

  private async collectLambdaMetrics(): Promise<ResourceMetrics[]> {
    console.log('Collecting Lambda metrics...');
    
    try {
      // Get Lambda functions from CloudWatch metrics
      const functions = await this.getLambdaFunctions();
      const metrics: ResourceMetrics[] = [];
      
      for (const func of functions) {
        try {
          const functionMetrics = await this.getResourceMetrics(
            func,
            'LambdaFunction'
          );
          metrics.push(functionMetrics);
        } catch (error) {
          console.error(`Error collecting metrics for Lambda function ${func.resourceId}:`, error);
          // Continue with other functions
        }
      }
      
      console.log(`Collected metrics for ${metrics.length} Lambda functions`);
      return metrics;
      
    } catch (error) {
      console.error('Error collecting Lambda metrics:', error);
      return [];
    }
  }

  private async getEC2Instances(): Promise<ResourceInfo[]> {
    const command = new DescribeInstancesCommand({});
    const result: DescribeInstancesResult = await this.ec2Client.send(command);
    
    const instances: ResourceInfo[] = [];
    
    if (result.Reservations) {
      for (const reservation of result.Reservations) {
        if (reservation.Instances) {
          for (const instance of reservation.Instances) {
            if (instance.InstanceId && instance.State?.Name !== 'terminated') {
              instances.push({
                resourceId: instance.InstanceId,
                resourceType: 'EC2Instance',
                region: this.region,
                accountId: this.accountId,
                tags: this.extractTags(instance.Tags || [])
              });
            }
          }
        }
      }
    }
    
    return instances;
  }

  private async getRDSInstances(): Promise<ResourceInfo[]> {
    const command = new DescribeDBInstancesCommand({});
    const result: DescribeDBInstancesResult = await this.rdsClient.send(command);
    
    const instances: ResourceInfo[] = [];
    
    if (result.DBInstances) {
      for (const instance of result.DBInstances) {
        if (instance.DBInstanceIdentifier && instance.DBInstanceStatus !== 'deleting') {
          instances.push({
            resourceId: instance.DBInstanceIdentifier,
            resourceType: 'RDSInstance',
            region: this.region,
            accountId: this.accountId,
            tags: this.extractTags(instance.TagList || [])
          });
        }
      }
    }
    
    return instances;
  }

  private async getLambdaFunctions(): Promise<ResourceInfo[]> {
    // Get Lambda functions by querying CloudWatch metrics
    const command = new ListMetricsCommand({
      Namespace: 'AWS/Lambda',
      MetricName: 'Invocations'
    });
    
    const result = await this.cloudWatchClient.send(command);
    const functions: ResourceInfo[] = [];
    
    if (result.Metrics) {
      for (const metric of result.Metrics) {
        if (metric.Dimensions) {
          const functionName = metric.Dimensions.find((d: any) => d.Name === 'FunctionName')?.Value;
          if (functionName) {
            functions.push({
              resourceId: functionName,
              resourceType: 'LambdaFunction',
              region: this.region,
              accountId: this.accountId,
              tags: {} // Lambda tags would need separate API call
            });
          }
        }
      }
    }
    
    return functions;
  }

  private async getResourceMetrics(
    resource: ResourceInfo,
    resourceType: string
  ): Promise<ResourceMetrics> {
    const metricConfigs = MetricsCollector.METRIC_CONFIGS[resourceType] || [];
    const endTime = new Date();
    const startTime = new Date(endTime.getTime() - (5 * 60 * 1000)); // 5 minutes ago
    
    const queries: MetricDataQuery[] = metricConfigs.map((config, index) => ({
      Id: `m${index}`,
      MetricStat: {
        Metric: {
          Namespace: config.namespace,
          MetricName: config.metricName,
          Dimensions: config.dimensions.map(dimName => ({
            Name: dimName,
            Value: resource.resourceId
          }))
        },
        Period: 300, // 5 minutes
        Stat: config.statistic
      },
      ReturnData: true
    }));

    if (queries.length === 0) {
      throw new Error(`No metric configurations found for resource type: ${resourceType}`);
    }

    const command = new GetMetricDataCommand({
      MetricDataQueries: queries,
      StartTime: startTime,
      EndTime: endTime
    });

    const result = await this.cloudWatchClient.send(command);
    const metrics: Record<string, number> = {};

    if (result.MetricDataResults) {
      result.MetricDataResults.forEach((metricResult: MetricDataResult, index: number) => {
        const config = metricConfigs[index];
        if (metricResult.Values && metricResult.Values.length > 0) {
          // Use the most recent value
          const value = metricResult.Values[metricResult.Values.length - 1];
          metrics[config.metricName] = value;
        } else {
          // Set to 0 if no data available
          metrics[config.metricName] = 0;
        }
      });
    }

    // Create ResourceMetrics object
    const resourceMetrics: ResourceMetrics = {
      resourceId: resource.resourceId,
      resourceType: resource.resourceType,
      timestamp: endTime,
      region: resource.region,
      accountId: resource.accountId,
      metrics,
      tags: resource.tags,
      ttl: DataRetentionManager.getMetricsTTL()
    };

    // Validate the metrics before returning
    return SchemaValidator.validateResourceMetrics(resourceMetrics);
  }

  private async storeMetricsBatch(metrics: ResourceMetrics[]): Promise<void> {
    const batchSize = 25; // DynamoDB batch write limit
    const batches = this.chunkArray(metrics, batchSize);
    
    console.log(`Storing ${metrics.length} metrics in ${batches.length} batches`);
    
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      try {
        await this.dbService.batchPutMetrics(batch);
        console.log(`Stored batch ${i + 1}/${batches.length} (${batch.length} items)`);
      } catch (error) {
        console.error(`Error storing batch ${i + 1}:`, error);
        // Try individual puts for failed batch
        await this.storeMetricsIndividually(batch);
      }
    }
  }

  private async storeMetricsIndividually(metrics: ResourceMetrics[]): Promise<void> {
    console.log(`Attempting individual storage for ${metrics.length} metrics`);
    
    for (const metric of metrics) {
      try {
        await this.dbService.putMetrics(metric);
      } catch (error) {
        console.error(`Error storing individual metric for ${metric.resourceId}:`, error);
        // Continue with other metrics
      }
    }
  }

  private extractTags(tagList: any[]): Record<string, string> {
    const tags: Record<string, string> = {};
    
    for (const tag of tagList) {
      if (tag.Key && tag.Value) {
        tags[tag.Key] = tag.Value;
      }
    }
    
    return tags;
  }

  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }

  // Circuit breaker for handling API rate limits
  private async withRetry<T>(
    operation: () => Promise<T>,
    maxRetries: number = 3,
    baseDelay: number = 1000
  ): Promise<T> {
    let lastError: Error;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error as Error;
        
        if (attempt === maxRetries) {
          throw lastError;
        }
        
        // Exponential backoff with jitter
        const delay = baseDelay * Math.pow(2, attempt - 1) + Math.random() * 1000;
        console.log(`Attempt ${attempt} failed, retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError!;
  }
}

export const handler: Handler<ScheduledEvent, void> = async (event: ScheduledEvent, context: Context) => {
  console.log('Metrics collector triggered:', JSON.stringify(event, null, 2));
  console.log('Lambda context:', {
    functionName: context.functionName,
    functionVersion: context.functionVersion,
    remainingTimeInMillis: context.getRemainingTimeInMillis()
  });
  
  const collector = new MetricsCollector();
  
  try {
    await collector.collectMetrics();
    console.log('Metrics collection completed successfully');
  } catch (error) {
    console.error('Metrics collection failed:', error);
    throw error; // Re-throw to trigger Lambda error handling
  }
};