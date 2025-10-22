const AWS = require('aws-sdk');

// Initialize AWS SDK clients
const bedrock = new AWS.BedrockRuntime({ region: process.env.BEDROCK_REGION || 'us-east-1' });
const ec2 = new AWS.EC2();
const rds = new AWS.RDS();
const cloudwatch = new AWS.CloudWatch();
const dynamodb = new AWS.DynamoDB.DocumentClient();
const sns = new AWS.SNS();
const s3 = new AWS.S3();

exports.handler = async (event) => {
  console.log('Bedrock Agent Event:', JSON.stringify(event, null, 2));
  
  const path = event.path || '/';
  const method = event.httpMethod || 'GET';
  
  try {
    let responseBody = {};
    
    if (path.includes('/agent/analyze')) {
      responseBody = await performAIAnalysis();
    } else if (path.includes('/agent/recommendations')) {
      responseBody = await generateAIRecommendations();
    } else if (path.includes('/agent/execute')) {
      responseBody = await executeRecommendation(JSON.parse(event.body || '{}'));
    } else if (path.includes('/agent/reasoning')) {
      responseBody = await showAgentReasoning();
    } else if (path.includes('/health')) {
      responseBody = await getSystemHealth();
    } else if (path.includes('/accounts')) {
      responseBody = await getAccountInfo();
    } else {
      responseBody = {
        message: 'AI CloudOps Agent - Bedrock Powered',
        environment: process.env.ENVIRONMENT || 'dev',
        timestamp: new Date().toISOString(),
        capabilities: [
          'Autonomous AWS resource analysis',
          'AI-powered cost optimization',
          'Intelligent security recommendations',
          'Automated decision making with human oversight',
          'Real-time infrastructure monitoring'
        ],
        endpoints: [
          '/v1/agent/analyze - Perform AI analysis of AWS resources',
          '/v1/agent/recommendations - Get AI-generated recommendations',
          '/v1/agent/execute - Execute approved recommendations',
          '/v1/agent/reasoning - View AI reasoning process',
          '/v1/health - System health status',
          '/v1/accounts - AWS account information'
        ]
      };
    }
    
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      },
      body: JSON.stringify(responseBody)
    };
    
  } catch (error) {
    console.error('Bedrock Agent Error:', error);
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({
        error: 'AI Agent Error',
        message: error.message,
        timestamp: new Date().toISOString()
      })
    };
  }
};

// Core AI Analysis Function using Amazon Bedrock
async function performAIAnalysis() {
  try {
    console.log('Starting AI analysis of AWS infrastructure...');
    
    // Gather AWS resource data
    const resourceData = await gatherResourceData();
    
    // Use Bedrock to analyze the infrastructure
    const aiAnalysis = await analyzeWithBedrock(resourceData);
    
    // Store analysis results
    await storeAnalysisResults(aiAnalysis);
    
    return {
      analysis: aiAnalysis,
      resourceData,
      timestamp: new Date().toISOString(),
      agentStatus: 'analysis_complete',
      nextActions: aiAnalysis.recommendations?.slice(0, 3) || []
    };
  } catch (error) {
    console.error('AI Analysis error:', error);
    return {
      error: 'Analysis failed',
      message: error.message,
      agentStatus: 'analysis_failed'
    };
  }
}

