#!/bin/bash

echo "🌐 Creating Public URL for your AI CloudOps Agent..."

# Check if ngrok is installed
if ! command -v ngrok &> /dev/null; then
    echo "Installing ngrok..."
    
    # For macOS
    if [[ "$OSTYPE" == "darwin"* ]]; then
        if command -v brew &> /dev/null; then
            brew install ngrok/ngrok/ngrok
        else
            echo "Please install Homebrew first: https://brew.sh/"
            echo "Then run: brew install ngrok/ngrok/ngrok"
            exit 1
        fi
    else
        echo "Please install ngrok from: https://ngrok.com/download"
        exit 1
    fi
fi

echo "Starting production server and creating public tunnel..."

# Start the production server in background
cd src/web
serve -s build -p 3000 &
SERVER_PID=$!

# Wait for server to start
sleep 3

# Create public tunnel
echo "Creating public tunnel with ngrok..."
ngrok http 3000 &
NGROK_PID=$!

echo ""
echo "🎉 Your AI CloudOps Agent is now publicly accessible!"
echo ""
echo "📋 Access Information:"
echo "   🔗 Local URL: http://localhost:3000"
echo "   🔗 Network URL: http://192.168.100.34:3000"
echo "   🌐 Public URL: Check the ngrok terminal for the public HTTPS URL"
echo ""
echo "⚠️  Note: The public URL will be active as long as this script is running."
echo "   Press Ctrl+C to stop the public tunnel."
echo ""

# Wait for user to stop
wait $NGROK_PID

# Clean up
kill $SERVER_PID 2>/dev/null || true
echo "Public tunnel stopped."