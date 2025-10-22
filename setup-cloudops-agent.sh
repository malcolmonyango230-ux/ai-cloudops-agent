#!/bin/bash

# Complete setup script for AI CloudOps Agent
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

echo "🚀 Setting up AI CloudOps Agent..."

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

# Step 1: Create IAM Role
log_info "Step 1: Creating IAM role..."

# Create trust policy
cat > /tmp/trust-policy.json << EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "lambda.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF

# Create IAM role
aws iam create-role \
  --role-name lambda-execution-role \
  --assume-role-policy-document file:///tmp/trust-policy.json \
  2>/dev/null || log_warning "Role already exists"

# Attach basic Lambda execution policy
aws iam attach-role-policy \
  --role-name lambda-execution-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole \
  2>/dev/null || log_warning "Basic policy already attached"

# Create custom policy for AWS services access
cat > /tmp/cloudops-policy.json << EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "ec2:DescribeInstances",
        "ec2:DescribeRegions",
        "ec2:DescribeInstanceStatus",
        "rds:DescribeDBInstances",
        "rds:DescribeDBClusters",
        "s3:ListAllMyBuckets",
        "s3:GetBucketLocation",
        "s3:GetBucketEncryption",
        "cloudwatch:GetMetricStatistics",
        "cloudwatch:ListMetrics",
        "ce:GetCostAndUsage",
        "ce:GetUsageReport",
        "bedrock:InvokeModel",
        "bedrock:ListFoundationModels",
        "dynamodb:PutItem",
        "dynamodb:GetItem",
        "dynamodb:Query",
        "dynamodb:Scan",
        "dynamodb:UpdateItem",
        "sns:Publish",
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "*"
    }
  ]
}
EOF

# Create and attach custom policy
aws iam create-policy \
  --policy-name CloudOpsAgentPolicy \
  --policy-document file:///tmp/cloudops-policy.json \
  2>/dev/null || log_warning "Custom policy already exists"

aws iam attach-role-policy \
  --role-name lambda-execution-role \
  --policy-arn arn:aws:iam::$ACCOUNT:policy/CloudOpsAgentPolicy \
  2>/dev/null || log_warning "Custom policy already attached"

log_success "IAM role setup completed"

# Wait for role to be available
log_info "Waiting for IAM role to be available..."
sleep 15

# Step 2: Deploy Lambda Function
log_info "Step 2: Deploying Lambda function..."

cd infrastructure

# Install dependencies
npm install --silent

# Create deployment package
mkdir -p dist
cp real-aws-lambda.js dist/
cd dist

# Create package.json for Lambda
cat > package.json << EOF
{
  "name": "cloudops-agent-lambda",
  "version": "1.0.0",
  "main": "real-aws-lambda.js",
  "dependencies": {
    "aws-sdk": "^2.1000.0"
  }
}
EOF

# Install Lambda dependencies
npm install --production --silent

# Create deployment zip
zip -r ../lambda-deployment.zip . > /dev/null
cd ..

# Deploy Lambda function
aws lambda create-function \
  --function-name cloudops-agent-api \
  --runtime nodejs18.x \
  --role arn:aws:iam::$ACCOUNT:role/lambda-execution-role \
  --handler real-aws-lambda.handler \
  --zip-file fileb://lambda-deployment.zip \
  --timeout 30 \
  --memory-size 512 \
  --environment Variables='{ENVIRONMENT=dev}' \
  --region $REGION \
  2>/dev/null || aws lambda update-function-code \
     --function-name cloudops-agent-api \
     --zip-file fileb://lambda-deployment.zip \
     --region $REGION > /dev/null

log_success "Lambda function deployed"

# Step 3: Setup API Gateway
log_info "Step 3: Setting up API Gateway..."

# Check if API exists
API_ID=$(aws apigateway get-rest-apis --query "items[?name=='cloudops-agent-api'].id" --output text --region $REGION)

if [ -z "$API_ID" ] || [ "$API_ID" == "None" ]; then
    log_info "Creating new API Gateway..."
    API_ID=$(aws apigateway create-rest-api \
        --name cloudops-agent-api \
        --description "AI CloudOps Agent API" \
        --query 'id' \
        --output text \
        --region $REGION)
    log_info "Created API with ID: $API_ID"
else
    log_info "Using existing API with ID: $API_ID"
fi

# Get root resource ID
ROOT_RESOURCE_ID=$(aws apigateway get-resources \
    --rest-api-id $API_ID \
    --query 'items[?path==`/`].id' \
    --output text \
    --region $REGION)

# Create v1 resource
V1_RESOURCE_ID=$(aws apigateway get-resources \
    --rest-api-id $API_ID \
    --query 'items[?pathPart==`v1`].id' \
    --output text \
    --region $REGION)

