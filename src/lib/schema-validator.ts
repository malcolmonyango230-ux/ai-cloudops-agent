import { 
  ResourceMetrics, 
  Decision, 
  AgentConfiguration, 
  ConfigurationItem,
  ActionOutcome,
  CloudWatchMetric 
} from '../types';

export class SchemaValidator {
  
  static validateResourceMetrics(data: any): ResourceMetrics {
    if (!data.resourceId || typeof data.resourceId !== 'string') {
      throw new Error('Invalid resourceId: must be a non-empty string');
    }
    
    if (!data.resourceType || typeof data.resourceType !== 'string') {
      throw new Error('Invalid resourceType: must be a non-empty string');
    }
    
    if (!data.timestamp || !(data.timestamp instanceof Date)) {
      throw new Error('Invalid timestamp: must be a Date object');
    }
    
    if (!data.region || typeof data.region !== 'string') {
      throw new Error('Invalid region: must be a non-empty string');
    }
    
    if (!data.accountId || typeof data.accountId !== 'string') {
      throw new Error('Invalid accountId: must be a non-empty string');
    }
    
    if (!data.metrics || typeof data.metrics !== 'object') {
      throw new Error('Invalid metrics: must be an object');
    }
    
    // Validate metric values are numbers
    for (const [key, value] of Object.entries(data.metrics)) {
      if (typeof value !== 'number' || isNaN(value as number)) {
        throw new Error(`Invalid metric value for ${key}: must be a number`);
      }
    }
    
    if (!data.tags || typeof data.tags !== 'object') {
      throw new Error('Invalid tags: must be an object');
    }
    
    // Validate cost data if present
    if (data.costData) {
      this.validateCostData(data.costData);
    }
    
    return data as ResourceMetrics;
  }
  
  static validateCostData(data: any): void {
    if (typeof data.dailyCost !== 'number' || data.dailyCost < 0) {
      throw new Error('Invalid dailyCost: must be a non-negative number');
    }
    
    if (typeof data.monthlyProjection !== 'number' || data.monthlyProjection < 0) {
      throw new Error('Invalid monthlyProjection: must be a non-negative number');
    }
    
    if (!data.currency || typeof data.currency !== 'string') {
      throw new Error('Invalid currency: must be a non-empty string');
    }
    
    if (!data.usageType || typeof data.usageType !== 'string') {
      throw new Error('Invalid usageType: must be a non-empty string');
    }
  }
  
  static validateDecision(data: any): Decision {
    if (!data.decisionId || typeof data.decisionId !== 'string') {
      throw new Error('Invalid decisionId: must be a non-empty string');
    }
    
    if (!data.resourceId || typeof data.resourceId !== 'string') {
      throw new Error('Invalid resourceId: must be a non-empty string');
    }
    
    if (!data.recommendationType || typeof data.recommendationType !== 'string') {
      throw new Error('Invalid recommendationType: must be a non-empty string');
    }
    
    if (typeof data.confidenceScore !== 'number' || data.confidenceScore < 0 || data.confidenceScore > 1) {
      throw new Error('Invalid confidenceScore: must be a number between 0 and 1');
    }
    
    const validRiskLevels = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
    if (!validRiskLevels.includes(data.riskLevel)) {
      throw new Error(`Invalid riskLevel: must be one of ${validRiskLevels.join(', ')}`);
    }
    
    if (data.estimatedSavings !== undefined && (typeof data.estimatedSavings !== 'number' || data.estimatedSavings < 0)) {
      throw new Error('Invalid estimatedSavings: must be a non-negative number');
    }
    
    if (!data.estimatedImpact || typeof data.estimatedImpact !== 'string') {
      throw new Error('Invalid estimatedImpact: must be a non-empty string');
    }
    
    if (typeof data.requiresApproval !== 'boolean') {
      throw new Error('Invalid requiresApproval: must be a boolean');
    }
    
    if (!data.createdAt || !(data.createdAt instanceof Date)) {
      throw new Error('Invalid createdAt: must be a Date object');
    }
    
    if (data.executedAt && !(data.executedAt instanceof Date)) {
      throw new Error('Invalid executedAt: must be a Date object');
    }
    
    if (data.outcome) {
      this.validateActionOutcome(data.outcome);
    }
    
    return data as Decision;
  }
  
