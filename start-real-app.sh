#!/bin/bash

# Start the Real AI CloudOps Agent with AWS Integration
set -e

echo "🚀 Starting Real AI CloudOps Agent Dashboard..."

# Check if we're in the right directory
if [ ! -d "src/web" ]; then
    echo "❌ Please run this script from the project root directory"
    exit 1
fi

cd src/web

# Check if .env file exists and has real API URL
if [ ! -f ".env" ]; then
    echo "❌ No .env file found. Please run ./deploy-real-cloudops.sh first"
    exit 1
fi

# Check if the .env file has a real API URL (not the default)
API_URL=$(grep REACT_APP_API_BASE_URL .env | cut -d '=' -f2)
if [[ "$API_URL" == *"j4mxjtyax5"* ]]; then
    echo "⚠️  Using default API URL. For real AWS integration, run:"
    echo "   ./deploy-real-cloudops.sh"
    echo ""
    echo "Continuing with current configuration..."
fi

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

echo ""
echo "🌐 Starting Real AI CloudOps Agent Dashboard..."
echo "📱 The app will open at: http://localhost:3000"
echo "🔗 API Endpoint: $API_URL"
echo ""
echo "🎯 Real Features Active:"
echo "   ✅ Live AWS resource monitoring"
echo "   ✅ Real CloudWatch metrics"
echo "   ✅ Actual cost analysis"
echo "   ✅ AI-powered recommendations"
echo "   ✅ Bedrock integration (if available)"
echo ""
echo "📊 You'll see real data from your AWS account:"
echo "   • Actual EC2, RDS, S3 resource counts"
echo "   • Live system health status"
echo "   • Real cost optimization opportunities"
echo "   • Security compliance insights"
echo ""
echo "Press Ctrl+C to stop the server"
echo ""

# Start the React development server
npm start