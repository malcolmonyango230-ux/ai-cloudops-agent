#!/bin/bash

# AI CloudOps Agent Rollback Script
# Usage: ./scripts/rollback.sh [environment] [region] [stack-name]

set -e

# Default values
ENVIRONMENT=${1:-dev}
REGION=${2:-us-east-1}
STACK_NAME=${3:-CloudOpsAgent-${ENVIRONMENT}}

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
    local env=$1
    if [[ ! "$env" =~ ^(dev|staging|prod)$ ]]; then
        log_error "Invalid environment: $env. Must be one of: dev, staging, prod"
        exit 1
    fi
    log_info "Environment validation passed: $env"
}

# Check if stack exists
check_stack_exists() {
    log_info "Checking if stack $STACK_NAME exists in region $REGION..."
    
    if aws cloudformation describe-stacks --stack-name $STACK_NAME --region $REGION &> /dev/null; then
        log_info "Stack $STACK_NAME found"
        return 0
    else
        log_error "Stack $STACK_NAME not found in region $REGION"
        exit 1
    fi
}

# Get stack events for troubleshooting
get_stack_events() {
    log_info "Retrieving recent stack events..."
    aws cloudformation describe-stack-events \
        --stack-name $STACK_NAME \
        --region $REGION \
        --max-items 20 \
        --query 'StackEvents[?ResourceStatus!=`CREATE_COMPLETE` && ResourceStatus!=`UPDATE_COMPLETE`].[Timestamp,ResourceType,LogicalResourceId,ResourceStatus,ResourceStatusReason]' \
        --output table
}

# Backup current configuration
backup_configuration() {
    log_info "Backing up current configuration..."
    
    local backup_dir="backups/$(date +%Y%m%d_%H%M%S)_${ENVIRONMENT}"
    mkdir -p "$backup_dir"
    
    # Export stack template
    aws cloudformation get-template \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'TemplateBody' \
        > "$backup_dir/stack-template.json"
    
    # Export stack parameters
    aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'Stacks[0].Parameters' \
        > "$backup_dir/stack-parameters.json"
    
    # Export stack outputs
    aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'Stacks[0].Outputs' \
        > "$backup_dir/stack-outputs.json"
    
    log_success "Configuration backed up to $backup_dir"
}

# Perform graceful rollback
perform_rollback() {
    log_warning "Starting rollback process for $STACK_NAME..."
    
    # Check if there's a previous version to rollback to
    local stack_events=$(aws cloudformation describe-stack-events \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'StackEvents[?ResourceType==`AWS::CloudFormation::Stack` && (ResourceStatus==`UPDATE_COMPLETE` || ResourceStatus==`CREATE_COMPLETE`)].Timestamp' \
        --output text | head -2)
    
    if [[ $(echo "$stack_events" | wc -l) -lt 2 ]]; then
        log_warning "No previous successful deployment found. Consider destroying the stack instead."
        read -p "Do you want to destroy the stack? (y/N): " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            destroy_stack
        else
            log_info "Rollback cancelled"
            exit 0
        fi
    else
        # Perform CloudFormation rollback
        log_info "Initiating CloudFormation stack rollback..."
        aws cloudformation cancel-update-stack \
            --stack-name $STACK_NAME \
            --region $REGION 2>/dev/null || true
        
        # Wait for rollback to complete
        log_info "Waiting for rollback to complete..."
        aws cloudformation wait stack-update-complete \
            --stack-name $STACK_NAME \
            --region $REGION
        
        log_success "Stack rollback completed successfully"
    fi
}

# Destroy stack completely
destroy_stack() {
    log_warning "Destroying stack $STACK_NAME..."
    
    # Confirm destruction for production
    if [[ "$ENVIRONMENT" == "prod" ]]; then
        log_error "PRODUCTION ENVIRONMENT DETECTED!"
        read -p "Are you absolutely sure you want to destroy the production stack? Type 'DESTROY' to confirm: " confirmation
        if [[ "$confirmation" != "DESTROY" ]]; then
            log_info "Stack destruction cancelled"
            exit 0
        fi
    fi
    
    # Delete the stack
    aws cloudformation delete-stack \
        --stack-name $STACK_NAME \
        --region $REGION
    
    # Wait for deletion to complete
    log_info "Waiting for stack deletion to complete..."
    aws cloudformation wait stack-delete-complete \
        --stack-name $STACK_NAME \
        --region $REGION
    
    log_success "Stack destroyed successfully"
}