  static validateActionOutcome(data: any): ActionOutcome {
    if (typeof data.success !== 'boolean') {
      throw new Error('Invalid success: must be a boolean');
    }
    
    if (data.actualSavings !== undefined && (typeof data.actualSavings !== 'number' || data.actualSavings < 0)) {
      throw new Error('Invalid actualSavings: must be a non-negative number');
    }
    
    if (!data.performanceImpact || typeof data.performanceImpact !== 'string') {
      throw new Error('Invalid performanceImpact: must be a non-empty string');
    }
    
    if (!Array.isArray(data.issuesEncountered)) {
      throw new Error('Invalid issuesEncountered: must be an array');
    }
    
    if (typeof data.rollbackRequired !== 'boolean') {
      throw new Error('Invalid rollbackRequired: must be a boolean');
    }
    
    return data as ActionOutcome;
  }
  
  static validateAgentConfiguration(data: any): AgentConfiguration {
    if (!data.accountId || typeof data.accountId !== 'string') {
      throw new Error('Invalid accountId: must be a non-empty string');
    }
    
    if (!data.environment || typeof data.environment !== 'string') {
      throw new Error('Invalid environment: must be a non-empty string');
    }
    
    const validAutomationLevels = ['FULL', 'APPROVAL_REQUIRED', 'MONITORING_ONLY'];
    if (!validAutomationLevels.includes(data.automationLevel)) {
      throw new Error(`Invalid automationLevel: must be one of ${validAutomationLevels.join(', ')}`);
    }
    
    if (typeof data.costThreshold !== 'number' || data.costThreshold < 0) {
      throw new Error('Invalid costThreshold: must be a non-negative number');
    }
    
    if (!data.performanceThreshold || typeof data.performanceThreshold !== 'object') {
      throw new Error('Invalid performanceThreshold: must be an object');
    }
    
    // Validate performance threshold values
    for (const [key, value] of Object.entries(data.performanceThreshold)) {
      if (typeof value !== 'number' || (value as number) < 0) {
        throw new Error(`Invalid performance threshold for ${key}: must be a non-negative number`);
      }
    }
    
    if (!Array.isArray(data.securityPolicies)) {
      throw new Error('Invalid securityPolicies: must be an array');
    }
    
    if (!data.notificationSettings || typeof data.notificationSettings !== 'object') {
      throw new Error('Invalid notificationSettings: must be an object');
    }
    
    this.validateNotificationConfig(data.notificationSettings);
    
    if (!Array.isArray(data.approvalWorkflows)) {
      throw new Error('Invalid approvalWorkflows: must be an array');
    }
    
    data.approvalWorkflows.forEach((workflow: any, index: number) => {
      try {
        this.validateApprovalWorkflow(workflow);
      } catch (error) {
        throw new Error(`Invalid approval workflow at index ${index}: ${error.message}`);
      }
    });
    
    return data as AgentConfiguration;
  }
  
