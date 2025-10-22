#!/bin/bash

# Test Bedrock Integration Script
# This script tests the Bedrock integration for CloudOps Agent

set -e

REGION=${AWS_REGION:-us-east-1}
MODEL_ID="amazon.titan-text-express-v1"

echo "🧪 Testing Bedrock Integration..."
echo "📍 Region: $REGION"
echo "🤖 Model: $MODEL_ID"

# First, test if we can list foundation models
echo "🔍 Testing Bedrock API access..."
if aws bedrock list-foundation-models --region "$REGION" >/dev/null 2>&1; then
    echo "✅ Bedrock API access confirmed"
else
    echo "❌ Cannot access Bedrock API"
    exit 1
fi

# Test model invocation with a simple prompt
echo "📤 Testing model invocation..."

# Create the request payload file for Titan
cat > request_body.json <<'EOF'
{
  "inputText": "Hello! Please respond with a brief message confirming you are working correctly.",
  "textGenerationConfig": {
    "maxTokenCount": 500,
    "temperature": 0.1,
    "topP": 0.9
  }
}
EOF

# Encode to base64 for AWS CLI
base64 -i request_body.json -o request_body_encoded.json

echo "🔄 Invoking Bedrock model..."

# Invoke the model
if aws bedrock-runtime invoke-model \
    --region "$REGION" \
    --model-id "$MODEL_ID" \
    --content-type "application/json" \
    --accept "application/json" \
    --body file://request_body_encoded.json \
    response.json >/dev/null 2>&1; then
    
    echo "✅ Bedrock model invocation successful!"
    echo ""
    echo "📋 Response received and saved to response.json"
    
    # Show file size to confirm we got a response
    if [ -f response.json ]; then
        SIZE=$(wc -c < response.json)
        echo "📊 Response size: $SIZE bytes"
        
        # Try to show a snippet of the response
        echo "📄 Response preview:"
        head -c 200 response.json
        echo "..."
    fi
    
    echo ""
    echo "🎉 Bedrock integration is working correctly!"
else
    echo "❌ Bedrock model invocation failed"
    echo "   Check your model access permissions and try again"
    exit 1
fi

# Clean up
rm -f response.json request_body.json request_body_encoded.json

echo ""
echo "✅ All Bedrock tests passed!"
echo "🚀 Your CloudOps Agent is ready for AI-powered operations!"