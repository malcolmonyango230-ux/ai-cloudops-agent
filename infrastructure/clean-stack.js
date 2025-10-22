const cdk = require('aws-cdk-lib');
const dynamodb = require('aws-cdk-lib/aws-dynamodb');
const lambda = require('aws-cdk-lib/aws-lambda');
const apigateway = require('aws-cdk-lib/aws-apigateway');
const sns = require('aws-cdk-lib/aws-sns');
const iam = require('aws-cdk-lib/aws-iam');
const kms = require('aws-cdk-lib/aws-kms');

class SimpleCloudOpsStack extends cdk.Stack {
  constructor(scope, id, props) {
    super(scope, id, props);

    const environment = props.environment || 'dev';

    // KMS Key for encryption
    const kmsKey = new kms.Key(this, 'CloudOpsKMSKey', {
      alias: `cloudops-agent-${environment}`,
      description: `KMS key for CloudOps Agent ${environment} environment encryption`,
      enableKeyRotation: true,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // DynamoDB Tables
    const metricsTable = new dynamodb.Table(this, 'MetricsTable', {
      tableName: `cloudops-metrics-${environment}`,
      partitionKey: { name: 'resourceId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'timestamp', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: kmsKey,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    const decisionsTable = new dynamodb.Table(this, 'DecisionsTable', {
      tableName: `cloudops-decisions-${environment}`,
      partitionKey: { name: 'decisionId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: kmsKey,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    const configurationsTable = new dynamodb.Table(this, 'ConfigurationsTable', {
      tableName: `cloudops-configurations-${environment}`,
      partitionKey: { name: 'accountId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'configType', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: kmsKey,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // SNS Topics
    const approvalTopic = new sns.Topic(this, 'ApprovalTopic', {
      topicName: `cloudops-approvals-${environment}`,
      displayName: 'CloudOps Agent Approval Requests',
      masterKey: kmsKey,
    });

    const alertTopic = new sns.Topic(this, 'AlertTopic', {
      topicName: `cloudops-alerts-${environment}`,
      displayName: 'CloudOps Agent Alerts',
      masterKey: kmsKey,
    });

    // Lambda Execution Role with Real AWS Permissions
    const lambdaRole = new iam.Role(this, 'LambdaExecutionRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
      inlinePolicies: {
        CloudOpsAgentPolicy: new iam.PolicyDocument({
          statements: [
            // DynamoDB Access
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'dynamodb:GetItem',
                'dynamodb:PutItem',
                'dynamodb:UpdateItem',
                'dynamodb:DeleteItem',
                'dynamodb:Query',
                'dynamodb:Scan'
              ],
              resources: [
                metricsTable.tableArn,
                decisionsTable.tableArn,
                configurationsTable.tableArn
              ]
            }),
            // SNS Access
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['sns:Publish'],
              resources: [approvalTopic.topicArn, alertTopic.topicArn]
            }),
            // KMS Access
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['kms:Decrypt', 'kms:GenerateDataKey'],
              resources: [kmsKey.keyArn]
            }),
            // EC2 Read Access
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'ec2:DescribeInstances',
                'ec2:DescribeInstanceStatus',
                'ec2:DescribeRegions'
              ],
              resources: ['*']
            }),
            // RDS Read Access
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'rds:DescribeDBInstances',
                'rds:DescribeDBClusters'
              ],
              resources: ['*']
            }),
            // S3 Read Access
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                's3:ListAllMyBuckets',
                's3:GetBucketEncryption',
                's3:GetBucketLocation'
              ],
              resources: ['*']
            }),
            // CloudWatch Metrics Access
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'cloudwatch:GetMetricStatistics',
                'cloudwatch:GetMetricData',
                'cloudwatch:ListMetrics'
              ],
              resources: ['*']
            }),
            // STS Access for Account Info
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['sts:GetCallerIdentity'],
              resources: ['*']
            }),
            // Bedrock Access for AI Recommendations
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'bedrock:InvokeModel',
                'bedrock:InvokeModelWithResponseStream'
              ],
              resources: [
                'arn:aws:bedrock:us-east-1::foundation-model/anthropic.claude-3-sonnet-20240229-v1:0',
                'arn:aws:bedrock:us-east-1::foundation-model/anthropic.claude-3-haiku-20240307-v1:0'
              ]
            })
          ]
        })
      }
    });

    // Create package.json for Lambda dependencies
    const packageJson = {
      name: 'cloudops-lambda',
      version: '1.0.0',
      dependencies: {
        'aws-sdk': '^2.1000.0'
      }
    };

    // Lambda Function with Real AWS Integration
    const managementApi = new lambda.Function(this, 'ManagementApi', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'real-aws-lambda.handler',
      code: lambda.Code.fromAsset('./infrastructure'),
      role: lambdaRole,
      environment: {
        METRICS_TABLE_NAME: metricsTable.tableName,
        DECISIONS_TABLE_NAME: decisionsTable.tableName,
        CONFIGURATIONS_TABLE_NAME: configurationsTable.tableName,
        APPROVAL_TOPIC_ARN: approvalTopic.topicArn,
        ALERT_TOPIC_ARN: alertTopic.topicArn,
        ENVIRONMENT: environment,
      },
      timeout: cdk.Duration.minutes(5),
      memorySize: 512,
    });

    // API Gateway
    const api = new apigateway.RestApi(this, 'CloudOpsApi', {
      restApiName: `cloudops-api-${environment}`,
      description: 'CloudOps Agent Management API - Real AWS Data',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['Content-Type', 'Authorization'],
      },
    });

    const integration = new apigateway.LambdaIntegration(managementApi);

    // API Routes
    const v1 = api.root.addResource('v1');
    const health = v1.addResource('health');
    health.addMethod('GET', integration);

    const configurations = v1.addResource('configurations');
    configurations.addMethod('GET', integration);
    configurations.addMethod('POST', integration);

    const recommendations = v1.addResource('recommendations');
    recommendations.addMethod('GET', integration);

    const accounts = v1.addResource('accounts');
    accounts.addMethod('GET', integration);

    const workflows = v1.addResource('workflows');
    workflows.addMethod('GET', integration);

    const metrics = v1.addResource('metrics');
    metrics.addMethod('GET', integration);

    // Outputs
    new cdk.CfnOutput(this, 'ApiGatewayUrl', {
      value: api.url,
      description: 'CloudOps Agent Management API URL - Real AWS Data',
    });

    new cdk.CfnOutput(this, 'ApprovalTopicArn', {
      value: approvalTopic.topicArn,
      description: 'ARN of the approval requests SNS topic',
    });

    new cdk.CfnOutput(this, 'MetricsTableName', {
      value: metricsTable.tableName,
      description: 'Name of the metrics DynamoDB table',
    });
  }
}

module.exports = { SimpleCloudOpsStack };