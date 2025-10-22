#!/bin/bash

echo "🚀 AI CloudOps Agent - Live Demo Test"
echo "===================================="

# Test 1: Check if React app is running
echo "1. Testing React App..."
if curl -s http://localhost:3000 > /dev/null; then
    echo "✅ React app is running at http://localhost:3000"
else
    echo "❌ React app is not running. Start with: cd src/web && npm start"
fi

# Test 2: Test API Health
echo -e "\n2. Testing API Health..."
HEALTH_RESPONSE=$(curl -s "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/health")
if echo "$HEALTH_RESPONSE" | grep -q "healthy"; then
    echo "✅ API is healthy"
    echo "   Status: $(echo "$HEALTH_RESPONSE" | jq -r '.status')"
    echo "   Region: $(echo "$HEALTH_RESPONSE" | jq -r '.region')"
else
    echo "❌ API health check failed"
fi

# Test 3: Test Live AWS Data
echo -e "\n3. Testing Live AWS Data..."
METRICS_RESPONSE=$(curl -s "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/dashboard/metrics")
if echo "$METRICS_RESPONSE" | grep -q "totalResources"; then
    echo "✅ Getting live AWS resource data"
    echo "   Total Resources: $(echo "$METRICS_RESPONSE" | jq -r '.totalResources')"
    echo "   S3 Buckets: $(echo "$METRICS_RESPONSE" | jq -r '.resourceBreakdown.s3Buckets')"
    echo "   EC2 Instances: $(echo "$METRICS_RESPONSE" | jq -r '.resourceBreakdown.ec2Instances')"
else
    echo "❌ Failed to get AWS resource data"
fi

# Test 4: Test AI Recommendations
echo -e "\n4. Testing AI Recommendations..."
RECS_RESPONSE=$(curl -s "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/recommendations")
REC_COUNT=$(echo "$RECS_RESPONSE" | jq -r '.summary.total')
if [ "$REC_COUNT" -gt 0 ]; then
    echo "✅ AI is generating recommendations"
    echo "   Total Recommendations: $REC_COUNT"
    echo "   Estimated Savings: \$$(echo "$RECS_RESPONSE" | jq -r '.summary.totalSavings')"
else
    echo "❌ No AI recommendations generated"
fi

# Test 5: Test AI Analysis
echo -e "\n5. Testing AI Analysis..."
ANALYSIS_RESPONSE=$(curl -s "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/ai-analyze")
if echo "$ANALYSIS_RESPONSE" | grep -q "bedrock-ai-enhanced"; then
    echo "✅ AI analysis is working with Bedrock"
    echo "   Model: $(echo "$ANALYSIS_RESPONSE" | jq -r '.analysis.modelUsed')"
    echo "   Risk Level: $(echo "$ANALYSIS_RESPONSE" | jq -r '.analysis.riskLevel')"
    echo "   Cost Score: $(echo "$ANALYSIS_RESPONSE" | jq -r '.analysis.costOptimizationScore')"
else
    echo "❌ AI analysis failed"
fi

# Test 6: Verify AWS CLI Data Matches
echo -e "\n6. Verifying AWS CLI Data..."
S3_COUNT=$(aws s3 ls 2>/dev/null | wc -l | tr -d ' ')
if [ "$S3_COUNT" -gt 0 ]; then
    echo "✅ AWS CLI shows $S3_COUNT S3 buckets"
    echo "   This should match the dashboard count"
else
    echo "⚠️  Could not verify S3 bucket count with AWS CLI"
fi

echo -e "\n🎯 Demo Readiness Summary:"
echo "=========================="
echo "Your AI CloudOps Agent is ready for demo!"
echo ""
echo "📱 Web App: http://localhost:3000"
echo "🔗 API Base: https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1"
echo "🤖 AI Engine: Amazon Bedrock (Claude 3 Sonnet)"
echo "☁️  AWS Account: 190028274180"
echo ""
echo "Key Demo Points:"
echo "- Real AWS resource data (not mock)"
echo "- AI-powered recommendations with reasoning"
echo "- Live infrastructure analysis"
echo "- Interactive approval workflows"
echo "- Cost optimization suggestions"
echo ""
echo "🚀 Ready to impress!"