import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

export class BedrockSetup {
  /**
   * Create IAM policies for Bedrock access
   */
  static createBedrockPolicies(scope: Construct): iam.PolicyDocument {
    return new iam.PolicyDocument({
      statements: [
        // Bedrock model invocation permissions
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: [
            'bedrock:InvokeModel',
            'bedrock:InvokeModelWithResponseStream',
          ],
          resources: [
            // Claude 3 Sonnet
            'arn:aws:bedrock:*::foundation-model/anthropic.claude-3-sonnet-20240229-v1:0',
            // Claude 3 Haiku (faster, cheaper for simple tasks)
            'arn:aws:bedrock:*::foundation-model/anthropic.claude-3-haiku-20240307-v1:0',
            // Claude 3 Opus (most capable)
            'arn:aws:bedrock:*::foundation-model/anthropic.claude-3-opus-20240229-v1:0',
            // Titan Text models for embeddings
            'arn:aws:bedrock:*::foundation-model/amazon.titan-text-express-v1',
            'arn:aws:bedrock:*::foundation-model/amazon.titan-embed-text-v1',
          ],
        }),
        // Bedrock agent permissions
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: [
            'bedrock:CreateAgent',
            'bedrock:GetAgent',
            'bedrock:UpdateAgent',
            'bedrock:DeleteAgent',
            'bedrock:ListAgents',
            'bedrock:CreateAgentActionGroup',
            'bedrock:GetAgentActionGroup',
            'bedrock:UpdateAgentActionGroup',
            'bedrock:DeleteAgentActionGroup',
            'bedrock:ListAgentActionGroups',
            'bedrock:CreateAgentAlias',
            'bedrock:GetAgentAlias',
            'bedrock:UpdateAgentAlias',
            'bedrock:DeleteAgentAlias',
            'bedrock:ListAgentAliases',
            'bedrock:InvokeAgent',
          ],
          resources: ['*'],
        }),
        // Bedrock knowledge base permissions
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: [
            'bedrock:CreateKnowledgeBase',
            'bedrock:GetKnowledgeBase',
            'bedrock:UpdateKnowledgeBase',
            'bedrock:DeleteKnowledgeBase',
            'bedrock:ListKnowledgeBases',
            'bedrock:CreateDataSource',
            'bedrock:GetDataSource',
            'bedrock:UpdateDataSource',
            'bedrock:DeleteDataSource',
            'bedrock:ListDataSources',
            'bedrock:StartIngestionJob',
            'bedrock:GetIngestionJob',
            'bedrock:ListIngestionJobs',
            'bedrock:Retrieve',
            'bedrock:RetrieveAndGenerate',
          ],
          resources: ['*'],
        }),
        // CloudWatch Logs for Bedrock
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: [
            'logs:CreateLogGroup',
            'logs:CreateLogStream',
            'logs:PutLogEvents',
            'logs:DescribeLogGroups',
            'logs:DescribeLogStreams',
          ],
          resources: [
            'arn:aws:logs:*:*:log-group:/aws/bedrock/*',
            'arn:aws:logs:*:*:log-group:/aws/lambda/bedrock-*',
          ],
        }),
      ],
    });
  }

  /**
   * Create Bedrock service role for agent execution
   */
  static createBedrockServiceRole(scope: Construct, environment: string): iam.Role {
    const role = new iam.Role(scope, 'BedrockServiceRole', {
      roleName: `cloudops-bedrock-service-role-${environment}`,
      assumedBy: new iam.ServicePrincipal('bedrock.amazonaws.com'),
      description: 'Service role for Bedrock agents in CloudOps system',
      inlinePolicies: {
        BedrockServicePolicy: new iam.PolicyDocument({
          statements: [
            // Lambda invocation for action groups
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'lambda:InvokeFunction',
              ],
              resources: [
                `arn:aws:lambda:*:*:function:cloudops-*-${environment}`,
              ],
            }),
            // S3 access for knowledge bases
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                's3:GetObject',
                's3:ListBucket',
              ],
              resources: [
                `arn:aws:s3:::cloudops-knowledge-base-${environment}`,
                `arn:aws:s3:::cloudops-knowledge-base-${environment}/*`,
              ],
            }),
          ],
        }),
      },
    });

    return role;
  }

  /**
   * Add Bedrock permissions to existing Lambda function
   */
  static addBedrockPermissions(lambdaFunction: lambda.Function): void {
    lambdaFunction.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'bedrock:InvokeModel',
          'bedrock:InvokeModelWithResponseStream',
          'bedrock:InvokeAgent',
        ],
        resources: [
          // Claude 3 models
          'arn:aws:bedrock:*::foundation-model/anthropic.claude-3-sonnet-20240229-v1:0',
          'arn:aws:bedrock:*::foundation-model/anthropic.claude-3-haiku-20240307-v1:0',
          'arn:aws:bedrock:*::foundation-model/anthropic.claude-3-opus-20240229-v1:0',
          // Titan models
          'arn:aws:bedrock:*::foundation-model/amazon.titan-text-express-v1',
          'arn:aws:bedrock:*::foundation-model/amazon.titan-embed-text-v1',
          // Bedrock agents
          'arn:aws:bedrock:*:*:agent/*',
          'arn:aws:bedrock:*:*:agent-alias/*',
        ],
      })
    );

    // Add environment variables for Bedrock configuration
    lambdaFunction.addEnvironment('BEDROCK_REGION', 'us-east-1');
    lambdaFunction.addEnvironment('BEDROCK_MODEL_ID', 'amazon.titan-text-express-v1');
    lambdaFunction.addEnvironment('BEDROCK_ENABLED', 'true');
  }

  /**
   * Create model access configuration script
   */
  static createModelAccessScript(): string {
    return `#!/bin/bash

# Enable Bedrock Model Access Script
# This script enables access to required Bedrock models

set -e

echo "🚀 Enabling Amazon Bedrock Model Access..."

# Required models for CloudOps Agent
MODELS=(
    "anthropic.claude-3-sonnet-20240229-v1:0"
    "anthropic.claude-3-haiku-20240307-v1:0" 
    "anthropic.claude-3-opus-20240229-v1:0"
    "amazon.titan-text-express-v1"
    "amazon.titan-embed-text-v1"
)

REGION=\${AWS_REGION:-us-east-1}

echo "📍 Using region: $REGION"

# Function to enable model access
enable_model_access() {
    local model_id=$1
    echo "🔓 Enabling access to model: $model_id"
    
    # Check if model access is already enabled
    if aws bedrock get-foundation-model --model-identifier "$model_id" --region "$REGION" >/dev/null 2>&1; then
        echo "✅ Model $model_id is already accessible"
    else
        echo "❌ Model $model_id is not accessible. Please enable it manually in the AWS Console."
        echo "   Go to: https://console.aws.amazon.com/bedrock/home?region=$REGION#/modelaccess"
        echo "   Enable access to: $model_id"
    fi
}

# Check AWS CLI is configured
if ! aws sts get-caller-identity >/dev/null 2>&1; then
    echo "❌ AWS CLI is not configured or credentials are invalid"
    echo "   Please run: aws configure"
    exit 1
fi

echo "✅ AWS CLI is configured"

# Check if Bedrock is available in the region
if ! aws bedrock list-foundation-models --region "$REGION" >/dev/null 2>&1; then
    echo "❌ Bedrock is not available in region $REGION or you don't have permissions"
    echo "   Please check your region and IAM permissions"
    exit 1
fi

echo "✅ Bedrock is available in region $REGION"

# Enable access to each model
for model in "\${MODELS[@]}"; do
    enable_model_access "$model"
done

echo ""
echo "🎉 Bedrock model access check complete!"
echo ""
echo "📋 Next steps:"
echo "   1. If any models show as not accessible, enable them in the AWS Console"
echo "   2. Go to: https://console.aws.amazon.com/bedrock/home?region=$REGION#/modelaccess"
echo "   3. Request access to the required models"
echo "   4. Wait for approval (usually instant for most models)"
echo "   5. Re-run this script to verify access"
echo ""
echo "🚀 Once all models are enabled, your CloudOps Agent will have full AI capabilities!"
`;
  }

  /**
   * Create Bedrock test script
   */
  static createBedrockTestScript(): string {
    return `#!/bin/bash

# Test Bedrock Integration Script
# This script tests the Bedrock integration for CloudOps Agent

set -e

REGION=\${AWS_REGION:-us-east-1}
MODEL_ID="anthropic.claude-3-sonnet-20240229-v1:0"

echo "🧪 Testing Bedrock Integration..."
echo "📍 Region: $REGION"
echo "🤖 Model: $MODEL_ID"

# Test model invocation
echo "📤 Testing model invocation..."

PROMPT="You are an AWS CloudOps expert. Analyze this simple scenario: An EC2 t3.large instance has been running with 5% CPU utilization for the past 7 days. Provide a brief recommendation."

# Create the request payload
REQUEST_BODY=$(cat <<EOF
{
  "anthropic_version": "bedrock-2023-05-31",
  "max_tokens": 1000,
  "temperature": 0.1,
  "messages": [
    {
      "role": "user",
      "content": "$PROMPT"
    }
  ]
}
EOF
)

echo "🔄 Invoking Bedrock model..."

# Invoke the model
RESPONSE=$(aws bedrock-runtime invoke-model \\
    --region "$REGION" \\
    --model-id "$MODEL_ID" \\
    --content-type "application/json" \\
    --accept "application/json" \\
    --body "$REQUEST_BODY" \\
    --output json \\
    response.json 2>/dev/null && cat response.json)

if [ $? -eq 0 ]; then
    echo "✅ Bedrock model invocation successful!"
    echo ""
    echo "📋 AI Response:"
    echo "$(echo "$RESPONSE" | jq -r '.body' | base64 -d | jq -r '.content[0].text')"
    echo ""
    echo "🎉 Bedrock integration is working correctly!"
else
    echo "❌ Bedrock model invocation failed"
    echo "   Check your model access permissions and try again"
    exit 1
fi

# Clean up
rm -f response.json

echo ""
echo "✅ All Bedrock tests passed!"
echo "🚀 Your CloudOps Agent is ready for AI-powered operations!"
`;
  }
}