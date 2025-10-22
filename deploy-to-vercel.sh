#!/bin/bash

# Deploy React App to Vercel
set -e

echo "🚀 Deploying to Vercel..."

# Check if Vercel CLI is installed
if ! command -v vercel &> /dev/null; then
    echo "Installing Vercel CLI..."
    npm install -g vercel
fi

cd src/web

# Deploy to Vercel
echo "Deploying to Vercel..."
vercel --prod

echo ""
echo "🎉 Your app is now deployed to Vercel!"
echo "Check the output above for your public URL."