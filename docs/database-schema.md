# AI CloudOps Agent - Database Schema Documentation

## Overview

The AI CloudOps Agent uses Amazon DynamoDB as its primary data store, with five main tables designed to handle different aspects of the system's data requirements. Each table is optimized for specific access patterns and includes appropriate indexes and TTL policies.

## Table Schemas

### 1. Metrics Table (`cloudops-metrics-{environment}`)

**Purpose**: Stores time-series metrics data from AWS resources for analysis and decision-making.

**Primary Key**:
- Partition Key: `resourceId` (String)
- Sort Key: `timestamp` (String, ISO 8601 format)

**Attributes**:
- `resourceId` (String): Unique identifier for the AWS resource
- `timestamp` (String): ISO 8601 timestamp when metrics were collected
- `resourceType` (String): Type of AWS resource (e.g., "EC2Instance", "RDSInstance")
- `region` (String): AWS region where the resource is located
- `accountId` (String): AWS account ID
- `metrics` (Map): Key-value pairs of metric names and values
- `tags` (Map): Resource tags as key-value pairs
- `costData` (Map, Optional): Cost information for the resource
- `ttl` (Number): TTL timestamp for automatic expiration (30 days)

**Global Secondary Indexes**:
1. **ResourceTypeTimestampIndex**
   - Partition Key: `resourceType`
   - Sort Key: `timestamp`
   - Use Case: Query metrics by resource type across time ranges

2. **AccountRegionIndex**
   - Partition Key: `accountId`
   - Sort Key: `region`
   - Use Case: Query metrics by account and region

**Local Secondary Index**:
1. **ResourceTypeIndex**
   - Partition Key: `resourceId` (same as table)
   - Sort Key: `resourceType`
   - Use Case: Query different resource types for the same resource ID

**TTL Policy**: 30 days retention for cost optimization

**Example Item**:
```json
{
  "resourceId": "i-1234567890abcdef0",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "resourceType": "EC2Instance",
  "region": "us-east-1",
  "accountId": "123456789012",
  "metrics": {
    "cpuUtilization": 45.2,
    "memoryUtilization": 67.8,
    "networkIn": 1024000,
    "networkOut": 512000
  },
  "tags": {
    "Environment": "production",
    "Application": "web-server"
  },
  "costData": {
    "dailyCost": 2.45,
    "monthlyProjection": 73.50,
    "currency": "USD",
    "usageType": "BoxUsage:t3.medium"
  },
  "ttl": 1706097000
}
```

### 2. Decisions Table (`cloudops-decisions-{environment}`)

**Purpose**: Stores AI-generated decisions, recommendations, and their execution status.

**Primary Key**:
- Partition Key: `decisionId` (String)

**Attributes**:
- `decisionId` (String): Unique identifier for the decision
- `resourceId` (String): Target resource for the decision
- `recommendationType` (String): Type of recommendation (e.g., "DOWNSIZE", "TERMINATE")
- `confidenceScore` (Number): AI confidence score (0.0 to 1.0)
- `riskLevel` (String): Risk assessment ("LOW", "MEDIUM", "HIGH", "CRITICAL")
- `estimatedSavings` (Number, Optional): Projected cost savings
- `estimatedImpact` (String): Description of expected impact
- `requiresApproval` (String): "true" or "false" (string for GSI compatibility)
- `createdAt` (String): ISO 8601 timestamp when decision was created
- `approvedBy` (String, Optional): User who approved the decision
- `executedAt` (String, Optional): ISO 8601 timestamp when decision was executed
- `outcome` (Map, Optional): Results of the executed action
- `status` (String): Current status ("PENDING", "APPROVED", "EXECUTED", "REJECTED")

**Global Secondary Indexes**:
1. **ResourceDecisionsIndex**
   - Partition Key: `resourceId`
   - Sort Key: `createdAt`
   - Use Case: Query all decisions for a specific resource

2. **StatusCreatedAtIndex**
   - Partition Key: `status`
   - Sort Key: `createdAt`
   - Use Case: Query decisions by status (e.g., pending approvals)

3. **ApprovalRequiredIndex**
   - Partition Key: `requiresApproval`
   - Sort Key: `createdAt`
   - Use Case: Query decisions requiring approval

4. **RecommendationTypeIndex**
   - Partition Key: `recommendationType`
   - Sort Key: `createdAt`
   - Use Case: Query decisions by recommendation type

**TTL Policy**: 180 days retention for learning and audit purposes

**Example Item**:
```json
{
  "decisionId": "dec-20240115-001",
  "resourceId": "i-1234567890abcdef0",
  "recommendationType": "DOWNSIZE",
  "confidenceScore": 0.85,
  "riskLevel": "LOW",
  "estimatedSavings": 25.50,
  "estimatedImpact": "Reduce instance size from t3.medium to t3.small",
  "requiresApproval": "false",
  "createdAt": "2024-01-15T10:30:00.000Z",
  "status": "EXECUTED",
  "executedAt": "2024-01-15T10:35:00.000Z",
  "outcome": {
    "success": true,
    "actualSavings": 24.80,
    "performanceImpact": "No performance degradation observed",
    "issuesEncountered": [],
    "rollbackRequired": false
  }
}
```

