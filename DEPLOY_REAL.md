# 🚀 Deploy Real AI CloudOps Agent

This guide will help you deploy the complete AI CloudOps Agent with real AWS integration, not just mock data.

## 🎯 What You'll Get

After deployment, you'll have:
- ✅ **Real AWS Resource Monitoring**: Live data from your EC2, RDS, S3 resources
- ✅ **AI-Powered Recommendations**: Bedrock-powered cost optimization suggestions
- ✅ **Live Metrics**: Real CloudWatch data and performance insights
- ✅ **Cost Analysis**: Actual AWS spending and optimization opportunities
- ✅ **Security Insights**: Real compliance and security recommendations
- ✅ **Automated Actions**: Ability to implement recommendations (with approval)

## 🔧 Prerequisites

Before deploying, ensure you have:

1. **AWS CLI configured** with appropriate permissions:
   ```bash
   aws configure
   aws sts get-caller-identity  # Should show your account info
   ```

2. **Node.js 18+** installed:
   ```bash
   node --version  # Should be 18+
   npm --version   # Should be 8+
   ```

3. **AWS Permissions**: Your AWS user/role needs permissions for:
   - IAM (create roles and policies)
   - Lambda (create and manage functions)
   - API Gateway (create and manage APIs)
   - DynamoDB (create tables)
   - EC2, RDS, S3 (read access for monitoring)
   - CloudWatch (metrics access)
   - Bedrock (if available in your region)

## 🚀 One-Command Deployment

Deploy everything with a single command:

```bash
./deploy-real-cloudops.sh
```

This script will:
1. ✅ Create IAM roles with comprehensive AWS permissions
2. ✅ Set up DynamoDB tables for real data storage
3. ✅ Deploy Lambda function with enhanced AWS integration
4. ✅ Configure API Gateway with real endpoints
5. ✅ Set up SNS topics for notifications
6. ✅ Configure React app for production use
7. ✅ Test all endpoints and verify connectivity
8. ✅ Enable Bedrock AI (if available in your region)

## 🖥️ Start the Real Dashboard

After deployment completes:

```bash
./start-real-app.sh
```

Then open your browser to: `http://localhost:3000`

## 📊 What You'll See

### Real AWS Data Dashboard
- **Live Resource Counts**: Actual EC2 instances, RDS databases, S3 buckets from your account
- **Real Metrics**: CloudWatch CPU, memory, network data
- **Cost Analysis**: Actual AWS spending and optimization opportunities
- **Health Status**: Real-time service health from your AWS environment

### AI-Powered Recommendations
- **Cost Optimization**: "Downsize underutilized t3.large instance i-1234567890abcdef0"
- **Security**: "Enable encryption on S3 bucket 'my-data-bucket'"
- **Performance**: "Add RDS read replica for high-traffic database"
- **Compliance**: "Enable CloudTrail in us-west-2 region"

### Interactive Features
- **Approve/Reject**: Review and approve AI recommendations
- **Real-time Updates**: Live data refresh from AWS APIs
- **Multi-Account**: Manage resources across multiple AWS accounts
- **Audit Trail**: Complete history of all actions and decisions

## 🔍 Verify Real Integration

### Test API Endpoints
```bash
# Get your API URL from deployment output, then test:
API_URL="https://your-api-id.execute-api.us-east-1.amazonaws.com/prod"

# Health check
curl $API_URL/v1/health

# Real AWS account info
curl $API_URL/v1/accounts

# Live recommendations
curl $API_URL/v1/recommendations

# Dashboard metrics
curl $API_URL/v1/dashboard/metrics
```

### Check AWS Resources
```bash
# Verify Lambda function
aws lambda get-function --function-name cloudops-agent-real

# Check DynamoDB tables
aws dynamodb list-tables --query 'TableNames[?contains(@, `cloudops`)]'

# Verify API Gateway
aws apigateway get-rest-apis --query 'items[?name==`cloudops-agent-real`]'
```

## 🎛️ Configuration Options

### Environment Variables
The React app uses these environment variables:
```bash
REACT_APP_API_BASE_URL=https://your-api-id.execute-api.us-east-1.amazonaws.com/prod
REACT_APP_DEMO_MODE=false
REACT_APP_ENVIRONMENT=production
REACT_APP_AWS_REGION=us-east-1
REACT_APP_AWS_ACCOUNT_ID=123456789012
```

