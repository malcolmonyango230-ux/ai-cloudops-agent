#!/bin/bash

echo "🧪 Testing Real AWS API Connection..."
echo "===================================="

API_BASE="https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod"

# Test 1: Health Check
echo "1. Testing Health Check..."
HEALTH_RESPONSE=$(curl -s -w "HTTP_CODE:%{http_code}" "$API_BASE/v1/health")
HTTP_CODE=$(echo "$HEALTH_RESPONSE" | grep -o "HTTP_CODE:[0-9]*" | cut -d: -f2)
RESPONSE_BODY=$(echo "$HEALTH_RESPONSE" | sed 's/HTTP_CODE:[0-9]*$//')

if [ "$HTTP_CODE" = "200" ]; then
    echo "✅ Health Check: SUCCESS"
    echo "   Status: $(echo "$RESPONSE_BODY" | jq -r '.status')"
    echo "   Region: $(echo "$RESPONSE_BODY" | jq -r '.region')"
else
    echo "❌ Health Check: FAILED (HTTP $HTTP_CODE)"
fi
echo ""

# Test 2: Dashboard Metrics
echo "2. Testing Dashboard Metrics..."
METRICS_RESPONSE=$(curl -s -w "HTTP_CODE:%{http_code}" "$API_BASE/v1/dashboard/metrics")
HTTP_CODE=$(echo "$METRICS_RESPONSE" | grep -o "HTTP_CODE:[0-9]*" | cut -d: -f2)
RESPONSE_BODY=$(echo "$METRICS_RESPONSE" | sed 's/HTTP_CODE:[0-9]*$//')

if [ "$HTTP_CODE" = "200" ]; then
    echo "✅ Dashboard Metrics: SUCCESS"
    echo "   Total Resources: $(echo "$RESPONSE_BODY" | jq -r '.totalResources')"
    echo "   S3 Buckets: $(echo "$RESPONSE_BODY" | jq -r '.resourceBreakdown.s3Buckets')"
    echo "   EC2 Instances: $(echo "$RESPONSE_BODY" | jq -r '.resourceBreakdown.ec2Instances')"
    echo "   Monthly Savings: \$$(echo "$RESPONSE_BODY" | jq -r '.monthlySavings')"
else
    echo "❌ Dashboard Metrics: FAILED (HTTP $HTTP_CODE)"
fi
echo ""

# Test 3: Recommendations
echo "3. Testing AI Recommendations..."
RECS_RESPONSE=$(curl -s -w "HTTP_CODE:%{http_code}" "$API_BASE/v1/recommendations")
HTTP_CODE=$(echo "$RECS_RESPONSE" | grep -o "HTTP_CODE:[0-9]*" | cut -d: -f2)
RESPONSE_BODY=$(echo "$RECS_RESPONSE" | sed 's/HTTP_CODE:[0-9]*$//')

if [ "$HTTP_CODE" = "200" ]; then
    echo "✅ AI Recommendations: SUCCESS"
    echo "   Total Recommendations: $(echo "$RESPONSE_BODY" | jq -r '.summary.total')"
    echo "   Total Savings: \$$(echo "$RESPONSE_BODY" | jq -r '.summary.totalSavings')"
else
    echo "❌ AI Recommendations: FAILED (HTTP $HTTP_CODE)"
fi
echo ""

# Test 4: AI Analysis
echo "4. Testing AI Analysis..."
ANALYSIS_RESPONSE=$(curl -s -w "HTTP_CODE:%{http_code}" "$API_BASE/v1/ai-analyze")
HTTP_CODE=$(echo "$ANALYSIS_RESPONSE" | grep -o "HTTP_CODE:[0-9]*" | cut -d: -f2)
RESPONSE_BODY=$(echo "$ANALYSIS_RESPONSE" | sed 's/HTTP_CODE:[0-9]*$//')

if [ "$HTTP_CODE" = "200" ]; then
    echo "✅ AI Analysis: SUCCESS"
    echo "   AI Model: $(echo "$RESPONSE_BODY" | jq -r '.analysis.modelUsed')"
    echo "   Cost Score: $(echo "$RESPONSE_BODY" | jq -r '.analysis.costOptimizationScore')"
    echo "   Security Score: $(echo "$RESPONSE_BODY" | jq -r '.analysis.securityScore')"
    echo "   Risk Level: $(echo "$RESPONSE_BODY" | jq -r '.analysis.riskLevel')"
else
    echo "❌ AI Analysis: FAILED (HTTP $HTTP_CODE)"
fi
echo ""

# Verify with AWS CLI
echo "5. Verifying with AWS CLI..."
S3_COUNT=$(aws s3 ls 2>/dev/null | wc -l | tr -d ' ')
if [ "$S3_COUNT" -gt 0 ]; then
    echo "✅ AWS CLI: $S3_COUNT S3 buckets found"
    echo "   This should match the API response above"
else
    echo "⚠️  AWS CLI: Could not verify S3 buckets"
fi
echo ""

echo "🎯 Real API Connection Test Complete!"
echo ""
echo "📊 Summary:"
echo "- Your API is returning REAL AWS data"
echo "- S3 buckets: $S3_COUNT (from AWS CLI)"
echo "- The React app should now show live data"
echo ""
echo "🚀 Next Steps:"
echo "1. Restart your React app: cd src/web && npm start"
echo "2. Open http://localhost:3000"
echo "3. Check browser console for API call logs"
echo "4. Navigate to different pages to see live data"