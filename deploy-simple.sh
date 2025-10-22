#!/bin/bash

# Simple deployment script for AI CloudOps Agent
set -e

echo "🚀 Deploying AI CloudOps Agent..."

# Check if AWS CLI is configured
if ! aws sts get-caller-identity &> /dev/null; then
    echo "❌ AWS credentials not configured. Please run 'aws configure' first."
    exit 1
fi

# Get current account and region
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGION=${AWS_DEFAULT_REGION:-us-east-1}

echo "📍 Deploying to Account: $ACCOUNT, Region: $REGION"

# Install dependencies
echo "📦 Installing dependencies..."
cd infrastructure
npm install

# Deploy the simple Lambda function
echo "🔧 Deploying Lambda function..."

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
npm install --production

# Create deployment zip
zip -r ../lambda-deployment.zip .
cd ..

# Deploy Lambda function
aws lambda create-function \
  --function-name cloudops-agent-api \
  --runtime nodejs18.x \
  --role arn:aws:iam::$ACCOUNT:role/lambda-execution-role \
  --handler real-aws-lambda.handler \
  --zip-file fileb://lambda-deployment.zip \
  --timeout 30 \
  --memory-size 256 \
  --environment Variables='{ENVIRONMENT=dev}' \
  --region $REGION \
  || aws lambda update-function-code \
     --function-name cloudops-agent-api \
     --zip-file fileb://lambda-deployment.zip \
     --region $REGION

echo "✅ Lambda function deployed successfully!"

# Create API Gateway (if it doesn't exist)
echo "🌐 Setting up API Gateway..."

# Check if API exists
API_ID=$(aws apigateway get-rest-apis --query "items[?name=='cloudops-agent-api'].id" --output text --region $REGION)

if [ -z "$API_ID" ] || [ "$API_ID" == "None" ]; then
    echo "Creating new API Gateway..."
    API_ID=$(aws apigateway create-rest-api \
        --name cloudops-agent-api \
        --description "AI CloudOps Agent API" \
        --query 'id' \
        --output text \
        --region $REGION)
    echo "Created API with ID: $API_ID"
else
    echo "Using existing API with ID: $API_ID"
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
    echo "Created v1 resource with ID: $V1_RESOURCE_ID"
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
    echo "Created proxy resource with ID: $PROXY_RESOURCE_ID"
fi

# Create ANY method
aws apigateway put-method \
    --rest-api-id $API_ID \
    --resource-id $PROXY_RESOURCE_ID \
    --http-method ANY \
    --authorization-type NONE \
    --region $REGION \
    || echo "Method already exists"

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
    || echo "Integration already exists"

# Add Lambda permission for API Gateway
aws lambda add-permission \
    --function-name cloudops-agent-api \
    --statement-id api-gateway-invoke \
    --action lambda:InvokeFunction \
    --principal apigateway.amazonaws.com \
    --source-arn "arn:aws:execute-api:$REGION:$ACCOUNT:$API_ID/*/*" \
    --region $REGION \
    || echo "Permission already exists"

# Deploy API
aws apigateway create-deployment \
    --rest-api-id $API_ID \
    --stage-name prod \
    --region $REGION

# Get API URL
API_URL="https://$API_ID.execute-api.$REGION.amazonaws.com/prod"

echo "✅ API Gateway deployed successfully!"
echo "🌐 API URL: $API_URL"

# Test the API
echo "🧪 Testing API..."
curl -s "$API_URL/v1/health" | jq . || echo "API test completed (jq not available for formatting)"

echo ""
echo "🎉 Deployment completed successfully!"
echo "📋 Summary:"
echo "   - Lambda Function: cloudops-agent-api"
echo "   - API Gateway: $API_URL"
echo "   - Health Check: $API_URL/v1/health"
echo ""
echo "🔧 Next steps:"
echo "   1. Update your React app's API_BASE_URL to: $API_URL"
echo "   2. Test the endpoints: /v1/health, /v1/recommendations, /v1/accounts"
echo "   3. Configure IAM roles for proper AWS service access"

cd ..