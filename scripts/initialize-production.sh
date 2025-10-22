#!/bin/bash

# AI CloudOps Agent Production Initialization Script
# Usage: ./scripts/initialize-production.sh [environment] [region]

set -e

# Default values
ENVIRONMENT=${1:-prod}
REGION=${2:-us-east-1}
STACK_NAME="CloudOpsAgent-${ENVIRONMENT}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Validate environment
validate_environment() {
    if [[ "$ENVIRONMENT" != "prod" && "$ENVIRONMENT" != "staging" ]]; then
        log_error "This script is only for production and staging environments"
        exit 1
    fi
    
    log_info "Initializing $ENVIRONMENT environment in region $REGION"
}

# Check prerequisites
check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check if stack exists
    if ! aws cloudformation describe-stacks --stack-name $STACK_NAME --region $REGION &> /dev/null; then
        log_error "Stack $STACK_NAME not found. Please deploy the infrastructure first."
        exit 1
    fi
    
    # Check if environment configuration exists
    if [[ ! -f "config/environments/${ENVIRONMENT}.json" ]]; then
        log_error "Environment configuration not found: config/environments/${ENVIRONMENT}.json"
        exit 1
    fi
    
    log_success "Prerequisites check passed"
}

# Load configuration from environment file
load_configuration() {
    log_info "Loading configuration from config/environments/${ENVIRONMENT}.json..."
    
    # Read configuration values
    AUTOMATION_LEVEL=$(jq -r '.automationLevel' "config/environments/${ENVIRONMENT}.json")
    COST_THRESHOLD=$(jq -r '.costThreshold' "config/environments/${ENVIRONMENT}.json")
    NOTIFICATION_EMAILS=$(jq -r '.notificationSettings.emailEndpoints[]' "config/environments/${ENVIRONMENT}.json" | tr '\n' ',' | sed 's/,$//')
    BEDROCK_MODEL_ID=$(jq -r '.bedrockConfig.modelId' "config/environments/${ENVIRONMENT}.json")
    
    log_info "Configuration loaded:"
    log_info "  Automation Level: $AUTOMATION_LEVEL"
    log_info "  Cost Threshold: $COST_THRESHOLD"
    log_info "  Notification Emails: $NOTIFICATION_EMAILS"
    log_info "  Bedrock Model: $BEDROCK_MODEL_ID"
}

# Initialize configuration parameters
initialize_configuration_parameters() {
    log_info "Initializing configuration parameters in Parameter Store..."
    
    local config_path="/cloudops-agent/${ENVIRONMENT}"
    
    # Core configuration parameters
    aws ssm put-parameter \
        --name "${config_path}/automation-level" \
        --value "$AUTOMATION_LEVEL" \
        --type "String" \
        --description "Automation level for CloudOps Agent" \
        --overwrite \
        --region $REGION
    
    aws ssm put-parameter \
        --name "${config_path}/cost-threshold" \
        --value "$COST_THRESHOLD" \
        --type "String" \
        --description "Cost threshold for automated actions" \
        --overwrite \
        --region $REGION
    
    aws ssm put-parameter \
        --name "${config_path}/bedrock-model-id" \
        --value "$BEDROCK_MODEL_ID" \
        --type "String" \
        --description "Bedrock model ID for AI decisions" \
        --overwrite \
        --region $REGION
    
    # Performance thresholds
    local cpu_threshold=$(jq -r '.performanceThreshold.cpuUtilization' "config/environments/${ENVIRONMENT}.json")
    local memory_threshold=$(jq -r '.performanceThreshold.memoryUtilization' "config/environments/${ENVIRONMENT}.json")
    local disk_threshold=$(jq -r '.performanceThreshold.diskUtilization' "config/environments/${ENVIRONMENT}.json")
    
    aws ssm put-parameter \
        --name "${config_path}/performance/cpu-threshold" \
        --value "$cpu_threshold" \
        --type "String" \
        --description "CPU utilization threshold" \
        --overwrite \
        --region $REGION
    
    aws ssm put-parameter \
        --name "${config_path}/performance/memory-threshold" \
        --value "$memory_threshold" \
        --type "String" \
        --description "Memory utilization threshold" \
        --overwrite \
        --region $REGION
    
    aws ssm put-parameter \
        --name "${config_path}/performance/disk-threshold" \
        --value "$disk_threshold" \
        --type "String" \
        --description "Disk utilization threshold" \
        --overwrite \
        --region $REGION
    
    # Security policies
    local security_policies=$(jq -r '.securityPolicies[]' "config/environments/${ENVIRONMENT}.json" | tr '\n' ',' | sed 's/,$//')
    
    aws ssm put-parameter \
        --name "${config_path}/security-policies" \
        --value "$security_policies" \
        --type "StringList" \
        --description "Security policies to enforce" \
        --overwrite \
        --region $REGION
    
    # Notification settings
    aws ssm put-parameter \
        --name "${config_path}/notification/email-endpoints" \
        --value "$NOTIFICATION_EMAILS" \
        --type "StringList" \
        --description "Email endpoints for notifications" \
        --overwrite \
        --region $REGION
    
    local alert_levels=$(jq -r '.notificationSettings.alertLevels[]' "config/environments/${ENVIRONMENT}.json" | tr '\n' ',' | sed 's/,$//')
    
    aws ssm put-parameter \
        --name "${config_path}/notification/alert-levels" \
        --value "$alert_levels" \
        --type "StringList" \
        --description "Alert levels for notifications" \
        --overwrite \
        --region $REGION
    
    # Data retention settings (if available)
    if jq -e '.dataRetention' "config/environments/${ENVIRONMENT}.json" > /dev/null; then
        local metrics_retention=$(jq -r '.dataRetention.metricsRetentionDays' "config/environments/${ENVIRONMENT}.json")
        local audit_retention=$(jq -r '.dataRetention.auditLogRetentionDays' "config/environments/${ENVIRONMENT}.json")
        
        aws ssm put-parameter \
            --name "${config_path}/retention/metrics-days" \
            --value "$metrics_retention" \
            --type "String" \
            --description "Metrics data retention in days" \
            --overwrite \
            --region $REGION
        
        aws ssm put-parameter \
            --name "${config_path}/retention/audit-days" \
            --value "$audit_retention" \
            --type "String" \
            --description "Audit log retention in days" \
            --overwrite \
            --region $REGION
    fi
    
    log_success "Configuration parameters initialized"
}

