import { Handler, Context } from 'aws-lambda';
import { 
  DynamoDBClient,
  PutItemCommand,
  QueryCommand,
  BatchWriteItemCommand
} from '@aws-sdk/client-dynamodb';
import { 
  S3Client,
  PutObjectCommand,
  GetObjectCommand
} from '@aws-sdk/client-s3';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import { CloudOpsError } from '../../types';
import { AuditEvent, StructuredLogger, createLogger } from './structured-logger';

// Audit trail event interface
interface AuditTrailEvent {
  operation: 'STORE_AUDIT' | 'QUERY_AUDIT' | 'EXPORT_AUDIT' | 'ARCHIVE_AUDIT';
  auditEvent?: AuditEvent;
  queryParams?: AuditQueryParams;
  exportParams?: AuditExportParams;
  archiveParams?: AuditArchiveParams;
}

interface AuditQueryParams {
  startTime: string;
  endTime: string;
  eventType?: string;
  actor?: string;
  resource?: string;
  riskLevel?: string;
  limit?: number;
}

interface AuditExportParams {
  startTime: string;
  endTime: string;
  format: 'JSON' | 'CSV' | 'PARQUET';
  s3Bucket: string;
  s3Key: string;
  filters?: Record<string, any>;
}

interface AuditArchiveParams {
  olderThan: string;
  archiveBucket: string;
  deleteAfterArchive: boolean;
}

interface AuditTrailResult {
  success: boolean;
  auditEvents?: AuditEvent[];
  exportLocation?: string;
  archivedCount?: number;
  error?: string;
}

// Enhanced audit event with additional metadata
interface EnhancedAuditEvent extends AuditEvent {
  auditId: string;
  correlationId?: string;
  sessionId?: string;
  sourceIp?: string;
  userAgent?: string;
  geolocation?: {
    country: string;
    region: string;
    city: string;
  };
  complianceMetadata?: {
    dataClassification: string;
    retentionPeriod: number;
    encryptionRequired: boolean;
  };
}

// AWS clients
const dynamoClient = new DynamoDBClient({ region: process.env.AWS_REGION });
const s3Client = new S3Client({ region: process.env.AWS_REGION });

// Environment variables
const AUDIT_TABLE = process.env.AUDIT_TABLE || 'cloudops-audit-trail';
const AUDIT_ARCHIVE_BUCKET = process.env.AUDIT_ARCHIVE_BUCKET || 'cloudops-audit-archive';

