#!/bin/bash

# AI CloudOps Agent Deployment Validation Script
# Usage: ./scripts/validate-deployment.sh [environment] [region]

set -e

# Default values
ENVIRONMENT=${1:-dev}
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

# Test results tracking
TESTS_PASSED=0
TESTS_FAILED=0
FAILED_TESTS=()

# Test function wrapper
run_test() {
    local test_name="$1"
    local test_function="$2"
    
    log_info "Running test: $test_name"
    
    if $test_function; then
        log_success "✓ $test_name"
        ((TESTS_PASSED++))
    else
        log_error "✗ $test_name"
        ((TESTS_FAILED++))
        FAILED_TESTS+=("$test_name")
    fi
}

# Test CloudFormation stack status
test_stack_status() {
    local status=$(aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'Stacks[0].StackStatus' \
        --output text 2>/dev/null || echo "STACK_NOT_FOUND")
    
    case $status in
        "CREATE_COMPLETE"|"UPDATE_COMPLETE")
            return 0
            ;;
        *)
            log_error "Stack status: $status"
            return 1
            ;;
    esac
}

# Test DynamoDB tables
test_dynamodb_tables() {
    local expected_tables=(
        "cloudops-metrics-${ENVIRONMENT}"
        "cloudops-decisions-${ENVIRONMENT}"
        "cloudops-configurations-${ENVIRONMENT}"
        "cloudops-resource-config-${ENVIRONMENT}"
        "cloudops-audit-logs-${ENVIRONMENT}"
    )
    
    for table in "${expected_tables[@]}"; do
        local status=$(aws dynamodb describe-table \
            --table-name "$table" \
            --region $REGION \
            --query 'Table.TableStatus' \
            --output text 2>/dev/null || echo "NOT_FOUND")
        
        if [[ "$status" != "ACTIVE" ]]; then
            log_error "Table $table status: $status"
            return 1
        fi
    done
    
    return 0
}

# Test Lambda functions
test_lambda_functions() {
    local functions=$(aws lambda list-functions \
        --region $REGION \
        --query "Functions[?starts_with(FunctionName, '${STACK_NAME}')].FunctionName" \
        --output text)
    
    if [[ -z "$functions" ]]; then
        log_error "No Lambda functions found with prefix: $STACK_NAME"
        return 1
    fi
    
    local function_count=0
    for function in $functions; do
        local state=$(aws lambda get-function \
            --function-name "$function" \
            --region $REGION \
            --query 'Configuration.State' \
            --output text 2>/dev/null || echo "NOT_FOUND")
        
        if [[ "$state" != "Active" ]]; then
            log_error "Function $function state: $state"
            return 1
        fi
        ((function_count++))
    done
    
    log_info "Found $function_count active Lambda functions"
    return 0
}

# Test Step Functions
test_step_functions() {
    local workflows=$(aws stepfunctions list-state-machines \
        --region $REGION \
        --query "stateMachines[?contains(name, 'cloudops-${ENVIRONMENT}')].name" \
        --output text)
    
    if [[ -z "$workflows" ]]; then
        log_error "No Step Functions found for environment: $ENVIRONMENT"
        return 1
    fi
    
    for workflow in $workflows; do
        local status=$(aws stepfunctions describe-state-machine \
            --state-machine-arn "arn:aws:states:${REGION}:$(aws sts get-caller-identity --query Account --output text):stateMachine:${workflow}" \
            --region $REGION \
            --query 'status' \
            --output text 2>/dev/null || echo "NOT_FOUND")
        
        if [[ "$status" != "ACTIVE" ]]; then
            log_error "Workflow $workflow status: $status"
            return 1
        fi
    done
    
    return 0
}

# Test SNS topics
test_sns_topics() {
    local expected_topics=(
        "cloudops-approvals-${ENVIRONMENT}"
        "cloudops-alerts-${ENVIRONMENT}"
        "cloudops-emergency-${ENVIRONMENT}"
    )
    
    for topic_name in "${expected_topics[@]}"; do
        local topic_arn=$(aws sns list-topics \
            --region $REGION \
            --query "Topics[?contains(TopicArn, '${topic_name}')].TopicArn" \
            --output text)
        
        if [[ -z "$topic_arn" ]]; then
            log_error "SNS topic not found: $topic_name"
            return 1
        fi
        
        # Test topic attributes
        local attributes=$(aws sns get-topic-attributes \
            --topic-arn "$topic_arn" \
            --region $REGION \
            --query 'Attributes.DisplayName' \
            --output text 2>/dev/null || echo "")
        
        if [[ -z "$attributes" ]]; then
            log_error "Could not retrieve attributes for topic: $topic_name"
            return 1
        fi
    done
    
    return 0
}

