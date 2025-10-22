#!/bin/bash

# Enable Bedrock Model Access Script
# This script enables access to required Bedrock models

set -e

echo "🚀 Enabling Amazon Bedrock Model Access..."

# Required models for CloudOps Agent
MODELS=(
    "anthropic.claude-3-sonnet-20240229-v1:0"
    "anthropic.claude-3-haiku-20240307-v1:0" 
    "anthropic.claude-3-opus-20240229-v1:0"
    "amazon.titan-text-express-v1"
    "amazon.titan-embed-text-v1"
)

REGION=${AWS_REGION:-us-east-1}

echo "📍 Using region: $REGION"

# Function to enable model access
enable_model_access() {
    local model_id=$1
    echo "🔓 Enabling access to model: $model_id"
    
    # Check if model access is already enabled
    if aws bedrock get-foundation-model --model-identifier "$model_id" --region "$REGION" >/dev/null 2>&1; then
        echo "✅ Model $model_id is already accessible"
    else
        echo "❌ Model $model_id is not accessible. Please enable it manually in the AWS Console."
        echo "   Go to: https://console.aws.amazon.com/bedrock/home?region=$REGION#/modelaccess"
        echo "   Enable access to: $model_id"
    fi
}

# Check AWS CLI is configured
if ! aws sts get-caller-identity >/dev/null 2>&1; then
    echo "❌ AWS CLI is not configured or credentials are invalid"
    echo "   Please run: aws configure"
    exit 1
fi

echo "✅ AWS CLI is configured"

# Check if Bedrock is available in the region
if ! aws bedrock list-foundation-models --region "$REGION" >/dev/null 2>&1; then
    echo "❌ Bedrock is not available in region $REGION or you don't have permissions"
    echo "   Please check your region and IAM permissions"
    exit 1
fi

echo "✅ Bedrock is available in region $REGION"

# Enable access to each model
for model in "${MODELS[@]}"; do
    enable_model_access "$model"
done

echo ""
echo "🎉 Bedrock model access check complete!"
echo ""
echo "📋 Next steps:"
echo "   1. If any models show as not accessible, enable them in the AWS Console"
echo "   2. Go to: https://console.aws.amazon.com/bedrock/home?region=$REGION#/modelaccess"
echo "   3. Request access to the required models"
echo "   4. Wait for approval (usually instant for most models)"
echo "   5. Re-run this script to verify access"
echo ""
echo "🚀 Once all models are enabled, your CloudOps Agent will have full AI capabilities!"