export const handler: Handler<AuditTrailEvent, AuditTrailResult> = async (event, context: Context) => {
  const logger = createLogger('AuditTrail', context);
  logger.info('Audit trail handler invoked', { operation: event.operation });
  
  try {
    let result: AuditTrailResult = { success: true };
    
    switch (event.operation) {
      case 'STORE_AUDIT':
        if (event.auditEvent) {
          await storeAuditEvent(event.auditEvent, logger);
        }
        break;
      case 'QUERY_AUDIT':
        if (event.queryParams) {
          result.auditEvents = await queryAuditEvents(event.queryParams, logger);
        }
        break;
      case 'EXPORT_AUDIT':
        if (event.exportParams) {
          result.exportLocation = await exportAuditEvents(event.exportParams, logger);
        }
        break;
      case 'ARCHIVE_AUDIT':
        if (event.archiveParams) {
          result.archivedCount = await archiveAuditEvents(event.archiveParams, logger);
        }
        break;
      default:
        throw new CloudOpsError(`Unsupported audit operation: ${event.operation}`, 'UNSUPPORTED_OPERATION');
    }
    
    return result;
    
  } catch (error) {
    logger.error('Audit trail operation failed', error as Error, { operation: event.operation });
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
};

async function storeAuditEvent(auditEvent: AuditEvent, logger: StructuredLogger): Promise<void> {
  const enhancedEvent: EnhancedAuditEvent = {
    ...auditEvent,
    auditId: generateAuditId(),
    correlationId: generateCorrelationId(),
    complianceMetadata: {
      dataClassification: classifyAuditData(auditEvent),
      retentionPeriod: getRetentionPeriod(auditEvent),
      encryptionRequired: requiresEncryption(auditEvent)
    }
  };

  // Store in DynamoDB for fast queries
  await storeToDynamoDB(enhancedEvent, logger);
  
  // Also store in S3 for long-term retention and compliance
  await storeToS3(enhancedEvent, logger);
  
  logger.audit({
    eventType: 'AUDIT_STORED',
    actor: 'AuditTrail',
    resource: enhancedEvent.auditId,
    action: 'STORE',
    outcome: 'SUCCESS',
    details: {
      originalEventType: auditEvent.eventType,
      riskLevel: auditEvent.riskLevel
    },
    riskLevel: 'LOW'
  });
}

async function storeToDynamoDB(auditEvent: EnhancedAuditEvent, logger: StructuredLogger): Promise<void> {
  const item = {
    auditId: auditEvent.auditId,
    timestamp: auditEvent.timestamp,
    eventType: auditEvent.eventType,
    actor: auditEvent.actor,
    resource: auditEvent.resource,
    action: auditEvent.action,
    outcome: auditEvent.outcome,
    riskLevel: auditEvent.riskLevel,
    details: auditEvent.details,
    correlationId: auditEvent.correlationId,
    compliance: auditEvent.compliance,
    complianceMetadata: auditEvent.complianceMetadata,
    // Add GSI keys for efficient querying
    eventTypeTimestamp: `${auditEvent.eventType}#${auditEvent.timestamp}`,
    actorTimestamp: `${auditEvent.actor}#${auditEvent.timestamp}`,
    resourceTimestamp: `${auditEvent.resource}#${auditEvent.timestamp}`,
    riskLevelTimestamp: `${auditEvent.riskLevel}#${auditEvent.timestamp}`,
    // TTL for automatic cleanup (7 years for compliance)
    ttl: Math.floor(Date.now() / 1000) + (7 * 365 * 24 * 60 * 60)
  };

  const command = new PutItemCommand({
    TableName: AUDIT_TABLE,
    Item: marshall(item),
    ConditionExpression: 'attribute_not_exists(auditId)' // Prevent duplicates
  });

  try {
    await dynamoClient.send(command);
    logger.debug('Audit event stored to DynamoDB', { auditId: auditEvent.auditId });
  } catch (error) {
    logger.error('Failed to store audit event to DynamoDB', error as Error, { auditId: auditEvent.auditId });
    throw error;
  }
}

async function storeToS3(auditEvent: EnhancedAuditEvent, logger: StructuredLogger): Promise<void> {
  const date = new Date(auditEvent.timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  
  const s3Key = `audit-logs/year=${year}/month=${month}/day=${day}/hour=${hour}/${auditEvent.auditId}.json`;
  
  const command = new PutObjectCommand({
    Bucket: AUDIT_ARCHIVE_BUCKET,
    Key: s3Key,
    Body: JSON.stringify(auditEvent, null, 2),
    ContentType: 'application/json',
    ServerSideEncryption: 'AES256',
    Metadata: {
      eventType: auditEvent.eventType,
      riskLevel: auditEvent.riskLevel,
      actor: auditEvent.actor,
      resource: auditEvent.resource
    },
    Tagging: `EventType=${auditEvent.eventType}&RiskLevel=${auditEvent.riskLevel}&Actor=${encodeURIComponent(auditEvent.actor)}`
  });

  try {
    await s3Client.send(command);
    logger.debug('Audit event stored to S3', { auditId: auditEvent.auditId, s3Key });
  } catch (error) {
    logger.error('Failed to store audit event to S3', error as Error, { auditId: auditEvent.auditId, s3Key });
    // Don't throw here - S3 storage is secondary to DynamoDB
  }
}

async function queryAuditEvents(params: AuditQueryParams, logger: StructuredLogger): Promise<AuditEvent[]> {
  logger.info('Querying audit events', params);
  
  const events: AuditEvent[] = [];
  let lastEvaluatedKey: any = undefined;
  const limit = params.limit || 100;
  
  do {
    const queryCommand = buildQueryCommand(params, lastEvaluatedKey, limit);
    
    try {
      const response = await dynamoClient.send(queryCommand);
      
      if (response.Items) {
        const items = response.Items.map(item => unmarshall(item) as EnhancedAuditEvent);
        events.push(...items);
      }
      
      lastEvaluatedKey = response.LastEvaluatedKey;
      
    } catch (error) {
      logger.error('Failed to query audit events', error as Error, params);
      throw error;
    }
    
  } while (lastEvaluatedKey && events.length < limit);
  
  logger.info('Audit query completed', { 
    resultCount: events.length,
    queryParams: params
  });
  
  return events.slice(0, limit);
}

function buildQueryCommand(params: AuditQueryParams, lastEvaluatedKey: any, limit: number): QueryCommand {
  let indexName: string | undefined;
  let keyConditionExpression: string;
  let expressionAttributeValues: Record<string, any> = {};
  let filterExpression: string | undefined;
  
  // Choose the most efficient index based on query parameters
  if (params.eventType) {
    indexName = 'EventTypeTimestampIndex';
    keyConditionExpression = 'eventTypeTimestamp BETWEEN :startKey AND :endKey';
    expressionAttributeValues[':startKey'] = `${params.eventType}#${params.startTime}`;
    expressionAttributeValues[':endKey'] = `${params.eventType}#${params.endTime}`;
  } else if (params.actor) {
    indexName = 'ActorTimestampIndex';
    keyConditionExpression = 'actorTimestamp BETWEEN :startKey AND :endKey';
    expressionAttributeValues[':startKey'] = `${params.actor}#${params.startTime}`;
    expressionAttributeValues[':endKey'] = `${params.actor}#${params.endTime}`;
  } else if (params.resource) {
    indexName = 'ResourceTimestampIndex';
    keyConditionExpression = 'resourceTimestamp BETWEEN :startKey AND :endKey';
    expressionAttributeValues[':startKey'] = `${params.resource}#${params.startTime}`;
    expressionAttributeValues[':endKey'] = `${params.resource}#${params.endTime}`;
  } else if (params.riskLevel) {
    indexName = 'RiskLevelTimestampIndex';
    keyConditionExpression = 'riskLevelTimestamp BETWEEN :startKey AND :endKey';
    expressionAttributeValues[':startKey'] = `${params.riskLevel}#${params.startTime}`;
    expressionAttributeValues[':endKey'] = `${params.riskLevel}#${params.endTime}`;
  } else {
    // Fallback to scanning with timestamp filter
    keyConditionExpression = '#timestamp BETWEEN :startTime AND :endTime';
    expressionAttributeValues[':startTime'] = params.startTime;
    expressionAttributeValues[':endTime'] = params.endTime;
  }
  
  return new QueryCommand({
    TableName: AUDIT_TABLE,
    IndexName: indexName,
    KeyConditionExpression: keyConditionExpression,
    FilterExpression: filterExpression,
    ExpressionAttributeValues: marshall(expressionAttributeValues),
    ExpressionAttributeNames: indexName ? undefined : { '#timestamp': 'timestamp' },
    Limit: limit,
    ExclusiveStartKey: lastEvaluatedKey,
    ScanIndexForward: false // Most recent first
  });
}

async function exportAuditEvents(params: AuditExportParams, logger: StructuredLogger): Promise<string> {
  logger.info('Exporting audit events', params);
  
  // Query events for the specified time range
  const queryParams: AuditQueryParams = {
    startTime: params.startTime,
    endTime: params.endTime,
    limit: 10000 // Large limit for export
  };
  
  const events = await queryAuditEvents(queryParams, logger);
  
  // Apply additional filters if specified
  const filteredEvents = params.filters ? 
    events.filter(event => matchesFilters(event, params.filters!)) : 
    events;
  
  // Format data based on requested format
  let exportData: string;
  let contentType: string;
  
  switch (params.format) {
    case 'JSON':
      exportData = JSON.stringify(filteredEvents, null, 2);
      contentType = 'application/json';
      break;
    case 'CSV':
      exportData = convertToCSV(filteredEvents);
      contentType = 'text/csv';
      break;
    case 'PARQUET':
      // For Parquet, you'd typically use a library like parquetjs
      // For now, we'll export as JSON with a note
      exportData = JSON.stringify(filteredEvents, null, 2);
      contentType = 'application/json';
      logger.warn('Parquet format not implemented, exporting as JSON');
      break;
    default:
      throw new CloudOpsError(`Unsupported export format: ${params.format}`, 'INVALID_FORMAT');
  }
  
  // Upload to S3
  const command = new PutObjectCommand({
    Bucket: params.s3Bucket,
    Key: params.s3Key,
    Body: exportData,
    ContentType: contentType,
    ServerSideEncryption: 'AES256',
    Metadata: {
      exportTimestamp: new Date().toISOString(),
      recordCount: filteredEvents.length.toString(),
      format: params.format
    }
  });
  
  await s3Client.send(command);
  
  const exportLocation = `s3://${params.s3Bucket}/${params.s3Key}`;
  logger.info('Audit export completed', { 
    exportLocation,
    recordCount: filteredEvents.length,
    format: params.format
  });
  
  return exportLocation;
}

async function archiveAuditEvents(params: AuditArchiveParams, logger: StructuredLogger): Promise<number> {
  logger.info('Archiving audit events', params);
  
  // This is a simplified implementation
  // In production, you'd want to use DynamoDB streams or batch operations
  const cutoffDate = new Date(params.olderThan);
  let archivedCount = 0;
  
  // Query old events (this is simplified - you'd want to batch this)
  const queryParams: AuditQueryParams = {
    startTime: '1970-01-01T00:00:00.000Z',
    endTime: cutoffDate.toISOString(),
    limit: 1000
  };
  
  const oldEvents = await queryAuditEvents(queryParams, logger);
  
  // Archive to S3 if not already there
  for (const event of oldEvents) {
    const enhancedEvent = event as EnhancedAuditEvent;
    await storeToS3(enhancedEvent, logger);
    archivedCount++;
  }
  
  // Optionally delete from DynamoDB after archiving
  if (params.deleteAfterArchive) {
    // Implementation would go here
    logger.warn('Delete after archive not implemented in this example');
  }
  
  logger.info('Audit archiving completed', { archivedCount });
  return archivedCount;
}

// Helper functions
function generateAuditId(): string {
  return `audit-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

function generateCorrelationId(): string {
  return `corr-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

function classifyAuditData(auditEvent: AuditEvent): string {
  if (auditEvent.riskLevel === 'CRITICAL') return 'CONFIDENTIAL';
  if (auditEvent.riskLevel === 'HIGH') return 'RESTRICTED';
  return 'INTERNAL';
}

function getRetentionPeriod(auditEvent: AuditEvent): number {
  // Return retention period in days
  switch (auditEvent.eventType) {
    case 'SECURITY_EVENT':
      return 2555; // 7 years
    case 'ACTION_EXECUTED':
      return 1825; // 5 years
    case 'APPROVAL_EVENT':
      return 1095; // 3 years
    default:
      return 365; // 1 year
  }
}

function requiresEncryption(auditEvent: AuditEvent): boolean {
  return auditEvent.riskLevel === 'CRITICAL' || auditEvent.riskLevel === 'HIGH';
}

function matchesFilters(event: AuditEvent, filters: Record<string, any>): boolean {
  for (const [key, value] of Object.entries(filters)) {
    if ((event as any)[key] !== value) {
      return false;
    }
  }
  return true;
}

function convertToCSV(events: AuditEvent[]): string {
  if (events.length === 0) return '';
  
  const headers = ['timestamp', 'eventType', 'actor', 'resource', 'action', 'outcome', 'riskLevel'];
  const csvRows = [headers.join(',')];
  
  for (const event of events) {
    const row = headers.map(header => {
      const value = (event as any)[header];
      return typeof value === 'string' ? `"${value.replace(/"/g, '""')}"` : value;
    });
    csvRows.push(row.join(','));
  }
  
  return csvRows.join('\n');
}

// Export utility class for use in other modules
export class AuditTrailManager {
  private logger: StructuredLogger;

  constructor(component: string, context?: Context) {
    this.logger = createLogger(`${component}-AuditTrail`, context);
  }

  async recordAuditEvent(auditEvent: AuditEvent): Promise<void> {
    await storeAuditEvent(auditEvent, this.logger);
  }

  async queryEvents(params: AuditQueryParams): Promise<AuditEvent[]> {
    return await queryAuditEvents(params, this.logger);
  }

  async exportEvents(params: AuditExportParams): Promise<string> {
    return await exportAuditEvents(params, this.logger);
  }
}