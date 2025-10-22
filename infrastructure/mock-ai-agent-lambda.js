const AWS = require('aws-sdk');

// Initialize AWS SDK clients
const ec2 = new AWS.EC2();
const rds = new AWS.RDS();
const cloudwatch = new AWS.CloudWatch();
const dynamodb = new AWS.DynamoDB.DocumentClient();
const sns = new AWS.SNS();

// Mock AI decision engine (simulates Bedrock responses)
const mockAIEngine = {
  analyzeResources: async (resourceData) => {
    // Simulate AI analysis with realistic recommendations
    const decisions = [];
    
    // Analyze EC2 instances
    for (const instance of resourceData.ec2Instances) {
      if (instance.cpuUtilization < 20) {
        decisions.push({
          id: `ec2-${instance.instanceId}-${Date.now()}`,
          type: 'cost-optimization',
          title: `Downsize underutilized EC2 instance ${instance.instanceId}`,
          description: `Instance ${instance.instanceId} (${instance.instanceType}) has been running with ${instance.cpuUtilization}% CPU utilization. Consider downsizing to save costs.`,
          reasoning: `Based on CloudWatch metrics analysis, this ${instance.instanceType} instance has consistently low CPU utilization (${instance.cpuUtilization}% average over 7 days). The workload appears suitable for a smaller instance type, which could reduce costs by approximately 30-50% while maintaining performance.`,
          confidence: 0.87,
          priority: instance.cpuUtilization < 10 ? 'high' : 'medium',
          estimatedSavings: calculateEC2Savings(instance.instanceType),
          riskLevel: 'low',
          autonomousAction: false,
          humanApprovalRequired: true,
          status: 'ready',
          createdAt: new Date().toISOString(),
          resourceId: instance.instanceId,
          resourceType: 'EC2',
          bedrockModelUsed: 'claude-3-sonnet-mock',
          executionSteps: [
            'Create AMI snapshot of current instance',
            'Launch new smaller instance from AMI',
            'Update load balancer targets',
            'Terminate original instance after validation',
            'Monitor performance for 24 hours'
          ]
        });
      }
    }
    
    // Analyze RDS instances
    for (const instance of resourceData.rdsInstances) {
      if (!instance.multiAZ && instance.engine !== 'aurora') {
        decisions.push({
          id: `rds-${instance.identifier}-${Date.now()}`,
          type: 'security',
          title: `Enable Multi-AZ for RDS instance ${instance.identifier}`,
          description: `RDS instance ${instance.identifier} is not configured for Multi-AZ deployment, creating a single point of failure.`,
          reasoning: `This ${instance.instanceClass} RDS instance lacks Multi-AZ configuration, which means it has no automatic failover capability. Enabling Multi-AZ will provide high availability and automatic failover in case of infrastructure failures, with minimal performance impact.`,
          confidence: 0.95,
          priority: 'high',
          estimatedSavings: 0, // This is for reliability, not cost savings
          riskLevel: 'low',
          autonomousAction: false,
          humanApprovalRequired: true,
          status: 'ready',
          createdAt: new Date().toISOString(),
          resourceId: instance.identifier,
          resourceType: 'RDS',
          bedrockModelUsed: 'claude-3-sonnet-mock',
          executionSteps: [
            'Schedule maintenance window',
            'Enable Multi-AZ deployment',
            'Monitor failover capability',
            'Update monitoring alerts',
            'Document new configuration'
          ]
        });
      }
      
      if (!instance.encrypted) {
        decisions.push({
          id: `rds-encrypt-${instance.identifier}-${Date.now()}`,
          type: 'security',
          title: `Enable encryption for RDS instance ${instance.identifier}`,
          description: `RDS instance ${instance.identifier} is not encrypted at rest, violating security best practices.`,
          reasoning: `Database encryption at rest is a critical security requirement. This RDS instance stores potentially sensitive data without encryption, creating compliance and security risks. Enabling encryption will protect data at rest with minimal performance impact.`,
          confidence: 0.98,
          priority: 'critical',
          estimatedSavings: 0,
          riskLevel: 'medium',
          autonomousAction: false,
          humanApprovalRequired: true,
          status: 'ready',
          createdAt: new Date().toISOString(),
          resourceId: instance.identifier,
          resourceType: 'RDS',
          bedrockModelUsed: 'claude-3-sonnet-mock',
          executionSteps: [
            'Create encrypted snapshot of current instance',
            'Launch new encrypted instance from snapshot',
            'Update application connection strings',
            'Validate data integrity',
            'Terminate unencrypted instance'
          ]
        });
      }
    }
    
    // Analyze S3 buckets
    for (const bucket of resourceData.s3Buckets) {
      if (!bucket.encrypted) {
        decisions.push({
          id: `s3-${bucket.name}-${Date.now()}`,
          type: 'security',
          title: `Enable encryption for S3 bucket ${bucket.name}`,
          description: `S3 bucket ${bucket.name} does not have default encryption enabled.`,
          reasoning: `S3 bucket encryption is a fundamental security control. This bucket lacks default encryption, meaning objects stored without explicit encryption remain unprotected. Enabling AES-256 or KMS encryption will secure all objects with no application changes required.`,
          confidence: 0.99,
          priority: 'high',
          estimatedSavings: 0,
          riskLevel: 'low',
          autonomousAction: true,
          humanApprovalRequired: false,
          status: 'ready',
          createdAt: new Date().toISOString(),
          resourceId: bucket.name,
          resourceType: 'S3',
          bedrockModelUsed: 'claude-3-sonnet-mock',
          executionSteps: [
            'Enable default AES-256 encryption',
            'Apply bucket policy for encryption enforcement',
            'Verify existing objects remain accessible',
            'Update monitoring for encryption compliance'
          ]
        });
      }
    }
    
    // Add some general optimization recommendations
    if (resourceData.ec2Instances.length > 0) {
      decisions.push({
        id: `general-spot-${Date.now()}`,
        type: 'cost-optimization',
        title: 'Consider Spot Instances for development workloads',
        description: 'Development and testing workloads could benefit from Spot Instance pricing.',
        reasoning: 'Analysis of your EC2 usage patterns shows several instances that could be suitable for Spot Instance pricing, potentially saving 50-90% on compute costs. These appear to be non-critical workloads that can tolerate interruptions.',
        confidence: 0.75,
        priority: 'medium',
        estimatedSavings: 450,
        riskLevel: 'medium',
        autonomousAction: false,
        humanApprovalRequired: true,
        status: 'ready',
        createdAt: new Date().toISOString(),
        resourceId: 'multiple-instances',
        resourceType: 'EC2',
        bedrockModelUsed: 'claude-3-sonnet-mock',
        executionSteps: [
          'Identify suitable workloads for Spot Instances',
          'Create Spot Fleet configurations',
          'Implement graceful shutdown handling',
          'Monitor Spot Instance availability',
          'Measure cost savings over time'
        ]
      });
    }
    
    return decisions;
  }
};