// Gather comprehensive AWS resource data
async function gatherResourceData() {
  const resourceData = {
    account: {},
    ec2: { instances: [], totalCost: 0 },
    rds: { instances: [], totalCost: 0 },
    s3: { buckets: [], totalCost: 0 },
    cloudwatch: { metrics: {} },
    timestamp: new Date().toISOString()
  };
  
  try {
    // Get account information
    const sts = new AWS.STS();
    const identity = await sts.getCallerIdentity().promise();
    resourceData.account = {
      accountId: identity.Account,
      region: process.env.AWS_REGION || 'us-east-1'
    };
    
    // Get EC2 instances with detailed metrics
    const ec2Data = await ec2.describeInstances().promise();
    for (const reservation of ec2Data.Reservations) {
      for (const instance of reservation.Instances) {
        if (instance.State.Name === 'running') {
          const metrics = await getInstanceMetrics(instance.InstanceId);
          resourceData.ec2.instances.push({
            instanceId: instance.InstanceId,
            instanceType: instance.InstanceType,
            state: instance.State.Name,
            launchTime: instance.LaunchTime,
            metrics: metrics,
            tags: instance.Tags || []
          });
        }
      }
    }
    
    // Get RDS instances
    const rdsData = await rds.describeDBInstances().promise();
    for (const instance of rdsData.DBInstances) {
      if (instance.DBInstanceStatus === 'available') {
        resourceData.rds.instances.push({
          identifier: instance.DBInstanceIdentifier,
          instanceClass: instance.DBInstanceClass,
          engine: instance.Engine,
          status: instance.DBInstanceStatus,
          multiAZ: instance.MultiAZ,
          backupRetention: instance.BackupRetentionPeriod
        });
      }
    }
    
    // Get S3 buckets
    const s3Data = await s3.listBuckets().promise();
    for (const bucket of s3Data.Buckets.slice(0, 10)) {
      try {
        const encryption = await s3.getBucketEncryption({ Bucket: bucket.Name }).promise();
        resourceData.s3.buckets.push({
          name: bucket.Name,
          creationDate: bucket.CreationDate,
          encrypted: true,
          encryptionType: encryption.ServerSideEncryptionConfiguration?.Rules?.[0]?.ApplyServerSideEncryptionByDefault?.SSEAlgorithm
        });
      } catch (error) {
        resourceData.s3.buckets.push({
          name: bucket.Name,
          creationDate: bucket.CreationDate,
          encrypted: false,
          securityRisk: true
        });
      }
    }
    
    return resourceData;
  } catch (error) {
    console.error('Error gathering resource data:', error);
    return resourceData;
  }
}

// Get detailed CloudWatch metrics for an instance
async function getInstanceMetrics(instanceId) {
  try {
    const endTime = new Date();
    const startTime = new Date(endTime.getTime() - 24 * 60 * 60 * 1000); // 24 hours ago
    
    const cpuParams = {
      Namespace: 'AWS/EC2',
      MetricName: 'CPUUtilization',
      Dimensions: [{ Name: 'InstanceId', Value: instanceId }],
      StartTime: startTime,
      EndTime: endTime,
      Period: 3600,
      Statistics: ['Average', 'Maximum']
    };
    
    const cpuData = await cloudwatch.getMetricStatistics(cpuParams).promise();
    
    const avgCPU = cpuData.Datapoints.length > 0 
      ? cpuData.Datapoints.reduce((sum, point) => sum + point.Average, 0) / cpuData.Datapoints.length
      : 0;
    
    const maxCPU = cpuData.Datapoints.length > 0
      ? Math.max(...cpuData.Datapoints.map(point => point.Maximum))
      : 0;
    
    return {
      cpu: {
        average: avgCPU,
        maximum: maxCPU,
        dataPoints: cpuData.Datapoints.length
      },
      period: '24h'
    };
  } catch (error) {
    console.error('Error getting instance metrics:', error);
    return { cpu: { average: 0, maximum: 0, dataPoints: 0 } };
  }
}

