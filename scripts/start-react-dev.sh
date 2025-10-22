#!/bin/bash

# Start React Development Server for AI CloudOps Agent
# This script starts the React app in development mode

set -e

echo "🚀 Starting AI CloudOps Agent React Development Server"
echo "====================================================="

# Configuration
API_URL=${1:-"http://localhost:3001/v1"}

echo "🌐 API URL: $API_URL"

# Navigate to web directory
cd src/web

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed"
    echo "   Please install Node.js 16+ from https://nodejs.org/"
    exit 1
fi

echo "✅ Node.js is available"

# Install dependencies if needed
if [ ! -d "node_modules" ]; then
    echo ""
    echo "📦 Installing dependencies..."
    npm install
fi

# Create development environment file
echo ""
echo "⚙️ Creating development environment configuration..."
cat > .env.development.local <<EOF
REACT_APP_API_BASE_URL=$API_URL
REACT_APP_ENVIRONMENT=development
REACT_APP_ENABLE_BEDROCK=true
REACT_APP_ENABLE_REAL_TIME=true
EOF

echo "✅ Development environment configured"

# Start the development server
echo ""
echo "🚀 Starting React development server..."
echo "   The app will open at http://localhost:3000"
echo "   Press Ctrl+C to stop the server"
echo ""

npm start