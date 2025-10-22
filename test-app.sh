#!/bin/bash

# Test the AI CloudOps Agent app with minimal setup
set -e

echo "🧪 Testing AI CloudOps Agent App..."

cd src/web

# Backup original App.tsx
if [ -f "src/App.tsx" ]; then
    cp src/App.tsx src/App-Original.tsx
    echo "📋 Backed up original App.tsx"
fi

# Use the simple version
cp src/App-Simple.tsx src/App.tsx
echo "🔄 Using simplified App.tsx for testing"

# Ensure .env exists
if [ ! -f ".env" ]; then
    cat > .env << EOF
REACT_APP_API_BASE_URL=https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod
REACT_APP_DEMO_MODE=false
REACT_APP_ENVIRONMENT=dev
EOF
    echo "⚙️ Created .env file"
fi

# Install dependencies if needed
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

echo ""
echo "🚀 Starting test version of AI CloudOps Agent..."
echo "📱 The app will open at: http://localhost:3000"
echo "🧪 This is a minimal test version to verify the app works"
echo ""
echo "If this works, we can then restore the full version!"
echo ""

# Start the app
npm start