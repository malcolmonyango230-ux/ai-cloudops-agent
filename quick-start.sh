#!/bin/bash

# Quick start script for AI CloudOps Agent
set -e

echo "🚀 Quick Starting AI CloudOps Agent Dashboard..."

# Check if we're in the right directory
if [ ! -d "src/web" ]; then
    echo "❌ Please run this script from the project root directory"
    exit 1
fi

cd src/web

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Ensure .env file exists
if [ ! -f ".env" ]; then
    echo "⚙️ Creating .env file..."
    cat > .env << EOF
REACT_APP_API_BASE_URL=https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod
REACT_APP_DEMO_MODE=false
REACT_APP_ENVIRONMENT=dev
EOF
fi

echo ""
echo "🎉 Starting AI CloudOps Agent Dashboard..."
echo "📱 The app will open at: http://localhost:3000"
echo "📊 Dashboard will show sample data and attempt to connect to real AWS APIs"
echo ""
echo "💡 Features you'll see:"
echo "   ✅ Real-time dashboard with metrics"
echo "   ✅ AI-powered recommendations"
echo "   ✅ Resource monitoring"
echo "   ✅ System health status"
echo ""
echo "Press Ctrl+C to stop the server"
echo ""

# Start the React development server
npm start