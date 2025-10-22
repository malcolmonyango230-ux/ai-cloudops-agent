#!/bin/bash

echo "🚀 Starting AI CloudOps Agent Demo"
echo ""

# Check if we're in the right directory
if [ ! -f "demo.html" ]; then
    echo "❌ demo.html not found. Please run this script from the project root directory."
    exit 1
fi

echo "📋 Available Demo Options:"
echo ""
echo "1. 🌐 Simple HTML Demo (Recommended)"
echo "   - Open demo.html in your browser"
echo "   - No installation required"
echo "   - Shows live data from your deployed API"
echo ""
echo "2. ⚛️  React Demo (Advanced)"
echo "   - Full React application with Material-UI"
echo "   - Requires Node.js and npm install"
echo "   - More interactive features"
echo ""

read -p "Choose demo type (1 or 2): " choice

case $choice in
    1)
        echo ""
        echo "🌐 Opening Simple HTML Demo..."
        echo ""
        echo "📍 Demo URL: file://$(pwd)/demo.html"
        echo ""
        echo "🔗 Your API Endpoints:"
        echo "   Health: https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod/v1/health"
        echo "   Recommendations: https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod/v1/recommendations"
        echo "   Accounts: https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod/v1/accounts"
        echo ""
        
        # Try to open in default browser
        if command -v open &> /dev/null; then
            open demo.html
        elif command -v xdg-open &> /dev/null; then
            xdg-open demo.html
        elif command -v start &> /dev/null; then
            start demo.html
        else
            echo "Please open demo.html in your web browser manually"
        fi
        
        echo "✅ Demo should now be open in your browser!"
        echo ""
        echo "🎯 Demo Features:"
        echo "   - Real-time system health monitoring"
        echo "   - AI-generated cost optimization recommendations"
        echo "   - AWS account overview with metrics"
        echo "   - Interactive charts and dashboards"
        echo "   - Auto-refresh every 30 seconds"
        ;;
        
    2)
        echo ""
        echo "⚛️  Setting up React Demo..."
        
        if [ ! -d "src/web/node_modules" ]; then
            echo "📦 Installing React dependencies..."
            cd src/web && npm install
            cd ../..
        fi
        
        echo ""
        echo "🚀 Starting React development server..."
        echo "   This will open http://localhost:3000 in your browser"
        echo ""
        echo "🔗 API Configuration:"
        echo "   The React app is configured to use your deployed API"
        echo "   Base URL: https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod/v1"
        echo ""
        
        cd src/web && npm start
        ;;
        
    *)
        echo "❌ Invalid choice. Please run the script again and choose 1 or 2."
        exit 1
        ;;
esac