# Setup SNS topic subscriptions
setup_sns_subscriptions() {
    log_info "Setting up SNS topic subscriptions..."
    
    # Get SNS topic ARNs from stack outputs
    local approval_topic_arn=$(aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'Stacks[0].Outputs[?OutputKey==`ApprovalTopicArn`].OutputValue' \
        --output text)
    
    if [[ -n "$approval_topic_arn" ]]; then
        # Subscribe email endpoints to approval topic
        IFS=',' read -ra EMAILS <<< "$NOTIFICATION_EMAILS"
        for email in "${EMAILS[@]}"; do
            log_info "Subscribing $email to approval topic..."
            aws sns subscribe \
                --topic-arn "$approval_topic_arn" \
                --protocol email \
                --notification-endpoint "$email" \
                --region $REGION
        done
        
        log_success "SNS subscriptions configured"
    else
        log_warning "Could not find approval topic ARN in stack outputs"
    fi
}

# Initialize approval workflows
initialize_approval_workflows() {
    log_info "Initializing approval workflows..."
    
    # Read approval workflows from configuration
    local workflows=$(jq -c '.approvalWorkflows[]' "config/environments/${ENVIRONMENT}.json")
    
    while IFS= read -r workflow; do
        local workflow_id=$(echo "$workflow" | jq -r '.workflowId')
        local workflow_name=$(echo "$workflow" | jq -r '.name')
        local approvers=$(echo "$workflow" | jq -r '.approvers[]' | tr '\n' ',' | sed 's/,$//')
        local timeout_minutes=$(echo "$workflow" | jq -r '.timeoutMinutes')
        
        log_info "Configuring workflow: $workflow_name"
        
        # Store workflow configuration in DynamoDB
        local table_name="cloudops-configurations-${ENVIRONMENT}"
        
        aws dynamodb put-item \
            --table-name "$table_name" \
            --item "{
                \"accountId\": {\"S\": \"$(aws sts get-caller-identity --query Account --output text)\"},
                \"configType\": {\"S\": \"approval-workflow\"},
                \"workflowId\": {\"S\": \"$workflow_id\"},
                \"workflowName\": {\"S\": \"$workflow_name\"},
                \"approvers\": {\"S\": \"$approvers\"},
                \"timeoutMinutes\": {\"N\": \"$timeout_minutes\"},
                \"environment\": {\"S\": \"$ENVIRONMENT\"},
                \"lastModified\": {\"S\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"},
                \"version\": {\"S\": \"1.0\"}
            }" \
            --region $REGION
        
    done <<< "$workflows"
    
    log_success "Approval workflows initialized"
}

