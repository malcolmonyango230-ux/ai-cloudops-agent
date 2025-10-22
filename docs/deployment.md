# AI CloudOps Agent Deployment Guide

This document provides comprehensive instructions for deploying the AI CloudOps Agent infrastructure using AWS CDK.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Environment Setup](#environment-setup)
- [Deployment Scripts](#deployment-scripts)
- [Environment Configurations](#environment-configurations)
- [CI/CD Pipeline](#cicd-pipeline)
- [Validation and Testing](#validation-and-testing)
- [Rollback Procedures](#rollback-procedures)
- [Troubleshooting](#troubleshooting)

## Prerequisites

### Required Tools

1. **Node.js** (v18 or later)
   ```bash
   node --version
   ```

2. **AWS CLI** (v2 recommended)
   ```bash
   aws --version
   aws configure
   ```

3. **AWS CDK** (v2)
   ```bash
   npm install -g aws-cdk
   cdk --version
   ```

4. **TypeScript**
   ```bash
   npm install -g typescript
   tsc --version
   ```

### AWS Permissions

The deployment requires the following AWS permissions:

- CloudFormation: Full access
- IAM: Create/manage roles and policies
- Lambda: Full access
- DynamoDB: Full access
- API Gateway: Full access
- Step Functions: Full access
- SNS: Full access
- EventBridge: Full access
- CloudWatch: Full access
- Systems Manager: Parameter Store access

### Environment Variables

Set the following environment variables:

```bash
export AWS_REGION=us-east-1
export AWS_PROFILE=your-profile  # Optional
export ENVIRONMENT=dev           # dev, staging, or prod
```

## Environment Setup

### 1. Clone and Install Dependencies

```bash
git clone <repository-url>
cd ai-cloudops-agent
npm install
```

### 2. Build the Project

```bash
npm run build
```

### 3. Bootstrap CDK (First Time Only)

```bash
npm run bootstrap
# or for specific environment
cdk bootstrap aws://ACCOUNT-ID/REGION
```

## Deployment Scripts

### Quick Deployment

For development environment:
```bash
npm run deploy:dev
```

For staging environment:
```bash
npm run deploy:staging
```

For production environment:
```bash
npm run deploy:prod
```

### Manual Deployment

```bash
# Basic deployment
./scripts/deploy.sh [environment] [region] [skip-build] [dry-run]

# Examples
./scripts/deploy.sh dev us-east-1
./scripts/deploy.sh prod us-west-2 false false
./scripts/deploy.sh staging us-east-1 true true  # Skip build, dry run
```

### Pipeline Deployment

For CI/CD environments:
```bash
./scripts/pipeline-deploy.sh [stage] [branch]

# Examples
./scripts/pipeline-deploy.sh dev feature-branch
./scripts/pipeline-deploy.sh staging main
./scripts/pipeline-deploy.sh prod main
```

## Environment Configurations

### Development Environment

- **File**: `config/environments/dev.json`
- **Automation Level**: APPROVAL_REQUIRED
- **Cost Threshold**: $100
- **Region**: us-east-1
- **Backup**: 7 days retention

### Staging Environment

- **File**: `config/environments/staging.json`
- **Automation Level**: APPROVAL_REQUIRED
- **Cost Threshold**: $500
- **Region**: us-east-1
- **Backup**: 7 days retention

### Production Environment

- **File**: `config/environments/prod.json`
- **Automation Level**: FULL
- **Cost Threshold**: $1000
- **Region**: us-east-1
- **Backup**: 30 days retention, cross-region replication

### Custom Configuration

To create a custom environment configuration:

1. Copy an existing configuration file
2. Modify the values as needed
3. Deploy using the custom environment name

```bash
cp config/environments/dev.json config/environments/custom.json
# Edit custom.json
./scripts/deploy.sh custom us-east-1
```

## CI/CD Pipeline

### GitHub Actions Workflow

The project includes a comprehensive GitHub Actions workflow (`.github/workflows/deploy.yml`) that:

1. **Runs Tests**: Unit tests, integration tests, security scans
2. **Deploys to Dev**: On feature branches and develop branch
3. **Deploys to Staging**: On main branch
4. **Deploys to Production**: Manual approval required
5. **Validates Deployments**: Automated validation after each deployment
6. **Handles Rollbacks**: Automatic cleanup on failures

### Required Secrets

Configure the following secrets in your GitHub repository:

```
AWS_ACCESS_KEY_ID_DEV
AWS_SECRET_ACCESS_KEY_DEV
AWS_ACCESS_KEY_ID_STAGING
AWS_SECRET_ACCESS_KEY_STAGING
AWS_ACCESS_KEY_ID_PROD
AWS_SECRET_ACCESS_KEY_PROD
SLACK_WEBHOOK (optional)
```

### Branch Strategy

- **feature/***: Deploys to development environment
- **develop**: Deploys to development environment
- **main**: Deploys to staging, then production (with approval)

## Validation and Testing

### Automated Validation

After deployment, run validation tests:

```bash
npm run validate:dev
npm run validate:staging
npm run validate:prod
```

### Manual Validation Script

```bash
./scripts/validate-deployment.sh [environment] [region]
```

### Validation Checks

The validation script checks:

- ✅ CloudFormation stack status
- ✅ DynamoDB tables creation and status
- ✅ Lambda functions deployment and state
- ✅ Step Functions workflows
- ✅ SNS topics configuration
- ✅ API Gateway endpoints
- ✅ EventBridge rules
- ✅ IAM permissions
- ✅ Configuration parameters
- ✅ Resource tagging

### Health Checks

Test the deployed API:

```bash
# Get API URL from stack outputs
API_URL=$(aws cloudformation describe-stacks \
  --stack-name CloudOpsAgent-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiGatewayUrl`].OutputValue' \
  --output text)

# Test health endpoint
curl "${API_URL}v1/health"
```

## Rollback Procedures

### Automatic Rollback

For failed deployments, the system automatically attempts rollback:

```bash
npm run rollback:dev
npm run rollback:staging
npm run rollback:prod
```

### Manual Rollback

```bash
./scripts/rollback.sh [environment] [region] [stack-name]

# Examples
./scripts/rollback.sh dev us-east-1
./scripts/rollback.sh prod us-west-2 CloudOpsAgent-prod
```

### Rollback Options

1. **Rollback to Previous Version**: Recommended for most cases
2. **Destroy Stack Completely**: For complete cleanup
3. **Cancel Rollback**: If you want to investigate first

### Emergency Rollback

For production emergencies:

```bash
# Quick rollback to last known good state
aws cloudformation cancel-update-stack --stack-name CloudOpsAgent-prod --region us-east-1

# Or complete destruction (use with extreme caution)
./scripts/rollback.sh prod us-east-1
# Select option 2 when prompted
```

## Troubleshooting

### Common Issues

#### 1. CDK Bootstrap Issues

```bash
# Error: Need to perform AWS CDK bootstrap
cdk bootstrap aws://$(aws sts get-caller-identity --query Account --output text)/us-east-1
```

#### 2. Permission Denied

```bash
# Check AWS credentials
aws sts get-caller-identity

# Check IAM permissions
aws iam simulate-principal-policy \
  --policy-source-arn $(aws sts get-caller-identity --query Arn --output text) \
  --action-names cloudformation:CreateStack \
  --resource-arns "*"
```

#### 3. Stack Already Exists

```bash
# Check existing stacks
aws cloudformation list-stacks --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE

# Delete existing stack if needed
aws cloudformation delete-stack --stack-name CloudOpsAgent-dev
```

#### 4. Lambda Function Timeout

```bash
# Check Lambda logs
aws logs describe-log-groups --log-group-name-prefix /aws/lambda/CloudOpsAgent

# View recent logs
aws logs filter-log-events \
  --log-group-name /aws/lambda/CloudOpsAgent-dev-BedrockAgent \
  --start-time $(date -d '1 hour ago' +%s)000
```

#### 5. API Gateway 5xx Errors

```bash
# Check API Gateway logs
aws logs filter-log-events \
  --log-group-name API-Gateway-Execution-Logs_$(API_ID)/dev \
  --start-time $(date -d '1 hour ago' +%s)000
```

### Debug Mode

Enable debug mode for detailed logging:

```bash
export CDK_DEBUG=true
export AWS_SDK_LOAD_CONFIG=1
export AWS_SDK_JS_SUPPRESS_MAINTENANCE_MODE_MESSAGE=1

./scripts/deploy.sh dev us-east-1
```

### Getting Help

1. **Check CloudFormation Events**:
   ```bash
   aws cloudformation describe-stack-events --stack-name CloudOpsAgent-dev
   ```

2. **Review CloudWatch Logs**:
   ```bash
   aws logs describe-log-groups --log-group-name-prefix /aws/lambda/CloudOpsAgent
   ```

3. **Validate CDK Synthesis**:
   ```bash
   cdk synth --context environment=dev
   ```

4. **Check Resource Status**:
   ```bash
   aws cloudformation describe-stack-resources --stack-name CloudOpsAgent-dev
   ```

### Support Contacts

- **Development Issues**: Create an issue in the repository
- **Production Issues**: Contact the DevOps team immediately
- **Security Issues**: Follow the security incident response procedure

## Best Practices

### Security

1. **Use least-privilege IAM policies**
2. **Enable CloudTrail logging**
3. **Encrypt all data at rest and in transit**
4. **Regularly rotate access keys**
5. **Use AWS Secrets Manager for sensitive data**

### Performance

1. **Monitor Lambda cold starts**
2. **Optimize DynamoDB read/write capacity**
3. **Use CloudWatch dashboards for monitoring**
4. **Set up appropriate alarms**

### Cost Optimization

1. **Use DynamoDB on-demand billing for variable workloads**
2. **Set up cost alerts**
3. **Regularly review unused resources**
4. **Use appropriate Lambda memory settings**

### Reliability

1. **Deploy to multiple regions for production**
2. **Implement proper error handling**
3. **Use Step Functions for workflow orchestration**
4. **Set up comprehensive monitoring**

## Maintenance

### Regular Tasks

1. **Update dependencies monthly**
2. **Review and rotate secrets quarterly**
3. **Update CDK version regularly**
4. **Review CloudWatch logs weekly**
5. **Test disaster recovery procedures quarterly**

### Monitoring

- **CloudWatch Dashboards**: Monitor key metrics
- **CloudWatch Alarms**: Alert on anomalies
- **AWS X-Ray**: Trace request flows
- **Cost Explorer**: Monitor spending

### Backup and Recovery

- **DynamoDB**: Point-in-time recovery enabled
- **Lambda**: Code stored in S3
- **Configuration**: Stored in Parameter Store
- **Infrastructure**: CDK templates in version control