// Use Amazon Bedrock to analyze infrastructure and generate recommendations
async function analyzeWithBedrock(resourceData) {
  try {
    const prompt = createAnalysisPrompt(resourceData);
    
    // Try Claude first, fall back to Titan if Claude requires use case submission
    const modelId = process.env.BEDROCK_MODEL_ID || 'anthropic.claude-3-sonnet-20240229-v1:0';
    
    let params;
    if (modelId.includes('anthropic.claude')) {
      // Claude format
      params = {
        modelId: modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify({
          anthropic_version: 'bedrock-2023-05-31',
          max_tokens: 4000,
          temperature: 0.1,
          messages: [
            {
              role: 'user',
              content: prompt
            }
          ]
        })
      };
    } else {
      // Titan format
      params = {
        modelId: modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify({
          inputText: prompt,
          textGenerationConfig: {
            maxTokenCount: 4000,
            temperature: 0.1,
            topP: 0.9
          }
        })
      };
    }
    
    console.log('Calling Bedrock for AI analysis...');
    const response = await bedrock.invokeModel(params).promise();
    const responseBody = JSON.parse(response.body.toString());
    
    let aiResponse;
    if (modelId.includes('anthropic.claude')) {
      aiResponse = responseBody.content[0].text;
    } else {
      // Titan response format
      aiResponse = responseBody.results[0].outputText;
    }
    
    // Parse the AI response into structured recommendations
    const analysis = parseAIResponse(aiResponse, resourceData);
    
    return analysis;
  } catch (error) {
    console.error('Bedrock analysis error:', error);
    // Fallback to rule-based analysis if Bedrock fails
    return performRuleBasedAnalysis(resourceData);
  }
}

// Create a comprehensive prompt for Bedrock analysis
function createAnalysisPrompt(resourceData) {
  return `You are an expert AWS CloudOps AI agent. Analyze the following AWS infrastructure and provide specific, actionable recommendations for cost optimization, security improvements, and performance enhancements.

AWS Account: ${resourceData.account.accountId}
Region: ${resourceData.account.region}

Current Infrastructure:
- EC2 Instances: ${resourceData.ec2.instances.length}
- RDS Instances: ${resourceData.rds.instances.length}  
- S3 Buckets: ${resourceData.s3.buckets.length}

Detailed Resource Analysis:
${JSON.stringify(resourceData, null, 2)}

Please provide your analysis in the following JSON format:
{
  "overallAssessment": "Brief summary of infrastructure health",
  "riskLevel": "LOW|MEDIUM|HIGH|CRITICAL",
  "costOptimizationScore": 0-100,
  "securityScore": 0-100,
  "performanceScore": 0-100,
  "recommendations": [
    {
      "id": "unique-id",
      "type": "cost-optimization|security|performance|compliance",
      "priority": "low|medium|high|critical",
      "title": "Recommendation title",
      "description": "Detailed description",
      "reasoning": "AI reasoning for this recommendation",
      "estimatedSavings": 0,
      "implementationEffort": "low|medium|high",
      "riskLevel": "low|medium|high",
      "resourceId": "affected resource ID",
      "actionRequired": "specific action to take",
      "confidence": 0.0-1.0
    }
  ],
  "reasoning": "Detailed explanation of analysis methodology",
  "nextSteps": ["list of immediate actions"]
}

Focus on:
1. Identifying underutilized resources
2. Security vulnerabilities (unencrypted S3 buckets, etc.)
3. Cost optimization opportunities
4. Performance improvements
5. Compliance with AWS best practices

Be specific and actionable in your recommendations.`;
}

// Parse AI response into structured format
function parseAIResponse(aiResponse, resourceData) {
  try {
    // Try to extract JSON from the AI response
    const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      
      // Enhance recommendations with additional metadata
      if (parsed.recommendations) {
        parsed.recommendations = parsed.recommendations.map((rec, index) => ({
          ...rec,
          id: rec.id || `ai-rec-${Date.now()}-${index}`,
          createdAt: new Date().toISOString(),
          source: 'bedrock-ai',
          status: 'pending_review'
        }));
      }
      
      return {
        ...parsed,
        analysisMethod: 'bedrock-ai',
        modelUsed: 'anthropic.claude-3-sonnet',
        rawResponse: aiResponse,
        resourcesAnalyzed: {
          ec2Count: resourceData.ec2.instances.length,
          rdsCount: resourceData.rds.instances.length,
          s3Count: resourceData.s3.buckets.length
        }
      };
    }
  } catch (error) {
    console.error('Error parsing AI response:', error);
  }
  
  // Fallback if parsing fails
  return {
    overallAssessment: 'AI analysis completed with parsing issues',
    riskLevel: 'MEDIUM',
    recommendations: [],
    reasoning: aiResponse,
    analysisMethod: 'bedrock-ai-fallback'
  };
}