### AWS Lambda Configuration
The Lambda function uses these environment variables:
```bash
ENVIRONMENT=production
METRICS_TABLE_NAME=cloudops-metrics
DECISIONS_TABLE_NAME=cloudops-decisions
AWS_REGION=us-east-1
```

## 🔒 Security & Permissions

### IAM Role: CloudOpsAgentExecutionRole
The deployment creates a comprehensive IAM role with permissions for:
- **Monitoring**: EC2, RDS, S3, CloudWatch read access
- **AI**: Bedrock model invocation
- **Storage**: DynamoDB read/write
- **Actions**: Limited EC2/RDS modification capabilities
- **Notifications**: SNS publishing

### Data Storage
- **DynamoDB Tables**: Encrypted at rest, pay-per-request billing
- **API Gateway**: HTTPS only, CORS enabled
- **Lambda Logs**: CloudWatch with retention policies

## 🧪 Testing with Real Resources

### Deploy Test Resources
To see the system in action, deploy some AWS resources:

```bash
# Create a test EC2 instance
aws ec2 run-instances \
  --image-id ami-0abcdef1234567890 \
  --instance-type t3.micro \
  --key-name your-key-name \
  --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=CloudOps-Test}]'

# Create a test S3 bucket
aws s3 mb s3://your-unique-test-bucket-name

# Create a test RDS instance (optional)
aws rds create-db-instance \
  --db-instance-identifier cloudops-test-db \
  --db-instance-class db.t3.micro \
  --engine mysql \
  --master-username admin \
  --master-user-password YourPassword123 \
  --allocated-storage 20
```

The AI CloudOps Agent will automatically discover and analyze these resources!

## 📈 Expected AI Recommendations

With real AWS resources, you'll see recommendations like:

### Cost Optimization
- "EC2 instance i-1234567890abcdef0 has 5% average CPU utilization. Downsize from t3.medium to t3.small to save $15/month"
- "RDS instance cloudops-test-db is idle 90% of the time. Consider stopping during off-hours"

### Security
- "S3 bucket 'your-test-bucket' lacks server-side encryption. Enable AES-256 encryption"
- "Security group sg-12345678 allows SSH (port 22) from 0.0.0.0/0. Restrict to specific IP ranges"

### Performance
- "RDS instance experiencing high connection count. Consider enabling connection pooling"
- "EC2 instance showing memory pressure. Upgrade to memory-optimized instance type"

## 🔧 Troubleshooting

### API Not Responding
```bash
# Check Lambda function logs
aws logs tail /aws/lambda/cloudops-agent-real --follow

# Test Lambda function directly
aws lambda invoke --function-name cloudops-agent-real --payload '{}' response.json
cat response.json
```

### No Resources Showing
- Ensure you have EC2/RDS/S3 resources in your account
- Check IAM permissions for the Lambda execution role
- Verify the Lambda function can access AWS services

### Bedrock Not Available
- Bedrock is only available in certain regions (us-east-1, us-west-2, etc.)
- You may need to request access to Bedrock models
- The system will work with fallback AI logic if Bedrock isn't available

### Permission Errors
```bash
# Check IAM role exists
aws iam get-role --role-name CloudOpsAgentExecutionRole

# Check attached policies
aws iam list-attached-role-policies --role-name CloudOpsAgentExecutionRole
```

## 🎯 Next Steps

After successful deployment:

1. **Explore the Dashboard**: See real AWS resource data
2. **Review Recommendations**: Check AI-generated optimization suggestions
3. **Test Approvals**: Try approving/rejecting recommendations
4. **Monitor Costs**: Track actual savings from implemented recommendations
5. **Scale Up**: Add more AWS accounts and environments

## 🆘 Support

If you encounter issues:
1. Check the deployment logs for specific error messages
2. Verify AWS credentials and permissions
3. Test individual components (Lambda, API Gateway, DynamoDB)
4. Review CloudWatch logs for detailed error information

The real AI CloudOps Agent provides powerful insights into your actual AWS infrastructure! 🚀