### 3. Configurations Table (`cloudops-configurations-{environment}`)

**Purpose**: Stores agent configuration settings for different accounts and environments.

**Primary Key**:
- Partition Key: `accountId` (String)
- Sort Key: `configType` (String)

**Attributes**:
- `accountId` (String): AWS account ID
- `configType` (String): Type of configuration (e.g., "AGENT_CONFIG")
- `environment` (String): Environment name (e.g., "production", "staging")
- `automationLevel` (String): Level of automation ("FULL", "APPROVAL_REQUIRED", "MONITORING_ONLY")
- `costThreshold` (Number): Cost threshold for automatic actions
- `performanceThreshold` (Map): Performance thresholds for different metrics
- `securityPolicies` (List): List of security policy identifiers
- `notificationSettings` (Map): Notification configuration
- `approvalWorkflows` (List): List of approval workflow configurations
- `lastModified` (String): ISO 8601 timestamp of last modification
- `version` (String): Configuration version

**Global Secondary Indexes**:
1. **EnvironmentIndex**
   - Partition Key: `environment`
   - Sort Key: `lastModified`
   - Use Case: Query configurations by environment

2. **AutomationLevelIndex**
   - Partition Key: `automationLevel`
   - Sort Key: `lastModified`
   - Use Case: Query configurations by automation level

**Local Secondary Index**:
1. **ConfigVersionIndex**
   - Partition Key: `accountId` (same as table)
   - Sort Key: `version`
   - Use Case: Query configuration versions for an account

**TTL Policy**: No expiration (configurations are persistent)

**Example Item**:
```json
{
  "accountId": "123456789012",
  "configType": "AGENT_CONFIG",
  "environment": "production",
  "automationLevel": "APPROVAL_REQUIRED",
  "costThreshold": 100.0,
  "performanceThreshold": {
    "cpuUtilization": 80,
    "memoryUtilization": 85,
    "diskUtilization": 90
  },
  "securityPolicies": ["policy-1", "policy-2"],
  "notificationSettings": {
    "snsTopicArn": "arn:aws:sns:us-east-1:123456789012:alerts",
    "emailEndpoints": ["admin@example.com"],
    "alertLevels": ["WARNING", "ERROR", "CRITICAL"]
  },
  "approvalWorkflows": [
    {
      "workflowId": "wf-001",
      "name": "High Impact Changes",
      "triggerConditions": [
        {
          "field": "estimatedSavings",
          "operator": "GREATER_THAN",
          "value": 50
        }
      ],
      "approvers": ["manager@example.com"],
      "timeoutMinutes": 60,
      "escalationPath": ["director@example.com"]
    }
  ],
  "lastModified": "2024-01-15T10:30:00.000Z",
  "version": "1.0"
}
```

### 4. Resource Configuration Table (`cloudops-resource-config-{environment}`)

**Purpose**: Stores AWS Config snapshots and resource configuration history.

**Primary Key**:
- Partition Key: `resourceId` (String)
- Sort Key: `configurationStateId` (String)

**Attributes**:
- `resourceId` (String): Unique identifier for the AWS resource
- `configurationStateId` (String): AWS Config state identifier
- `resourceType` (String): AWS resource type (e.g., "AWS::EC2::Instance")
- `configuration` (Map): Complete resource configuration from AWS Config
- `configurationItemStatus` (String): Status from AWS Config
- `resourceCreationTime` (String, Optional): ISO 8601 timestamp of resource creation
- `tags` (Map): Resource tags
- `accountId` (String): AWS account ID
- `region` (String): AWS region
- `complianceStatus` (String): Compliance status ("COMPLIANT", "NON_COMPLIANT", "NOT_APPLICABLE")
- `lastModified` (String): ISO 8601 timestamp of last modification
- `ttl` (Number): TTL timestamp for automatic expiration (90 days)

**Global Secondary Indexes**:
1. **ResourceTypeCreatedIndex**
   - Partition Key: `resourceType`
   - Sort Key: `resourceCreationTime`
   - Use Case: Query resources by type and creation time

2. **ComplianceStatusIndex**
   - Partition Key: `complianceStatus`
   - Sort Key: `lastModified`
   - Use Case: Query resources by compliance status

3. **AccountRegionConfigIndex**
   - Partition Key: `accountId`
   - Sort Key: `region`
   - Use Case: Query resource configurations by account and region

**TTL Policy**: 90 days retention for configuration history

**Example Item**:
```json
{
  "resourceId": "i-1234567890abcdef0",
  "configurationStateId": "1234567890",
  "resourceType": "AWS::EC2::Instance",
  "configuration": {
    "instanceId": "i-1234567890abcdef0",
    "instanceType": "t3.medium",
    "state": {"name": "running"},
    "placement": {"availabilityZone": "us-east-1a"},
    "securityGroups": [{"groupId": "sg-12345678"}]
  },
  "configurationItemStatus": "ResourceDiscovered",
  "resourceCreationTime": "2024-01-01T00:00:00.000Z",
  "tags": {
    "Environment": "production",
    "Application": "web-server"
  },
  "accountId": "123456789012",
  "region": "us-east-1",
  "complianceStatus": "COMPLIANT",
  "lastModified": "2024-01-15T10:30:00.000Z",
  "ttl": 1714089000
}
```

