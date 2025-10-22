#!/bin/bash

# Start the AI CloudOps Agent React application
set -e

echo "🚀 Starting AI CloudOps Agent Dashboard..."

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

# Check if .env file exists
if [ ! -f ".env" ]; then
    echo "⚠️  No .env file found. Creating default configuration..."
    cat > .env << EOF
REACT_APP_API_BASE_URL=https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod
REACT_APP_DEMO_MODE=false
REACT_APP_ENVIRONMENT=dev
EOF
    echo "✅ Created .env file with default settings"
fi

echo "🌐 Starting development server..."
echo "📱 The app will open at: http://localhost:3000"
echo "🔗 API Endpoint: $(grep REACT_APP_API_BASE_URL .env | cut -d '=' -f2)"
echo ""
echo "Press Ctrl+C to stop the server"
echo ""

# Start the React development server
npm start