# AI CloudOps Agent - Live Demo Guide

## 🚀 How to Demonstrate Your AI Agent is Working

### 1. **Live Web Application Demo**

**Start the App:**
```bash
cd src/web
npm start
```

**Navigate to:** http://localhost:3000

**Key Pages to Show:**

#### A. Dashboard Page
- Shows **real AWS resource counts** (3 S3 buckets, 0 EC2, 0 RDS)
- Displays **live metrics** from your AWS account
- Updates in real-time when you refresh

#### B. AI Agent Page (`/ai-agent`)
- Click **"Analyze Infrastructure"** button
- Watch the AI analyze your actual AWS resources
- See **AI-generated recommendations** with confidence scores
- Shows **risk assessment** and **cost optimization scores**

#### C. Recommendations Page
- View all AI recommendations
- See **priority levels** (Critical, High, Medium, Low)
- Each recommendation shows **estimated savings**
- **Approval workflow** for executing recommendations

### 2. **API Endpoints Demo**

Test the live APIs directly:

```bash
# Health Check - Shows system status
curl -X GET "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/health"

# Live AWS Resource Data
curl -X GET "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/dashboard/metrics"

# AI-Generated Recommendations
curl -X GET "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/recommendations"

# AI Analysis with Bedrock
curl -X GET "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/ai-analyze"
```

### 3. **AWS Console Verification**

**Prove it's using real AWS data:**

1. **Check S3 Buckets:**
   ```bash
   aws s3 ls
   ```
   Compare count with dashboard (should show 3 buckets)

2. **Check EC2 Instances:**
   ```bash
   aws ec2 describe-instances --query 'Reservations[*].Instances[?State.Name==`running`]'
   ```
   Should show 0 running instances (matches dashboard)

3. **Check RDS Instances:**
   ```bash
   aws rds describe-db-instances --query 'DBInstances[?DBInstanceStatus==`available`]'
   ```
   Should show 0 instances (matches dashboard)

### 4. **AI Features Demonstration**

#### A. **Amazon Bedrock Integration**
- The agent uses **Claude 3 Sonnet** model
- Generates intelligent recommendations based on your actual infrastructure
- Provides **reasoning** for each recommendation

#### B. **Real-time Analysis**
- Click "Analyze Infrastructure" in the AI Agent page
- Watch it scan your AWS account in real-time
- See **confidence scores** and **risk assessments**

#### C. **Intelligent Recommendations**
Current recommendations include:
- S3 Lifecycle Policies (Cost Optimization)
- AWS Config Rules (Security)
- CloudTrail Setup (Compliance)
- GuardDuty Activation (Threat Detection)

### 5. **Live Data Proof Points**

**Show these specific details that prove it's live:**

1. **Exact Resource Counts:**
   - Dashboard shows exactly 3 S3 buckets (your actual count)
   - 0 EC2 instances (your actual count)
   - 0 RDS instances (your actual count)

2. **Real Timestamps:**
   - All API responses show current timestamps
   - "Last Updated" fields show real-time data

3. **Account-Specific Data:**
   - Uses your actual AWS Account ID: `190028274180`
   - Region: `us-east-1`
   - Real S3 bucket names in recommendations

### 6. **Interactive Demo Script**

**Follow this script for a complete demo:**

1. **"Let me show you our live AI CloudOps Agent..."**
   - Open http://localhost:3000
   - Point out the real resource counts on dashboard

2. **"This is connected to real AWS APIs..."**
   - Show the API calls in browser dev tools
   - Demonstrate the live API endpoints with curl

3. **"Watch the AI analyze our infrastructure..."**
   - Go to AI Agent page
   - Click "Analyze Infrastructure"
   - Explain the AI reasoning and confidence scores

4. **"Here are intelligent recommendations..."**
   - Show the recommendations with priorities
   - Explain cost savings and risk assessments
   - Demonstrate the approval workflow

5. **"Let's verify it's using real data..."**
   - Run AWS CLI commands to show actual resources
   - Compare with dashboard numbers

### 7. **Key Differentiators to Highlight**

✅ **Real AWS Integration** - Not mock data
✅ **AI-Powered Analysis** - Uses Amazon Bedrock
✅ **Live Resource Scanning** - Real-time infrastructure analysis
✅ **Intelligent Recommendations** - Context-aware suggestions
✅ **Risk Assessment** - Automated priority and confidence scoring
✅ **Cost Optimization** - Actual savings calculations
✅ **Security Compliance** - Best practice recommendations

### 8. **Technical Architecture Demo**

**Show the complete stack:**
- **Frontend:** React app with Material-UI
- **Backend:** AWS Lambda with Node.js
- **AI Engine:** Amazon Bedrock (Claude 3 Sonnet)
- **APIs:** AWS SDK for real resource data
- **Infrastructure:** API Gateway, DynamoDB, SNS

### 9. **Troubleshooting Demo Issues**

If something doesn't work:

1. **Check Lambda Function:**
   ```bash
   aws lambda get-function --function-name cloudops-agent-real
   ```

2. **Check API Gateway:**
   ```bash
   curl -I https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/health
   ```

3. **Check React App:**
   - Ensure it's running on http://localhost:3000
   - Check browser console for errors

### 10. **Demo Success Metrics**

**Your demo is successful when you show:**
- ✅ Live AWS resource data in dashboard
- ✅ AI recommendations with reasoning
- ✅ Real-time analysis capabilities
- ✅ API responses with current timestamps
- ✅ Matching data between AWS CLI and dashboard
- ✅ Interactive approval workflows
- ✅ Cost optimization suggestions

---

## 🎯 **Quick Demo Checklist**

- [ ] Start React app (http://localhost:3000)
- [ ] Show dashboard with real resource counts
- [ ] Navigate to AI Agent page
- [ ] Click "Analyze Infrastructure"
- [ ] Show AI recommendations with reasoning
- [ ] Test API endpoints with curl
- [ ] Verify data with AWS CLI commands
- [ ] Demonstrate approval workflow
- [ ] Highlight AI-powered features

**Your AI CloudOps Agent is fully operational and ready to impress!** 🚀