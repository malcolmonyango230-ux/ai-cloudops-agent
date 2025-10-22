const AWS = require('aws-sdk');
const fs = require('fs');
const path = require('path');

// Initialize AWS SDK
const lambda = new AWS.Lambda({ region: 'us-east-1' });
const apigateway = new AWS.APIGateway({ region: 'us-east-1' });

async function deployBedrockLambda() {
  console.log('🚀 Deploying Bedrock-enabled Lambda function...');
  
  try {
    // Read the Bedrock Lambda function code
    const functionCode = fs.readFileSync(path.join(__dirname, 'bedrock-agent-lambda.js'), 'utf8');
    
    // Create a zip file with the function code
    const JSZip = require('jszip');
    const zip = new JSZip();
    zip.file('index.js', functionCode);
    
    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
    
    // Check if function exists
    let functionExists = false;
    try {
      await lambda.getFunction({ FunctionName: 'cloudops-bedrock-agent' }).promise();
      functionExists = true;
    } catch (error) {
      if (error.code !== 'ResourceNotFoundException') {
        throw error;
      }
    }
    
    if (functionExists) {
      // Update existing function
      console.log('📝 Updating existing Bedrock Lambda function...');
      await lambda.updateFunctionCode({
        FunctionName: 'cloudops-bedrock-agent',
        ZipFile: zipBuffer
      }).promise();
      
      await lambda.updateFunctionConfiguration({
        FunctionName: 'cloudops-bedrock-agent',
        Environment: {
          Variables: {
            BEDROCK_REGION: 'us-east-1',
            BEDROCK_MODEL_ID: 'amazon.titan-text-express-v1',
            BEDROCK_ENABLED: 'true',
            ENVIRONMENT: 'dev'
          }
        }
      }).promise();
    } else {
      // Create new function
      console.log('🆕 Creating new Bedrock Lambda function...');
      await lambda.createFunction({
        FunctionName: 'cloudops-bedrock-agent',
        Runtime: 'nodejs18.x',
        Role: 'arn:aws:iam::190028274180:role/CloudOpsAgent-dev-ManagementApiServiceRole-*', // This will need to be updated
        Handler: 'index.handler',
        Code: { ZipFile: zipBuffer },
        Environment: {
          Variables: {
            BEDROCK_REGION: 'us-east-1',
            BEDROCK_MODEL_ID: 'amazon.titan-text-express-v1',
            BEDROCK_ENABLED: 'true',
            ENVIRONMENT: 'dev'
          }
        },
        Timeout: 300
      }).promise();
    }
    
    console.log('✅ Bedrock Lambda function deployed successfully!');
    
    // Get API Gateway ID
    const apis = await apigateway.getRestApis().promise();
    const cloudopsApi = apis.items.find(api => api.name.includes('CloudOpsApi'));
    
    if (cloudopsApi) {
      console.log(`🌐 API Gateway ID: ${cloudopsApi.id}`);
      console.log(`🔗 API URL: https://${cloudopsApi.id}.execute-api.us-east-1.amazonaws.com/prod/`);
    }
    
  } catch (error) {
    console.error('❌ Deployment failed:', error);
    throw error;
  }
}

// Check if JSZip is available, if not provide instructions
try {
  require('jszip');
  deployBedrockLambda().catch(console.error);
} catch (error) {
  console.log('📦 Installing required dependencies...');
  console.log('Run: npm install jszip');
  console.log('Then run this script again.');
}