### 5. Audit Log Table (`cloudops-audit-logs-{environment}`)

**Purpose**: Stores comprehensive audit trail of all system actions and decisions.

**Primary Key**:
- Partition Key: `logId` (String)
- Sort Key: `timestamp` (String)

**Attributes**:
- `logId` (String): Unique identifier for the log entry
- `timestamp` (String): ISO 8601 timestamp when action occurred
- `actionType` (String): Type of action performed
- `resourceId` (String): Target resource identifier
- `userId` (String): User or system component that performed the action
- `details` (Map): Detailed information about the action
- `success` (Boolean): Whether the action was successful
- `errorMessage` (String, Optional): Error message if action failed
- `duration` (Number, Optional): Action duration in milliseconds
- `ttl` (Number): TTL timestamp for automatic expiration (365 days)

**Global Secondary Indexes**:
1. **ActionTypeTimestampIndex**
   - Partition Key: `actionType`
   - Sort Key: `timestamp`
   - Use Case: Query audit logs by action type

2. **ResourceTimestampIndex**
   - Partition Key: `resourceId`
   - Sort Key: `timestamp`
   - Use Case: Query audit logs for a specific resource

3. **UserTimestampIndex**
   - Partition Key: `userId`
   - Sort Key: `timestamp`
   - Use Case: Query audit logs by user

**TTL Policy**: 365 days retention for compliance and audit requirements

**Example Item**:
```json
{
  "logId": "log-20240115-001",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "actionType": "INSTANCE_RESIZE",
  "resourceId": "i-1234567890abcdef0",
  "userId": "system:bedrock-agent",
  "details": {
    "fromInstanceType": "t3.medium",
    "toInstanceType": "t3.small",
    "decisionId": "dec-20240115-001",
    "approvalRequired": false,
    "estimatedSavings": 25.50
  },
  "success": true,
  "duration": 45000,
  "ttl": 1737201000
}
```

## Data Access Patterns

### Common Query Patterns

1. **Get Recent Metrics for Resource**
   ```
   Table: Metrics
   Key: resourceId = "i-1234567890abcdef0"
   Sort: timestamp (descending)
   Limit: 100
   ```

2. **Get Pending Approvals**
   ```
   Table: Decisions
   Index: ApprovalRequiredIndex
   Key: requiresApproval = "true"
   Filter: attribute_not_exists(approvedBy)
   ```

3. **Get Resource Configuration History**
   ```
   Table: ResourceConfig
   Key: resourceId = "i-1234567890abcdef0"
   Sort: configurationStateId (descending)
   ```

4. **Get Audit Trail for Resource**
   ```
   Table: AuditLog
   Index: ResourceTimestampIndex
   Key: resourceId = "i-1234567890abcdef0"
   Sort: timestamp (descending)
   ```

### Batch Operations

The system supports batch operations for high-throughput scenarios:

- **Batch Write**: Up to 25 items per batch
- **Batch Read**: Up to 100 items per batch
- **Parallel Processing**: Multiple batches processed concurrently

### Performance Considerations

1. **Hot Partitions**: Resource IDs are distributed to avoid hot partitions
2. **Query Optimization**: GSIs designed for common access patterns
3. **TTL Management**: Automatic cleanup reduces storage costs
4. **Batch Processing**: Reduces API calls and improves throughput

## Data Retention and Compliance

### TTL Policies

| Table | Retention Period | Reason |
|-------|------------------|---------|
| Metrics | 30 days | Cost optimization, recent data most valuable |
| Resource Config | 90 days | Configuration change tracking |
| Audit Logs | 365 days | Compliance and security requirements |
| Decisions | 180 days | Learning and pattern analysis |
| Configurations | No expiration | Persistent system settings |

### Compliance Features

1. **Audit Trail**: Complete action history with timestamps
2. **Data Encryption**: Encryption at rest and in transit
3. **Access Control**: IAM-based access control
4. **Data Retention**: Configurable retention policies
5. **Point-in-Time Recovery**: Enabled for critical tables

### Backup and Recovery

1. **Point-in-Time Recovery**: Enabled for all tables
2. **Cross-Region Replication**: Available for disaster recovery
3. **Export to S3**: For long-term archival
4. **Automated Backups**: Daily backups with configurable retention

## Monitoring and Alerting

### CloudWatch Metrics

- Read/Write Capacity Utilization
- Throttled Requests
- System Errors
- User Errors
- Consumed Read/Write Capacity

### Alarms

- High error rates
- Capacity utilization > 80%
- Throttling events
- TTL deletion failures

### Cost Optimization

- On-demand billing for variable workloads
- Reserved capacity for predictable workloads
- TTL-based automatic cleanup
- Compression for large items
- Efficient indexing strategy