# Setup monitoring and alerting
setup_monitoring() {
    log_info "Setting up monitoring and alerting..."
    
    # Create CloudWatch dashboard
    local dashboard_name="CloudOpsAgent-${ENVIRONMENT}-Production"
    
    # Dashboard configuration
    local dashboard_body=$(cat << EOF
{
    "widgets": [
        {
            "type": "text",
            "x": 0,
            "y": 0,
            "width": 24,
            "height": 2,
            "properties": {
                "markdown": "# CloudOps Agent Production Dashboard - ${ENVIRONMENT^^}\n\nReal-time monitoring of CloudOps Agent infrastructure and operations."
            }
        },
        {
            "type": "metric",
            "x": 0,
            "y": 2,
            "width": 12,
            "height": 6,
            "properties": {
                "metrics": [
                    [ "AWS/Lambda", "Invocations", "FunctionName", "CloudOpsAgent-${ENVIRONMENT}-BedrockAgent" ],
                    [ ".", "Errors", ".", "." ],
                    [ ".", "Duration", ".", "." ]
                ],
                "period": 300,
                "stat": "Sum",
                "region": "${REGION}",
                "title": "Lambda Function Metrics"
            }
        },
        {
            "type": "metric",
            "x": 12,
            "y": 2,
            "width": 12,
            "height": 6,
            "properties": {
                "metrics": [
                    [ "AWS/DynamoDB", "ConsumedReadCapacityUnits", "TableName", "cloudops-metrics-${ENVIRONMENT}" ],
                    [ ".", "ConsumedWriteCapacityUnits", ".", "." ],
                    [ ".", "ThrottledRequests", ".", "." ]
                ],
                "period": 300,
                "stat": "Sum",
                "region": "${REGION}",
                "title": "DynamoDB Metrics"
            }
        },
        {
            "type": "metric",
            "x": 0,
            "y": 8,
            "width": 24,
            "height": 6,
            "properties": {
                "metrics": [
                    [ "AWS/ApiGateway", "Count", "ApiName", "CloudOpsApi" ],
                    [ ".", "4XXError", ".", "." ],
                    [ ".", "5XXError", ".", "." ],
                    [ ".", "Latency", ".", "." ]
                ],
                "period": 300,
                "stat": "Sum",
                "region": "${REGION}",
                "title": "API Gateway Metrics"
            }
        }
    ]
}
EOF
)

    aws cloudwatch put-dashboard \
        --dashboard-name "$dashboard_name" \
        --dashboard-body "$dashboard_body" \
        --region $REGION
    
    log_success "Monitoring dashboard created: $dashboard_name"
}

# Create operational runbooks
create_operational_runbooks() {
    log_info "Creating operational runbooks..."
    
    # Store runbooks in Parameter Store for easy access
    local runbook_path="/cloudops-agent/${ENVIRONMENT}/runbooks"
    
    # Incident Response Runbook
    aws ssm put-parameter \
        --name "${runbook_path}/incident-response" \
        --value "$(cat << 'EOF'
# CloudOps Agent Incident Response Runbook

## Severity Levels
- P1: Critical system failure, data breach
- P2: Major functionality impaired
- P3: Minor functionality impaired
- P4: Cosmetic issues

## Response Steps
1. Assess severity and impact
2. Notify stakeholders via SNS
3. Isolate affected components
4. Implement temporary fixes
5. Monitor system recovery
6. Conduct post-incident review

## Emergency Contacts
- On-call Engineer: +1-555-ONCALL
- Security Team: security@company.com
- Management: management@company.com

## Escalation Path
P1/P2: Immediate notification to all contacts
P3: Notify during business hours
P4: Include in weekly reports
EOF
)" \
        --type "String" \
        --description "Incident response procedures" \
        --overwrite \
        --region $REGION
    
    # Troubleshooting Guide
    aws ssm put-parameter \
        --name "${runbook_path}/troubleshooting" \
        --value "$(cat << 'EOF'
# CloudOps Agent Troubleshooting Guide

## Common Issues

### Lambda Function Timeouts
1. Check CloudWatch logs for error details
2. Verify DynamoDB capacity and throttling
3. Check network connectivity and security groups
4. Review function memory and timeout settings

### API Gateway 5xx Errors
1. Check Lambda function health
2. Verify IAM permissions
3. Check API Gateway logs
4. Validate request/response mapping