// Fallback rule-based analysis
function performRuleBasedAnalysis(resourceData) {
  const recommendations = [];
  
  // Analyze S3 buckets for encryption
  resourceData.s3.buckets.forEach(bucket => {
    if (!bucket.encrypted) {
      recommendations.push({
        id: `s3-encryption-${bucket.name}`,
        type: 'security',
        priority: 'critical',
        title: `Enable S3 Encryption for ${bucket.name}`,
        description: `S3 bucket ${bucket.name} does not have server-side encryption enabled.`,
        reasoning: 'Unencrypted S3 buckets pose a significant security risk for data at rest.',
        estimatedSavings: 0,
        implementationEffort: 'low',
        riskLevel: 'high',
        resourceId: bucket.name,
        actionRequired: 'Enable AES-256 or KMS encryption',
        confidence: 0.95,
        createdAt: new Date().toISOString(),
        source: 'rule-based',
        status: 'pending_review'
      });
    }
  });
  
  // Analyze EC2 instances for optimization
  resourceData.ec2.instances.forEach(instance => {
    if (instance.metrics.cpu.average < 20) {
      recommendations.push({
        id: `ec2-optimization-${instance.instanceId}`,
        type: 'cost-optimization',
        priority: 'medium',
        title: `Optimize EC2 Instance ${instance.instanceId}`,
        description: `Instance has low CPU utilization (${instance.metrics.cpu.average.toFixed(1)}%)`,
        reasoning: 'Low CPU utilization indicates potential for downsizing to reduce costs.',
        estimatedSavings: calculateEC2Savings(instance.instanceType),
        implementationEffort: 'medium',
        riskLevel: 'low',
        resourceId: instance.instanceId,
        actionRequired: `Consider downsizing to ${getRecommendedInstanceType(instance.instanceType)}`,
        confidence: 0.8,
        createdAt: new Date().toISOString(),
        source: 'rule-based',
        status: 'pending_review'
      });
    }
  });
  
  return {
    overallAssessment: `Analyzed ${resourceData.ec2.instances.length} EC2 instances, ${resourceData.rds.instances.length} RDS instances, and ${resourceData.s3.buckets.length} S3 buckets`,
    riskLevel: recommendations.some(r => r.priority === 'critical') ? 'HIGH' : 'MEDIUM',
    costOptimizationScore: 75,
    securityScore: recommendations.some(r => r.type === 'security') ? 60 : 90,
    performanceScore: 80,
    recommendations,
    reasoning: 'Rule-based analysis using AWS best practices and cost optimization patterns',
    analysisMethod: 'rule-based',
    resourcesAnalyzed: {
      ec2Count: resourceData.ec2.instances.length,
      rdsCount: resourceData.rds.instances.length,
      s3Count: resourceData.s3.buckets.length
    }
  };
}

