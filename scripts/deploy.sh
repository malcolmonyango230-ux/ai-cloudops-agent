#!/bin/bash

# AI CloudOps Agent Deployment Script
# Usage: ./scripts/deploy.sh [environment] [region] [options]

set -e

# Default values
ENVIRONMENT=${1:-dev}
REGION=${2:-us-east-1}
SKIP_BUILD=${3:-false}
DRY_RUN=${4:-false}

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
    
    if [[ ! -f "config/environments/${env}.json" ]]; then
        log_error "Environment configuration file not found: config/environments/${env}.json"
        exit 1
    fi
    
    log_info "Environment validation passed: $env"
}

# Check prerequisites
check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check if AWS CLI is installed and configured
    if ! command -v aws &> /dev/null; then
        log_error "AWS CLI is not installed. Please install it first."
        exit 1
    fi
    
    # Check if CDK is installed
    if ! command -v cdk &> /dev/null; then
        log_error "AWS CDK is not installed. Please install it first: npm install -g aws-cdk"
        exit 1
    fi
    
    # Check if Node.js is installed
    if ! command -v node &> /dev/null; then
        log_error "Node.js is not installed. Please install it first."
        exit 1
    fi
    
    # Check AWS credentials
    if ! aws sts get-caller-identity &> /dev/null; then
        log_error "AWS credentials not configured. Please run 'aws configure' first."
        exit 1
    fi
    
    # Check if TypeScript is installed
    if ! command -v tsc &> /dev/null; then
        log_error "TypeScript is not installed. Please install it: npm install -g typescript"
        exit 1
    fi
    
    log_success "All prerequisites met"
}

# Install dependencies
install_dependencies() {
    log_info "Installing dependencies..."
    npm ci
    log_success "Dependencies installed"
}

# Build the project
build_project() {
    if [[ "$SKIP_BUILD" == "true" ]]; then
        log_warning "Skipping build step"
        return
    fi
    
    log_info "Building TypeScript project..."
    npm run build
    
    # Build Lambda functions
    log_info "Building Lambda functions..."
    mkdir -p dist/lambda
    
    # Copy Lambda source files to dist
    cp -r src/lambda/* dist/lambda/
    
    # Install Lambda dependencies
    for dir in dist/lambda/*/; do
        if [[ -f "$dir/package.json" ]]; then
            log_info "Installing dependencies for $(basename "$dir")"
            (cd "$dir" && npm ci --production)
        fi
    done
    
    log_success "Build completed"
}

# Validate CDK configuration
validate_cdk() {
    log_info "Validating CDK configuration..."
    
    export ENVIRONMENT=$ENVIRONMENT
    export CDK_DEFAULT_REGION=$REGION
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log_info "Running CDK synth (dry run)..."
        cdk synth --context environment=$ENVIRONMENT
    else
        cdk synth --context environment=$ENVIRONMENT > /dev/null
    fi
    
    log_success "CDK configuration is valid"
}

# Bootstrap CDK (if needed)
bootstrap_cdk() {
    log_info "Checking if CDK bootstrap is needed..."
    
    export ENVIRONMENT=$ENVIRONMENT
    export CDK_DEFAULT_REGION=$REGION
    
    # Check if bootstrap stack exists
    if ! aws cloudformation describe-stacks --stack-name CDKToolkit --region $REGION &> /dev/null; then
        log_info "Bootstrapping CDK for region $REGION..."
        cdk bootstrap aws://$(aws sts get-caller-identity --query Account --output text)/$REGION
        log_success "CDK bootstrap completed"
    else
        log_info "CDK already bootstrapped for region $REGION"
    fi
}

# Deploy infrastructure
deploy_infrastructure() {
    log_info "Deploying infrastructure to $ENVIRONMENT environment in $REGION..."
    
    export ENVIRONMENT=$ENVIRONMENT
    export CDK_DEFAULT_REGION=$REGION
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log_info "Running deployment diff (dry run)..."
        cdk diff --context environment=$ENVIRONMENT
        return
    fi
    
    # Deploy with approval for production
    if [[ "$ENVIRONMENT" == "prod" ]]; then
        log_warning "Deploying to production environment. Manual approval required."
        cdk deploy --context environment=$ENVIRONMENT --require-approval broadening
    else
        cdk deploy --context environment=$ENVIRONMENT --require-approval never
    fi
    
    log_success "Infrastructure deployment completed"
}

