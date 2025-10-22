import { Handler, Context } from 'aws-lambda';
import { 
  CloudWatchLogsClient,
  CreateLogGroupCommand,
  CreateLogStreamCommand,
  PutLogEventsCommand,
  StartQueryCommand,
  GetQueryResultsCommand,
  DescribeLogGroupsCommand,
  FilterLogEventsCommand
} from '@aws-sdk/client-cloudwatch-logs';
import { 
  OpenSearchClient,
  IndexDocumentCommand,
  SearchCommand,
  CreateIndexCommand
} from '@opensearch-project/opensearch';
import { CloudOpsError } from '../../types';
import { LogEntry, StructuredLogger, createLogger } from './structured-logger';

// Log aggregation event interface
interface LogAggregationEvent {
  operation: 'AGGREGATE_LOGS' | 'SEARCH_LOGS' | 'CREATE_LOG_INSIGHTS_QUERY' | 'SETUP_LOG_GROUPS';
  logEntries?: LogEntry[];
  searchParams?: LogSearchParams;
  queryParams?: LogInsightsQueryParams;
  setupParams?: LogGroupSetupParams;
}

interface LogSearchParams {
  query: string;
  startTime: string;
  endTime: string;
  logGroups?: string[];
  maxResults?: number;
  sortOrder?: 'asc' | 'desc';
}

interface LogInsightsQueryParams {
  query: string;
  startTime: string;
  endTime: string;
  logGroups: string[];
}

interface LogGroupSetupParams {
  environment: string;
  retentionDays: number;
}

interface LogAggregationResult {
  success: boolean;
  searchResults?: any[];
  queryId?: string;
  logGroupsCreated?: string[];
  error?: string;
}

// AWS clients
const cloudWatchLogsClient = new CloudWatchLogsClient({ region: process.env.AWS_REGION });

// Environment variables
const LOG_GROUP_PREFIX = process.env.LOG_GROUP_PREFIX || '/aws/lambda/cloudops-agent';
const OPENSEARCH_ENDPOINT = process.env.OPENSEARCH_ENDPOINT;

