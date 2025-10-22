#!/bin/bash

# Deploy Real AI CloudOps Agent with AWS Integration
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

echo "🚀 Deploying Real AI CloudOps Agent with AWS Integration..."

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

# Step 1: Create IAM Role with Enhanced Permissions
log_info "Step 1: Creating IAM role with enhanced permissions..."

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
  --role-name CloudOpsAgentExecutionRole \
  --assume-role-policy-document file:///tmp/trust-policy.json \
  2>/dev/null || log_warning "Role already exists"

# Attach basic Lambda execution policy
aws iam attach-role-policy \
  --role-name CloudOpsAgentExecutionRole \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole \
  2>/dev/null || log_warning "Basic policy already attached"

# Create comprehensive policy for real AWS integration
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
        "ec2:DescribeInstanceTypes",
        "ec2:DescribeImages",
        "ec2:DescribeSecurityGroups",
        "ec2:DescribeVpcs",
        "ec2:DescribeSubnets",
        "ec2:StartInstances",
        "ec2:StopInstances",
        "ec2:ModifyInstanceAttribute",
        "rds:DescribeDBInstances",
        "rds:DescribeDBClusters",
        "rds:DescribeDBSnapshots",
        "rds:ModifyDBInstance",
        "s3:ListAllMyBuckets",
        "s3:GetBucketLocation",
        "s3:GetBucketEncryption",
        "s3:GetBucketVersioning",
        "s3:GetBucketLogging",
        "s3:PutBucketEncryption",
        "cloudwatch:GetMetricStatistics",
        "cloudwatch:ListMetrics",
        "cloudwatch:PutMetricData",
        "ce:GetCostAndUsage",
        "ce:GetUsageReport",
        "ce:GetReservationCoverage",
        "ce:GetReservationPurchaseRecommendation",
        "bedrock:InvokeModel",
        "bedrock:ListFoundationModels",
        "bedrock:GetFoundationModel",
        "dynamodb:PutItem",
        "dynamodb:GetItem",
        "dynamodb:Query",
        "dynamodb:Scan",
        "dynamodb:UpdateItem",
        "dynamodb:DeleteItem",
        "sns:Publish",
        "sns:CreateTopic",
        "sns:Subscribe",
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "logs:DescribeLogGroups",
        "logs:DescribeLogStreams",
        "sts:GetCallerIdentity",
        "support:DescribeTrustedAdvisorChecks",
        "support:DescribeTrustedAdvisorCheckResult",
        "config:GetComplianceDetailsByConfigRule",
        "config:DescribeConfigRules"
      ],
      "Resource": "*"
    }
  ]
}
EOF

# Create and attach comprehensive policy
aws iam create-policy \
  --policy-name CloudOpsAgentComprehensivePolicy \
  --policy-document file:///tmp/cloudops-policy.json \
  2>/dev/null || log_warning "Comprehensive policy already exists"

aws iam attach-role-policy \
  --role-name CloudOpsAgentExecutionRole \
  --policy-arn arn:aws:iam::$ACCOUNT:policy/CloudOpsAgentComprehensivePolicy \
  2>/dev/null || log_warning "Comprehensive policy already attached"

log_success "IAM role setup completed"

# Wait for role to be available
log_info "Waiting for IAM role to be available..."
sleep 15

# Step 2: Create DynamoDB Tables for Real Data Storage
log_info "Step 2: Creating DynamoDB tables..."

# Create metrics table
aws dynamodb create-table \
  --table-name cloudops-metrics \
  --attribute-definitions \
    AttributeName=resourceId,AttributeType=S \
    AttributeName=timestamp,AttributeType=S \
  --key-schema \
    AttributeName=resourceId,KeyType=HASH \
    AttributeName=timestamp,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST \
  --region $REGION \
  2>/dev/null || log_warning "Metrics table already exists"

# Create decisions table
aws dynamodb create-table \
  --table-name cloudops-decisions \
  --attribute-definitions \
    AttributeName=decisionId,AttributeType=S \
  --key-schema \
    AttributeName=decisionId,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region $REGION \
  2>/dev/null || log_warning "Decisions table already exists"

log_success "DynamoDB tables created"

# Step 3: Deploy Enhanced Lambda Function
log_info "Step 3: Deploying enhanced Lambda function..."

cd infrastructure

# Install dependencies
npm install --silent

# Create enhanced deployment package
mkdir -p dist
cp real-aws-lambda.js dist/
cd dist

# Create package.json for Lambda with additional dependencies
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

# Install Lambda dependencies
npm install --production --silent

# Create deployment zip
zip -r ../lambda-deployment.zip . > /dev/null
cd ..

# Deploy Lambda function with enhanced configuration
aws lambda create-function \
  --function-name cloudops-agent-real \
  --runtime nodejs18.x \
  --role arn:aws:iam::$ACCOUNT:role/CloudOpsAgentExecutionRole \
  --handler real-aws-lambda.handler \
  --zip-file fileb://lambda-deployment.zip \
  --timeout 60 \
  --memory-size 1024 \
  --environment Variables='{"ENVIRONMENT":"production","METRICS_TABLE_NAME":"cloudops-metrics","DECISIONS_TABLE_NAME":"cloudops-decisions","AWS_REGION":"'$REGION'"}' \
  --region $REGION \
  2>/dev/null || aws lambda update-function-code \
     --function-name cloudops-agent-real \
     --zip-file fileb://lambda-deployment.zip \
     --region $REGION > /dev/null