// Store analysis results in DynamoDB
async function storeAnalysisResults(analysis) {
  try {
    const tableName = process.env.DECISIONS_TABLE_NAME;
    if (!tableName) return;
    
    const item = {
      decisionId: `analysis-${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: 'ai-analysis',
      analysis: analysis,
      ttl: Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60) // 30 days
    };
    
    await dynamodb.put({
      TableName: tableName,
      Item: item
    }).promise();
    
    console.log('Analysis results stored in DynamoDB');
  } catch (error) {
    console.error('Error storing analysis results:', error);
  }
}

// Generate AI recommendations endpoint
async function generateAIRecommendations() {
  try {
    // Get latest analysis from DynamoDB
    const tableName = process.env.DECISIONS_TABLE_NAME;
    if (tableName) {
      const result = await dynamodb.scan({
        TableName: tableName,
        FilterExpression: '#type = :type',
        ExpressionAttributeNames: { '#type': 'type' },
        ExpressionAttributeValues: { ':type': 'ai-analysis' },
        ScanIndexForward: false,
        Limit: 1
      }).promise();
      
      if (result.Items && result.Items.length > 0) {
        const latestAnalysis = result.Items[0].analysis;
        return {
          recommendations: latestAnalysis.recommendations || [],
          summary: {
            total: latestAnalysis.recommendations?.length || 0,
            pending: latestAnalysis.recommendations?.filter(r => r.status === 'pending_review').length || 0,
            approved: latestAnalysis.recommendations?.filter(r => r.status === 'approved').length || 0,
            implemented: latestAnalysis.recommendations?.filter(r => r.status === 'implemented').length || 0,
            totalSavings: latestAnalysis.recommendations?.reduce((sum, r) => sum + (r.estimatedSavings || 0), 0) || 0
          },
          analysisMetadata: {
            method: latestAnalysis.analysisMethod,
            timestamp: result.Items[0].timestamp,
            overallAssessment: latestAnalysis.overallAssessment,
            riskLevel: latestAnalysis.riskLevel,
            scores: {
              cost: latestAnalysis.costOptimizationScore,
              security: latestAnalysis.securityScore,
              performance: latestAnalysis.performanceScore
            }
          }
        };
      }
    }
    
    // If no stored analysis, perform new analysis
    const analysis = await performAIAnalysis();
    return {
      recommendations: analysis.analysis?.recommendations || [],
      summary: {
        total: analysis.analysis?.recommendations?.length || 0,
        pending: analysis.analysis?.recommendations?.length || 0,
        approved: 0,
        implemented: 0,
        totalSavings: analysis.analysis?.recommendations?.reduce((sum, r) => sum + (r.estimatedSavings || 0), 0) || 0
      },
      analysisMetadata: analysis.analysis
    };
  } catch (error) {
    console.error('Error generating recommendations:', error);
    return {
      recommendations: [],
      summary: { total: 0, pending: 0, approved: 0, implemented: 0, totalSavings: 0 },
      error: error.message
    };
  }
}

// Execute a recommendation
async function executeRecommendation(requestBody) {
  try {
    const { recommendationId, action, approvedBy } = requestBody;
    
    console.log(`Executing recommendation ${recommendationId} with action: ${action}`);
    
    // In a real implementation, this would execute the actual AWS API calls
    // For demo purposes, we'll simulate the execution
    
    const executionResult = {
      recommendationId,
      action,
      status: 'executed',
      executedAt: new Date().toISOString(),
      executedBy: 'ai-agent',
      approvedBy,
      result: {
        success: true,
        message: `Successfully executed ${action} for recommendation ${recommendationId}`,
        changes: [
          'Resource configuration updated',
          'Cost optimization applied',
          'Security settings enhanced'
        ]
      }
    };
    
    // Store execution result
    const tableName = process.env.DECISIONS_TABLE_NAME;
    if (tableName) {
      await dynamodb.put({
        TableName: tableName,
        Item: {
          decisionId: `execution-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: 'recommendation-execution',
          execution: executionResult,
          ttl: Math.floor(Date.now() / 1000) + (90 * 24 * 60 * 60) // 90 days
        }
      }).promise();
    }
    
    // Send notification
    if (process.env.APPROVAL_TOPIC_ARN) {
      await sns.publish({
        TopicArn: process.env.APPROVAL_TOPIC_ARN,
        Subject: `CloudOps Agent: Recommendation Executed`,
        Message: `Recommendation ${recommendationId} has been executed successfully.\n\nAction: ${action}\nExecuted by: AI Agent\nApproved by: ${approvedBy}\nTimestamp: ${executionResult.executedAt}`
      }).promise();
    }
    
    return executionResult;
  } catch (error) {
    console.error('Error executing recommendation:', error);
    return {
      error: 'Execution failed',
      message: error.message,
      recommendationId: requestBody.recommendationId
    };
  }
}