### DynamoDB Throttling
1. Check consumed capacity vs provisioned
2. Review access patterns and hot partitions
3. Consider increasing capacity or using on-demand
4. Implement exponential backoff in application

### Bedrock Model Errors
1. Verify model availability in region
2. Check IAM permissions for Bedrock
3. Validate request format and parameters
4. Monitor rate limits and quotas

## Diagnostic Commands
- View Lambda logs: aws logs filter-log-events --log-group-name /aws/lambda/CloudOpsAgent-${ENVIRONMENT}-*
- Check DynamoDB metrics: aws cloudwatch get-metric-statistics --namespace AWS/DynamoDB
- API Gateway logs: aws logs describe-log-groups --log-group-name-prefix API-Gateway-Execution-Logs
EOF
)" \
        --type "String" \
        --description "Troubleshooting procedures" \
        --overwrite \
        --region $REGION
    
    # Maintenance Procedures
    aws ssm put-parameter \
        --name "${runbook_path}/maintenance" \
        --value "$(cat << 'EOF'
# CloudOps Agent Maintenance Procedures

## Daily Tasks
- Review CloudWatch dashboards
- Check system health indicators
- Monitor cost and usage metrics
- Review security alerts

## Weekly Tasks
- Analyze performance trends
- Review and update configurations
- Check compliance status
- Update documentation

## Monthly Tasks
- Review and rotate access keys
- Update Lambda function dependencies
- Analyze cost optimization opportunities
- Conduct security reviews

## Quarterly Tasks
- Review and update IAM policies
- Conduct disaster recovery tests
- Update monitoring thresholds
- Review and update runbooks

## Deployment Procedures
1. Test in staging environment
2. Schedule maintenance window
3. Deploy using blue-green strategy
4. Validate deployment success
5. Monitor for issues post-deployment
6. Rollback if necessary

## Backup and Recovery
- DynamoDB: Point-in-time recovery enabled
- Configuration: Stored in Parameter Store
- Code: Version controlled in Git
- Infrastructure: CDK templates
EOF
)" \
        --type "String" \
        --description "Maintenance procedures" \
        --overwrite \
        --region $REGION
    
    log_success "Operational runbooks created"
}

# Initialize target AWS accounts
initialize_target_accounts() {
    log_info "Initializing target AWS accounts configuration..."
    
    # Get current account ID
    local current_account=$(aws sts get-caller-identity --query Account --output text)
    
    # Initialize with current account as default target
    local table_name="cloudops-configurations-${ENVIRONMENT}"
    
    aws dynamodb put-item \
        --table-name "$table_name" \
        --item "{
            \"accountId\": {\"S\": \"$current_account\"},
            \"configType\": {\"S\": \"target-account\"},
            \"accountName\": {\"S\": \"Primary Account\"},
            \"environment\": {\"S\": \"$ENVIRONMENT\"},
            \"region\": {\"S\": \"$REGION\"},
            \"automationLevel\": {\"S\": \"$AUTOMATION_LEVEL\"},
            \"costThreshold\": {\"N\": \"$COST_THRESHOLD\"},
            \"status\": {\"S\": \"active\"},
            \"lastModified\": {\"S\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"},
            \"version\": {\"S\": \"1.0\"}
        }" \
        --region $REGION
    
    log_success "Target accounts initialized"
}

# Validate initialization
validate_initialization() {
    log_info "Validating initialization..."
    
    # Check Parameter Store parameters
    local config_path="/cloudops-agent/${ENVIRONMENT}"
    local params=$(aws ssm get-parameters-by-path \
        --path "$config_path" \
        --region $REGION \
        --query 'Parameters[].Name' \
        --output text)
    
    if [[ -n "$params" ]]; then
        log_success "Configuration parameters found: $(echo $params | wc -w) parameters"
    else
        log_error "No configuration parameters found"
        return 1
    fi
    
    # Check DynamoDB configuration
    local table_name="cloudops-configurations-${ENVIRONMENT}"
    local config_count=$(aws dynamodb scan \
        --table-name "$table_name" \
        --region $REGION \
        --select COUNT \
        --query 'Count' \
        --output text)
    
    if [[ "$config_count" -gt 0 ]]; then
        log_success "Configuration records found: $config_count records"
    else
        log_warning "No configuration records found in DynamoDB"
    fi
    
    # Check CloudWatch dashboard
    local dashboard_name="CloudOpsAgent-${ENVIRONMENT}-Production"
    if aws cloudwatch get-dashboard --dashboard-name "$dashboard_name" --region $REGION &> /dev/null; then
        log_success "Monitoring dashboard created successfully"
    else
        log_warning "Monitoring dashboard not found"
    fi
    
    log_success "Initialization validation completed"
}

