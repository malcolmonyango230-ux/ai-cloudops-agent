import { Context } from 'aws-lambda';

// Log levels
export enum LogLevel {
  DEBUG = 'DEBUG',
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR',
  AUDIT = 'AUDIT'
}

// Log entry interface
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  requestId?: string;
  functionName?: string;
  functionVersion?: string;
  component: string;
  operation?: string;
  userId?: string;
  resourceId?: string;
  executionId?: string;
  workflowId?: string;
  duration?: number;
  metadata?: Record<string, any>;
  error?: {
    name: string;
    message: string;
    stack?: string;
    code?: string;
  };
  tags?: string[];
}

// Audit event interface
export interface AuditEvent {
  eventType: string;
  actor: string;
  resource: string;
  action: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'PENDING';
  timestamp: string;
  requestId?: string;
  details: Record<string, any>;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  compliance?: {
    framework: string;
    requirement: string;
    status: 'COMPLIANT' | 'NON_COMPLIANT' | 'UNKNOWN';
  };
}

export class StructuredLogger {
  private component: string;
  private context?: Context;
  private defaultMetadata: Record<string, any>;

  constructor(component: string, context?: Context, defaultMetadata: Record<string, any> = {}) {
    this.component = component;
    this.context = context;
    this.defaultMetadata = defaultMetadata;
  }

  /**
   * Create a child logger with additional context
   */
  child(additionalMetadata: Record<string, any>): StructuredLogger {
    return new StructuredLogger(
      this.component,
      this.context,
      { ...this.defaultMetadata, ...additionalMetadata }
    );
  }

  /**
   * Log debug information
   */
  debug(message: string, metadata?: Record<string, any>): void {
    if (this.shouldLog(LogLevel.DEBUG)) {
      this.log(LogLevel.DEBUG, message, metadata);
    }
  }

  /**
   * Log informational messages
   */
  info(message: string, metadata?: Record<string, any>): void {
    this.log(LogLevel.INFO, message, metadata);
  }

  /**
   * Log warning messages
   */
  warn(message: string, metadata?: Record<string, any>): void {
    this.log(LogLevel.WARN, message, metadata);
  }

  /**
   * Log error messages
   */
  error(message: string, error?: Error, metadata?: Record<string, any>): void {
    const errorMetadata = error ? {
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack,
        code: (error as any).code
      }
    } : {};