if [ -z "$V1_RESOURCE_ID" ] || [ "$V1_RESOURCE_ID" == "None" ]; then
    V1_RESOURCE_ID=$(aws apigateway create-resource \
        --rest-api-id $API_ID \
        --parent-id $ROOT_RESOURCE_ID \
        --path-part v1 \
        --query 'id' \
        --output text \
        --region $REGION)
fi

# Create proxy resource
PROXY_RESOURCE_ID=$(aws apigateway get-resources \
    --rest-api-id $API_ID \
    --query 'items[?pathPart==`{proxy+}`].id' \
    --output text \
    --region $REGION)

if [ -z "$PROXY_RESOURCE_ID" ] || [ "$PROXY_RESOURCE_ID" == "None" ]; then
    PROXY_RESOURCE_ID=$(aws apigateway create-resource \
        --rest-api-id $API_ID \
        --parent-id $V1_RESOURCE_ID \
        --path-part '{proxy+}' \
        --query 'id' \
        --output text \
        --region $REGION)
fi

# Create ANY method
aws apigateway put-method \
    --rest-api-id $API_ID \
    --resource-id $PROXY_RESOURCE_ID \
    --http-method ANY \
    --authorization-type NONE \
    --region $REGION \
    2>/dev/null || true

# Set up Lambda integration
LAMBDA_ARN="arn:aws:lambda:$REGION:$ACCOUNT:function:cloudops-agent-api"

aws apigateway put-integration \
    --rest-api-id $API_ID \
    --resource-id $PROXY_RESOURCE_ID \
    --http-method ANY \
    --type AWS_PROXY \
    --integration-http-method POST \
    --uri "arn:aws:apigateway:$REGION:lambda:path/2015-03-31/functions/$LAMBDA_ARN/invocations" \
    --region $REGION \
    2>/dev/null || true

# Add Lambda permission for API Gateway
aws lambda add-permission \
    --function-name cloudops-agent-api \
    --statement-id api-gateway-invoke \
    --action lambda:InvokeFunction \
    --principal apigateway.amazonaws.com \
    --source-arn "arn:aws:execute-api:$REGION:$ACCOUNT:$API_ID/*/*" \
    --region $REGION \
    2>/dev/null || true

# Deploy API
aws apigateway create-deployment \
    --rest-api-id $API_ID \
    --stage-name prod \
    --region $REGION > /dev/null

API_URL="https://$API_ID.execute-api.$REGION.amazonaws.com/prod"

log_success "API Gateway setup completed"

# Step 4: Update React App Configuration
log_info "Step 4: Updating React app configuration..."

cd ../src/web

# Create or update .env file
cat > .env << EOF
REACT_APP_API_BASE_URL=$API_URL
REACT_APP_DEMO_MODE=false
REACT_APP_ENVIRONMENT=dev
EOF

log_success "React app configuration updated"

# Step 5: Install React dependencies and build
log_info "Step 5: Installing React dependencies..."
npm install --silent

log_success "React dependencies installed"

# Clean up temporary files
rm -f /tmp/trust-policy.json /tmp/cloudops-policy.json
cd ../../infrastructure
rm -f lambda-deployment.zip
rm -rf dist

cd ..

# Step 6: Test the deployment
log_info "Step 6: Testing deployment..."

sleep 5  # Wait for API to be ready

HEALTH_URL="$API_URL/v1/health"
log_info "Testing health endpoint: $HEALTH_URL"

if curl -f -s "$HEALTH_URL" > /dev/null 2>&1; then
    log_success "✅ Health endpoint is responding!"
else
    log_warning "⚠️  Health endpoint not responding yet (may take a few minutes)"
fi

# Final summary
echo ""
echo "🎉 AI CloudOps Agent setup completed!"
echo ""
echo "📋 Summary:"
echo "   ✅ IAM Role: lambda-execution-role"
echo "   ✅ Lambda Function: cloudops-agent-api"
echo "   ✅ API Gateway: $API_URL"
echo "   ✅ React App: Configured and ready"
echo ""
echo "🔗 Important URLs:"
echo "   🏥 Health Check: $API_URL/v1/health"
echo "   📊 Dashboard: $API_URL/v1/dashboard/metrics"
echo "   💡 Recommendations: $API_URL/v1/recommendations"
echo "   🏢 Accounts: $API_URL/v1/accounts"
echo ""
echo "🚀 Next Steps:"
echo "   1. Start the React development server:"
echo "      cd src/web && npm start"
echo ""
echo "   2. Open your browser to: http://localhost:3000"
echo ""
echo "   3. The app will now connect to real AWS data!"
echo ""
echo "   4. Optional: Enable Bedrock access in your AWS account for AI features"
echo ""
echo "🔧 Troubleshooting:"
echo "   - If endpoints return errors, check IAM permissions"
echo "   - If no resources show, deploy some EC2/RDS/S3 resources"
echo "   - Check CloudWatch logs for Lambda function errors"
echo ""
log_success "Setup completed successfully! 🎉"