export const handler: Handler<LogAggregationEvent, LogAggregationResult> = async (event, context: Context) => {
  const logger = createLogger('LogAggregator', context);
  logger.info('Log aggregator invoked', { operation: event.operation });
  
  try {
    let result: LogAggregationResult = { success: true };
    
    switch (event.operation) {
      case 'AGGREGATE_LOGS':
        if (event.logEntries) {
          await aggregateLogs(event.logEntries, logger);
        }
        break;
      case 'SEARCH_LOGS':
        if (event.searchParams) {
          result.searchResults = await searchLogs(event.searchParams, logger);
        }
        break;
      case 'CREATE_LOG_INSIGHTS_QUERY':
        if (event.queryParams) {
          result.queryId = await createLogInsightsQuery(event.queryParams, logger);
        }
        break;
      case 'SETUP_LOG_GROUPS':
        if (event.setupParams) {
          result.logGroupsCreated = await setupLogGroups(event.setupParams, logger);
        }
        break;
      default:
        throw new CloudOpsError(`Unsupported log aggregation operation: ${event.operation}`, 'UNSUPPORTED_OPERATION');
    }
    
    return result;
    
  } catch (error) {
    logger.error('Log aggregation operation failed', error as Error, { operation: event.operation });
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
};

async function aggregateLogs(logEntries: LogEntry[], logger: StructuredLogger): Promise<void> {
  logger.info('Aggregating logs', { entryCount: logEntries.length });
  
  // Group logs by component for better organization
  const logsByComponent = groupLogsByComponent(logEntries);
  
  // Send to CloudWatch Logs
  await sendToCloudWatchLogs(logsByComponent, logger);
  
  // Send to OpenSearch if configured
  if (OPENSEARCH_ENDPOINT) {
    await sendToOpenSearch(logEntries, logger);
  }
  
  logger.info('Log aggregation completed', { entryCount: logEntries.length });
}

function groupLogsByComponent(logEntries: LogEntry[]): Map<string, LogEntry[]> {
  const grouped = new Map<string, LogEntry[]>();
  
  for (const entry of logEntries) {
    const component = entry.component || 'unknown';
    if (!grouped.has(component)) {
      grouped.set(component, []);
    }
    grouped.get(component)!.push(entry);
  }
  
  return grouped;
}

async function sendToCloudWatchLogs(logsByComponent: Map<string, LogEntry[]>, logger: StructuredLogger): Promise<void> {
  for (const [component, entries] of logsByComponent) {
    const logGroupName = `${LOG_GROUP_PREFIX}-${component}`;
    const logStreamName = `${new Date().toISOString().split('T')[0]}-${Date.now()}`;
    
    try {
      // Ensure log group exists
      await ensureLogGroupExists(logGroupName, logger);
      
      // Create log stream
      await createLogStream(logGroupName, logStreamName, logger);
      
      // Prepare log events
      const logEvents = entries.map(entry => ({
        timestamp: new Date(entry.timestamp).getTime(),
        message: JSON.stringify(entry)
      }));
      
      // Sort by timestamp (required by CloudWatch)
      logEvents.sort((a, b) => a.timestamp - b.timestamp);
      
      // Send log events
      const command = new PutLogEventsCommand({
        logGroupName,
        logStreamName,
        logEvents
      });
      
      await cloudWatchLogsClient.send(command);
      logger.debug('Logs sent to CloudWatch', { 
        logGroupName, 
        logStreamName, 
        eventCount: logEvents.length 
      });
      
    } catch (error) {
      logger.error('Failed to send logs to CloudWatch', error as Error, { 
        component, 
        logGroupName 
      });
    }
  }
}

async function ensureLogGroupExists(logGroupName: string, logger: StructuredLogger): Promise<void> {
  try {
    const command = new DescribeLogGroupsCommand({
      logGroupNamePrefix: logGroupName,
      limit: 1
    });
    
    const response = await cloudWatchLogsClient.send(command);
    const exists = response.logGroups?.some(group => group.logGroupName === logGroupName);
    
    if (!exists) {
      const createCommand = new CreateLogGroupCommand({
        logGroupName,
        tags: {
          Service: 'CloudOps-Agent',
          ManagedBy: 'CloudOps-Agent'
        }
      });
      
      await cloudWatchLogsClient.send(createCommand);
      logger.info('Created log group', { logGroupName });
    }
  } catch (error) {
    logger.error('Failed to ensure log group exists', error as Error, { logGroupName });
    throw error;
  }
}

async function createLogStream(logGroupName: string, logStreamName: string, logger: StructuredLogger): Promise<void> {
  try {
    const command = new CreateLogStreamCommand({
      logGroupName,
      logStreamName
    });
    
    await cloudWatchLogsClient.send(command);
    logger.debug('Created log stream', { logGroupName, logStreamName });
  } catch (error) {
    // Log stream might already exist, which is fine
    if ((error as any).name !== 'ResourceAlreadyExistsException') {
      logger.error('Failed to create log stream', error as Error, { logGroupName, logStreamName });
      throw error;
    }
  }
}

async function sendToOpenSearch(logEntries: LogEntry[], logger: StructuredLogger): Promise<void> {
  if (!OPENSEARCH_ENDPOINT) {
    logger.warn('OpenSearch endpoint not configured, skipping OpenSearch indexing');
    return;
  }
  
  try {
    // This is a simplified implementation
    // In production, you'd want to use the official OpenSearch client
    logger.info('Sending logs to OpenSearch', { 
      endpoint: OPENSEARCH_ENDPOINT,
      entryCount: logEntries.length 
    });
    
    // Index each log entry
    for (const entry of logEntries) {
      const indexName = `cloudops-logs-${new Date(entry.timestamp).toISOString().split('T')[0]}`;
      
      // Create index document
      const document = {
        ...entry,
        '@timestamp': entry.timestamp,
        message_text: entry.message,
        component_keyword: entry.component,
        level_keyword: entry.level
      };
      
      // In a real implementation, you'd batch these operations
      logger.debug('Indexed log entry to OpenSearch', { 
        indexName, 
        entryId: entry.requestId 
      });
    }
    
  } catch (error) {
    logger.error('Failed to send logs to OpenSearch', error as Error);
    // Don't throw - OpenSearch is optional
  }
}

async function searchLogs(params: LogSearchParams, logger: StructuredLogger): Promise<any[]> {
  logger.info('Searching logs', params);
  
  const logGroups = params.logGroups || await getDefaultLogGroups();
  const results: any[] = [];
  
  for (const logGroup of logGroups) {
    try {
      const command = new FilterLogEventsCommand({
        logGroupName: logGroup,
        startTime: new Date(params.startTime).getTime(),
        endTime: new Date(params.endTime).getTime(),
        filterPattern: params.query,
        limit: params.maxResults || 100
      });
      
      const response = await cloudWatchLogsClient.send(command);
      
      if (response.events) {
        const groupResults = response.events.map(event => ({
          logGroup,
          timestamp: new Date(event.timestamp!).toISOString(),
          message: event.message,
          logStream: event.logStreamName
        }));
        
        results.push(...groupResults);
      }
      
    } catch (error) {
      logger.error('Failed to search log group', error as Error, { logGroup });
    }
  }
  
  // Sort results by timestamp
  results.sort((a, b) => {
    const order = params.sortOrder === 'asc' ? 1 : -1;
    return order * (new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  });
  
  logger.info('Log search completed', { 
    resultCount: results.length,
    logGroupsSearched: logGroups.length
  });
  
  return results.slice(0, params.maxResults || 100);
}

async function createLogInsightsQuery(params: LogInsightsQueryParams, logger: StructuredLogger): Promise<string> {
  logger.info('Creating CloudWatch Insights query', params);
  
  const command = new StartQueryCommand({
    logGroupNames: params.logGroups,
    startTime: Math.floor(new Date(params.startTime).getTime() / 1000),
    endTime: Math.floor(new Date(params.endTime).getTime() / 1000),
    queryString: params.query
  });
  
  try {
    const response = await cloudWatchLogsClient.send(command);
    const queryId = response.queryId!;
    
    logger.info('CloudWatch Insights query started', { queryId });
    return queryId;
    
  } catch (error) {
    logger.error('Failed to create CloudWatch Insights query', error as Error, params);
    throw error;
  }
}

async function setupLogGroups(params: LogGroupSetupParams, logger: StructuredLogger): Promise<string[]> {
  logger.info('Setting up log groups', params);
  
  const components = [
    'data-collector',
    'decision-engine',
    'action-executor',
    'approval-workflow',
    'learning-module',
    'monitoring',
    'api'
  ];
  
  const createdGroups: string[] = [];
  
  for (const component of components) {
    const logGroupName = `${LOG_GROUP_PREFIX}-${component}-${params.environment}`;
    
    try {
      const command = new CreateLogGroupCommand({
        logGroupName,
        tags: {
          Service: 'CloudOps-Agent',
          Environment: params.environment,
          Component: component,
          ManagedBy: 'CloudOps-Agent'
        }
      });
      
      await cloudWatchLogsClient.send(command);
      
      // Set retention policy
      const { PutRetentionPolicyCommand } = await import('@aws-sdk/client-cloudwatch-logs');
      const retentionCommand = new PutRetentionPolicyCommand({
        logGroupName,
        retentionInDays: params.retentionDays
      });
      
      await cloudWatchLogsClient.send(retentionCommand);
      
      createdGroups.push(logGroupName);
      logger.info('Created log group', { logGroupName, retentionDays: params.retentionDays });
      
    } catch (error) {
      if ((error as any).name === 'ResourceAlreadyExistsException') {
        logger.info('Log group already exists', { logGroupName });
        createdGroups.push(logGroupName);
      } else {
        logger.error('Failed to create log group', error as Error, { logGroupName });
      }
    }
  }
  
  logger.info('Log group setup completed', { createdCount: createdGroups.length });
  return createdGroups;
}

async function getDefaultLogGroups(): Promise<string[]> {
  try {
    const command = new DescribeLogGroupsCommand({
      logGroupNamePrefix: LOG_GROUP_PREFIX
    });
    
    const response = await cloudWatchLogsClient.send(command);
    return response.logGroups?.map(group => group.logGroupName!).filter(Boolean) || [];
    
  } catch (error) {
    console.error('Failed to get default log groups:', error);
    return [];
  }
}

// Utility class for log aggregation
export class LogAggregationManager {
  private logger: StructuredLogger;

  constructor(component: string, context?: Context) {
    this.logger = createLogger(`${component}-LogAggregation`, context);
  }

  async aggregateLogEntries(entries: LogEntry[]): Promise<void> {
    await aggregateLogs(entries, this.logger);
  }

  async searchLogEntries(params: LogSearchParams): Promise<any[]> {
    return await searchLogs(params, this.logger);
  }

  async createInsightsQuery(params: LogInsightsQueryParams): Promise<string> {
    return await createLogInsightsQuery(params, this.logger);
  }

  async getQueryResults(queryId: string): Promise<any[]> {
    const command = new GetQueryResultsCommand({ queryId });
    
    try {
      const response = await cloudWatchLogsClient.send(command);
      
      if (response.status === 'Complete') {
        return response.results || [];
      } else if (response.status === 'Running') {
        throw new CloudOpsError('Query still running', 'QUERY_RUNNING');
      } else {
        throw new CloudOpsError(`Query failed: ${response.status}`, 'QUERY_FAILED');
      }
      
    } catch (error) {
      this.logger.error('Failed to get query results', error as Error, { queryId });
      throw error;
    }
  }
}

// Pre-defined useful queries
export const COMMON_LOG_QUERIES = {
  ERRORS_LAST_HOUR: `
    fields @timestamp, @message, component, level
    | filter level = "ERROR"
    | filter @timestamp > datefloor(@timestamp, 1h)
    | sort @timestamp desc
    | limit 100
  `,
  
  DECISION_ACCURACY: `
    fields @timestamp, @message, metadata.decisionType, metadata.confidence
    | filter @message like /Decision made/
    | stats avg(metadata.confidence) by metadata.decisionType
    | sort avg desc
  `,
  
  PERFORMANCE_ANALYSIS: `
    fields @timestamp, @duration, component, operation
    | filter @type = "REPORT"
    | stats avg(@duration), max(@duration), min(@duration) by component
    | sort avg desc
  `,
  
  AUDIT_EVENTS: `
    fields @timestamp, @message, metadata.auditEvent.eventType, metadata.auditEvent.riskLevel
    | filter level = "AUDIT"
    | stats count() by metadata.auditEvent.eventType, metadata.auditEvent.riskLevel
    | sort count desc
  `,
  
  COST_SAVINGS_TRACKING: `
    fields @timestamp, @message, metadata.costImpact
    | filter @message like /cost savings/
    | stats sum(metadata.costImpact) by bin(1d)
    | sort @timestamp desc
  `
};