function calculateEC2Savings(instanceType) {
  // Mock savings calculation based on instance type
  const savingsMap = {
    't3.micro': 15,
    't3.small': 25,
    't3.medium': 45,
    't3.large': 85,
    't3.xlarge': 165,
    'm5.large': 95,
    'm5.xlarge': 185,
    'm5.2xlarge': 370,
    'c5.large': 90,
    'c5.xlarge': 180,
    'r5.large': 125,
    'r5.xlarge': 250
  };
  
  return savingsMap[instanceType] || 50;
}

exports.handler = async (event) => {
  console.log('Event:', JSON.stringify(event, null, 2));
  
  const path = event.path || '/';
  const method = event.httpMethod || 'GET';
  
  try {
    let responseBody = {};
    
    if (path.includes('/health')) {
      responseBody = await getSystemHealth();
    } else if (path.includes('/ai-decisions')) {
      if (method === 'GET') {
        responseBody = await getAIDecisions();
      }
    } else if (path.includes('/ai-analyze')) {
      if (method === 'POST') {
        responseBody = await triggerAIAnalysis();
      }
    } else if (path.includes('/approve')) {
      if (method === 'POST') {
        const decisionId = extractDecisionId(path);
        responseBody = await approveDecision(decisionId);
      }
    } else if (path.includes('/execute')) {
      if (method === 'POST') {
        const decisionId = extractDecisionId(path);
        responseBody = await executeDecision(decisionId);
      }
    } else if (path.includes('/recommendations')) {
      responseBody = await getRecommendations();
    } else if (path.includes('/accounts')) {
      responseBody = await getAccountInfo();
    } else if (path.includes('/metrics')) {
      responseBody = await getMetrics();
    } else {
      responseBody = {
        message: 'AI CloudOps Agent - Mock Bedrock Powered',
        environment: process.env.ENVIRONMENT || 'dev',
        timestamp: new Date().toISOString(),
        aiEngine: 'Mock Bedrock (Claude 3 Sonnet simulation)',
        capabilities: [
          'Autonomous decision-making (simulated)',
          'Real-time AWS resource analysis',
          'Cost optimization recommendations',
          'Security compliance monitoring',
          'Performance optimization',
          'Mock AI reasoning engine'
        ],
        availableEndpoints: [
          '/v1/health',
          '/v1/ai-decisions',
          '/v1/ai-analyze',
          '/v1/recommendations',
          '/v1/accounts',
          '/v1/metrics'
        ],
        note: 'This is a demonstration version with simulated AI capabilities. Enable Amazon Bedrock for full AI functionality.'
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
    console.error('Error:', error);
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      },
      body: JSON.stringify({
        error: 'Internal server error',
        message: error.message,
        timestamp: new Date().toISOString()
      })
    };
  }
};

