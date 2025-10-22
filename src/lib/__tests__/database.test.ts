import { DatabaseService } from '../database';
import { SchemaValidator } from '../schema-validator';
import { DataRetentionManager } from '../data-retention';
import { 
  ResourceMetrics, 
  Decision, 
  AgentConfiguration, 
  ConfigurationItem,
  ActionOutcome 
} from '../../types';

// Mock AWS SDK
jest.mock('@aws-sdk/client-dynamodb');
jest.mock('@aws-sdk/lib-dynamodb');

describe('DatabaseService', () => {
  let dbService: DatabaseService;
  
  beforeEach(() => {
    // Set up environment variables
    process.env.METRICS_TABLE_NAME = 'test-metrics';
    process.env.DECISIONS_TABLE_NAME = 'test-decisions';
    process.env.CONFIGURATIONS_TABLE_NAME = 'test-configurations';
    process.env.RESOURCE_CONFIG_TABLE_NAME = 'test-resource-config';
    process.env.AUDIT_LOG_TABLE_NAME = 'test-audit-logs';
    
    dbService = new DatabaseService();
  });

  describe('Schema Validation', () => {
    it('should validate ResourceMetrics correctly', () => {
      const validMetrics: ResourceMetrics = {
        resourceId: 'i-1234567890abcdef0',
        resourceType: 'EC2Instance',
        timestamp: new Date(),
        region: 'us-east-1',
        accountId: '123456789012',
        metrics: {
          cpuUtilization: 45.2,
          memoryUtilization: 67.8,
          networkIn: 1024000,
          networkOut: 512000,
        },
        tags: {
          Environment: 'production',
          Application: 'web-server',
        },
        costData: {
          dailyCost: 2.45,
          monthlyProjection: 73.50,
          currency: 'USD',
          usageType: 'BoxUsage:t3.medium',
        },
      };

      expect(() => SchemaValidator.validateResourceMetrics(validMetrics)).not.toThrow();
    });

    it('should reject invalid ResourceMetrics', () => {
      const invalidMetrics = {
        resourceId: '', // Invalid: empty string
        resourceType: 'EC2Instance',
        timestamp: 'not-a-date', // Invalid: not a Date object
        region: 'us-east-1',
        accountId: '123456789012',
        metrics: {
          cpuUtilization: 'not-a-number', // Invalid: not a number
        },
        tags: {},
      };

      expect(() => SchemaValidator.validateResourceMetrics(invalidMetrics)).toThrow();
    });

    it('should validate Decision correctly', () => {
      const validDecision: Decision = {
        decisionId: 'dec-123456789',
        resourceId: 'i-1234567890abcdef0',
        recommendationType: 'DOWNSIZE',
        confidenceScore: 0.85,
        riskLevel: 'LOW',
        estimatedSavings: 25.50,
        estimatedImpact: 'Reduce instance size from t3.medium to t3.small',
        requiresApproval: false,
        createdAt: new Date(),
        status: 'PENDING',
      };

      expect(() => SchemaValidator.validateDecision(validDecision)).not.toThrow();
    });

    it('should reject invalid Decision', () => {
      const invalidDecision = {
        decisionId: 'dec-123456789',
        resourceId: 'i-1234567890abcdef0',
        recommendationType: 'DOWNSIZE',
        confidenceScore: 1.5, // Invalid: > 1
        riskLevel: 'INVALID', // Invalid: not in enum
        requiresApproval: 'yes', // Invalid: not boolean
        createdAt: new Date(),
      };

      expect(() => SchemaValidator.validateDecision(invalidDecision)).toThrow();
    });

    it('should validate AgentConfiguration correctly', () => {
      const validConfig: AgentConfiguration = {
        accountId: '123456789012',
        environment: 'production',
        automationLevel: 'APPROVAL_REQUIRED',
        costThreshold: 100.0,
        performanceThreshold: {
          cpuUtilization: 80,
          memoryUtilization: 85,
          diskUtilization: 90,
        },
        securityPolicies: ['policy-1', 'policy-2'],
        notificationSettings: {
          snsTopicArn: 'arn:aws:sns:us-east-1:123456789012:alerts',
          emailEndpoints: ['admin@example.com', 'ops@example.com'],
          alertLevels: ['WARNING', 'ERROR', 'CRITICAL'],
        },
        approvalWorkflows: [
          {
            workflowId: 'wf-001',
            name: 'High Impact Changes',
            triggerConditions: [
              {
                field: 'estimatedSavings',
                operator: 'GREATER_THAN',
                value: 50,
              },
            ],
            approvers: ['manager@example.com'],
            timeoutMinutes: 60,
            escalationPath: ['director@example.com'],
          },
        ],
      };

      expect(() => SchemaValidator.validateAgentConfiguration(validConfig)).not.toThrow();
    });

    it('should validate ConfigurationItem correctly', () => {
      const validConfigItem: ConfigurationItem = {
        resourceId: 'i-1234567890abcdef0',
        resourceType: 'AWS::EC2::Instance',
        configuration: {
          instanceId: 'i-1234567890abcdef0',
          instanceType: 't3.medium',
          state: { name: 'running' },
          placement: { availabilityZone: 'us-east-1a' },
        },
        configurationItemStatus: 'ResourceDiscovered',
        configurationStateId: '1234567890',
        resourceCreationTime: new Date(),
        tags: {
          Environment: 'production',
          Application: 'web-server',
        },
        accountId: '123456789012',
        region: 'us-east-1',
        complianceStatus: 'COMPLIANT',
      };

      expect(() => SchemaValidator.validateConfigurationItem(validConfigItem)).not.toThrow();
    });
  });

  describe('TTL and Data Retention', () => {
    it('should calculate correct TTL for metrics (30 days)', () => {
      const baseDate = new Date('2024-01-01T00:00:00Z');
      const ttl = DataRetentionManager.getMetricsTTL(baseDate);
      const expectedDate = new Date('2024-01-31T00:00:00Z');
      const expectedTTL = Math.floor(expectedDate.getTime() / 1000);
      
      expect(ttl).toBe(expectedTTL);
    });

    it('should calculate correct TTL for resource config (90 days)', () => {
      const baseDate = new Date('2024-01-01T00:00:00Z');
      const ttl = DataRetentionManager.getResourceConfigTTL(baseDate);
      const expectedDate = new Date('2024-03-31T00:00:00Z');
      const expectedTTL = Math.floor(expectedDate.getTime() / 1000);
      
      expect(ttl).toBe(expectedTTL);
    });

    it('should calculate correct TTL for audit logs (365 days)', () => {
      const baseDate = new Date('2024-01-01T00:00:00Z');
      const ttl = DataRetentionManager.getAuditLogTTL(baseDate);
      const expectedDate = new Date('2025-01-01T00:00:00Z');
      const expectedTTL = Math.floor(expectedDate.getTime() / 1000);
      
      expect(ttl).toBe(expectedTTL);
    });

    it('should detect expired items correctly', () => {
      const pastTTL = Math.floor(Date.now() / 1000) - 3600; // 1 hour ago
      const futureTTL = Math.floor(Date.now() / 1000) + 3600; // 1 hour from now
      
      expect(DataRetentionManager.isExpired(pastTTL)).toBe(true);
      expect(DataRetentionManager.isExpired(futureTTL)).toBe(false);
    });

    it('should detect items near expiration', () => {
      const nearExpirationTTL = Math.floor(Date.now() / 1000) + (5 * 24 * 60 * 60); // 5 days from now
      const farExpirationTTL = Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60); // 30 days from now
      
      expect(DataRetentionManager.isNearExpiration(nearExpirationTTL, 7)).toBe(true);
      expect(DataRetentionManager.isNearExpiration(farExpirationTTL, 7)).toBe(false);
    });

    it('should add TTL to items correctly', () => {
      const item = { id: 'test-item', data: 'test-data' };
      const itemWithTTL = DataRetentionManager.addTTLToItem(item, 'METRICS');
      
      expect(itemWithTTL).toHaveProperty('ttl');
      expect(typeof itemWithTTL.ttl).toBe('number');
      expect(itemWithTTL.ttl).toBeGreaterThan(Math.floor(Date.now() / 1000));
    });

    it('should not add TTL for configurations (no expiration)', () => {
      const item = { id: 'test-config', data: 'config-data' };
      const itemWithTTL = DataRetentionManager.addTTLToItem(item, 'CONFIGURATIONS');
      
      expect(itemWithTTL).not.toHaveProperty('ttl');
    });
  });

  describe('Data Sanitization', () => {
    it('should sanitize and validate ResourceMetrics with string timestamp', () => {
      const rawData = {
        resourceId: 'i-1234567890abcdef0',
        resourceType: 'EC2Instance',
        timestamp: '2024-01-01T00:00:00Z', // String timestamp
        region: 'us-east-1',
        accountId: '123456789012',
        // Missing metrics and tags objects
      };

      const sanitized = SchemaValidator.sanitizeAndValidateResourceMetrics(rawData);
      
      expect(sanitized.timestamp).toBeInstanceOf(Date);
      expect(sanitized.metrics).toEqual({});
      expect(sanitized.tags).toEqual({});
    });

    it('should sanitize and validate Decision with string dates', () => {
      const rawData = {
        decisionId: 'dec-123456789',
        resourceId: 'i-1234567890abcdef0',
        recommendationType: 'DOWNSIZE',
        confidenceScore: 0.85,
        riskLevel: 'LOW',
        estimatedImpact: 'Test impact',
        requiresApproval: false,
        createdAt: '2024-01-01T00:00:00Z', // String date
        executedAt: '2024-01-01T01:00:00Z', // String date
      };

      const sanitized = SchemaValidator.sanitizeAndValidateDecision(rawData);
      
      expect(sanitized.createdAt).toBeInstanceOf(Date);
      expect(sanitized.executedAt).toBeInstanceOf(Date);
    });
  });

  describe('Retention Policy Recommendations', () => {
    it('should recommend longer retention for frequent access', () => {
      const policy = DataRetentionManager.getRecommendedRetention(
        'METRICS',
        'frequent'
      );
      
      expect(policy.retentionDays).toBeGreaterThanOrEqual(60);
    });

    it('should recommend shorter retention for rare access', () => {
      const policy = DataRetentionManager.getRecommendedRetention(
        'METRICS',
        'rare'
      );
      
      expect(policy.retentionDays).toBeLessThanOrEqual(30);
    });

    it('should extend retention for SOX compliance', () => {
      const policy = DataRetentionManager.getRecommendedRetention(
        'AUDIT_LOGS',
        'occasional',
        ['SOX']
      );
      
      expect(policy.retentionDays).toBeGreaterThanOrEqual(2555); // 7 years
    });

    it('should limit retention for GDPR compliance', () => {
      const policy = DataRetentionManager.getRecommendedRetention(
        'METRICS',
        'occasional',
        ['GDPR']
      );
      
      expect(policy.retentionDays).toBeLessThanOrEqual(1095); // 3 years
    });
  });

  describe('Storage Cost Estimation', () => {
    it('should calculate storage costs correctly', () => {
      const cost = DataRetentionManager.estimateStorageCost(
        1000000, // 1M items
        1, // 1KB per item
        30, // 30 days retention
        0.25 // $0.25 per GB/month
      );
      
      // 1M items * 1KB = 1GB, 30 days = 1 month, so cost should be $0.25
      expect(cost).toBeCloseTo(0.25, 2);
    });

    it('should scale costs with retention period', () => {
      const cost30Days = DataRetentionManager.estimateStorageCost(1000, 1, 30, 0.25);
      const cost60Days = DataRetentionManager.estimateStorageCost(1000, 1, 60, 0.25);
      
      expect(cost60Days).toBeCloseTo(cost30Days * 2, 2);
    });
  });

  describe('Time Partitioning', () => {
    it('should generate correct day partition', () => {
      const date = new Date('2024-01-15T12:00:00Z');
      const partition = DataRetentionManager.generateTimePartition(date, 'day');
      
      expect(partition).toBe('2024-01-15');
    });

    it('should generate correct month partition', () => {
      const date = new Date('2024-01-15T12:00:00Z');
      const partition = DataRetentionManager.generateTimePartition(date, 'month');
      
      expect(partition).toBe('2024-01');
    });

    it('should generate correct year partition', () => {
      const date = new Date('2024-01-15T12:00:00Z');
      const partition = DataRetentionManager.generateTimePartition(date, 'year');
      
      expect(partition).toBe('2024');
    });
  });
});