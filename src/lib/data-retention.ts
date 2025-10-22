/**
 * Data Retention and TTL Management Utilities
 * Handles TTL calculations and data lifecycle policies for DynamoDB tables
 */

export interface RetentionPolicy {
  tableName: string;
  retentionDays: number;
  archiveBeforeDelete?: boolean;
  archiveLocation?: string;
}

export class DataRetentionManager {
  
  // Default retention policies for different data types
  static readonly DEFAULT_POLICIES: Record<string, RetentionPolicy> = {
    METRICS: {
      tableName: 'metrics',
      retentionDays: 30,
      archiveBeforeDelete: true,
      archiveLocation: 's3://cloudops-archive/metrics/',
    },
    RESOURCE_CONFIG: {
      tableName: 'resource-config',
      retentionDays: 90,
      archiveBeforeDelete: true,
      archiveLocation: 's3://cloudops-archive/configs/',
    },
    AUDIT_LOGS: {
      tableName: 'audit-logs',
      retentionDays: 365,
      archiveBeforeDelete: true,
      archiveLocation: 's3://cloudops-archive/audit/',
    },
    DECISIONS: {
      tableName: 'decisions',
      retentionDays: 180, // Keep decisions longer for learning
      archiveBeforeDelete: false,
    },
    CONFIGURATIONS: {
      tableName: 'configurations',
      retentionDays: -1, // Never expire
      archiveBeforeDelete: false,
    },
  };

  /**
   * Calculate TTL timestamp for a given retention policy
   * @param retentionDays Number of days to retain data (-1 for no expiration)
   * @param baseDate Base date to calculate from (defaults to now)
   * @returns TTL timestamp in seconds since epoch, or undefined for no expiration
   */
  static calculateTTL(retentionDays: number, baseDate: Date = new Date()): number | undefined {
    if (retentionDays <= 0) {
      return undefined; // No expiration
    }
    
    const expirationDate = new Date(baseDate);
    expirationDate.setDate(expirationDate.getDate() + retentionDays);
    
    return Math.floor(expirationDate.getTime() / 1000);
  }

  /**
   * Get TTL for metrics data (30 days retention)
   */
  static getMetricsTTL(baseDate: Date = new Date()): number {
    return this.calculateTTL(this.DEFAULT_POLICIES.METRICS.retentionDays, baseDate)!;
  }

  /**
   * Get TTL for resource configuration data (90 days retention)
   */
  static getResourceConfigTTL(baseDate: Date = new Date()): number {
    return this.calculateTTL(this.DEFAULT_POLICIES.RESOURCE_CONFIG.retentionDays, baseDate)!;
  }

  /**
   * Get TTL for audit logs (1 year retention)
   */
  static getAuditLogTTL(baseDate: Date = new Date()): number {
    return this.calculateTTL(this.DEFAULT_POLICIES.AUDIT_LOGS.retentionDays, baseDate)!;
  }

  /**
   * Get TTL for decision records (6 months retention)
   */
  static getDecisionTTL(baseDate: Date = new Date()): number | undefined {
    return this.calculateTTL(this.DEFAULT_POLICIES.DECISIONS.retentionDays, baseDate);
  }

  /**
   * Check if a TTL timestamp indicates the item should be expired
   * @param ttl TTL timestamp in seconds since epoch
   * @param currentTime Current time (defaults to now)
   * @returns true if the item should be expired
   */
  static isExpired(ttl: number, currentTime: Date = new Date()): boolean {
    const currentTimestamp = Math.floor(currentTime.getTime() / 1000);
    return ttl <= currentTimestamp;
  }

  /**
   * Calculate remaining time until expiration
   * @param ttl TTL timestamp in seconds since epoch
   * @param currentTime Current time (defaults to now)
   * @returns remaining time in milliseconds, or 0 if expired
   */
  static getRemainingTime(ttl: number, currentTime: Date = new Date()): number {
    const currentTimestamp = Math.floor(currentTime.getTime() / 1000);
    const remainingSeconds = ttl - currentTimestamp;
    return Math.max(0, remainingSeconds * 1000);
  }

  /**
   * Get retention policy for a specific data type
   * @param dataType Type of data (METRICS, RESOURCE_CONFIG, etc.)
   * @returns Retention policy configuration
   */
  static getRetentionPolicy(dataType: string): RetentionPolicy {
    const policy = this.DEFAULT_POLICIES[dataType.toUpperCase()];
    if (!policy) {
      throw new Error(`No retention policy defined for data type: ${dataType}`);
    }
    return policy;
  }