# Generate initialization report
generate_initialization_report() {
    log_info "Generating initialization report..."
    
    local report_file="initialization-report-${ENVIRONMENT}-$(date +%Y%m%d_%H%M%S).md"
    
    cat > "$report_file" << EOF
# CloudOps Agent Initialization Report

**Environment:** ${ENVIRONMENT}  
**Region:** ${REGION}  
**Timestamp:** $(date -u +%Y-%m-%dT%H:%M:%SZ)  
**Stack Name:** ${STACK_NAME}

## Configuration Summary

- **Automation Level:** ${AUTOMATION_LEVEL}
- **Cost Threshold:** \$${COST_THRESHOLD}
- **Bedrock Model:** ${BEDROCK_MODEL_ID}
- **Notification Emails:** ${NOTIFICATION_EMAILS}

## Initialized Components

### Parameter Store Configuration
- Core configuration parameters
- Performance thresholds
- Security policies
- Notification settings
- Data retention policies

### SNS Topic Subscriptions
- Approval notifications
- Alert notifications
- Emergency notifications

### Approval Workflows
$(jq -r '.approvalWorkflows[] | "- " + .name + " (ID: " + .workflowId + ")"' "config/environments/${ENVIRONMENT}.json")

### Monitoring and Alerting
- CloudWatch dashboard: CloudOpsAgent-${ENVIRONMENT}-Production
- Custom metrics and alarms
- Real-time monitoring setup

### Operational Runbooks
- Incident response procedures
- Troubleshooting guides
- Maintenance procedures

### Target Accounts
- Primary account configured: $(aws sts get-caller-identity --query Account --output text)

## Next Steps

1. **Configure Additional Target Accounts**
   - Add cross-account roles for multi-account management
   - Configure account-specific automation levels

2. **Set Up Monitoring**
   - Review CloudWatch dashboard
   - Configure additional custom metrics
   - Set up alerting thresholds

3. **Test System Operations**
   - Run validation tests
   - Test approval workflows
   - Verify notification delivery

4. **Security Review**
   - Validate IAM permissions
   - Review security configurations
   - Test incident response procedures

## Validation Results

$(./scripts/validate-deployment.sh $ENVIRONMENT $REGION 2>&1 | tail -10)

## Support Information

- **Documentation:** docs/deployment.md
- **Security Guide:** docs/security-compliance.md
- **API Reference:** API Gateway URL from stack outputs
- **Monitoring Dashboard:** https://console.aws.amazon.com/cloudwatch/home?region=${REGION}#dashboards:name=CloudOpsAgent-${ENVIRONMENT}-Production

## Emergency Contacts

- **Operations Team:** ops@company.com
- **Security Team:** security@company.com
- **On-Call Engineer:** +1-555-ONCALL

---
*Report generated by CloudOps Agent initialization script*
EOF

    log_success "Initialization report saved to: $report_file"
}

# Main initialization flow
main() {
    log_info "Starting CloudOps Agent production initialization"
    log_info "Environment: $ENVIRONMENT"
    log_info "Region: $REGION"
    log_info "Stack: $STACK_NAME"
    echo ""
    
    validate_environment
    check_prerequisites
    load_configuration
    initialize_configuration_parameters
    setup_sns_subscriptions
    initialize_approval_workflows
    setup_monitoring
    create_operational_runbooks
    initialize_target_accounts
    validate_initialization
    generate_initialization_report
    
    log_success "CloudOps Agent initialization completed successfully!"
    echo ""
    log_info "Next steps:"
    log_info "1. Review the initialization report"
    log_info "2. Configure additional target accounts if needed"
    log_info "3. Test the system with sample workloads"
    log_info "4. Set up monitoring alerts and thresholds"
    log_info "5. Train operations team on runbooks and procedures"
}

# Handle script arguments
case "$1" in
    --help|-h)
        echo "Usage: $0 [environment] [region]"
        echo ""
        echo "Arguments:"
        echo "  environment    Target environment (staging|prod) [default: prod]"
        echo "  region         AWS region [default: us-east-1]"
        echo ""
        echo "Examples:"
        echo "  $0 prod us-east-1"
        echo "  $0 staging us-west-2"
        exit 0
        ;;
    *)
        main
        ;;
esac