    this.log(LogLevel.ERROR, message, { ...errorMetadata, ...metadata });
  }

  /**
   * Log audit events
   */
  audit(event: Omit<AuditEvent, 'timestamp' | 'requestId'>): void {
    const auditEvent: AuditEvent = {
      ...event,
      timestamp: new Date().toISOString(),
      requestId: this.context?.awsRequestId
    };

    this.log(LogLevel.AUDIT, `Audit: ${event.eventType}`, { auditEvent });
  }

  /**
   * Log decision events with detailed context
   */
  logDecision(
    decisionType: string,
    resourceId: string,
    recommendation: any,
    confidence: number,
    executionId?: string
  ): void {
    this.info('Decision made', {
      decisionType,
      resourceId,
      recommendation,
      confidence,
      executionId,
      tags: ['decision', 'recommendation']
    });

    // Also create audit trail for decisions
    this.audit({
      eventType: 'DECISION_MADE',
      actor: 'CloudOps-Agent',
      resource: resourceId,
      action: decisionType,
      outcome: 'SUCCESS',
      details: {
        recommendation,
        confidence,
        executionId
      },
      riskLevel: this.assessDecisionRisk(recommendation, confidence)
    });
  }

  /**
   * Log action execution events
   */
  logActionExecution(
    actionType: string,
    resourceId: string,
    parameters: any,
    executionId: string,
    outcome: 'SUCCESS' | 'FAILURE',
    duration?: number,
    error?: Error
  ): void {
    const message = `Action ${outcome.toLowerCase()}: ${actionType}`;
    const metadata = {
      actionType,
      resourceId,
      parameters,
      executionId,
      outcome,
      duration,
      tags: ['action', 'execution']
    };

    if (outcome === 'SUCCESS') {
      this.info(message, metadata);
    } else {
      this.error(message, error, metadata);
    }

    // Create audit trail for actions
    this.audit({
      eventType: 'ACTION_EXECUTED',
      actor: 'CloudOps-Agent',
      resource: resourceId,
      action: actionType,
      outcome,
      details: {
        parameters,
        executionId,
        duration,
        error: error ? {
          name: error.name,
          message: error.message
        } : undefined
      },
      riskLevel: this.assessActionRisk(actionType, outcome)
    });
  }

  /**
   * Log approval workflow events
   */
  logApprovalEvent(
    approvalId: string,
    resourceId: string,
    actionType: string,
    status: 'REQUESTED' | 'APPROVED' | 'DENIED' | 'EXPIRED',
    approver?: string,
    reason?: string
  ): void {
    this.info(`Approval ${status.toLowerCase()}`, {
      approvalId,
      resourceId,
      actionType,
      status,
      approver,
      reason,
      tags: ['approval', 'workflow']
    });

    // Create audit trail for approvals
    this.audit({
      eventType: 'APPROVAL_EVENT',
      actor: approver || 'System',
      resource: resourceId,
      action: `APPROVAL_${status}`,
      outcome: status === 'APPROVED' ? 'SUCCESS' : status === 'DENIED' ? 'FAILURE' : 'PENDING',
      details: {
        approvalId,
        actionType,
        reason
      },
      riskLevel: status === 'DENIED' ? 'MEDIUM' : 'LOW'
    });
  }

  /**
   * Log performance metrics
   */
  logPerformanceMetric(
    operation: string,
    duration: number,
    success: boolean,
    metadata?: Record<string, any>
  ): void {
    this.info(`Performance: ${operation}`, {
      operation,
      duration,
      success,
      performanceMetric: true,
      ...metadata,
      tags: ['performance', 'metrics']
    });
  }

  /**
   * Log security events
   */
  logSecurityEvent(
    eventType: string,
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    description: string,
    resourceId?: string,
    metadata?: Record<string, any>
  ): void {
    this.warn(`Security event: ${eventType}`, {
      eventType,
      severity,
      description,
      resourceId,
      ...metadata,
      tags: ['security', 'alert']
    });

    // Create audit trail for security events
    this.audit({
      eventType: 'SECURITY_EVENT',
      actor: 'CloudOps-Agent',
      resource: resourceId || 'SYSTEM',
      action: eventType,
      outcome: 'SUCCESS',
      details: {
        description,
        severity,
        ...metadata
      },
      riskLevel: severity
    });
  }

  /**
   * Core logging method
   */
  private log(level: LogLevel, message: string, metadata?: Record<string, any>): void {
    const logEntry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      component: this.component,
      requestId: this.context?.awsRequestId,
      functionName: this.context?.functionName,
      functionVersion: this.context?.functionVersion,
      ...this.defaultMetadata,
      ...metadata
    };

    // Output structured JSON log
    console.log(JSON.stringify(logEntry));

    // Also send to CloudWatch Insights for complex queries
    if (level === LogLevel.ERROR || level === LogLevel.AUDIT) {
      this.sendToCloudWatchInsights(logEntry);
    }
  }

  /**
   * Send important logs to CloudWatch Insights
   */
  private async sendToCloudWatchInsights(logEntry: LogEntry): Promise<void> {
    try {
      // In a real implementation, you might use CloudWatch Logs API
      // For now, we'll use console.log with special formatting for Insights
      console.log(`INSIGHTS:${JSON.stringify(logEntry)}`);
    } catch (error) {
      // Don't let logging errors break the main flow
      console.error('Failed to send log to CloudWatch Insights:', error);
    }
  }

  /**
   * Check if we should log at this level
   */
  private shouldLog(level: LogLevel): boolean {
    const logLevel = process.env.LOG_LEVEL || 'INFO';
    const levels = [LogLevel.DEBUG, LogLevel.INFO, LogLevel.WARN, LogLevel.ERROR, LogLevel.AUDIT];
    const currentLevelIndex = levels.indexOf(logLevel as LogLevel);
    const requestedLevelIndex = levels.indexOf(level);
    
    return requestedLevelIndex >= currentLevelIndex;
  }

  /**
   * Assess risk level for decisions
   */
  private assessDecisionRisk(recommendation: any, confidence: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    if (confidence < 0.5) return 'HIGH';
    if (recommendation.type === 'TERMINATE' || recommendation.type === 'DELETE') return 'HIGH';
    if (recommendation.type === 'MODIFY' && confidence < 0.8) return 'MEDIUM';
    return 'LOW';
  }

  /**
   * Assess risk level for actions
   */
  private assessActionRisk(actionType: string, outcome: 'SUCCESS' | 'FAILURE'): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    if (outcome === 'FAILURE') {
      if (actionType === 'TERMINATE' || actionType === 'DELETE') return 'CRITICAL';
      return 'HIGH';
    }
    
    if (actionType === 'TERMINATE' || actionType === 'DELETE') return 'MEDIUM';
    return 'LOW';
  }
}

// Utility functions for common logging patterns
export function createLogger(component: string, context?: Context): StructuredLogger {
  return new StructuredLogger(component, context);
}

export function logWithTimer<T>(
  logger: StructuredLogger,
  operation: string,
  fn: () => Promise<T>
): Promise<T> {
  const startTime = Date.now();
  
  return fn()
    .then(result => {
      const duration = Date.now() - startTime;
      logger.logPerformanceMetric(operation, duration, true);
      return result;
    })
    .catch(error => {
      const duration = Date.now() - startTime;
      logger.logPerformanceMetric(operation, duration, false, { error: error.message });
      throw error;
    });
}

// Correlation ID management for distributed tracing
export class CorrelationManager {
  private static correlationId: string | null = null;

  static setCorrelationId(id: string): void {
    this.correlationId = id;
  }

  static getCorrelationId(): string | null {
    return this.correlationId;
  }

  static generateCorrelationId(): string {
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    this.setCorrelationId(id);
    return id;
  }

  static withCorrelation<T>(id: string, fn: () => T): T {
    const previousId = this.correlationId;
    this.setCorrelationId(id);
    try {
      return fn();
    } finally {
      this.correlationId = previousId;
    }
  }
}