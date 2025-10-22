// Core TypeScript interfaces and data models for AI CloudOps Agent

export interface ResourceMetrics {
  resourceId: string;
  resourceType: string;
  timestamp: Date;
  region: string;
  accountId: string;
  metrics: Record<string, number>;
  tags: Record<string, string>;
  costData?: CostData;
  ttl?: number; // TTL for automatic expiration
}

export interface CostData {
  dailyCost: number;
  monthlyProjection: number;
  currency: string;
  usageType: string;
}

export interface Decision {
  decisionId: string;
  resourceId: string;
  recommendationType: string;
  confidenceScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  estimatedSavings?: number;
  estimatedImpact: string;
  requiresApproval: boolean;
  createdAt: Date;
  approvedBy?: string;
  executedAt?: Date;
  outcome?: ActionOutcome;
  status?: 'PENDING' | 'APPROVED' | 'EXECUTED' | 'REJECTED';
  ttl?: number; // TTL for automatic expiration
  // Additional fields for decision coordination
  originalConfidence?: number;
  priorityScore?: number;
  rejectionReason?: string;
}

export interface ActionOutcome {
  success: boolean;
  actualSavings?: number;
  performanceImpact: string;
  issuesEncountered: string[];
  rollbackRequired: boolean;
}

export interface AgentConfiguration {
  accountId: string;
  environment: string;
  automationLevel: 'FULL' | 'APPROVAL_REQUIRED' | 'MONITORING_ONLY';
  costThreshold: number;
  performanceThreshold: Record<string, number>;
  securityPolicies: string[];
  notificationSettings: NotificationConfig;
  approvalWorkflows: ApprovalWorkflow[];
  configType?: string; // For DynamoDB sort key
  version?: string;
  lastModified?: Date;
}

export interface NotificationConfig {
  snsTopicArn: string;
  emailEndpoints: string[];
  slackWebhook?: string;
  alertLevels: ('INFO' | 'WARNING' | 'ERROR' | 'CRITICAL')[];
}

export interface ApprovalWorkflow {
  workflowId: string;
  name: string;
  triggerConditions: TriggerCondition[];
  approvers: string[];
  timeoutMinutes: number;
  escalationPath: string[];
}

export interface TriggerCondition {
  field: string;
  operator: 'EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'CONTAINS';
  value: string | number;
}

export interface CloudWatchMetric {
  namespace: string;
  metricName: string;
  dimensions: Record<string, string>;
  value: number;
  unit: string;
  timestamp: Date;
}

export interface ConfigurationItem {
  resourceId: string;
  resourceType: string;
  configuration: Record<string, any>;
  configurationItemStatus: string;
  configurationStateId: string;
  resourceCreationTime?: Date;
  tags: Record<string, string>;
  accountId?: string;
  region?: string;
  complianceStatus?: 'COMPLIANT' | 'NON_COMPLIANT' | 'NOT_APPLICABLE';
  lastModified?: Date;
  ttl?: number; // TTL for automatic expiration
}

export interface BedrockAgentRequest {
  sessionId: string;
  inputText: string;
  context: Record<string, any>;
  enableTrace?: boolean;
}

export interface BedrockAgentResponse {
  sessionId: string;
  completion: string;
  trace?: any;
  citations?: any[];
}

export interface StepFunctionInput {
  action: string;
  resourceId: string;
  parameters: Record<string, any>;
  requiresApproval: boolean;
  approvalToken?: string;
}

export interface StepFunctionOutput {
  success: boolean;
  result?: any;
  error?: string;
  executionArn: string;
}

// Lambda function event types
export interface CloudWatchEvent {
  source: string;
  'detail-type': string;
  detail: Record<string, any>;
  region: string;
  account: string;
  time: string;
}

export interface ScheduledEvent {
  source: 'aws.events';
  'detail-type': 'Scheduled Event';
  detail: Record<string, any>;
}

export interface SNSEvent {
  Records: SNSRecord[];
}

export interface SNSRecord {
  EventSource: string;
  EventVersion: string;
  EventSubscriptionArn: string;
  Sns: {
    Type: string;
    MessageId: string;
    TopicArn: string;
    Subject: string;
    Message: string;
    Timestamp: string;
    SignatureVersion: string;
    Signature: string;
    SigningCertUrl: string;
    UnsubscribeUrl: string;
    MessageAttributes: Record<string, any>;
  };
}

// Audit Log interface
export interface AuditLogEntry {
  logId: string;
  timestamp: Date;
  actionType: string;
  resourceId: string;
  userId: string;
  details: Record<string, any>;
  success: boolean;
  errorMessage?: string;
  duration?: number; // Action duration in milliseconds
  ttl?: number; // TTL for automatic expiration
}

// Database query interfaces
export interface QueryOptions {
  limit?: number;
  startKey?: Record<string, any>;
  scanIndexForward?: boolean;
  filterExpression?: string;
  expressionAttributeValues?: Record<string, any>;
  expressionAttributeNames?: Record<string, string>;
}

export interface BatchOperationResult {
  processedCount: number;
  failedCount: number;
  errors: string[];
  unprocessedItems?: any[];
}

export interface MetricsAggregation {
  resourceType: string;
  metricName: string;
  aggregationType: 'AVG' | 'SUM' | 'MIN' | 'MAX' | 'COUNT';
  value: number;
  period: string; // ISO 8601 duration
  timestamp: Date;
}

export interface ResourceHealth {
  resourceId: string;
  resourceType: string;
  healthScore: number; // 0-100
  issues: HealthIssue[];
  lastChecked: Date;
  recommendations: string[];
}

export interface HealthIssue {
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category: 'PERFORMANCE' | 'COST' | 'SECURITY' | 'COMPLIANCE';
  description: string;
  detectedAt: Date;
  affectedMetrics: string[];
}