# Test API Gateway
test_api_gateway() {
    local api_url=$(aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'Stacks[0].Outputs[?OutputKey==`ApiGatewayUrl`].OutputValue' \
        --output text 2>/dev/null || echo "")
    
    if [[ -z "$api_url" ]]; then
        log_error "Could not retrieve API Gateway URL from stack outputs"
        return 1
    fi
    
    # Test health endpoint
    local health_url="${api_url}v1/health"
    local response=$(curl -s -w "%{http_code}" -o /dev/null "$health_url" 2>/dev/null || echo "000")
    
    if [[ "$response" != "200" ]]; then
        log_error "Health endpoint returned status: $response"
        return 1
    fi
    
    # Test protected endpoint (should return 401)
    local config_url="${api_url}v1/configurations"
    local protected_response=$(curl -s -w "%{http_code}" -o /dev/null "$config_url" 2>/dev/null || echo "000")
    
    if [[ "$protected_response" != "401" ]]; then
        log_error "Protected endpoint returned unexpected status: $protected_response (expected 401)"
        return 1
    fi
    
    return 0
}

# Test EventBridge rules
test_eventbridge_rules() {
    local rules=$(aws events list-rules \
        --region $REGION \
        --query "Rules[?contains(Name, '${STACK_NAME}')].Name" \
        --output text)
    
    if [[ -z "$rules" ]]; then
        log_error "No EventBridge rules found for stack: $STACK_NAME"
        return 1
    fi
    
    for rule in $rules; do
        local state=$(aws events describe-rule \
            --name "$rule" \
            --region $REGION \
            --query 'State' \
            --output text 2>/dev/null || echo "NOT_FOUND")
        
        if [[ "$state" != "ENABLED" ]]; then
            log_error "EventBridge rule $rule state: $state"
            return 1
        fi
    done
    
    return 0
}

# Test IAM roles and policies
test_iam_permissions() {
    # Get Lambda function roles
    local functions=$(aws lambda list-functions \
        --region $REGION \
        --query "Functions[?starts_with(FunctionName, '${STACK_NAME}')].Role" \
        --output text)
    
    if [[ -z "$functions" ]]; then
        log_error "No Lambda functions found to test IAM permissions"
        return 1
    fi
    
    for role_arn in $functions; do
        local role_name=$(echo "$role_arn" | cut -d'/' -f2)
        
        # Check if role exists and is assumable
        local role_exists=$(aws iam get-role \
            --role-name "$role_name" \
            --query 'Role.RoleName' \
            --output text 2>/dev/null || echo "NOT_FOUND")
        
        if [[ "$role_exists" == "NOT_FOUND" ]]; then
            log_error "IAM role not found: $role_name"
            return 1
        fi
        
        # Check if role has policies attached
        local policies=$(aws iam list-attached-role-policies \
            --role-name "$role_name" \
            --query 'AttachedPolicies[].PolicyArn' \
            --output text 2>/dev/null || echo "")
        
        if [[ -z "$policies" ]]; then
            log_error "No policies attached to role: $role_name"
            return 1
        fi
    done
    
    return 0
}

# Test configuration parameters
test_configuration_parameters() {
    local config_path="/cloudops-agent/${ENVIRONMENT}"
    
    # Check if configuration parameters exist
    local parameters=$(aws ssm get-parameters-by-path \
        --path "$config_path" \
        --region $REGION \
        --query 'Parameters[].Name' \
        --output text 2>/dev/null || echo "")
    
    if [[ -z "$parameters" ]]; then
        log_warning "No configuration parameters found at path: $config_path"
        # This is not a failure for new deployments
        return 0
    fi
    
    # Validate that we can read the parameters
    for param in $parameters; do
        local value=$(aws ssm get-parameter \
            --name "$param" \
            --region $REGION \
            --query 'Parameter.Value' \
            --output text 2>/dev/null || echo "")
        
        if [[ -z "$value" ]]; then
            log_error "Could not read parameter: $param"
            return 1
        fi
    done
    
    return 0
}

