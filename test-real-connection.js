// Test script to verify real AWS API connection
const axios = require('axios');

const API_BASE = 'https://2qrmdmq171.execute-api.us-east-1.amazonaws.com/prod';

async function testRealConnection() {
  console.log('🧪 Testing Real AWS API Connection...\n');
  
  const tests = [
    { name: 'Health Check', endpoint: '/v1/health' },
    { name: 'Dashboard Metrics', endpoint: '/v1/dashboard/metrics' },
    { name: 'Dashboard Resources', endpoint: '/v1/dashboard/resources' },
    { name: 'Recommendations', endpoint: '/v1/recommendations' },
    { name: 'AI Analysis', endpoint: '/v1/ai-analyze' }
  ];
  
  for (const test of tests) {
    try {
      console.log(`Testing ${test.name}...`);
      const response = await axios.get(`${API_BASE}${test.endpoint}`, {
        timeout: 10000,
        headers: { 'Content-Type': 'application/json' }
      });
      
      console.log(`✅ ${test.name}: SUCCESS`);
      
      // Show key data points
      if (test.endpoint.includes('metrics')) {
        const data = response.data;
        console.log(`   📊 Total Resources: ${data.totalResources}`);
        console.log(`   💰 Monthly Savings: $${data.monthlySavings}`);
        console.log(`   🏥 System Health: ${data.systemHealth}`);
      } else if (test.endpoint.includes('recommendations')) {
        const data = response.data;
        console.log(`   💡 Recommendations: ${data.summary?.total || data.recommendations?.length || 0}`);
        console.log(`   💵 Total Savings: $${data.summary?.totalSavings || 0}`);
      } else if (test.endpoint.includes('ai-analyze')) {
        const data = response.data;
        console.log(`   🤖 AI Model: ${data.analysis?.modelUsed || 'Unknown'}`);
        console.log(`   📈 Cost Score: ${data.analysis?.costOptimizationScore || 0}`);
        console.log(`   🔒 Security Score: ${data.analysis?.securityScore || 0}`);
      }
      
      console.log('');
    } catch (error) {
      console.log(`❌ ${test.name}: FAILED`);
      console.log(`   Error: ${error.message}`);
      if (error.response) {
        console.log(`   Status: ${error.response.status}`);
        console.log(`   Response: ${JSON.stringify(error.response.data).substring(0, 100)}...`);
      }
      console.log('');
    }
  }
  
  console.log('🎯 Connection Test Complete!');
  console.log('\nIf all tests passed, your app should show REAL AWS data.');
  console.log('If tests failed, check:');
  console.log('1. AWS Lambda function is deployed');
  console.log('2. API Gateway is configured correctly');
  console.log('3. Lambda has proper AWS permissions');
  console.log('4. Network connectivity to AWS');
}

testRealConnection().catch(console.error);