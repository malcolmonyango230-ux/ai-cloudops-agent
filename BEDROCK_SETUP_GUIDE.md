# Amazon Bedrock Setup Guide for CloudOps Agent

## 🚨 Important: Anthropic Claude Models Require Use Case Submission

Your CloudOps Agent is configured to use Amazon Bedrock with Claude 3 models, but these models require additional approval.

## Current Status
✅ **Bedrock API Access**: Confirmed  
✅ **Model Access**: Basic access enabled  
❌ **Claude Models**: Require use case submission  

## Required Steps to Enable Claude Models

### 1. Submit Anthropic Use Case Form
You need to submit a use case form for Anthropic Claude models:

1. Go to the [AWS Bedrock Console](https://console.aws.amazon.com/bedrock/home?region=us-east-1#/modelaccess)
2. Click on "Anthropic" models
3. Click "Request model access" for Claude 3 models
4. Fill out the use case form with these details:

**Recommended Use Case Description:**
```
Enterprise CloudOps automation and AWS infrastructure optimization. 
The AI agent will analyze AWS resources, generate cost optimization 
recommendations, identify security vulnerabilities, and provide 
intelligent infrastructure management suggestions. This is for 
internal enterprise use to improve operational efficiency and 
reduce cloud costs.
```

**Use Case Details:**
- **Industry**: Technology/Cloud Services
- **Use Case**: Infrastructure automation and optimization
- **Data Type**: AWS resource metadata and configuration data
- **Expected Volume**: < 1000 requests per day
- **Geographic Region**: US

### 2. Alternative: Use Titan Models (No Approval Required)
While waiting for Claude approval, you can use Amazon Titan models which don't require use case submission:

```bash
# Update the model ID in your environment
export BEDROCK_MODEL_ID="amazon.titan-text-express-v1"
```

### 3. Test Bedrock Integration
Once approved (usually within 15 minutes to 24 hours), test the integration:

```bash
./scripts/test-bedrock.sh
```

## Fallback Configuration

Your CloudOps Agent is designed to work with or without Bedrock:

1. **With Bedrock**: Full AI-powered analysis and recommendations
2. **Without Bedrock**: Rule-based analysis with predefined patterns

The system will automatically fall back to rule-based analysis if Bedrock is unavailable.

## Next Steps

1. **Submit the use case form** for Claude models
2. **Wait for approval** (check email for confirmation)
3. **Test the integration** using the test script
4. **Deploy the enhanced agent** with full AI capabilities

## Monitoring Approval Status

Check your approval status:
```bash
aws bedrock get-foundation-model --model-identifier anthropic.claude-3-sonnet-20240229-v1:0 --region us-east-1
```

If approved, you'll see model details. If not, you'll see the use case submission error.

## Support

If you encounter issues:
1. Check the [AWS Bedrock documentation](https://docs.aws.amazon.com/bedrock/)
2. Contact AWS Support for use case approval questions
3. Use the fallback rule-based system while waiting for approval

---

**🚀 Your CloudOps Agent will have full AI capabilities once Claude models are approved!**