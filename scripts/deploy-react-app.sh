#!/bin/bash

# Deploy React AI CloudOps Agent Application
# This script builds and serves the React application

set -e

echo "🚀 Deploying AI CloudOps Agent React Application"
echo "================================================"

# Configuration
PORT=${1:-3000}
BUILD_MODE=${2:-development}

echo "📍 Port: $PORT"
echo "📍 Build Mode: $BUILD_MODE"

# Check prerequisites
echo ""
echo "🔍 Checking prerequisites..."

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed"
    echo "   Install from: https://nodejs.org/"
    exit 1
fi

NODE_VERSION=$(node --version)
echo "✅ Node.js: $NODE_VERSION"

# Check npm
if ! command -v npm &> /dev/null; then
    echo "❌ npm is not installed"
    exit 1
fi

NPM_VERSION=$(npm --version)
echo "✅ npm: $NPM_VERSION"

# Navigate to web directory
cd src/web

# Install dependencies
echo ""
echo "📦 Installing dependencies..."
npm install

if [ $? -ne 0 ]; then
    echo "❌ Failed to install dependencies"
    exit 1
fi

echo "✅ Dependencies installed successfully"

# Set environment variables
echo ""
echo "🔧 Setting up environment..."

# Create .env file if it doesn't exist
if [ ! -f .env ]; then
    cat > .env <<EOF
# React App Configuration
REACT_APP_API_BASE_URL=https://your-api-gateway-url.execute-api.us-east-1.amazonaws.com/dev
REACT_APP_ENVIRONMENT=demo
REACT_APP_VERSION=2.0.0
REACT_APP_BEDROCK_ENABLED=true
REACT_APP_DEMO_MODE=true

# Feature Flags
REACT_APP_ENABLE_AI_AGENT=true
REACT_APP_ENABLE_MOCK_DATA=true
REACT_APP_ENABLE_ANALYTICS=false
EOF
    echo "✅ Created .env file with default configuration"
else
    echo "✅ Using existing .env file"
fi

# Build or start based on mode
if [ "$BUILD_MODE" = "production" ]; then
    echo ""
    echo "🏗️  Building for production..."
    npm run build
    
    if [ $? -ne 0 ]; then
        echo "❌ Build failed"
        exit 1
    fi
    
    echo "✅ Production build completed"
    echo ""
    echo "📁 Build output available in: src/web/build/"
    echo "🌐 To serve the build:"
    echo "   npx serve -s build -l $PORT"
    
    # Optionally serve the build
    read -p "🤔 Would you like to serve the production build now? (y/n): " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        echo "🌐 Starting production server on port $PORT..."
        npx serve -s build -l $PORT
    fi
    
else
    echo ""
    echo "🚀 Starting development server..."
    echo "🌐 The application will open at: http://localhost:$PORT"
    echo ""
    echo "📋 Available features:"
    echo "   🤖 AI Agent Dashboard - Interactive AI testing interface"
    echo "   📊 Real-time Analysis - Simulated Bedrock AI responses"
    echo "   💡 Smart Recommendations - AI-generated optimization suggestions"
    echo "   🔍 Agent Reasoning - Transparent AI decision-making process"
    echo "   📈 Performance Metrics - Infrastructure analysis scores"
    echo ""
    echo "🎯 Demo Highlights:"
    echo "   • Beautiful Material-UI interface with animations"
    echo "   • Mock Amazon Bedrock AI integration"
    echo "   • Realistic AWS infrastructure analysis"
    echo "   • Interactive recommendation approval workflow"
    echo "   • Real-time agent status monitoring"
    echo ""
    echo "⚡ Quick Actions:"
    echo "   1. Click 'Analyze Infrastructure' to trigger AI analysis"
    echo "   2. View generated recommendations with AI reasoning"
    echo "   3. Approve or execute recommendations"
    echo "   4. Monitor agent performance and learning progress"
    echo ""
    echo "🔧 Development Commands:"
    echo "   • npm start - Start development server"
    echo "   • npm run build - Create production build"
    echo "   • npm test - Run test suite"
    echo "   • npm run lint - Check code quality"
    echo ""
    
    # Set the port
    export PORT=$PORT
    
    # Start development server
    npm start
fi

echo ""
echo "🎉 React Application Deployment Complete!"
echo ""
echo "📚 Additional Resources:"
echo "   • API Documentation: docs/api-reference.md"
echo "   • Bedrock Setup: BEDROCK_SETUP_GUIDE.md"
echo "   • Architecture Guide: docs/architecture.md"
echo ""
echo "🆘 Troubleshooting:"
echo "   • Check console for errors: F12 → Console"
echo "   • Verify API connectivity in Network tab"
echo "   • Review environment variables in .env file"
echo "   • Check Node.js version compatibility (>=14.0.0)"