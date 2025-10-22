#!/bin/bash

echo "🚀 Starting AI CloudOps Agent React Demo"
echo "======================================="

# Check if we're in the right directory
if [ ! -d "src/web" ]; then
    echo "❌ Please run this script from the project root directory"
    exit 1
fi

# Navigate to web directory and start
cd src/web

# Create .env file if it doesn't exist
if [ ! -f .env ]; then
    echo "📝 Creating .env file..."
    cat > .env <<EOF
REACT_APP_API_BASE_URL=https://demo-api.cloudops-agent.com/dev
REACT_APP_ENVIRONMENT=demo
REACT_APP_VERSION=2.0.0
REACT_APP_ENABLE_AI_AGENT=true
REACT_APP_ENABLE_MOCK_DATA=true
REACT_APP_BEDROCK_ENABLED=true
REACT_APP_DEMO_MODE=true
REACT_APP_ANIMATIONS=true
EOF
fi

echo "✅ Environment configured"
echo "🌐 Starting React development server..."
echo ""
echo "📋 Demo Features:"
echo "   🤖 AI Agent Dashboard with real-time status"
echo "   💡 Interactive AI recommendations"
echo "   🧠 Transparent AI reasoning display"
echo "   📊 Beautiful analytics and metrics"
echo "   🎨 Smooth animations and responsive design"
echo ""
echo "🎯 Try these actions:"
echo "   1. Click 'Analyze Infrastructure' to trigger AI analysis"
echo "   2. Expand recommendation cards to see AI reasoning"
echo "   3. Test the approval and execution workflows"
echo "   4. View the AI reasoning section for transparency"
echo ""
echo "🔧 The app will open automatically at http://localhost:3000"
echo ""

# Start the development server
npm start