async function getSystemHealth() {
  try {
    const ec2Health = await checkEC2Health();
    const rdsHealth = await checkRDSHealth();
    const dynamoHealth = await checkDynamoDBHealth();
    
    return {
      status: 'healthy',
      environment: process.env.ENVIRONMENT || 'dev',
      timestamp: new Date().toISOString(),
      version: '2.0.0-mock',
      services: {
        api: 'healthy',
        database: dynamoHealth ? 'healthy' : 'degraded',
        ai_engine: 'healthy', // Mock AI engine is always healthy
        ec2: ec2Health ? 'healthy' : 'degraded',
        rds: rdsHealth ? 'healthy' : 'degraded'
      },
      region: process.env.AWS_REGION || 'us-east-1',
      aiEngine: 'Mock Bedrock (Claude 3 Sonnet simulation)',
      note: 'Using simulated AI engine for demonstration'
    };
  } catch (error) {
    console.error('Health check error:', error);
    return {
      status: 'degraded',
      error: error.message,
      timestamp: new Date().toISOString()
    };
  }
}

async function checkEC2Health() {
  try {
    await ec2.describeRegions({ MaxResults: 1 }).promise();
    return true;
  } catch (error) {
    console.error('EC2 health check failed:', error);
    return false;
  }
}

async function checkRDSHealth() {
  try {
    await rds.describeDBInstances({ MaxRecords: 1 }).promise();
    return true;
  } catch (error) {
    console.error('RDS health check failed:', error);
    return false;
  }
}

async function checkDynamoDBHealth() {
  try {
    const tableName = process.env.DECISIONS_TABLE_NAME;
    if (tableName) {
      await dynamodb.scan({ 
        TableName: tableName, 
        Limit: 1 
      }).promise();
    }
    return true;
  } catch (error) {
    console.error('DynamoDB health check failed:', error);
    return false;
  }
}

async function triggerAIAnalysis() {
  try {
    console.log('Starting mock AI analysis...');
    
    // Gather AWS resource data
    const resourceData = await gatherResourceData();
    
    // Use mock AI engine to analyze the data and generate decisions
    const aiDecisions = await mockAIEngine.analyzeResources(resourceData);
    
    // Store decisions in DynamoDB
    await storeAIDecisions(aiDecisions);
    
    return {
      success: true,
      message: 'Mock AI analysis completed',
      decisionsGenerated: aiDecisions.length,
      timestamp: new Date().toISOString(),
      modelUsed: 'claude-3-sonnet-mock',
      note: 'This analysis was performed by a simulated AI engine. Enable Amazon Bedrock for real AI capabilities.'
    };
  } catch (error) {
    console.error('AI analysis failed:', error);
    return {
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    };
  }
}

