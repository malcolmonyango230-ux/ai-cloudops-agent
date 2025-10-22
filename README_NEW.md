# 🤖 AI CloudOps Agent

An intelligent AWS infrastructure management system that uses Amazon Bedrock AI to automatically optimize cloud resources, reduce costs, and prevent downtime through autonomous decision-making and remediation actions.

## ✨ Features

- **🔍 Real-time AWS Resource Monitoring**: Continuously monitors EC2, RDS, Lambda, S3, and other AWS services
- **💰 AI-Powered Cost Optimization**: Uses Amazon Bedrock to identify and implement cost-saving opportunities
- **📈 Autonomous Scaling**: Automatically scales resources based on demand patterns and performance metrics
- **🛠️ Intelligent Issue Detection**: Detects and automatically fixes common infrastructure issues
- **👥 Human-in-the-Loop Workflows**: Configurable approval processes for high-impact changes
- **🧠 Learning and Adaptation**: Continuously improves decision-making based on historical outcomes
- **🔒 Security and Compliance**: Maintains security best practices while performing automated operations
- **🏢 Multi-Account Support**: Manages resources across multiple AWS accounts and environments

## 🏗️ Architecture

The system is built using a serverless, event-driven architecture on AWS:

- **🤖 Amazon Bedrock**: AI reasoning engine for intelligent decision-making
- **⚡ AWS Lambda**: Serverless compute for data collection and action execution
- **🗄️ Amazon DynamoDB**: Storage for metrics, decisions, and configurations
- **🔄 AWS Step Functions**: Orchestration of complex workflows
- **🌐 Amazon API Gateway**: RESTful API for management and monitoring
- **📢 Amazon SNS**: Notifications and approval workflows
- **📅 AWS EventBridge**: Event-driven automation triggers
- **💻 React Dashboard**: Web interface for monitoring and management

## 🚀 Quick Start

### Prerequisites

- ✅ AWS CLI configured with appropriate permissions
- ✅ Node.js 18+ and npm
- ✅ AWS account with access to Bedrock, EC2, RDS, and other services

### 🎯 One-Command Setup

Run the automated setup script to deploy everything:

```bash
./setup-cloudops-agent.sh
```

This script will:
1. ✅ Create necessary IAM roles and policies
2. ✅ Deploy the Lambda function with real AWS integration
3. ✅ Set up API Gateway with proper routing
4. ✅ Configure the React app with the correct API endpoints
5. ✅ Test the deployment and provide you with URLs

### 🖥️ Start the Dashboard

After setup completes, start the web dashboard:

```bash
./start-app.sh
```

Then open your browser to `http://localhost:3000`

## 📊 What You'll See

### Real AWS Data Dashboard
- **📈 Live Metrics**: Real resource counts from your AWS account
- **💡 AI Recommendations**: Bedrock-powered optimization suggestions
- **🏥 Health Monitoring**: System status and service health
- **💰 Cost Analysis**: Potential savings and optimization opportunities

### Sample Features Working Out of the Box
- ✅ **Health Check**: `/v1/health` endpoint with real AWS service status
- ✅ **Resource Discovery**: Automatic detection of EC2, RDS, S3 resources
- ✅ **Cost Optimization**: AI-powered recommendations for underutilized resources
- ✅ **Security Analysis**: Detection of misconfigurations and vulnerabilities
- ✅ **Real-time Updates**: Live data from your AWS environment

## 🔧 Configuration

### Environment Setup

The system automatically configures itself, but you can customize settings in `src/web/.env`:

```bash
REACT_APP_API_BASE_URL=https://your-api-id.execute-api.us-east-1.amazonaws.com/prod
REACT_APP_DEMO_MODE=false
REACT_APP_ENVIRONMENT=dev
```

### AWS Permissions

The setup script creates an IAM role with these permissions:
- 📊 **Monitoring**: CloudWatch, EC2, RDS, S3 read access
- 🤖 **AI**: Bedrock model invocation
- 💾 **Storage**: DynamoDB for metrics and decisions
- 📢 **Notifications**: SNS for alerts and approvals

## 🎮 Usage

### 🖥️ Web Dashboard

