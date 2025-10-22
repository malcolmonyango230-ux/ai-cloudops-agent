# AI CloudOps Agent Operations Guide

This guide provides comprehensive operational procedures for managing the AI CloudOps Agent in production environments.

## Table of Contents

- [System Overview](#system-overview)
- [Daily Operations](#daily-operations)
- [Monitoring and Alerting](#monitoring-and-alerting)
- [Incident Response](#incident-response)
- [Maintenance Procedures](#maintenance-procedures)
- [Troubleshooting](#troubleshooting)
- [Performance Optimization](#performance-optimization)
- [Security Operations](#security-operations)

## System Overview

### Architecture Components

The CloudOps Agent consists of the following key components:

1. **Data Collectors**: Gather metrics, configuration, and cost data
2. **Bedrock Agent**: AI-powered decision engine
3. **Action Executors**: Implement approved recommendations
4. **API Gateway**: Management interface
5. **Step Functions**: Workflow orchestration
6. **DynamoDB**: Data storage
7. **SNS Topics**: Notification system

### Environment Configuration

| Environment | Automation Level | Cost Threshold | Approval Required |
|-------------|------------------|----------------|-------------------|
| Development | APPROVAL_REQUIRED | $100 | Yes |
| Staging | APPROVAL_REQUIRED | $500 | Yes |
| Production | FULL | $1000 | Critical Only |

## Daily Operations

### Morning Checklist

1. **Review System Health Dashboard**
   ```bash
   # Access CloudWatch dashboard
   aws cloudwatch get-dashboard \
     --dashboard-name CloudOpsAgent-prod-Production \
     --region us-east-1
   ```

2. **Check Overnight Alerts**
   ```bash
   # Review CloudWatch alarms
   aws cloudwatch describe-alarms \
     --state-value ALARM \
     --alarm-name-prefix CloudOps \
     --region us-east-1
   ```

3. **Validate System Components**
   ```bash
   # Run validation script
   ./scripts/validate-deployment.sh prod us-east-1
   ```

4. **Review Cost Metrics**
   ```bash
   # Check daily cost trends
   aws ce get-cost-and-usage \
     --time-period Start=2024-01-01,End=2024-01-02 \
     --granularity DAILY \
     --metrics BlendedCost
   ```

### Evening Checklist

1. **Review Daily Recommendations**
   - Check DynamoDB decisions table for new recommendations
   - Review approval queue for pending actions
   - Validate completed actions and their outcomes

2. **Monitor Performance Metrics**
   - Lambda function execution times
   - DynamoDB read/write capacity utilization
   - API Gateway response times

3. **Security Review**
   - Check CloudTrail for unusual activity
   - Review failed authentication attempts
   - Validate compliance status

## Monitoring and Alerting

### Key Performance Indicators (KPIs)

#### System Health KPIs
- **Lambda Function Success Rate**: > 99.5%
- **API Gateway Availability**: > 99.9%
- **DynamoDB Throttling**: < 0.1%
- **Average Response Time**: < 2 seconds

#### Business KPIs
- **Cost Savings Achieved**: Track monthly savings
- **Recommendations Implemented**: Success rate of recommendations
- **Time to Resolution**: Average time from detection to action
- **Automation Coverage**: Percentage of automated vs manual actions

### CloudWatch Dashboards

#### Production Dashboard Widgets

1. **System Overview**
   - Service health indicators
   - Error rates and latency
   - Resource utilization

2. **Business Metrics**
   - Cost optimization savings
   - Recommendation success rates
   - Automation efficiency

3. **Security Metrics**
   - Authentication failures
   - Unusual access patterns
   - Compliance violations

### Alert Configuration

#### Critical Alerts (P1)
```bash
# Lambda function errors > 5 in 5 minutes
aws cloudwatch put-metric-alarm \
  --alarm-name "CloudOps-Lambda-Critical-Errors" \
  --alarm-description "Critical Lambda errors" \
  --metric-name Errors \
  --namespace AWS/Lambda \
  --statistic Sum \
  --period 300 \
  --threshold 5 \
  --comparison-operator GreaterThanThreshold \
  --evaluation-periods 1
```

#### Warning Alerts (P2)
```bash
# API Gateway 4xx errors > 10 in 10 minutes
aws cloudwatch put-metric-alarm \
  --alarm-name "CloudOps-API-Warning-Errors" \
  --alarm-description "API Gateway client errors" \
  --metric-name 4XXError \
  --namespace AWS/ApiGateway \
  --statistic Sum \
  --period 600 \
  --threshold 10 \
  --comparison-operator GreaterThanThreshold \
  --evaluation-periods 1
```

## Incident Response

### Incident Classification

#### P1 - Critical (Response: Immediate)
- System completely down
- Data breach or security incident
- Financial impact > $10,000/hour

#### P2 - High (Response: 1 hour)
- Major functionality impaired
- Performance degradation > 50%
- Security vulnerability discovered

#### P3 - Medium (Response: 4 hours)
- Minor functionality impaired
- Performance degradation < 50%
- Non-critical configuration issues

#### P4 - Low (Response: Next business day)
- Cosmetic issues
- Documentation updates needed
- Enhancement requests

### Response Procedures

#### P1 Incident Response

1. **Immediate Actions (0-15 minutes)**
   ```bash
   # Check system status
   ./scripts/validate-deployment.sh prod us-east-1
   
   # Review recent deployments
   aws cloudformation describe-stack-events \
     --stack-name CloudOpsAgent-prod \
     --max-items 20
   
   # Check CloudWatch logs
   aws logs filter-log-events \
     --log-group-name /aws/lambda/CloudOpsAgent-prod-BedrockAgent \
     --start-time $(date -d '1 hour ago' +%s)000
   ```

2. **Assessment (15-30 minutes)**
   - Determine root cause
   - Assess impact scope
   - Identify affected customers/systems

3. **Containment (30-60 minutes)**
   ```bash
   # Disable automated actions if needed
   aws ssm put-parameter \
     --name /cloudops-agent/prod/automation-level \
     --value DISABLED \
     --overwrite
   
   # Scale down if necessary
   aws lambda put-provisioned-concurrency-config \
     --function-name CloudOpsAgent-prod-BedrockAgent \
     --provisioned-concurrency-config ProvisionedConcurrencyUnits=0
   ```

4. **Resolution and Recovery**
   - Implement fix or rollback
   - Validate system recovery
   - Re-enable normal operations

### Communication Templates

#### P1 Incident Notification
```
Subject: [P1] CloudOps Agent Production Incident - [Brief Description]

INCIDENT DETAILS:
- Severity: P1 (Critical)
- Start Time: [UTC timestamp]
- Impact: [Description of impact]
- Affected Systems: [List of affected components]

CURRENT STATUS:
- [Current status and actions being taken]

NEXT UPDATE:
- [Time of next update]

INCIDENT COMMANDER:
- [Name and contact information]
```

## Maintenance Procedures

### Scheduled Maintenance Windows

#### Weekly Maintenance (Sundays 2-4 AM UTC)
- Deploy non-critical updates
- Update Lambda function dependencies
- Review and update configurations
- Performance optimization tasks

#### Monthly Maintenance (First Sunday 1-5 AM UTC)
- Major version updates
- Infrastructure changes
- Security patches
- Disaster recovery testing

### Pre-Maintenance Checklist

1. **Preparation**
   ```bash
   # Create backup of current configuration
   aws ssm get-parameters-by-path \
     --path /cloudops-agent/prod \
     --recursive > config-backup-$(date +%Y%m%d).json
   
   # Export DynamoDB tables
   aws dynamodb scan --table-name cloudops-configurations-prod \
     > dynamodb-backup-$(date +%Y%m%d).json
   ```

2. **Validation**
   ```bash
   # Test in staging environment first
   ./scripts/deploy.sh staging us-east-1
   ./scripts/validate-deployment.sh staging us-east-1
   ```

3. **Communication**
   - Notify stakeholders of maintenance window
   - Update status page
   - Prepare rollback procedures

### Post-Maintenance Checklist

1. **Validation**
   ```bash
   # Run full validation suite
   ./scripts/validate-deployment.sh prod us-east-1
   
   # Test critical functionality
   curl -X GET "${API_URL}v1/health"
   ```

2. **Monitoring**
   - Monitor system for 2 hours post-deployment
   - Check error rates and performance metrics
   - Validate all integrations

3. **Documentation**
   - Update deployment logs
   - Document any issues encountered
   - Update runbooks if needed

## Troubleshooting

### Common Issues and Solutions

#### Lambda Function Timeouts

**Symptoms:**
- Lambda timeout errors in CloudWatch logs
- Increased function duration metrics
- Failed Step Function executions

**Diagnosis:**
```bash
# Check function configuration
aws lambda get-function-configuration \
  --function-name CloudOpsAgent-prod-BedrockAgent

# Review execution logs
aws logs filter-log-events \
  --log-group-name /aws/lambda/CloudOpsAgent-prod-BedrockAgent \
  --filter-pattern "Task timed out"
```

**Solutions:**
1. Increase function timeout (max 15 minutes)
2. Optimize code for better performance
3. Implement pagination for large data sets
4. Use Step Functions for long-running processes

#### DynamoDB Throttling

**Symptoms:**
- ProvisionedThroughputExceededException errors
- High consumed capacity metrics
- Slow application response times

**Diagnosis:**
```bash
# Check table metrics
aws cloudwatch get-metric-statistics \
  --namespace AWS/DynamoDB \
  --metric-name ConsumedReadCapacityUnits \
  --dimensions Name=TableName,Value=cloudops-metrics-prod \
  --start-time $(date -d '1 hour ago' -u +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Sum
```

**Solutions:**
1. Switch to on-demand billing mode
2. Increase provisioned capacity
3. Implement exponential backoff
4. Optimize access patterns

#### API Gateway 5xx Errors

**Symptoms:**
- High 5xx error rate in CloudWatch
- Failed API requests
- Integration timeout errors

**Diagnosis:**
```bash
# Check API Gateway logs
aws logs filter-log-events \
  --log-group-name API-Gateway-Execution-Logs_${API_ID}/prod \
  --filter-pattern "ERROR"

# Check Lambda integration
aws apigateway test-invoke-method \
  --rest-api-id ${API_ID} \
  --resource-id ${RESOURCE_ID} \
  --http-method GET
```

**Solutions:**
1. Check Lambda function health
2. Verify IAM permissions
3. Review integration configuration
4. Check request/response mapping

### Diagnostic Commands

#### System Health Check
```bash
#!/bin/bash
# Quick system health check

echo "=== CloudOps Agent Health Check ==="

# Check Lambda functions
echo "Lambda Functions:"
aws lambda list-functions \
  --query "Functions[?starts_with(FunctionName, 'CloudOpsAgent-prod')].{Name:FunctionName,State:State}" \
  --output table

# Check DynamoDB tables
echo "DynamoDB Tables:"
aws dynamodb list-tables \
  --query "TableNames[?starts_with(@, 'cloudops-')]" \
  --output table

# Check API Gateway
echo "API Gateway:"
aws apigateway get-rest-apis \
  --query "items[?name=='CloudOpsApi'].{Name:name,Id:id}" \
  --output table

# Check recent errors
echo "Recent Errors (last hour):"
aws logs filter-log-events \
  --log-group-name /aws/lambda/CloudOpsAgent-prod-BedrockAgent \
  --start-time $(date -d '1 hour ago' +%s)000 \
  --filter-pattern "ERROR" \
  --query 'events[].message' \
  --output text | head -5
```

## Performance Optimization

### Lambda Function Optimization

#### Memory and Timeout Tuning
```bash
# Monitor function performance
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Duration \
  --dimensions Name=FunctionName,Value=CloudOpsAgent-prod-BedrockAgent \
  --start-time $(date -d '24 hours ago' -u +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 3600 \
  --statistics Average,Maximum

# Optimize memory allocation
aws lambda update-function-configuration \
  --function-name CloudOpsAgent-prod-BedrockAgent \
  --memory-size 1024 \
  --timeout 300
```

#### Cold Start Optimization
- Use provisioned concurrency for critical functions
- Minimize deployment package size
- Implement connection pooling
- Cache frequently accessed data

### DynamoDB Optimization

#### Capacity Planning
```bash
# Monitor capacity utilization
aws cloudwatch get-metric-statistics \
  --namespace AWS/DynamoDB \
  --metric-name ConsumedReadCapacityUnits \
  --dimensions Name=TableName,Value=cloudops-metrics-prod \
  --start-time $(date -d '24 hours ago' -u +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 3600 \
  --statistics Average,Maximum
```

#### Access Pattern Optimization
- Use appropriate partition keys
- Implement efficient query patterns
- Utilize Global Secondary Indexes (GSI)
- Consider DynamoDB Accelerator (DAX) for read-heavy workloads

### Cost Optimization

#### Regular Cost Reviews
```bash
# Monthly cost analysis
aws ce get-cost-and-usage \
  --time-period Start=2024-01-01,End=2024-02-01 \
  --granularity MONTHLY \
  --metrics BlendedCost \
  --group-by Type=DIMENSION,Key=SERVICE

# Identify cost optimization opportunities
aws ce get-rightsizing-recommendation \
  --service EC2-Instance
```

## Security Operations

### Daily Security Tasks

1. **Review Security Alerts**
   ```bash
   # Check GuardDuty findings
   aws guardduty list-findings \
     --detector-id ${DETECTOR_ID} \
     --finding-criteria '{"severity":{"gte":7}}'
   
   # Review Config compliance
   aws configservice get-compliance-summary-by-config-rule
   ```

2. **Monitor Access Patterns**
   ```bash
   # Review CloudTrail events
   aws logs filter-log-events \
     --log-group-name CloudTrail/CloudOpsAgent \
     --start-time $(date -d '24 hours ago' +%s)000 \
     --filter-pattern "{ $.errorCode EXISTS }"
   ```

3. **Validate Encryption**
   ```bash
   # Check KMS key usage
   aws kms describe-key --key-id alias/cloudops-agent-prod
   
   # Verify DynamoDB encryption
   aws dynamodb describe-table \
     --table-name cloudops-metrics-prod \
     --query 'Table.SSEDescription'
   ```

### Weekly Security Tasks

1. **Access Review**
   - Review IAM roles and policies
   - Check for unused permissions
   - Validate cross-account access

2. **Vulnerability Assessment**
   - Scan Lambda dependencies
   - Review security patches
   - Update base images

3. **Compliance Check**
   - Run Config rule evaluation
   - Review compliance dashboard
   - Address non-compliant resources

### Security Incident Response

#### Detection
- Automated alerts from GuardDuty
- Config rule violations
- Unusual CloudTrail activity
- Performance anomalies

#### Response
1. **Immediate containment**
2. **Impact assessment**
3. **Evidence collection**
4. **Threat elimination**
5. **System recovery**
6. **Post-incident analysis**

## Contact Information

### Operations Team
- **Primary On-Call**: +1-555-ONCALL
- **Email**: ops@company.com
- **Slack**: #cloudops-alerts

### Security Team
- **Security Hotline**: +1-555-SECURITY
- **Email**: security@company.com
- **Slack**: #security-incidents

### Management
- **Engineering Manager**: engineering-manager@company.com
- **Director of Engineering**: director@company.com
- **CTO**: cto@company.com

## Additional Resources

- **Deployment Guide**: [docs/deployment.md](deployment.md)
- **Security Guide**: [docs/security-compliance.md](security-compliance.md)
- **API Documentation**: Available via API Gateway
- **CloudWatch Dashboards**: AWS Console > CloudWatch > Dashboards
- **Runbooks**: Parameter Store > /cloudops-agent/prod/runbooks/