# Update function configuration
aws lambda update-function-configuration \
  --function-name cloudops-agent-real \
  --timeout 60 \
  --memory-size 1024 \
  --environment Variables='{"ENVIRONMENT":"production","METRICS_TABLE_NAME":"cloudops-metrics","DECISIONS_TABLE_NAME":"cloudops-decisions","AWS_REGION":"'$REGION'"}' \
  --region $REGION > /dev/null

log_success "Enhanced Lambda function deployed"

# Step 4: Setup API Gateway with Real Endpoints
log_info "Step 4: Setting up API Gateway..."

# Check if API exists
API_ID=$(aws apigateway get-rest-apis --query "items[?name=='cloudops-agent-real'].id" --output text --region $REGION)

if [ -z "$API_ID" ] || [ "$API_ID" == "None" ]; then
    log_info "Creating new API Gateway..."
    API_ID=$(aws apigateway create-rest-api \
        --name cloudops-agent-real \
        --description "AI CloudOps Agent Real API" \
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
LAMBDA_ARN="arn:aws:lambda:$REGION:$ACCOUNT:function:cloudops-agent-real"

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
    --function-name cloudops-agent-real \
    --statement-id api-gateway-invoke-real \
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

# Step 5: Create SNS Topic for Notifications
log_info "Step 5: Creating SNS topic for notifications..."

TOPIC_ARN=$(aws sns create-topic \
    --name cloudops-agent-notifications \
    --region $REGION \
    --query 'TopicArn' \
    --output text)

log_success "SNS topic created: $TOPIC_ARN"

# Step 6: Update React App Configuration for Real API
log_info "Step 6: Configuring React app for real AWS integration..."

cd ../src/web

# Create production .env file
cat > .env << EOF
REACT_APP_API_BASE_URL=$API_URL
REACT_APP_DEMO_MODE=false
REACT_APP_ENVIRONMENT=production
REACT_APP_AWS_REGION=$REGION
REACT_APP_AWS_ACCOUNT_ID=$ACCOUNT
EOF

# Install React dependencies
npm install --silent

log_success "React app configured for real AWS integration"

# Step 7: Test Real AWS Integration
log_info "Step 7: Testing real AWS integration..."

sleep 10  # Wait for API to be ready

HEALTH_URL="$API_URL/v1/health"
log_info "Testing health endpoint: $HEALTH_URL"

if curl -f -s "$HEALTH_URL" > /dev/null 2>&1; then
    log_success "✅ Real AWS API is responding!"
    
    # Test additional endpoints
    log_info "Testing additional endpoints..."
    
    ACCOUNTS_URL="$API_URL/v1/accounts"
    if curl -f -s "$ACCOUNTS_URL" > /dev/null 2>&1; then
        log_success "✅ Accounts endpoint working"
    fi
    
    RECOMMENDATIONS_URL="$API_URL/v1/recommendations"
    if curl -f -s "$RECOMMENDATIONS_URL" > /dev/null 2>&1; then
        log_success "✅ Recommendations endpoint working"
    fi
    
else
    log_warning "⚠️  API not responding yet (may take a few minutes to initialize)"
fi

# Clean up temporary files
rm -f /tmp/trust-policy.json /tmp/cloudops-policy.json
cd ../../infrastructure
rm -f lambda-deployment.zip
rm -rf dist

cd ..

# Step 8: Enable Bedrock (if available)
log_info "Step 8: Checking Bedrock availability..."

if aws bedrock list-foundation-models --region $REGION > /dev/null 2>&1; then
    log_success "✅ Bedrock is available in your region"
    log_info "AI-powered recommendations will use real Bedrock models"
else
    log_warning "⚠️  Bedrock not available in $REGION. Using fallback AI logic."
fi

# Final summary
echo ""
echo "🎉 Real AI CloudOps Agent deployment completed!"
echo ""
echo "📋 Infrastructure Summary:"
echo "   ✅ IAM Role: CloudOpsAgentExecutionRole"
echo "   ✅ Lambda Function: cloudops-agent-real"
echo "   ✅ API Gateway: $API_URL"
echo "   ✅ DynamoDB Tables: cloudops-metrics, cloudops-decisions"
echo "   ✅ SNS Topic: $TOPIC_ARN"
echo "   ✅ React App: Configured for real AWS data"
echo ""
echo "🔗 Real AWS Endpoints:"
echo "   🏥 Health Check: $API_URL/v1/health"
echo "   📊 Dashboard Metrics: $API_URL/v1/dashboard/metrics"
echo "   🏢 AWS Accounts: $API_URL/v1/accounts"
echo "   💡 Recommendations: $API_URL/v1/recommendations"
echo ""
echo "🚀 Next Steps:"
echo "   1. Start the React app:"
echo "      cd src/web && npm start"
echo ""
echo "   2. Open your browser to: http://localhost:3000"
echo ""
echo "   3. The app will now show REAL AWS data from your account!"
echo ""
echo "📊 What You'll See:"
echo "   ✅ Real EC2, RDS, S3 resource counts"
echo "   ✅ Actual CloudWatch metrics"
echo "   ✅ AI-powered cost optimization recommendations"
echo "   ✅ Real-time AWS service health status"
echo "   ✅ Bedrock-powered intelligent insights (if available)"
echo ""
echo "🔧 Monitoring:"
echo "   - CloudWatch Logs: /aws/lambda/cloudops-agent-real"
echo "   - DynamoDB Tables: cloudops-metrics, cloudops-decisions"
echo "   - API Gateway Logs: Available in CloudWatch"
echo ""
log_success "Real AI CloudOps Agent is ready! 🎉"