# Configure initial settings
configure_initial_settings() {
    if [[ "$DRY_RUN" == "true" ]]; then
        log_info "Skipping initial configuration (dry run)"
        return
    fi
    
    log_info "Configuring initial settings..."
    
    # Get stack outputs
    local stack_name="CloudOpsAgent-${ENVIRONMENT}"
    local api_url=$(aws cloudformation describe-stacks --stack-name $stack_name --query 'Stacks[0].Outputs[?OutputKey==`ApiGatewayUrl`].OutputValue' --output text --region $REGION)
    
    if [[ -n "$api_url" ]]; then
        log_info "API Gateway URL: $api_url"
        
        # Store configuration in Parameter Store
        aws ssm put-parameter \
            --name "/cloudops-agent/${ENVIRONMENT}/api-url" \
            --value "$api_url" \
            --type "String" \
            --overwrite \
            --region $REGION
        
        log_success "Initial configuration completed"
    else
        log_warning "Could not retrieve API Gateway URL from stack outputs"
    fi
}

# Run post-deployment tests
run_post_deployment_tests() {
    if [[ "$DRY_RUN" == "true" ]]; then
        log_info "Skipping post-deployment tests (dry run)"
        return
    fi
    
    log_info "Running post-deployment tests..."
    
    # Test API Gateway health endpoint
    local stack_name="CloudOpsAgent-${ENVIRONMENT}"
    local api_url=$(aws cloudformation describe-stacks --stack-name $stack_name --query 'Stacks[0].Outputs[?OutputKey==`ApiGatewayUrl`].OutputValue' --output text --region $REGION)
    
    if [[ -n "$api_url" ]]; then
        local health_url="${api_url}v1/health"
        log_info "Testing health endpoint: $health_url"
        
        if curl -f -s "$health_url" > /dev/null; then
            log_success "Health endpoint is responding"
        else
            log_warning "Health endpoint is not responding yet (this may be normal for new deployments)"
        fi
    fi
    
    # Test Lambda functions
    log_info "Testing Lambda function deployment..."
    local functions=$(aws lambda list-functions --query "Functions[?starts_with(FunctionName, 'CloudOpsAgent-${ENVIRONMENT}')].FunctionName" --output text --region $REGION)
    
    if [[ -n "$functions" ]]; then
        log_success "Lambda functions deployed successfully"
        echo "Deployed functions: $functions"
    else
        log_warning "No Lambda functions found with expected naming pattern"
    fi
    
    log_success "Post-deployment tests completed"
}

# Main deployment flow
main() {
    log_info "Starting deployment of AI CloudOps Agent"
    log_info "Environment: $ENVIRONMENT"
    log_info "Region: $REGION"
    log_info "Dry Run: $DRY_RUN"
    
    validate_environment $ENVIRONMENT
    check_prerequisites
    install_dependencies
    build_project
    validate_cdk
    bootstrap_cdk
    deploy_infrastructure
    configure_initial_settings
    run_post_deployment_tests
    
    log_success "Deployment completed successfully!"
    
    if [[ "$DRY_RUN" == "false" ]]; then
        log_info "Next steps:"
        log_info "1. Configure SNS topic subscriptions for notifications"
        log_info "2. Set up monitoring dashboards"
        log_info "3. Configure approval workflows"
        log_info "4. Test the system with sample workloads"
    fi
}

# Handle script arguments
case "$1" in
    --help|-h)
        echo "Usage: $0 [environment] [region] [skip-build] [dry-run]"
        echo ""
        echo "Arguments:"
        echo "  environment    Target environment (dev|staging|prod) [default: dev]"
        echo "  region         AWS region [default: us-east-1]"
        echo "  skip-build     Skip build step (true|false) [default: false]"
        echo "  dry-run        Perform dry run without actual deployment (true|false) [default: false]"
        echo ""
        echo "Examples:"
        echo "  $0 dev us-east-1"
        echo "  $0 prod us-west-2 false false"
        echo "  $0 staging us-east-1 true true  # Skip build and dry run"
        exit 0
        ;;
    *)
        main
        ;;
esac