  /**
   * Create a TTL-enabled item with appropriate expiration
   * @param item Base item data
   * @param dataType Type of data to determine retention policy
   * @param customRetentionDays Override default retention period
   * @returns Item with TTL field added
   */
  static addTTLToItem<T extends Record<string, any>>(
    item: T, 
    dataType: string, 
    customRetentionDays?: number
  ): T & { ttl?: number } {
    const policy = this.getRetentionPolicy(dataType);
    const retentionDays = customRetentionDays ?? policy.retentionDays;
    
    const ttl = this.calculateTTL(retentionDays);
    
    return ttl ? { ...item, ttl } : item;
  }

  /**
   * Validate TTL value
   * @param ttl TTL timestamp to validate
   * @returns true if TTL is valid
   */
  static isValidTTL(ttl: number): boolean {
    // TTL should be a positive integer representing seconds since epoch
    return Number.isInteger(ttl) && ttl > 0;
  }

  /**
   * Convert TTL timestamp to human-readable date
   * @param ttl TTL timestamp in seconds since epoch
   * @returns Date object representing expiration time
   */
  static ttlToDate(ttl: number): Date {
    return new Date(ttl * 1000);
  }

  /**
   * Get items that are close to expiration (within warning threshold)
   * @param ttl TTL timestamp
   * @param warningDays Number of days before expiration to warn
   * @returns true if item is within warning threshold
   */
  static isNearExpiration(ttl: number, warningDays: number = 7): boolean {
    const warningTimestamp = Math.floor(Date.now() / 1000) + (warningDays * 24 * 60 * 60);
    return ttl <= warningTimestamp;
  }

  /**
   * Create archive metadata for items being archived
   * @param item Original item data
   * @param archiveReason Reason for archiving
   * @returns Archive metadata
   */
  static createArchiveMetadata(item: any, archiveReason: string = 'TTL_EXPIRATION') {
    return {
      originalItem: item,
      archivedAt: new Date().toISOString(),
      archiveReason,
      originalTTL: item.ttl,
      archiveVersion: '1.0',
    };
  }

  /**
   * Generate partition key for time-based data organization
   * @param date Date to generate partition for
   * @param granularity Partition granularity (day, month, year)
   * @returns Partition key string
   */
  static generateTimePartition(date: Date, granularity: 'day' | 'month' | 'year' = 'day'): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    switch (granularity) {
      case 'year':
        return `${year}`;
      case 'month':
        return `${year}-${month}`;
      case 'day':
      default:
        return `${year}-${month}-${day}`;
    }
  }

  /**
   * Calculate storage cost impact of retention policies
   * @param itemCount Number of items
   * @param avgItemSizeKB Average item size in KB
   * @param retentionDays Retention period in days
   * @param costPerGBMonth Cost per GB per month
   * @returns Estimated monthly storage cost
   */
  static estimateStorageCost(
    itemCount: number,
    avgItemSizeKB: number,
    retentionDays: number,
    costPerGBMonth: number = 0.25 // Default DynamoDB cost
  ): number {
    const totalSizeGB = (itemCount * avgItemSizeKB) / (1024 * 1024);
    const retentionFactor = retentionDays / 30; // Convert to months
    return totalSizeGB * retentionFactor * costPerGBMonth;
  }

  /**
   * Get recommended retention policy based on data characteristics
   * @param dataType Type of data
   * @param accessPattern How frequently data is accessed
   * @param complianceRequirements Any compliance requirements
   * @returns Recommended retention policy
   */
  static getRecommendedRetention(
    dataType: string,
    accessPattern: 'frequent' | 'occasional' | 'rare',
    complianceRequirements?: string[]
  ): RetentionPolicy {
    const basePolicy = this.getRetentionPolicy(dataType);
    
    // Adjust based on access pattern
    let adjustedRetentionDays = basePolicy.retentionDays;
    
    if (accessPattern === 'frequent') {
      adjustedRetentionDays = Math.max(adjustedRetentionDays, 60); // Minimum 60 days for frequent access
    } else if (accessPattern === 'rare') {
      adjustedRetentionDays = Math.min(adjustedRetentionDays, 30); // Maximum 30 days for rare access
    }
    
    // Adjust for compliance requirements
    if (complianceRequirements?.includes('SOX')) {
      adjustedRetentionDays = Math.max(adjustedRetentionDays, 2555); // 7 years for SOX
    } else if (complianceRequirements?.includes('GDPR')) {
      adjustedRetentionDays = Math.min(adjustedRetentionDays, 1095); // 3 years max for GDPR
    }
    
    return {
      ...basePolicy,
      retentionDays: adjustedRetentionDays,
    };
  }
}