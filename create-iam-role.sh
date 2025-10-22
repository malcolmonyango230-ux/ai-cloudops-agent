#!/bin/bash

# Create IAM role for CloudOps Agent Lambda function
set -e

echo "🔐 Creating IAM role for CloudOps Agent..."

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGION=${AWS_DEFAULT_REGION:-us-east-1}

# Create trust policy
cat > trust-policy.json << EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "lambda.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF

# Create IAM role
aws iam create-role \
  --role-name lambda-execution-role \
  --assume-role-policy-document file://trust-policy.json \
  || echo "Role already exists"

# Attach basic Lambda execution policy
aws iam attach-role-policy \
  --role-name lambda-execution-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole

# Create custom policy for AWS services access
cat > cloudops-policy.json << EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "ec2:DescribeInstances",
        "ec2:DescribeRegions",
        "ec2:DescribeInstanceStatus",
        "rds:DescribeDBInstances",
        "rds:DescribeDBClusters",
        "s3:ListAllMyBuckets",
        "s3:GetBucketLocation",
        "s3:GetBucketEncryption",
        "cloudwatch:GetMetricStatistics",
        "cloudwatch:ListMetrics",
        "ce:GetCostAndUsage",
        "ce:GetUsageReport",
        "bedrock:InvokeModel",
        "bedrock:ListFoundationModels",
        "dynamodb:PutItem",
        "dynamodb:GetItem",
        "dynamodb:Query",
        "dynamodb:Scan",
        "dynamodb:UpdateItem",
        "sns:Publish",
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "*"
    }
  ]
}
EOF

# Create and attach custom policy
aws iam create-policy \
  --policy-name CloudOpsAgentPolicy \
  --policy-document file://cloudops-policy.json \
  || echo "Policy already exists"

aws iam attach-role-policy \
  --role-name lambda-execution-role \
  --policy-arn arn:aws:iam::$ACCOUNT:policy/CloudOpsAgentPolicy \
  || echo "Policy already attached"

# Clean up temporary files
rm -f trust-policy.json cloudops-policy.json

echo "✅ IAM role created successfully!"
echo "🔐 Role ARN: arn:aws:iam::$ACCOUNT:role/lambda-execution-role"

# Wait for role to be available
echo "⏳ Waiting for IAM role to be available..."
sleep 10

echo "✅ IAM setup completed!"