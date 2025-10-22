#!/bin/bash

# Deploy React App to AWS S3 + CloudFront
set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

echo "🚀 Deploying React App to AWS S3 + CloudFront..."

# Get AWS account info
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGION=${AWS_DEFAULT_REGION:-us-east-1}

# Generate unique bucket name
BUCKET_NAME="cloudops-agent-web-${ACCOUNT}-${REGION}"

log_info "Account: $ACCOUNT, Region: $REGION"
log_info "Bucket Name: $BUCKET_NAME"

# Step 1: Create S3 bucket for static website hosting
log_info "Step 1: Creating S3 bucket for static website hosting..."

aws s3 mb s3://$BUCKET_NAME --region $REGION 2>/dev/null || log_warning "Bucket already exists"

# Configure bucket for static website hosting
aws s3 website s3://$BUCKET_NAME --index-document index.html --error-document index.html

# Create bucket policy for public read access
cat > /tmp/bucket-policy.json << EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::$BUCKET_NAME/*"
    }
  ]
}
EOF

# Apply bucket policy
aws s3api put-bucket-policy --bucket $BUCKET_NAME --policy file:///tmp/bucket-policy.json

# Disable block public access
aws s3api put-public-access-block \
  --bucket $BUCKET_NAME \
  --public-access-block-configuration \
  "BlockPublicAcls=false,IgnorePublicAcls=false,BlockPublicPolicy=false,RestrictPublicBuckets=false"

log_success "S3 bucket configured for static website hosting"

# Step 2: Build and upload React app
log_info "Step 2: Building and uploading React app..."

cd src/web

# Ensure we have the production build
if [ ! -d "build" ]; then
    log_info "Building React app..."
    npm run build
fi

# Upload to S3
aws s3 sync build/ s3://$BUCKET_NAME --delete

log_success "React app uploaded to S3"

# Step 3: Create CloudFront distribution (optional but recommended)
log_info "Step 3: Creating CloudFront distribution..."

# Create CloudFront distribution config
cat > /tmp/cloudfront-config.json << EOF
{
  "CallerReference": "cloudops-agent-$(date +%s)",
  "Comment": "CloudOps Agent Web Distribution",
  "DefaultRootObject": "index.html",
  "Origins": {
    "Quantity": 1,
    "Items": [
      {
        "Id": "S3-$BUCKET_NAME",
        "DomainName": "$BUCKET_NAME.s3-website-$REGION.amazonaws.com",
        "CustomOriginConfig": {
          "HTTPPort": 80,
          "HTTPSPort": 443,
          "OriginProtocolPolicy": "http-only"
        }
      }
    ]
  },
  "DefaultCacheBehavior": {
    "TargetOriginId": "S3-$BUCKET_NAME",
    "ViewerProtocolPolicy": "redirect-to-https",
    "TrustedSigners": {
      "Enabled": false,
      "Quantity": 0
    },
    "ForwardedValues": {
      "QueryString": false,
      "Cookies": {
        "Forward": "none"
      }
    },
    "MinTTL": 0,
    "Compress": true
  },
  "Enabled": true,
  "PriceClass": "PriceClass_100"
}
EOF

# Create CloudFront distribution
DISTRIBUTION_ID=$(aws cloudfront create-distribution \
  --distribution-config file:///tmp/cloudfront-config.json \
  --query 'Distribution.Id' \
  --output text 2>/dev/null || echo "")

if [ -n "$DISTRIBUTION_ID" ]; then
    log_success "CloudFront distribution created: $DISTRIBUTION_ID"
    
    # Get CloudFront domain name
    CLOUDFRONT_DOMAIN=$(aws cloudfront get-distribution \
      --id $DISTRIBUTION_ID \
      --query 'Distribution.DomainName' \
      --output text)
    
    log_info "CloudFront domain: $CLOUDFRONT_DOMAIN"
else
    log_warning "CloudFront distribution creation skipped or failed"
fi

# Clean up temp files
rm -f /tmp/bucket-policy.json /tmp/cloudfront-config.json

cd ../..

# Get S3 website URL
S3_WEBSITE_URL="http://$BUCKET_NAME.s3-website-$REGION.amazonaws.com"

# Final summary
echo ""
echo "🎉 React App Successfully Deployed to AWS!"
echo ""
echo "📋 Deployment Summary:"
echo "   ✅ S3 Bucket: $BUCKET_NAME"
echo "   ✅ Static Website Hosting: Enabled"
echo "   ✅ Public Access: Configured"
if [ -n "$DISTRIBUTION_ID" ]; then
echo "   ✅ CloudFront Distribution: $DISTRIBUTION_ID"
fi
echo ""
echo "🌐 Your Public URLs:"
echo "   🔗 S3 Website URL: $S3_WEBSITE_URL"
if [ -n "$CLOUDFRONT_DOMAIN" ]; then
echo "   🔗 CloudFront URL: https://$CLOUDFRONT_DOMAIN (may take 10-15 minutes to be ready)"
fi
echo ""
echo "🚀 Your modernized AI CloudOps Agent is now publicly accessible!"
echo ""
if [ -n "$CLOUDFRONT_DOMAIN" ]; then
echo "⏰ Note: CloudFront distribution may take 10-15 minutes to fully deploy."
echo "    Use the S3 URL immediately, CloudFront URL once ready."
fi
echo ""
log_success "Deployment completed! 🎉"