# Clean up resources that might not be deleted automatically
cleanup_resources() {
    log_info "Cleaning up remaining resources..."
    
    # Clean up S3 buckets (if any were created)
    local buckets=$(aws s3api list-buckets \
        --query "Buckets[?contains(Name, 'cloudops-agent-${ENVIRONMENT}')].Name" \
        --output text \
        --region $REGION)
    
    if [[ -n "$buckets" ]]; then
        for bucket in $buckets; do
            log_info "Cleaning up S3 bucket: $bucket"
            aws s3 rm s3://$bucket --recursive --region $REGION || true
            aws s3api delete-bucket --bucket $bucket --region $REGION || true
        done
    fi
    
    # Clean up Parameter Store parameters
    local parameters=$(aws ssm get-parameters-by-path \
        --path "/cloudops-agent/${ENVIRONMENT}" \
        --query 'Parameters[].Name' \
        --output text \
        --region $REGION)
    
    if [[ -n "$parameters" ]]; then
        for param in $parameters; do
            log_info "Deleting parameter: $param"
            aws ssm delete-parameter --name "$param" --region $REGION || true
        done
    fi
    
    log_success "Resource cleanup completed"
}

# Verify rollback success
verify_rollback() {
    log_info "Verifying rollback success..."
    
    # Check if stack is in a stable state
    local stack_status=$(aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $REGION \
        --query 'Stacks[0].StackStatus' \
        --output text 2>/dev/null || echo "STACK_NOT_FOUND")
    
    case $stack_status in
        "UPDATE_ROLLBACK_COMPLETE"|"CREATE_COMPLETE"|"UPDATE_COMPLETE")
            log_success "Stack is in a stable state: $stack_status"
            ;;
        "STACK_NOT_FOUND")
            log_success "Stack has been successfully deleted"
            ;;
        *)
            log_warning "Stack is in state: $stack_status"
            log_info "You may need to investigate further"
            ;;
    esac
}

# Main rollback flow
main() {
    log_info "Starting rollback of AI CloudOps Agent"
    log_info "Environment: $ENVIRONMENT"
    log_info "Region: $REGION"
    log_info "Stack Name: $STACK_NAME"
    
    validate_environment $ENVIRONMENT
    check_stack_exists
    get_stack_events
    backup_configuration
    
    # Ask user what type of rollback they want
    echo ""
    log_info "Rollback options:"
    echo "1. Rollback to previous version (recommended)"
    echo "2. Destroy stack completely"
    echo "3. Cancel rollback"
    echo ""
    read -p "Select option (1-3): " -n 1 -r
    echo ""
    
    case $REPLY in
        1)
            perform_rollback
            verify_rollback
            ;;
        2)
            destroy_stack
            cleanup_resources
            verify_rollback
            ;;
        3)
            log_info "Rollback cancelled"
            exit 0
            ;;
        *)
            log_error "Invalid option selected"
            exit 1
            ;;
    esac
    
    log_success "Rollback process completed!"
}

# Handle script arguments
case "$1" in
    --help|-h)
        echo "Usage: $0 [environment] [region] [stack-name]"
        echo ""
        echo "Arguments:"
        echo "  environment    Target environment (dev|staging|prod) [default: dev]"
        echo "  region         AWS region [default: us-east-1]"
        echo "  stack-name     CloudFormation stack name [default: CloudOpsAgent-{environment}]"
        echo ""
        echo "Examples:"
        echo "  $0 dev us-east-1"
        echo "  $0 prod us-west-2 CloudOpsAgent-prod"
        exit 0
        ;;
    *)
        main
        ;;
esac