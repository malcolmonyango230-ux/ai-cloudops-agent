#!/bin/bash

# AI CloudOps Agent CI/CD Pipeline Deployment Script
# Usage: ./scripts/pipeline-deploy.sh [stage] [branch]

set -e

# Default values
STAGE=${1:-dev}
BRANCH=${2:-main}
BUILD_ID=${GITHUB_RUN_ID:-$(date +%s)}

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

# Set environment variables based on stage
set_environment_variables() {
    case $STAGE in
        dev)
            export ENVIRONMENT=dev
            export AWS_REGION=us-east-1
            export APPROVAL_REQUIRED=false
            ;;
        staging)
            export ENVIRONMENT=staging
            export AWS_REGION=us-east-1
            export APPROVAL_REQUIRED=true
            ;;
        prod)
            export ENVIRONMENT=prod
            export AWS_REGION=us-east-1
            export APPROVAL_REQUIRED=true
            ;;
        *)
            log_error "Invalid stage: $STAGE. Must be one of: dev, staging, prod"
            exit 1
            ;;
    esac
    
    log_info "Environment variables set for stage: $STAGE"
}

# Run security checks
run_security_checks() {
    log_info "Running security checks..."
    
    # Check for secrets in code
    if command -v git-secrets &> /dev/null; then
        git secrets --scan
        log_success "Git secrets scan passed"
    else
        log_warning "git-secrets not installed, skipping secrets scan"
    fi
    
    # Check CDK for security issues
    if command -v cdk-nag &> /dev/null; then
        log_info "Running CDK security analysis..."
        npx cdk-nag --app "npx ts-node infrastructure/app.ts" --context environment=$ENVIRONMENT
        log_success "CDK security analysis passed"
    else
        log_warning "cdk-nag not available, skipping CDK security analysis"
    fi
}

# Run unit tests
run_unit_tests() {
    log_info "Running unit tests..."
    npm test -- --coverage --watchAll=false
    log_success "Unit tests passed"
}

# Run integration tests
run_integration_tests() {
    log_info "Running integration tests..."
    
    # Set up test environment variables
    export NODE_ENV=test
    export AWS_REGION=$AWS_REGION
    
    # Run integration tests if they exist
    if [[ -d "tests/integration" ]]; then
        npm run test:integration
        log_success "Integration tests passed"
    else
        log_warning "No integration tests found, skipping"
    fi
}