Navigate through the dashboard to:
- **📊 Dashboard**: Overview of your AWS infrastructure
- **💡 Recommendations**: AI-generated optimization suggestions
- **⚙️ Configuration**: System settings and thresholds
- **🏢 Accounts**: Multi-account management
- **🔄 Workflows**: Approval processes and automation

### 🔗 API Endpoints

Test the API directly:

```bash
# Health check
curl https://your-api-id.execute-api.us-east-1.amazonaws.com/prod/v1/health

# Get recommendations
curl https://your-api-id.execute-api.us-east-1.amazonaws.com/prod/v1/recommendations

# Account information
curl https://your-api-id.execute-api.us-east-1.amazonaws.com/prod/v1/accounts
```

## 🧪 Testing with Real Data

### Deploy Sample Resources

To see the system in action, deploy some AWS resources:

```bash
# Create a test EC2 instance
aws ec2 run-instances --image-id ami-0abcdef1234567890 --instance-type t3.micro --key-name your-key

# Create an S3 bucket
aws s3 mb s3://your-test-bucket-name

# The system will automatically discover and analyze these resources
```

### View AI Recommendations

The system will generate recommendations like:
- 💰 **Cost Optimization**: "Downsize underutilized EC2 instances"
- 🔒 **Security**: "Enable S3 bucket encryption"
- 📈 **Performance**: "Add RDS read replicas for high-traffic databases"
- ✅ **Compliance**: "Enable CloudTrail logging"

## 🛠️ Development

### Project Structure

```
├── 🤖 src/lambda/           # AI agent and AWS integration
├── 💻 src/web/              # React dashboard
├── 🏗️ infrastructure/       # AWS infrastructure code
├── ⚙️ config/               # Environment configurations
├── 📜 scripts/              # Deployment scripts
└── 📚 docs/                 # Documentation
```

### Local Development

```bash
# Install dependencies
npm install

# Start the React app in development mode
cd src/web && npm start

# The app will connect to your deployed AWS infrastructure
```

## 🔍 Monitoring & Debugging

### CloudWatch Logs

Monitor the Lambda function:
```bash
aws logs tail /aws/lambda/cloudops-agent-api --follow
```

### API Testing

Test endpoints directly:
```bash
# Test health
curl -v https://your-api-id.execute-api.us-east-1.amazonaws.com/prod/v1/health

# Test with verbose output
curl -v -H "Content-Type: application/json" https://your-api-id.execute-api.us-east-1.amazonaws.com/prod/v1/recommendations
```

## 🚨 Troubleshooting

### Common Issues

1. **🔴 API Gateway 403 Errors**
   - Check IAM role permissions
   - Verify Lambda function exists and is properly configured

2. **🔴 No Resources Showing**
   - Deploy some EC2/RDS/S3 resources in your account
   - Check AWS credentials and region settings

3. **🔴 Bedrock Access Denied**
   - Enable Bedrock in your AWS region
   - Request access to Claude models if needed

4. **🔴 React App Not Loading Data**
   - Check the API URL in `.env` file
   - Verify CORS settings in API Gateway

### Debug Steps

1. **Check AWS Credentials**:
   ```bash
   aws sts get-caller-identity
   ```

2. **Test Lambda Function**:
   ```bash
   aws lambda invoke --function-name cloudops-agent-api --payload '{}' response.json
   cat response.json
   ```

3. **Check API Gateway**:
   ```bash
   aws apigateway get-rest-apis --query 'items[?name==`cloudops-agent-api`]'
   ```

## 🎯 Next Steps

After setup, you can:

1. **🔧 Customize Thresholds**: Adjust cost and performance thresholds
2. **📧 Set Up Notifications**: Configure SNS topics for alerts
3. **👥 Add Approval Workflows**: Set up human approval for high-impact changes
4. **📊 Create Dashboards**: Build custom CloudWatch dashboards
5. **🤖 Enable Auto-Execution**: Allow the system to automatically implement low-risk recommendations

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test with real AWS resources
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

---

## 🎉 Success!

If you've followed the setup, you now have:
- ✅ A fully functional AI CloudOps Agent
- ✅ Real AWS data integration
- ✅ Beautiful React dashboard
- ✅ AI-powered recommendations
- ✅ Cost optimization insights

**🚀 Ready to optimize your AWS infrastructure with AI!**