  static validateNotificationConfig(data: any): void {
    if (!data.snsTopicArn || typeof data.snsTopicArn !== 'string') {
      throw new Error('Invalid snsTopicArn: must be a non-empty string');
    }
    
    if (!Array.isArray(data.emailEndpoints)) {
      throw new Error('Invalid emailEndpoints: must be an array');
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    data.emailEndpoints.forEach((email: any, index: number) => {
      if (typeof email !== 'string' || !emailRegex.test(email)) {
        throw new Error(`Invalid email at index ${index}: must be a valid email address`);
      }
    });
    
    if (data.slackWebhook && typeof data.slackWebhook !== 'string') {
      throw new Error('Invalid slackWebhook: must be a string');
    }
    
    if (!Array.isArray(data.alertLevels)) {
      throw new Error('Invalid alertLevels: must be an array');
    }
    
    const validAlertLevels = ['INFO', 'WARNING', 'ERROR', 'CRITICAL'];
    data.alertLevels.forEach((level: any, index: number) => {
      if (!validAlertLevels.includes(level)) {
        throw new Error(`Invalid alert level at index ${index}: must be one of ${validAlertLevels.join(', ')}`);
      }
    });
  }
  
  static validateApprovalWorkflow(data: any): void {
    if (!data.workflowId || typeof data.workflowId !== 'string') {
      throw new Error('Invalid workflowId: must be a non-empty string');
    }
    
    if (!data.name || typeof data.name !== 'string') {
      throw new Error('Invalid name: must be a non-empty string');
    }
    
    if (!Array.isArray(data.triggerConditions)) {
      throw new Error('Invalid triggerConditions: must be an array');
    }
    
    data.triggerConditions.forEach((condition: any, index: number) => {
      try {
        this.validateTriggerCondition(condition);
      } catch (error) {
        throw new Error(`Invalid trigger condition at index ${index}: ${error.message}`);
      }
    });
    
    if (!Array.isArray(data.approvers)) {
      throw new Error('Invalid approvers: must be an array');
    }
    
    if (typeof data.timeoutMinutes !== 'number' || data.timeoutMinutes <= 0) {
      throw new Error('Invalid timeoutMinutes: must be a positive number');
    }
    
    if (!Array.isArray(data.escalationPath)) {
      throw new Error('Invalid escalationPath: must be an array');
    }
  }
  
  static validateTriggerCondition(data: any): void {
    if (!data.field || typeof data.field !== 'string') {
      throw new Error('Invalid field: must be a non-empty string');
    }
    
    const validOperators = ['EQUALS', 'GREATER_THAN', 'LESS_THAN', 'CONTAINS'];
    if (!validOperators.includes(data.operator)) {
      throw new Error(`Invalid operator: must be one of ${validOperators.join(', ')}`);
    }
    
    if (data.value === undefined || data.value === null) {
      throw new Error('Invalid value: must be defined');
    }
    
    if (typeof data.value !== 'string' && typeof data.value !== 'number') {
      throw new Error('Invalid value: must be a string or number');
    }
  }
  
  static validateConfigurationItem(data: any): ConfigurationItem {
    if (!data.resourceId || typeof data.resourceId !== 'string') {
      throw new Error('Invalid resourceId: must be a non-empty string');
    }
    
    if (!data.resourceType || typeof data.resourceType !== 'string') {
      throw new Error('Invalid resourceType: must be a non-empty string');
    }
    
    if (!data.configuration || typeof data.configuration !== 'object') {
      throw new Error('Invalid configuration: must be an object');
    }
    
    if (!data.configurationItemStatus || typeof data.configurationItemStatus !== 'string') {
      throw new Error('Invalid configurationItemStatus: must be a non-empty string');
    }
    
    if (!data.configurationStateId || typeof data.configurationStateId !== 'string') {
      throw new Error('Invalid configurationStateId: must be a non-empty string');
    }
    
    if (data.resourceCreationTime && !(data.resourceCreationTime instanceof Date)) {
      throw new Error('Invalid resourceCreationTime: must be a Date object');
    }
    
    if (!data.tags || typeof data.tags !== 'object') {
      throw new Error('Invalid tags: must be an object');
    }
    
    return data as ConfigurationItem;
  }
  
  static validateCloudWatchMetric(data: any): CloudWatchMetric {
    if (!data.namespace || typeof data.namespace !== 'string') {
      throw new Error('Invalid namespace: must be a non-empty string');
    }
    
    if (!data.metricName || typeof data.metricName !== 'string') {
      throw new Error('Invalid metricName: must be a non-empty string');
    }
    
    if (!data.dimensions || typeof data.dimensions !== 'object') {
      throw new Error('Invalid dimensions: must be an object');
    }
    
    if (typeof data.value !== 'number' || isNaN(data.value)) {
      throw new Error('Invalid value: must be a number');
    }
    
    if (!data.unit || typeof data.unit !== 'string') {
      throw new Error('Invalid unit: must be a non-empty string');
    }
    
    if (!data.timestamp || !(data.timestamp instanceof Date)) {
      throw new Error('Invalid timestamp: must be a Date object');
    }
    
    return data as CloudWatchMetric;
  }
  
  // Utility method to sanitize data before validation
  static sanitizeAndValidateResourceMetrics(rawData: any): ResourceMetrics {
    // Convert timestamp string to Date if needed
    if (typeof rawData.timestamp === 'string') {
      rawData.timestamp = new Date(rawData.timestamp);
    }
    
    // Ensure metrics object exists
    if (!rawData.metrics) {
      rawData.metrics = {};
    }
    
    // Ensure tags object exists
    if (!rawData.tags) {
      rawData.tags = {};
    }
    
    return this.validateResourceMetrics(rawData);
  }
  
  static sanitizeAndValidateDecision(rawData: any): Decision {
    // Convert date strings to Date objects if needed
    if (typeof rawData.createdAt === 'string') {
      rawData.createdAt = new Date(rawData.createdAt);
    }
    
    if (typeof rawData.executedAt === 'string') {
      rawData.executedAt = new Date(rawData.executedAt);
    }
    
    return this.validateDecision(rawData);
  }
}