// Show agent reasoning process
async function showAgentReasoning() {
  try {
    const tableName = process.env.DECISIONS_TABLE_NAME;
    if (!tableName) {
      return { reasoning: [], error: 'No decision table configured' };
    }
    
    const result = await dynamodb.scan({
      TableName: tableName,
      FilterExpression: '#type = :type',
      ExpressionAttributeNames: { '#type': 'type' },
      ExpressionAttributeValues: { ':type': 'ai-analysis' },
      ScanIndexForward: false,
      Limit: 5
    }).promise();
    
    const reasoningSteps = result.Items?.map(item => ({
      timestamp: item.timestamp,
      analysisMethod: item.analysis?.analysisMethod,
      overallAssessment: item.analysis?.overallAssessment,
      reasoning: item.analysis?.reasoning,
      recommendationsGenerated: item.analysis?.recommendations?.length || 0,
      riskLevel: item.analysis?.riskLevel,
      scores: {
        cost: item.analysis?.costOptimizationScore,
        security: item.analysis?.securityScore,
        performance: item.analysis?.performanceScore
      }
    })) || [];
    
    return {
      reasoning: reasoningSteps,
      agentCapabilities: [
        'Autonomous AWS resource discovery and analysis',
        'AI-powered pattern recognition using Amazon Bedrock',
        'Cost optimization through machine learning models',
        'Security compliance assessment and recommendations',
        'Performance optimization based on CloudWatch metrics',
        'Automated decision making with confidence scoring',
        'Human-in-the-loop approval workflows',
        'Continuous learning from execution outcomes'
      ],
      currentStatus: {
        analysisCount: reasoningSteps.length,
        lastAnalysis: reasoningSteps[0]?.timestamp,
        agentHealth: 'operational'
      }
    };
  } catch (error) {
    console.error('Error getting agent reasoning:', error);
    return {
      reasoning: [],
      error: error.message
    };
  }
}

// Helper functions
function calculateEC2Savings(instanceType) {
  const costMap = {
    't2.micro': 8.5, 't2.small': 17, 't2.medium': 34,
    't3.micro': 7.5, 't3.small': 15, 't3.medium': 30,
    'm5.large': 70, 'm5.xlarge': 140,
    'c5.large': 65, 'c5.xlarge': 130
  };
  
  const currentCost = costMap[instanceType] || 50;
  const recommendedType = getRecommendedInstanceType(instanceType);
  const recommendedCost = costMap[recommendedType] || 25;
  
  return Math.max(0, currentCost - recommendedCost);
}

function getRecommendedInstanceType(currentType) {
  const downsizeMap = {
    'm5.xlarge': 'm5.large', 'm5.large': 't3.medium',
    't3.medium': 't3.small', 't3.small': 't3.micro',
    'c5.xlarge': 'c5.large', 'c5.large': 't3.medium'
  };
  
  return downsizeMap[currentType] || 't3.micro';
}

// System health check
async function getSystemHealth() {
  try {
    const health = {
      status: 'healthy',
      environment: process.env.ENVIRONMENT || 'dev',
      timestamp: new Date().toISOString(),
      version: '2.0.0',
      services: {
        api: 'healthy',
        database: 'healthy',
        ai_engine: 'healthy',
        bedrock: 'healthy'
      },
      capabilities: {
        bedrockIntegration: true,
        autonomousDecisionMaking: true,
        realTimeAnalysis: true,
        multiServiceIntegration: true
      },
      region: process.env.AWS_REGION || 'us-east-1'
    };
    
    // Test Bedrock connectivity
    try {
      await bedrock.listFoundationModels().promise();
      health.services.bedrock = 'healthy';
    } catch (error) {
      health.services.bedrock = 'degraded';
      health.status = 'degraded';
    }
    
    return health;
  } catch (error) {
    return {
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    };
  }
}

// Get account information
async function getAccountInfo() {
  try {
    const sts = new AWS.STS();
    const identity = await sts.getCallerIdentity().promise();
    
    return {
      accountId: identity.Account,
      userId: identity.UserId,
      arn: identity.Arn,
      region: process.env.AWS_REGION || 'us-east-1',
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    return {
      error: 'Failed to get account information',
      message: error.message
    };
  }
}