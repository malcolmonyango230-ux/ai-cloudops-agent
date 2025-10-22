# AI CloudOps Agent - Troubleshooting Real AWS Connection

## 🔍 **Issue: "It's not connecting to a real account"**

### **Quick Diagnosis**

1. **Run the connection test:**
   ```bash
   ./test-real-connection.sh
   ```

2. **Check the React app diagnostics:**
   - Start the app: `cd src/web && npm start`
   - Open: http://localhost:3000/diagnostics
   - Look for test results and error messages

### **Common Issues & Solutions**

#### **1. App Shows Mock Data Instead of Real Data**

**Symptoms:**
- Dashboard shows generic numbers (like 12 resources, $450 savings)
- Browser console shows "Using fallback data"
- Diagnostics page shows API failures

**Solution:**
```bash
# Check environment variables
cat src/web/.env

# Should show:
# REACT_APP_DEMO_MODE=false
# REACT_APP_ENVIRONMENT=production
```

**Fix if needed:**
```bash
# Update .env file
echo "REACT_APP_DEMO_MODE=false" > src/web/.env
echo "REACT_APP_ENVIRONMENT=production" >> src/web/.env
echo "REACT_APP_API_BASE_URL=https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod" >> src/web/.env
```

#### **2. API Gateway Not Responding**

**Symptoms:**
- Connection test fails with HTTP errors
- Browser shows network errors
- API calls timeout

**Diagnosis:**
```bash
# Test API directly
curl -v "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/health"
```

**Solutions:**
1. **Check Lambda function exists:**
   ```bash
   aws lambda get-function --function-name cloudops-agent-real
   ```

2. **Redeploy if needed:**
   ```bash
   cd infrastructure
   zip -r lambda-deployment.zip real-aws-lambda.js
   aws lambda update-function-code --function-name cloudops-agent-real --zip-file fileb://lambda-deployment.zip
   ```

#### **3. Lambda Function Errors**

**Symptoms:**
- API returns 500 errors
- Lambda logs show errors
- Some endpoints work, others don't

**Diagnosis:**
```bash
# Check Lambda logs
aws logs describe-log-streams --log-group-name "/aws/lambda/cloudops-agent-real" --order-by LastEventTime --descending --max-items 1

# Get recent logs
aws logs get-log-events --log-group-name "/aws/lambda/cloudops-agent-real" --log-stream-name "STREAM_NAME_FROM_ABOVE"
```

**Solutions:**
1. **Check Lambda permissions:**
   ```bash
   aws iam get-role --role-name CloudOpsAgentExecutionRole
   ```

2. **Update Lambda with latest code:**
   ```bash
   cd infrastructure
   aws lambda update-function-code --function-name cloudops-agent-real --zip-file fileb://lambda-deployment.zip
   ```

#### **4. AWS Permissions Issues**

**Symptoms:**
- API works but returns empty data
- Lambda logs show "Access Denied" errors
- Some AWS services work, others don't

**Solution:**
```bash
# Check current AWS credentials
aws sts get-caller-identity

# Test S3 access
aws s3 ls

# Test EC2 access
aws ec2 describe-instances

# Test RDS access
aws rds describe-db-instances
```

#### **5. Browser CORS Issues**

**Symptoms:**
- Browser console shows CORS errors
- API works in curl but not in browser
- Network tab shows preflight failures

**Solution:**
The Lambda function already includes CORS headers. If still having issues:

1. **Clear browser cache**
2. **Try incognito mode**
3. **Check browser console for specific CORS errors**

### **Step-by-Step Verification Process**

#### **Step 1: Verify AWS CLI Access**
```bash
# Should show your account ID
aws sts get-caller-identity

# Should list your S3 buckets
aws s3 ls

# Count should match API response
aws s3 ls | wc -l
```

#### **Step 2: Test API Endpoints**
```bash
# All should return 200 status
curl -w "HTTP: %{http_code}\n" "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/health"
curl -w "HTTP: %{http_code}\n" "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/dashboard/metrics"
curl -w "HTTP: %{http_code}\n" "https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod/v1/recommendations"
```

#### **Step 3: Check React App Configuration**
```bash
# Restart with clean environment
cd src/web
rm -rf node_modules/.cache
npm start
```

#### **Step 4: Browser Verification**
1. Open http://localhost:3000/diagnostics
2. Check all tests pass
3. Look for console logs showing "🚀 Making REAL API call"
4. Verify data matches AWS CLI output

### **Expected Real Data Indicators**

✅ **Dashboard shows exactly 3 S3 buckets** (matches `aws s3 ls | wc -l`)
✅ **Dashboard shows 0 EC2 instances** (matches `aws ec2 describe-instances`)
✅ **API responses include real timestamps**
✅ **Browser console shows "Making REAL API call" logs**
✅ **Diagnostics page shows all tests passing**

### **Still Having Issues?**

#### **Nuclear Option - Complete Reset**
```bash
# 1. Redeploy Lambda
cd infrastructure
zip -r lambda-deployment.zip real-aws-lambda.js
aws lambda update-function-code --function-name cloudops-agent-real --zip-file fileb://lambda-deployment.zip

# 2. Clear React cache and restart
cd ../src/web
rm -rf node_modules/.cache
rm -rf build
npm start

# 3. Test everything
cd ../..
./test-real-connection.sh
```

#### **Debug Mode**
Add this to your `.env` file for more logging:
```
REACT_APP_DEBUG=true
```

Then check browser console for detailed API call logs.

### **Contact Information**

If you're still having issues:
1. Run `./test-real-connection.sh` and share the output
2. Check http://localhost:3000/diagnostics and share results
3. Share browser console logs
4. Share any Lambda function error logs

---

## 🎯 **Success Indicators**

Your AI CloudOps Agent is working with real AWS data when:

- ✅ Dashboard shows your actual S3 bucket count (3)
- ✅ API test script shows all endpoints passing
- ✅ Diagnostics page shows all tests green
- ✅ Browser console shows "Making REAL API call" messages
- ✅ Data matches your AWS CLI output
- ✅ AI recommendations are contextual to your actual resources

**You should see real AWS data, not mock data!**