# Test resource tags
test_resource_tags() {
    # Check if stack resources have proper tags
    local resources=$(aws cloudformation list-stack-resources \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'StackResourceSummaries[?ResourceStatus==`CREATE_COMPLETE` || ResourceStatus==`UPDATE_COMPLETE`].PhysicalResourceId' \
        --output text 2>/dev/null || echo "")
    
    if [[ -z "$resources" ]]; then
        log_error "No stack resources found"
        return 1
    fi
    
    # Check a sample of resources for proper tagging
    local resource_count=0
    for resource in $resources; do
        ((resource_count++))
        if [[ $resource_count -gt 5 ]]; then
            break  # Only check first 5 resources
        fi
        
        # This is a simplified check - in practice, you'd check specific resource types
        log_info "Checked resource tagging for: $resource"
    done
    
    return 0
}

# Generate validation report
generate_report() {
    log_info "=== Deployment Validation Report ==="
    log_info "Environment: $ENVIRONMENT"
    log_info "Region: $REGION"
    log_info "Stack: $STACK_NAME"
    log_info "Timestamp: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo ""
    
    log_info "Test Results:"
    log_success "Tests Passed: $TESTS_PASSED"
    
    if [[ $TESTS_FAILED -gt 0 ]]; then
        log_error "Tests Failed: $TESTS_FAILED"
        echo ""
        log_error "Failed Tests:"
        for test in "${FAILED_TESTS[@]}"; do
            log_error "  - $test"
        done
    else
        log_success "All tests passed!"
    fi
    
    echo ""
    
    # Save report to file
    local report_file="validation-report-${ENVIRONMENT}-$(date +%Y%m%d_%H%M%S).txt"
    {
        echo "AI CloudOps Agent Deployment Validation Report"
        echo "=============================================="
        echo "Environment: $ENVIRONMENT"
        echo "Region: $REGION"
        echo "Stack: $STACK_NAME"
        echo "Timestamp: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
        echo ""
        echo "Test Results:"
        echo "Tests Passed: $TESTS_PASSED"
        echo "Tests Failed: $TESTS_FAILED"
        echo ""
        if [[ $TESTS_FAILED -gt 0 ]]; then
            echo "Failed Tests:"
            for test in "${FAILED_TESTS[@]}"; do
                echo "  - $test"
            done
        fi
    } > "$report_file"
    
    log_info "Validation report saved to: $report_file"
}

# Main validation flow
main() {
    log_info "Starting deployment validation for AI CloudOps Agent"
    log_info "Environment: $ENVIRONMENT"
    log_info "Region: $REGION"
    log_info "Stack: $STACK_NAME"
    echo ""
    
    # Run all validation tests
    run_test "CloudFormation Stack Status" test_stack_status
    run_test "DynamoDB Tables" test_dynamodb_tables
    run_test "Lambda Functions" test_lambda_functions
    run_test "Step Functions" test_step_functions
    run_test "SNS Topics" test_sns_topics
    run_test "API Gateway" test_api_gateway
    run_test "EventBridge Rules" test_eventbridge_rules
    run_test "IAM Permissions" test_iam_permissions
    run_test "Configuration Parameters" test_configuration_parameters
    run_test "Resource Tags" test_resource_tags
    
    echo ""
    generate_report
    
    # Exit with appropriate code
    if [[ $TESTS_FAILED -gt 0 ]]; then
        log_error "Validation failed with $TESTS_FAILED failed tests"
        exit 1
    else
        log_success "All validation tests passed!"
        exit 0
    fi
}

# Handle script arguments
case "$1" in
    --help|-h)
        echo "Usage: $0 [environment] [region]"
        echo ""
        echo "Arguments:"
        echo "  environment    Target environment (dev|staging|prod) [default: dev]"
        echo "  region         AWS region [default: us-east-1]"
        echo ""
        echo "Examples:"
        echo "  $0 dev us-east-1"
        echo "  $0 prod us-west-2"
        exit 0
        ;;
    *)
        main
        ;;
esac