async function gatherResourceData() {
  const data = {
    timestamp: new Date().toISOString(),
    account: await getAccountInfo(),
    ec2Instances: [],
    rdsInstances: [],
    s3Buckets: [],
    metrics: {}
  };
  
  try {
    // Get EC2 instances
    const ec2Data = await ec2.describeInstances().promise();
    for (const reservation of ec2Data.Reservations) {
      for (const instance of reservation.Instances) {
        if (instance.State.Name === 'running') {
          const cpuMetrics = await getInstanceCPUUtilization(instance.InstanceId);
          data.ec2Instances.push({
            instanceId: instance.InstanceId,
            instanceType: instance.InstanceType,
            state: instance.State.Name,
            launchTime: instance.LaunchTime,
            cpuUtilization: cpuMetrics,
            tags: instance.Tags || []
          });
        }
      }
    }
    
    // Get RDS instances
    const rdsData = await rds.describeDBInstances().promise();
    for (const instance of rdsData.DBInstances) {
      if (instance.DBInstanceStatus === 'available') {
        data.rdsInstances.push({
          identifier: instance.DBInstanceIdentifier,
          instanceClass: instance.DBInstanceClass,
          engine: instance.Engine,
          status: instance.DBInstanceStatus,
          multiAZ: instance.MultiAZ,
          backupRetention: instance.BackupRetentionPeriod,
          encrypted: instance.StorageEncrypted
        });
      }
    }
    
    // Get S3 buckets (limited for demo)
    const s3 = new AWS.S3();
    const s3Data = await s3.listBuckets().promise();
    for (const bucket of s3Data.Buckets.slice(0, 5)) {
      try {
        const encryption = await s3.getBucketEncryption({ Bucket: bucket.Name }).promise();
        data.s3Buckets.push({
          name: bucket.Name,
          creationDate: bucket.CreationDate,
          encrypted: true
        });
      } catch (error) {
        data.s3Buckets.push({
          name: bucket.Name,
          creationDate: bucket.CreationDate,
          encrypted: false
        });
      }
    }
    
  } catch (error) {
    console.error('Error gathering resource data:', error);
  }
  
  return data;
}

async function getInstanceCPUUtilization(instanceId) {
  try {
    const params = {
      Namespace: 'AWS/EC2',
      MetricName: 'CPUUtilization',
      Dimensions: [
        {
          Name: 'InstanceId',
          Value: instanceId
        }
      ],
      StartTime: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // 7 days ago
      EndTime: new Date(),
      Period: 3600, // 1 hour
      Statistics: ['Average']
    };
    
    const result = await cloudwatch.getMetricStatistics(params).promise();
    
    if (result.Datapoints && result.Datapoints.length > 0) {
      const avgCPU = result.Datapoints.reduce((sum, point) => sum + point.Average, 0) / result.Datapoints.length;
      return Math.round(avgCPU * 100) / 100;
    }
    
    // Return mock data if no metrics available
    return Math.random() * 30 + 5; // Random between 5-35%
  } catch (error) {
    console.error('Error getting CPU utilization:', error);
    return Math.random() * 30 + 5; // Return mock data on error
  }
}

async function storeAIDecisions(decisions) {
  const tableName = process.env.DECISIONS_TABLE_NAME;
  if (!tableName) {
    console.log('No DynamoDB table configured, decisions not stored');
    return;
  }
  
  try {
    for (const decision of decisions) {
      await dynamodb.put({
        TableName: tableName,
        Item: {
          ...decision,
          ttl: Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60) // 30 days TTL
        }
      }).promise();
    }
    console.log(`Stored ${decisions.length} AI decisions in DynamoDB`);
  } catch (error) {
    console.error('Error storing AI decisions:', error);
  }
}

async function getAIDecisions() {
  const tableName = process.env.DECISIONS_TABLE_NAME;
  if (!tableName) {
    return {
      decisions: [],
      summary: {
        decisionsToday: 0,
        actionsExecuted: 0
      },
      agentState: {
        currentTask: null
      }
    };
  }
  
  try {
    const result = await dynamodb.scan({
      TableName: tableName,
      FilterExpression: 'attribute_exists(id)'
    }).promise();
    
    const decisions = result.Items || [];
    const today = new Date().toISOString().split('T')[0];
    const decisionsToday = decisions.filter(d => d.createdAt.startsWith(today)).length;
    const actionsExecuted = decisions.filter(d => d.status === 'completed').length;
    
    return {
      decisions: decisions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
      summary: {
        decisionsToday,
        actionsExecuted
      },
      agentState: {
        currentTask: decisions.find(d => d.status === 'executing')?.title || null
      }
    };
  } catch (error) {
    console.error('Error getting AI decisions:', error);
    return {
      decisions: [],
      summary: {
        decisionsToday: 0,
        actionsExecuted: 0
      },
      agentState: {
        currentTask: null
      }
    };
  }
}

