const fetch = require('node-fetch');

const API_BASE = 'https://8ge9yc2r5k.execute-api.us-east-1.amazonaws.com/prod';

async function testAPI() {
  console.log('🧪 Testing AI CloudOps Agent API...\n');
  
  const endpoints = [
    '/v1/health',
    '/v1/dashboard/metrics', 
    '/v1/dashboard/resources',
    '/v1/recommendations',
    '/v1/accounts'
  ];
  
  for (const endpoint of endpoints) {
    try {
      console.log(`Testing ${endpoint}...`);
      const response = await fetch(`${API_BASE}${endpoint}`);
      const data = await response.json();
      
      if (response.ok) {
        console.log(`✅ ${endpoint} - Status: ${response.status}`);
        console.log(`   Data: ${JSON.stringify(data).substring(0, 100)}...\n`);
      } else {
        console.log(`❌ ${endpoint} - Status: ${response.status}`);
        console.log(`   Error: ${JSON.stringify(data)}\n`);
      }
    } catch (error) {
      console.log(`❌ ${endpoint} - Network Error: ${error.message}\n`);
    }
  }
}

testAPI();