// Enhanced cost data
export interface DetailedCostData extends CostData {
  costBreakdown: CostBreakdown[];
  trends: CostTrend[];
  forecasts: CostForecast[];
}

export interface CostBreakdown {
  service: string;
  amount: number;
  percentage: number;
  unit: string;
}

export interface CostTrend {
  period: string;
  amount: number;
  changePercent: number;
}

export interface CostForecast {
  period: string;
  predictedAmount: number;
  confidence: number;
  factors: string[];
}

// Error types
export class CloudOpsError extends Error {
  constructor(
    message: string,
    public code: string,
    public resourceId?: string,
    public context?: Record<string, any>
  ) {
    super(message);
    this.name = 'CloudOpsError';
  }
}

export class ValidationError extends CloudOpsError {
  constructor(message: string, resourceId?: string, context?: Record<string, any>) {
    super(message, 'VALIDATION_ERROR', resourceId, context);
    this.name = 'ValidationError';
  }
}

export class AuthorizationError extends CloudOpsError {
  constructor(message: string, resourceId?: string, context?: Record<string, any>) {
    super(message, 'AUTHORIZATION_ERROR', resourceId, context);
    this.name = 'AuthorizationError';
  }
}

export class ResourceNotFoundError extends CloudOpsError {
  constructor(message: string, resourceId?: string, context?: Record<string, any>) {
    super(message, 'RESOURCE_NOT_FOUND', resourceId, context);
    this.name = 'ResourceNotFoundError';
  }
}

// Multi-account and environment support types
export interface AccountConfiguration {
  accountId: string;
  accountName: string;
  environment: 'development' | 'staging' | 'production' | 'sandbox';
  region: string;
  crossAccountRoleArn: string;
  externalId?: string;
  isActive: boolean;
  policies: EnvironmentPolicy[];
  registeredAt: Date;
  lastAccessedAt?: Date;
  tags: Record<string, string>;
  ttl?: number;
}

export interface EnvironmentPolicy {
  policyId: string;
  name: string;
  environment: string;
  restrictions: PolicyRestriction[];
  approvalRequirements: ApprovalRequirement[];
  allowedActions: string[];
  deniedActions: string[];
  resourceFilters: ResourceFilter[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PolicyRestriction {
  type: 'COST_LIMIT' | 'RESOURCE_COUNT' | 'ACTION_FREQUENCY' | 'TIME_WINDOW';
  value: number;
  unit: string;
  scope: 'ACCOUNT' | 'RESOURCE_TYPE' | 'RESOURCE_TAG';
  scopeValue?: string;
}

export interface ApprovalRequirement {
  condition: string; // Expression to evaluate
  approverRoles: string[];
  minimumApprovers: number;
  timeoutMinutes: number;
  escalationRoles: string[];
}

export interface ResourceFilter {
  field: string;
  operator: 'EQUALS' | 'NOT_EQUALS' | 'CONTAINS' | 'NOT_CONTAINS' | 'STARTS_WITH';
  value: string;
  caseSensitive: boolean;
}

export interface CrossAccountCredentials {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  expiration: Date;
  region: string;
}

export interface AccountDiscoveryResult {
  accountId: string;
  accountName?: string;
  organizationId?: string;
  parentOuId?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
  joinedMethod: 'INVITED' | 'CREATED';
  joinedTimestamp?: Date;
  tags: Record<string, string>;
}

export interface ConsolidatedMetrics {
  accountId: string;
  environment: string;
  resourceType: string;
  metricName: string;
  aggregatedValue: number;
  aggregationType: 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT';
  period: string;
  timestamp: Date;
  contributingResources: string[];
}

export interface CrossAccountReport {
  reportId: string;
  reportType: 'COST_OPTIMIZATION' | 'PERFORMANCE' | 'SECURITY' | 'COMPLIANCE';
  generatedAt: Date;
  accounts: string[];
  environments: string[];
  summary: ReportSummary;
  details: ReportDetail[];
  recommendations: CrossAccountRecommendation[];
}

export interface ReportSummary {
  totalAccounts: number;
  totalResources: number;
  totalCost: number;
  totalSavings: number;
  criticalIssues: number;
  optimizationOpportunities: number;
}

export interface ReportDetail {
  accountId: string;
  environment: string;
  resourceCount: number;
  cost: number;
  savings: number;
  issues: HealthIssue[];
  topRecommendations: string[];
}

export interface CrossAccountRecommendation {
  recommendationId: string;
  type: string;
  scope: 'SINGLE_ACCOUNT' | 'CROSS_ACCOUNT' | 'ORGANIZATION';
  affectedAccounts: string[];
  estimatedSavings: number;
  confidenceScore: number;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  actionRequired: string;
  riskAssessment: string;
}

export interface EnvironmentBoundary {
  boundaryId: string;
  sourceEnvironment: string;
  targetEnvironment: string;
  allowedInteractions: string[];
  deniedInteractions: string[];
  isolationLevel: 'STRICT' | 'MODERATE' | 'PERMISSIVE';
  monitoringEnabled: boolean;
  alertOnViolation: boolean;
}

export class CrossAccountError extends CloudOpsError {
  constructor(
    message: string,
    public accountId: string,
    public roleArn?: string,
    context?: Record<string, any>
  ) {
    super(message, 'CROSS_ACCOUNT_ERROR', accountId, context);
    this.name = 'CrossAccountError';
  }
}

export class EnvironmentPolicyViolationError extends CloudOpsError {
  constructor(
    message: string,
    public policyId: string,
    public environment: string,
    context?: Record<string, any>
  ) {
    super(message, 'ENVIRONMENT_POLICY_VIOLATION', policyId, context);
    this.name = 'EnvironmentPolicyViolationError';
  }
}