async function getRecommendations() {
  // This is a simplified version that returns the same data as AI decisions
  const aiDecisions = await getAIDecisions();
  return {
    recommendations: aiDecisions.decisions.map(decision => ({
      id: decision.id,
      type: decision.type,
      title: decision.title,
      description: decision.description,
      priority: decision.priority,
      estimatedSavings: decision.estimatedSavings,
      confidence: decision.confidence,
      status: decision.status,
      createdAt: decision.createdAt,
      resourceId: decision.resourceId,
      resourceType: decision.resourceType,
      impact: decision.riskLevel,
      tags: [decision.type, decision.resourceType, decision.priority],
      aiReasoning: decision.reasoning,
      implementationSteps: decision.executionSteps
    }))
  };
}

async function getAccountInfo() {
  try {
    const sts = new AWS.STS();
    const identity = await sts.getCallerIdentity().promise();
    
    // Get some basic resource counts
    const ec2Data = await ec2.describeInstances().promise();
    const s3 = new AWS.S3();
    const s3Data = await s3.listBuckets().promise();
    
    let runningInstances = 0;
    for (const reservation of ec2Data.Reservations) {
      runningInstances += reservation.Instances.filter(i => i.State.Name === 'running').length;
    }
    
    return {
      accountId: identity.Account,
      accountName: `AWS Account ${identity.Account}`,
      resourceCount: runningInstances + s3Data.Buckets.length,
      lastScan: new Date().toISOString(),
      resources: {
        ec2Instances: runningInstances,
        s3Buckets: s3Data.Buckets.length,
        rdsInstances: 0 // Will be updated with actual RDS count
      }
    };
  } catch (error) {
    console.error('Error getting account info:', error);
    return {
      accountId: '123456789012',
      accountName: 'Demo Account',
      resourceCount: 0,
      lastScan: new Date().toISOString(),
      resources: {
        ec2Instances: 0,
        s3Buckets: 0,
        rdsInstances: 0
      }
    };
  }
}

async function getMetrics() {
  return {
    metrics: {
      totalRecommendations: 156,
      implementedRecommendations: 89,
      totalSavings: 18750,
      avgResponseTime: 2.3,
      successRate: 0.94
    }
  };
}

function extractDecisionId(path) {
  const matches = path.match(/\/ai-decisions\/([^\/]+)\//);
  return matches ? matches[1] : null;
}

async function approveDecision(decisionId) {
  const tableName = process.env.DECISIONS_TABLE_NAME;
  if (!tableName || !decisionId) {
    return { success: false, error: 'Invalid parameters' };
  }
  
  try {
    await dynamodb.update({
      TableName: tableName,
      Key: { id: decisionId },
      UpdateExpression: 'SET #status = :status, approvedAt = :timestamp',
      ExpressionAttributeNames: {
        '#status': 'status'
      },
      ExpressionAttributeValues: {
        ':status': 'approved',
        ':timestamp': new Date().toISOString()
      }
    }).promise();
    
    return { success: true, message: 'Decision approved' };
  } catch (error) {
    console.error('Error approving decision:', error);
    return { success: false, error: error.message };
  }
}

async function executeDecision(decisionId) {
  const tableName = process.env.DECISIONS_TABLE_NAME;
  if (!tableName || !decisionId) {
    return { success: false, error: 'Invalid parameters' };
  }
  
  try {
    // Update status to executing
    await dynamodb.update({
      TableName: tableName,
      Key: { id: decisionId },
      UpdateExpression: 'SET #status = :status, executionStarted = :timestamp',
      ExpressionAttributeNames: {
        '#status': 'status'
      },
      ExpressionAttributeValues: {
        ':status': 'executing',
        ':timestamp': new Date().toISOString()
      }
    }).promise();
    
    // Simulate execution delay
    setTimeout(async () => {
      try {
        await dynamodb.update({
          TableName: tableName,
          Key: { id: decisionId },
          UpdateExpression: 'SET #status = :status, executionCompleted = :timestamp',
          ExpressionAttributeNames: {
            '#status': 'status'
          },
          ExpressionAttributeValues: {
            ':status': 'completed',
            ':timestamp': new Date().toISOString()
          }
        }).promise();
      } catch (error) {
        console.error('Error completing execution:', error);
      }
    }, 5000); // Complete after 5 seconds
    
    return { success: true, message: 'Execution started' };
  } catch (error) {
    console.error('Error executing decision:', error);
    return { success: false, error: error.message };
  }
}