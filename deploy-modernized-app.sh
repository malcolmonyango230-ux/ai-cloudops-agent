#!/bin/bash

# Deploy Modernized AI CloudOps Agent
set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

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

echo "🚀 Deploying Modernized AI CloudOps Agent..."

# Check prerequisites
log_info "Checking prerequisites..."

if ! command -v aws &> /dev/null; then
    log_error "AWS CLI is not installed. Please install it first."
    exit 1
fi

if ! command -v node &> /dev/null; then
    log_error "Node.js is not installed. Please install it first."
    exit 1
fi

if ! aws sts get-caller-identity &> /dev/null; then
    log_error "AWS credentials not configured. Please run 'aws configure' first."
    exit 1
fi

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGION=${AWS_DEFAULT_REGION:-us-east-1}

log_success "Prerequisites check passed"
log_info "Account: $ACCOUNT, Region: $REGION"

# Step 1: Update Lambda function with modernized code
log_info "Step 1: Updating Lambda function..."

cd infrastructure

# Create deployment package
mkdir -p dist
cp real-aws-lambda.js dist/
cd dist

# Create package.json
cat > package.json << EOF
{
  "name": "cloudops-agent-lambda",
  "version": "2.0.0",
  "main": "real-aws-lambda.js",
  "dependencies": {
    "aws-sdk": "^2.1000.0"
  }
}
EOF

# Install dependencies
npm install --production --silent

# Create deployment zip
zip -r ../lambda-deployment.zip . > /dev/null
cd ..

# Update Lambda function code
aws lambda update-function-code \
  --function-name cloudops-agent-real \
  --zip-file fileb://lambda-deployment.zip \
  --region $REGION > /dev/null

log_success "Lambda function updated"

# Step 2: Get API Gateway URL
log_info "Step 2: Getting API Gateway URL..."

API_ID=$(aws apigateway get-rest-apis --query "items[?name=='cloudops-agent-real'].id" --output text --region $REGION)

if [ -z "$API_ID" ] || [ "$API_ID" == "None" ]; then
    log_error "API Gateway not found. Please run the full deployment script first."
    exit 1
fi

API_URL="https://$API_ID.execute-api.$REGION.amazonaws.com/prod"
log_success "API Gateway URL: $API_URL"

# Step 3: Configure React app for production
log_info "Step 3: Configuring React app..."

cd ../src/web

# Create production .env file
cat > .env.production << EOF
REACT_APP_API_BASE_URL=$API_URL
REACT_APP_DEMO_MODE=false
REACT_APP_ENVIRONMENT=production
REACT_APP_AWS_REGION=$REGION
REACT_APP_AWS_ACCOUNT_ID=$ACCOUNT
EOF

# Build production version
log_info "Building production React app..."
npm run build

log_success "React app built for production"

# Step 4: Test API endpoints
log_info "Step 4: Testing API endpoints..."

sleep 5  # Wait for Lambda to be ready

HEALTH_URL="$API_URL/v1/health"
log_info "Testing health endpoint: $HEALTH_URL"

if curl -f -s "$HEALTH_URL" > /dev/null 2>&1; then
    log_success "✅ API is responding!"
else
    log_warning "⚠️  API not responding yet (may take a few minutes)"
fi

# Clean up
cd ../../infrastructure
rm -f lambda-deployment.zip
rm -rf dist

cd ..

# Final summary
echo ""
echo "🎉 Modernized AI CloudOps Agent deployment completed!"
echo ""
echo "📋 Deployment Summary:"
echo "   ✅ Lambda Function: Updated with latest code"
echo "   ✅ API Gateway: $API_URL"
echo "   ✅ React App: Built for production with modern UI"
echo "   ✅ Environment: Configured for real AWS data"
echo ""
echo "🚀 Next Steps:"
echo "   1. Start the modernized app:"
echo "      cd src/web && npm start"
echo ""
echo "   2. Open your browser to: http://localhost:3000"
echo ""
echo "   3. Or serve the production build:"
echo "      cd src/web && npx serve -s build"
echo ""
echo "🎨 New Features:"
echo "   ✅ Modern glass morphism design"
echo "   ✅ Enhanced workflows with custom timeline"
echo "   ✅ Improved dashboard with gradient cards"
echo "   ✅ Better responsive design"
echo "   ✅ Contemporary color palette and typography"
echo ""
log_success "Modernized AI CloudOps Agent is ready! 🎉"