# Build and package application
build_and_package() {
    log_info "Building and packaging application..."
    
    # Clean previous builds
    rm -rf dist/
    
    # Build TypeScript
    npm run build
    
    # Package Lambda functions
    log_info "Packaging Lambda functions..."
    mkdir -p dist/lambda-packages
    
    # Create deployment packages for each Lambda function
    for lambda_dir in src/lambda/*/; do
        if [[ -d "$lambda_dir" ]]; then
            local function_name=$(basename "$lambda_dir")
            log_info "Packaging $function_name..."
            
            # Create package directory
            local package_dir="dist/lambda-packages/$function_name"
            mkdir -p "$package_dir"
            
            # Copy function code
            cp -r "$lambda_dir"* "$package_dir/"
            
            # Copy shared libraries
            if [[ -d "src/lib" ]]; then
                cp -r src/lib "$package_dir/"
            fi
            
            # Copy types
            if [[ -d "src/types" ]]; then
                cp -r src/types "$package_dir/"
            fi
            
            # Install production dependencies
            if [[ -f "$package_dir/package.json" ]]; then
                (cd "$package_dir" && npm ci --production --silent)
            fi
            
            # Create ZIP package
            (cd "$package_dir" && zip -r "../${function_name}.zip" . -q)
            
            log_success "Packaged $function_name"
        fi
    done
    
    log_success "Build and packaging completed"
}

# Deploy infrastructure
deploy_infrastructure() {
    log_info "Deploying infrastructure for stage: $STAGE"
    
    # Set CDK environment variables
    export CDK_DEFAULT_REGION=$AWS_REGION
    export ENVIRONMENT=$ENVIRONMENT
    
    # Generate unique stack name with build ID for non-prod environments
    if [[ "$STAGE" != "prod" ]]; then
        export STACK_SUFFIX="-${BUILD_ID}"
    else
        export STACK_SUFFIX=""
    fi
    
    # Synthesize CDK app
    log_info "Synthesizing CDK application..."
    cdk synth --context environment=$ENVIRONMENT
    
    # Deploy with appropriate approval settings
    if [[ "$APPROVAL_REQUIRED" == "true" ]]; then
        log_info "Deployment requires manual approval"
        cdk deploy --context environment=$ENVIRONMENT --require-approval broadening
    else
        log_info "Deploying without approval requirement"
        cdk deploy --context environment=$ENVIRONMENT --require-approval never
    fi
    
    log_success "Infrastructure deployment completed"
}

# Run smoke tests
run_smoke_tests() {
    log_info "Running smoke tests..."
    
    # Get API Gateway URL from stack outputs
    local stack_name="CloudOpsAgent-${ENVIRONMENT}${STACK_SUFFIX:-}"
    local api_url=$(aws cloudformation describe-stacks \
        --stack-name "$stack_name" \
        --region $AWS_REGION \
        --query 'Stacks[0].Outputs[?OutputKey==`ApiGatewayUrl`].OutputValue' \
        --output text)
    
    if [[ -n "$api_url" ]]; then
        # Test health endpoint
        local health_url="${api_url}v1/health"
        log_info "Testing health endpoint: $health_url"
        
        local max_attempts=30
        local attempt=1
        
        while [[ $attempt -le $max_attempts ]]; do
            if curl -f -s "$health_url" > /dev/null; then
                log_success "Health endpoint is responding"
                break
            else
                log_info "Attempt $attempt/$max_attempts: Health endpoint not ready, waiting..."
                sleep 10
                ((attempt++))
            fi
        done
        
        if [[ $attempt -gt $max_attempts ]]; then
            log_error "Health endpoint failed to respond after $max_attempts attempts"
            exit 1
        fi
        
        # Test other critical endpoints
        log_info "Testing API endpoints..."
        
        # Test configurations endpoint (should return 401 without auth, which is expected)
        local config_url="${api_url}v1/configurations"
        local status_code=$(curl -s -o /dev/null -w "%{http_code}" "$config_url")
        
        if [[ "$status_code" == "401" ]]; then
            log_success "Configurations endpoint is properly secured"
        else
            log_warning "Configurations endpoint returned unexpected status: $status_code"
        fi
        
    else
        log_error "Could not retrieve API Gateway URL from stack outputs"
        exit 1
    fi
    
    log_success "Smoke tests completed"
}

# Update deployment status
update_deployment_status() {
    local status=$1
    local message=$2
    
    log_info "Updating deployment status: $status"
    
    # Store deployment information in Parameter Store
    aws ssm put-parameter \
        --name "/cloudops-agent/${ENVIRONMENT}/deployment/status" \
        --value "$status" \
        --type "String" \
        --overwrite \
        --region $AWS_REGION
    
    aws ssm put-parameter \
        --name "/cloudops-agent/${ENVIRONMENT}/deployment/timestamp" \
        --value "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
        --type "String" \
        --overwrite \
        --region $AWS_REGION
    
    aws ssm put-parameter \
        --name "/cloudops-agent/${ENVIRONMENT}/deployment/build-id" \
        --value "$BUILD_ID" \
        --type "String" \
        --overwrite \
        --region $AWS_REGION
    
    aws ssm put-parameter \
        --name "/cloudops-agent/${ENVIRONMENT}/deployment/branch" \
        --value "$BRANCH" \
        --type "String" \
        --overwrite \
        --region $AWS_REGION
    
    if [[ -n "$message" ]]; then
        aws ssm put-parameter \
            --name "/cloudops-agent/${ENVIRONMENT}/deployment/message" \
            --value "$message" \
            --type "String" \
            --overwrite \
            --region $AWS_REGION
    fi
}

# Send notifications
send_notifications() {
    local status=$1
    local message=$2
    
    log_info "Sending deployment notifications..."
    
    # Get SNS topic ARN from stack outputs
    local stack_name="CloudOpsAgent-${ENVIRONMENT}${STACK_SUFFIX:-}"
    local topic_arn=$(aws cloudformation describe-stacks \
        --stack-name "$stack_name" \
        --region $AWS_REGION \
        --query 'Stacks[0].Outputs[?OutputKey==`ApprovalTopicArn`].OutputValue' \
        --output text 2>/dev/null || echo "")
    
    if [[ -n "$topic_arn" ]]; then
        local notification_message="CloudOps Agent Deployment - $STAGE
Status: $status
Build ID: $BUILD_ID
Branch: $BRANCH
Timestamp: $(date -u +%Y-%m-%dT%H:%M:%SZ)
Message: $message"
        
        aws sns publish \
            --topic-arn "$topic_arn" \
            --subject "CloudOps Agent Deployment - $STAGE - $status" \
            --message "$notification_message" \
            --region $AWS_REGION
        
        log_success "Notification sent"
    else
        log_warning "Could not find SNS topic for notifications"
    fi
}

# Cleanup on failure
cleanup_on_failure() {
    log_error "Deployment failed, cleaning up..."
    
    # If this is a non-prod environment with a unique stack, clean it up
    if [[ "$STAGE" != "prod" && -n "$STACK_SUFFIX" ]]; then
        local stack_name="CloudOpsAgent-${ENVIRONMENT}${STACK_SUFFIX}"
        
        if aws cloudformation describe-stacks --stack-name "$stack_name" --region $AWS_REGION &> /dev/null; then
            log_info "Cleaning up failed deployment stack: $stack_name"
            aws cloudformation delete-stack --stack-name "$stack_name" --region $AWS_REGION
        fi
    fi
    
    update_deployment_status "FAILED" "Deployment failed and resources cleaned up"
    send_notifications "FAILED" "Deployment failed and resources cleaned up"
}

# Main pipeline flow
main() {
    log_info "Starting CI/CD pipeline deployment"
    log_info "Stage: $STAGE"
    log_info "Branch: $BRANCH"
    log_info "Build ID: $BUILD_ID"
    
    # Set up error handling
    trap cleanup_on_failure ERR
    
    set_environment_variables
    
    # Update status to in progress
    update_deployment_status "IN_PROGRESS" "Deployment started"
    
    # Run pipeline stages
    run_security_checks
    run_unit_tests
    build_and_package
    deploy_infrastructure
    run_integration_tests
    run_smoke_tests
    
    # Update status to success
    update_deployment_status "SUCCESS" "Deployment completed successfully"
    send_notifications "SUCCESS" "Deployment completed successfully"
    
    log_success "CI/CD pipeline deployment completed successfully!"
    
    # Output important information
    local stack_name="CloudOpsAgent-${ENVIRONMENT}${STACK_SUFFIX:-}"
    local api_url=$(aws cloudformation describe-stacks \
        --stack-name "$stack_name" \
        --region $AWS_REGION \
        --query 'Stacks[0].Outputs[?OutputKey==`ApiGatewayUrl`].OutputValue' \
        --output text 2>/dev/null || echo "Not available")
    
    log_info "Deployment Summary:"
    log_info "  Environment: $ENVIRONMENT"
    log_info "  Stack Name: $stack_name"
    log_info "  API URL: $api_url"
    log_info "  Build ID: $BUILD_ID"
}

# Handle script arguments
case "$1" in
    --help|-h)
        echo "Usage: $0 [stage] [branch]"
        echo ""
        echo "Arguments:"
        echo "  stage     Deployment stage (dev|staging|prod) [default: dev]"
        echo "  branch    Git branch being deployed [default: main]"
        echo ""
        echo "Environment Variables:"
        echo "  GITHUB_RUN_ID    CI/CD build ID (auto-detected)"
        echo ""
        echo "Examples:"
        echo "  $0 dev feature-branch"
        echo "  $0 staging main"
        echo "  $0 prod main"
        exit 0
        ;;
    *)
        main
        ;;
esac