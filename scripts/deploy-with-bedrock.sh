#!/bin/bash

# Deploy CloudOps Agent with Bedrock Integration
# This script deploys the full AI-powered CloudOps Agent

set -e

echo "🚀 Deploying AI CloudOps Agent with Amazon Bedrock Integration"
echo "=============================================================="

# Configuration
ENVIRONMENT=${1:-dev}
REGION=${AWS_REGION:-us-east-1}

echo "📍 Environment: $ENVIRONMENT"
echo "📍 Region: $REGION"

# Check prerequisites
echo ""
echo "🔍 Checking prerequisites..."

# Check AWS CLI
if ! command -v aws &> /dev/null; then
    echo "❌ AWS CLI is not installed"
    exit 1
fi

# Check CDK
if ! command -v cdk &> /dev/null; then
    echo "❌ AWS CDK is not installed"
    echo "   Install with: npm install -g aws-cdk"
    exit 1
fi

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed"
    exit 1
fi

echo "✅ Prerequisites check passed"

# Check AWS credentials
echo ""
echo "🔐 Checking AWS credentials..."
if ! aws sts get-caller-identity >/dev/null 2>&1; then
    echo "❌ AWS credentials not configured"
    echo "   Run: aws configure"
    exit 1
fi

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
echo "✅ AWS Account: $ACCOUNT_ID"

# Test Bedrock access
echo ""
echo "🤖 Testing Bedrock access..."
if ! aws bedrock list-foundation-models --region "$REGION" >/dev/null 2>&1; then
    echo "❌ Cannot access Bedrock in region $REGION"
    echo "   Check your region and IAM permissions"
    exit 1
fi

echo "✅ Bedrock access confirmed"

# Test Titan model (no use case required)
echo ""
echo "🧪 Testing Titan model access..."
if ./scripts/test-bedrock.sh >/dev/null 2>&1; then
    echo "✅ Titan model access confirmed"
    BEDROCK_MODEL="amazon.titan-text-express-v1"
else
    echo "⚠️  Titan model test failed, will use fallback mode"
    BEDROCK_MODEL="fallback"
fi

# Install dependencies
echo ""
echo "📦 Installing dependencies..."
npm install

# Build TypeScript
echo ""
echo "🔨 Building TypeScript..."
npm run build

# Bootstrap CDK (if needed)
echo ""
echo "🏗️  Bootstrapping CDK..."
cdk bootstrap aws://$ACCOUNT_ID/$REGION

# Deploy infrastructure
echo ""
echo "🚀 Deploying infrastructure..."
cdk deploy CloudOpsAgentStack \
    --context environment=$ENVIRONMENT \
    --context bedrockModel=$BEDROCK_MODEL \
    --require-approval never \
    --outputs-file cdk-outputs.json

if [ $? -ne 0 ]; then
    echo "❌ CDK deployment failed"
    exit 1
fi

echo "✅ Infrastructure deployed successfully"

# Extract outputs
if [ -f cdk-outputs.json ]; then
    API_URL=$(cat cdk-outputs.json | jq -r '.CloudOpsAgentStack.ApiGatewayUrl // empty')
    if [ -n "$API_URL" ]; then
        echo "🌐 API Gateway URL: $API_URL"
        
        # Update demo file with real API URL
        sed -i.bak "s|https://your-api-gateway-url.execute-api.us-east-1.amazonaws.com/dev|$API_URL|g" demo-ai-agent.html
        echo "✅ Demo file updated with API URL"
    fi
fi

# Test deployment
echo ""
echo "🧪 Testing deployment..."
sleep 10  # Wait for API to be ready

if [ -n "$API_URL" ]; then
    if curl -s "$API_URL/v1/health" >/dev/null; then
        echo "✅ API health check passed"
    else
        echo "⚠️  API health check failed (may need more time to initialize)"
    fi
fi

# Create demo data
echo ""
echo "📊 Creating demo data..."
if [ -n "$API_URL" ]; then
    # Trigger initial analysis
    curl -s -X POST "$API_URL/v1/agent/analyze" >/dev/null || echo "⚠️  Initial analysis trigger failed"
fi

echo ""
echo "🎉 Deployment Complete!"
echo "======================"
echo ""
echo "📋 Deployment Summary:"
echo "   Environment: $ENVIRONMENT"
echo "   Region: $REGION"
echo "   Bedrock Model: $BEDROCK_MODEL"
if [ -n "$API_URL" ]; then
    echo "   API URL: $API_URL"
fi
echo ""
echo "🌐 Demo URLs:"
echo "   Local Demo: file://$(pwd)/demo-ai-agent.html"
echo "   Enhanced Demo: file://$(pwd)/demo.html"
echo ""
echo "📚 Next Steps:"
echo "   1. Open demo-ai-agent.html in your browser"
echo "   2. Click 'Analyze Infrastructure' to see AI in action"
echo "   3. View AI recommendations and reasoning"
echo "   4. Check BEDROCK_SETUP_GUIDE.md for Claude model setup"
echo ""
echo "🔧 Management Commands:"
echo "   Health Check: curl $API_URL/v1/health"
echo "   Analyze: curl -X POST $API_URL/v1/agent/analyze"
echo "   Recommendations: curl $API_URL/v1/agent/recommendations"
echo ""
echo "🚀 Your AI CloudOps Agent is ready!"