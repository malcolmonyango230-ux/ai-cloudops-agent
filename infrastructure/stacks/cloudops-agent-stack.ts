import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as stepfunctions from 'aws-cdk-lib/aws-stepfunctions';
import * as sfnTasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as wafv2 from 'aws-cdk-lib/aws-wafv2';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudtrail from 'aws-cdk-lib/aws-cloudtrail';
import * as config from 'aws-cdk-lib/aws-config';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatch_actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';
import { IAMPolicies } from '../security/iam-policies';
import { EncryptionConfig } from '../security/encryption';
import { ComplianceConfig } from '../security/compliance';
import { BedrockSetup } from '../bedrock-setup';

export interface CloudOpsAgentStackProps extends cdk.StackProps {
  environment: string;
}

export class CloudOpsAgentStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: CloudOpsAgentStackProps) {
    super(scope, id, props);

    // Security and Encryption Setup
    const kmsKey = EncryptionConfig.createCloudOpsKMSKey(this, props.environment);
    const vpcConfig = EncryptionConfig.createSecureVPCConfig(this, props.environment);
    const webAcl = EncryptionConfig.createWAFConfiguration(this, props.environment);
    const cloudTrailConfig = EncryptionConfig.createCloudTrailConfig(this, props.environment, kmsKey);

    // Compliance Configuration
    const configRecorder = ComplianceConfig.createConfigRecorder(this, props.environment);
    const complianceRules = ComplianceConfig.createComplianceRules(this, props.environment);

    // DynamoDB Tables with encryption
    const metricsTable = this.createMetricsTable(kmsKey);
    const decisionsTable = this.createDecisionsTable(kmsKey);
    const configurationsTable = this.createConfigurationsTable(kmsKey);
    const resourceConfigTable = this.createResourceConfigTable(kmsKey);
    const auditLogTable = this.createAuditLogTable(kmsKey);

    // SNS Topics with encryption
    const approvalTopic = this.createApprovalTopic(kmsKey);
    const alertTopic = this.createAlertTopic(kmsKey);
    const emergencyTopic = this.createEmergencyTopic(kmsKey);

    // Lambda Functions
    const lambdaFunctions = this.createLambdaFunctions(
      metricsTable,
      decisionsTable,
      configurationsTable,
      resourceConfigTable,
      auditLogTable,
      approvalTopic,
      alertTopic
    );

    // Step Functions
    const workflows = this.createStepFunctions(
      lambdaFunctions,
      approvalTopic,
      alertTopic,
      emergencyTopic
    );

    // EventBridge Rules
    this.createEventRules(lambdaFunctions);

    // API Gateway
    this.createApiGateway(lambdaFunctions.managementApi);

    // Outputs
    this.createOutputs(workflows, approvalTopic);
  }

  private createMetricsTable(kmsKey: kms.Key): dynamodb.Table {
    const environment = this.node.tryGetContext('environment') || 'dev';
    const table = new dynamodb.Table(this, 'MetricsTable', {
      tableName: `cloudops-metrics-${environment}`,
      partitionKey: { name: 'resourceId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'timestamp', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      pointInTimeRecovery: true,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: kmsKey,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
    });

    // GSI for querying by resource type and timestamp
    table.addGlobalSecondaryIndex({
      indexName: 'ResourceTypeTimestampIndex',
      partitionKey: { name: 'resourceType', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'timestamp', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying by account and region
    table.addGlobalSecondaryIndex({
      indexName: 'AccountRegionIndex',
      partitionKey: { name: 'accountId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'region', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // LSI for querying by resource type within same resourceId
    table.addLocalSecondaryIndex({
      indexName: 'ResourceTypeIndex',
      sortKey: { name: 'resourceType', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    return table;
  }

  private createDecisionsTable(kmsKey: kms.Key): dynamodb.Table {
    const environment = this.node.tryGetContext('environment') || 'dev';
    const table = new dynamodb.Table(this, 'DecisionsTable', {
      tableName: `cloudops-decisions-${environment}`,
      partitionKey: { name: 'decisionId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecovery: true,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: kmsKey,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
    });

    // GSI for querying decisions by resource
    table.addGlobalSecondaryIndex({
      indexName: 'ResourceDecisionsIndex',
      partitionKey: { name: 'resourceId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying decisions by status and creation time
    table.addGlobalSecondaryIndex({
      indexName: 'StatusCreatedAtIndex',
      partitionKey: { name: 'status', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying decisions requiring approval
    table.addGlobalSecondaryIndex({
      indexName: 'ApprovalRequiredIndex',
      partitionKey: { name: 'requiresApproval', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying by recommendation type
    table.addGlobalSecondaryIndex({
      indexName: 'RecommendationTypeIndex',
      partitionKey: { name: 'recommendationType', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    return table;
  }

  private createConfigurationsTable(kmsKey: kms.Key): dynamodb.Table {
    const environment = this.node.tryGetContext('environment') || 'dev';
    const table = new dynamodb.Table(this, 'ConfigurationsTable', {
      tableName: `cloudops-configurations-${environment}`,
      partitionKey: { name: 'accountId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'configType', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecovery: true,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: kmsKey,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
    });

    // GSI for querying configurations by environment
    table.addGlobalSecondaryIndex({
      indexName: 'EnvironmentIndex',
      partitionKey: { name: 'environment', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'lastModified', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying by automation level
    table.addGlobalSecondaryIndex({
      indexName: 'AutomationLevelIndex',
      partitionKey: { name: 'automationLevel', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'lastModified', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // LSI for querying by configuration version within same account
    table.addLocalSecondaryIndex({
      indexName: 'ConfigVersionIndex',
      sortKey: { name: 'version', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    return table;
  }

  private createResourceConfigTable(kmsKey: kms.Key): dynamodb.Table {
    const environment = this.node.tryGetContext('environment') || 'dev';
    const table = new dynamodb.Table(this, 'ResourceConfigTable', {
      tableName: `cloudops-resource-config-${environment}`,
      partitionKey: { name: 'resourceId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'configurationStateId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      pointInTimeRecovery: true,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: kmsKey,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
    });

    // GSI for querying by resource type and creation time
    table.addGlobalSecondaryIndex({
      indexName: 'ResourceTypeCreatedIndex',
      partitionKey: { name: 'resourceType', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'resourceCreationTime', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying by compliance status
    table.addGlobalSecondaryIndex({
      indexName: 'ComplianceStatusIndex',
      partitionKey: { name: 'complianceStatus', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'lastModified', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying by account and region
    table.addGlobalSecondaryIndex({
      indexName: 'AccountRegionConfigIndex',
      partitionKey: { name: 'accountId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'region', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    return table;
  }

  private createAuditLogTable(kmsKey: kms.Key): dynamodb.Table {
    const environment = this.node.tryGetContext('environment') || 'dev';
    const table = new dynamodb.Table(this, 'AuditLogTable', {
      tableName: `cloudops-audit-logs-${environment}`,
      partitionKey: { name: 'logId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'timestamp', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      pointInTimeRecovery: true,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: kmsKey,
      removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // GSI for querying by action type and timestamp
    table.addGlobalSecondaryIndex({
      indexName: 'ActionTypeTimestampIndex',
      partitionKey: { name: 'actionType', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'timestamp', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying by resource and timestamp
    table.addGlobalSecondaryIndex({
      indexName: 'ResourceTimestampIndex',
      partitionKey: { name: 'resourceId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'timestamp', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for querying by user and timestamp
    table.addGlobalSecondaryIndex({
      indexName: 'UserTimestampIndex',
      partitionKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'timestamp', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    return table;
  }

  private createApprovalTopic(kmsKey: kms.Key): sns.Topic {
    const environment = this.node.tryGetContext('environment') || 'dev';
    return new sns.Topic(this, 'ApprovalTopic', {
      topicName: `cloudops-approvals-${environment}`,
      displayName: 'CloudOps Agent Approval Requests',
      masterKey: kmsKey,
    });
  }

  private createAlertTopic(kmsKey: kms.Key): sns.Topic {
    const environment = this.node.tryGetContext('environment') || 'dev';
    return new sns.Topic(this, 'AlertTopic', {
      topicName: `cloudops-alerts-${environment}`,
      displayName: 'CloudOps Agent Alerts',
      masterKey: kmsKey,
    });
  }

  private createEmergencyTopic(kmsKey: kms.Key): sns.Topic {
    const environment = this.node.tryGetContext('environment') || 'dev';
    return new sns.Topic(this, 'EmergencyTopic', {
      topicName: `cloudops-emergency-${environment}`,
      displayName: 'CloudOps Agent Emergency Notifications',
      masterKey: kmsKey,
    });
  }

  private createLambdaFunctions(
    metricsTable: dynamodb.Table,
    decisionsTable: dynamodb.Table,
    configurationsTable: dynamodb.Table,
    resourceConfigTable: dynamodb.Table,
    auditLogTable: dynamodb.Table,
    approvalTopic: sns.Topic,
    alertTopic: sns.Topic
  ) {
    const commonEnvironment = {
      METRICS_TABLE_NAME: metricsTable.tableName,
      DECISIONS_TABLE_NAME: decisionsTable.tableName,
      CONFIGURATIONS_TABLE_NAME: configurationsTable.tableName,
      RESOURCE_CONFIG_TABLE_NAME: resourceConfigTable.tableName,
      AUDIT_LOG_TABLE_NAME: auditLogTable.tableName,
      APPROVAL_TOPIC_ARN: approvalTopic.topicArn,
      ALERT_TOPIC_ARN: alertTopic.topicArn,
      ENVIRONMENT: this.node.tryGetContext('environment') || 'dev',
    };

    // Data Collectors
    const metricsCollector = new lambda.Function(this, 'MetricsCollector', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'metrics-collector.handler',
      code: lambda.Code.fromAsset('dist/lambda/data-collectors'),
      timeout: cdk.Duration.minutes(5),
      environment: commonEnvironment,
    });

    const configCollector = new lambda.Function(this, 'ConfigCollector', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'config-collector.handler',
      code: lambda.Code.fromAsset('dist/lambda/data-collectors'),
      timeout: cdk.Duration.minutes(5),
      environment: commonEnvironment,
    });

    const costCollector = new lambda.Function(this, 'CostCollector', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'cost-collector.handler',
      code: lambda.Code.fromAsset('dist/lambda/data-collectors'),
      timeout: cdk.Duration.minutes(5),
      environment: commonEnvironment,
    });

    // Bedrock Agent
    const bedrockAgent = new lambda.Function(this, 'BedrockAgent', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'agent-core.handler',
      code: lambda.Code.fromAsset('dist/lambda/bedrock-agent'),
      timeout: cdk.Duration.minutes(10),
      environment: commonEnvironment,
    });

    // Action Executors
    const validationFunction = new lambda.Function(this, 'ValidationFunction', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'validation.handler',
      code: lambda.Code.fromAsset('dist/lambda/action-executors'),
      timeout: cdk.Duration.minutes(5),
      environment: commonEnvironment,
    });

    const ec2Actions = new lambda.Function(this, 'EC2Actions', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'ec2-actions.handler',
      code: lambda.Code.fromAsset('dist/lambda/action-executors'),
      timeout: cdk.Duration.minutes(10),
      environment: commonEnvironment,
    });

    const rdsActions = new lambda.Function(this, 'RDSActions', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'rds-actions.handler',
      code: lambda.Code.fromAsset('dist/lambda/action-executors'),
      timeout: cdk.Duration.minutes(10),
      environment: commonEnvironment,
    });

    // API Functions
    const managementApi = new lambda.Function(this, 'ManagementApi', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'management-api.handler',
      code: lambda.Code.fromAsset('dist/lambda/api'),
      timeout: cdk.Duration.seconds(30),
      environment: commonEnvironment,
    });

    // Grant permissions
    this.grantPermissions(
      [metricsCollector, configCollector, costCollector, bedrockAgent, validationFunction, ec2Actions, rdsActions, managementApi],
      metricsTable,
      decisionsTable,
      configurationsTable,
      resourceConfigTable,
      auditLogTable,
      approvalTopic,
      alertTopic
    );

    return {
      metricsCollector,
      configCollector,
      costCollector,
      bedrockAgent,
      validationFunction,
      ec2Actions,
      rdsActions,
      managementApi,
    };
  }

  private grantPermissions(
    functions: lambda.Function[],
    metricsTable: dynamodb.Table,
    decisionsTable: dynamodb.Table,
    configurationsTable: dynamodb.Table,
    resourceConfigTable: dynamodb.Table,
    auditLogTable: dynamodb.Table,
    approvalTopic: sns.Topic,
    alertTopic: sns.Topic
  ) {
    functions.forEach(fn => {
      // DynamoDB permissions
      metricsTable.grantReadWriteData(fn);
      decisionsTable.grantReadWriteData(fn);
      configurationsTable.grantReadWriteData(fn);
      resourceConfigTable.grantReadWriteData(fn);
      auditLogTable.grantReadWriteData(fn);

      // SNS permissions
      approvalTopic.grantPublish(fn);
      alertTopic.grantPublish(fn);

      // CloudWatch permissions
      fn.addToRolePolicy(new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'cloudwatch:GetMetricStatistics',
          'cloudwatch:ListMetrics',
          'cloudwatch:GetMetricData',
        ],
        resources: ['*'],
      }));

      // AWS Config permissions
      fn.addToRolePolicy(new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'config:GetResourceConfigHistory',
          'config:ListDiscoveredResources',
          'config:GetComplianceDetailsByResource',
        ],
        resources: ['*'],
      }));

      // Cost Explorer permissions
      fn.addToRolePolicy(new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'ce:GetCostAndUsage',
          'ce:GetUsageReport',
          'ce:GetReservationCoverage',
          'ce:GetReservationPurchaseRecommendation',
        ],
        resources: ['*'],
      }));

      // Enhanced Bedrock permissions
      BedrockSetup.addBedrockPermissions(fn);

      // EC2 and RDS permissions (for action executors)
      fn.addToRolePolicy(new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: [
          'ec2:DescribeInstances',
          'ec2:StartInstances',
          'ec2:StopInstances',
          'ec2:ModifyInstanceAttribute',
          'rds:DescribeDBInstances',
          'rds:ModifyDBInstance',
          'autoscaling:UpdateAutoScalingGroup',
        ],
        resources: ['*'],
      }));
    });
  }

  private createStepFunctions(
    lambdaFunctions: any,
    approvalTopic: sns.Topic,
    alertTopic: sns.Topic,
    emergencyTopic: sns.Topic
  ) {
    // Resource Optimization Workflow
    const optimizationWorkflow = new stepfunctions.StateMachine(this, 'OptimizationWorkflow', {
      stateMachineName: `cloudops-optimization-${this.node.tryGetContext('environment') || 'dev'}`,
      definition: this.createOptimizationWorkflowDefinition(lambdaFunctions, approvalTopic),
      timeout: cdk.Duration.hours(1),
    });

    // Emergency Response Workflow
    const emergencyWorkflow = new stepfunctions.StateMachine(this, 'EmergencyWorkflow', {
      stateMachineName: `cloudops-emergency-${this.node.tryGetContext('environment') || 'dev'}`,
      definition: this.createEmergencyWorkflowDefinition(lambdaFunctions, alertTopic, emergencyTopic),
      timeout: cdk.Duration.minutes(30),
    });

    return {
      optimizationWorkflow,
      emergencyWorkflow,
    };
  }

  private createOptimizationWorkflowDefinition(lambdaFunctions: any, approvalTopic: sns.Topic) {
    const validateAction = new sfnTasks.LambdaInvoke(this, 'ValidateAction', {
      lambdaFunction: lambdaFunctions.validationFunction,
      outputPath: '$.Payload',
    });

    const requestApproval = new sfnTasks.SnsPublish(this, 'RequestApproval', {
      topic: approvalTopic,
      integrationPattern: stepfunctions.IntegrationPattern.WAIT_FOR_TASK_TOKEN,
      message: stepfunctions.TaskInput.fromObject({
        'action.$': '$.action',
        'resourceId.$': '$.resourceId',
        'taskToken': stepfunctions.JsonPath.taskToken,
      }),
    });

    const executeEC2Action = new sfnTasks.LambdaInvoke(this, 'ExecuteEC2Action', {
      lambdaFunction: lambdaFunctions.ec2Actions,
      outputPath: '$.Payload',
    });

    const executeRDSAction = new sfnTasks.LambdaInvoke(this, 'ExecuteRDSAction', {
      lambdaFunction: lambdaFunctions.rdsActions,
      outputPath: '$.Payload',
    });

    // Build workflow definition
    const definition = validateAction
      .next(new stepfunctions.Choice(this, 'CheckValidation')
        .when(stepfunctions.Condition.booleanEquals('$.success', false),
          new stepfunctions.Fail(this, 'ValidationFailed'))
        .otherwise(new stepfunctions.Choice(this, 'CheckApproval')
          .when(stepfunctions.Condition.booleanEquals('$.requiresApproval', true), requestApproval)
          .otherwise(new stepfunctions.Choice(this, 'ChooseAction')
            .when(stepfunctions.Condition.stringEquals('$.action', 'EC2_ACTION'), executeEC2Action)
            .when(stepfunctions.Condition.stringEquals('$.action', 'RDS_ACTION'), executeRDSAction)
            .otherwise(new stepfunctions.Fail(this, 'UnsupportedAction')))));

    return definition;
  }

  private createEmergencyWorkflowDefinition(lambdaFunctions: any, alertTopic: sns.Topic, emergencyTopic: sns.Topic) {
    const assessEmergency = new sfnTasks.LambdaInvoke(this, 'AssessEmergency', {
      lambdaFunction: lambdaFunctions.validationFunction,
      outputPath: '$.Payload',
    });

    const sendEmergencyNotification = new sfnTasks.SnsPublish(this, 'SendEmergencyNotification', {
      topic: emergencyTopic,
      message: stepfunctions.TaskInput.fromObject({
        'alert': 'EMERGENCY ACTION EXECUTED',
        'action.$': '$.action',
        'resourceId.$': '$.resourceId',
      }),
    });

    const executeEmergencyAction = new sfnTasks.LambdaInvoke(this, 'ExecuteEmergencyAction', {
      lambdaFunction: lambdaFunctions.ec2Actions,
      outputPath: '$.Payload',
    });

    const definition = assessEmergency
      .next(new stepfunctions.Choice(this, 'CheckEmergencyLevel')
        .when(stepfunctions.Condition.stringEquals('$.riskLevel', 'CRITICAL'),
          new stepfunctions.Parallel(this, 'EmergencyResponse')
            .branch(executeEmergencyAction)
            .branch(sendEmergencyNotification))
        .otherwise(new stepfunctions.Succeed(this, 'EmergencyHandled')));

    return definition;
  }

  private createEventRules(lambdaFunctions: any) {
    // Schedule metrics collection every minute
    new events.Rule(this, 'MetricsCollectionRule', {
      schedule: events.Schedule.rate(cdk.Duration.minutes(1)),
      targets: [new targets.LambdaFunction(lambdaFunctions.metricsCollector)],
    });

    // Schedule cost collection daily
    new events.Rule(this, 'CostCollectionRule', {
      schedule: events.Schedule.cron({ hour: '6', minute: '0' }),
      targets: [new targets.LambdaFunction(lambdaFunctions.costCollector)],
    });

    // Config changes trigger config collector
    new events.Rule(this, 'ConfigChangeRule', {
      eventPattern: {
        source: ['aws.config'],
        detailType: ['Config Configuration Item Change'],
      },
      targets: [new targets.LambdaFunction(lambdaFunctions.configCollector)],
    });
  }

  private createApiGateway(managementApiFunction: lambda.Function) {
    const api = new apigateway.RestApi(this, 'CloudOpsApi', {
      restApiName: `cloudops-api-${this.node.tryGetContext('environment') || 'dev'}`,
      description: 'CloudOps Agent Management API',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['Content-Type', 'Authorization', 'X-Amz-Date', 'X-Api-Key', 'X-Amz-Security-Token'],
      },
      deployOptions: {
        stageName: this.node.tryGetContext('environment') || 'dev',
        throttlingRateLimit: 1000,
        throttlingBurstLimit: 2000,
        loggingLevel: apigateway.MethodLoggingLevel.INFO,
        dataTraceEnabled: true,
        metricsEnabled: true,
      },
    });

    const integration = new apigateway.LambdaIntegration(managementApiFunction, {
      requestTemplates: {
        'application/json': JSON.stringify({
          httpMethod: '$context.httpMethod',
          resourcePath: '$context.resourcePath',
          pathParameters: '$input.params().path',
          queryStringParameters: '$input.params().querystring',
          headers: '$input.params().header',
          body: '$input.body',
          requestContext: {
            requestId: '$context.requestId',
            identity: {
              sourceIp: '$context.identity.sourceIp',
              userAgent: '$context.identity.userAgent',
            },
          },
        }),
      },
    });

    // Add API routes
    const v1 = api.root.addResource('v1');

    // Configuration management endpoints
    const configurations = v1.addResource('configurations');
    configurations.addMethod('GET', integration); // List configurations
    configurations.addMethod('POST', integration); // Create configuration
    
    const configurationById = configurations.addResource('{accountId}');
    configurationById.addMethod('GET', integration); // Get specific configuration
    configurationById.addMethod('PUT', integration); // Update configuration
    configurationById.addMethod('DELETE', integration); // Delete configuration

    // Recommendation management endpoints
    const recommendations = v1.addResource('recommendations');
    recommendations.addMethod('GET', integration); // List recommendations
    
    const recommendationById = recommendations.addResource('{decisionId}');
    recommendationById.addMethod('GET', integration); // Get specific recommendation
    
    const approveRecommendation = recommendationById.addResource('approve');
    approveRecommendation.addMethod('POST', integration); // Approve recommendation
    
    const rejectRecommendation = recommendationById.addResource('reject');
    rejectRecommendation.addMethod('POST', integration); // Reject recommendation

    // Account management endpoints
    const accounts = v1.addResource('accounts');
    accounts.addMethod('GET', integration); // List accounts
    accounts.addMethod('POST', integration); // Register account
    
    const accountById = accounts.addResource('{accountId}');
    accountById.addMethod('GET', integration); // Get specific account
    accountById.addMethod('PUT', integration); // Update account
    accountById.addMethod('DELETE', integration); // Deregister account

    // Workflow management endpoints
    const workflows = v1.addResource('workflows');
    workflows.addMethod('GET', integration); // List workflows
    workflows.addMethod('POST', integration); // Create workflow
    
    const workflowById = workflows.addResource('{workflowId}');
    workflowById.addMethod('GET', integration); // Get specific workflow
    workflowById.addMethod('PUT', integration); // Update workflow
    workflowById.addMethod('DELETE', integration); // Delete workflow

    // Health check endpoint
    const health = v1.addResource('health');
    health.addMethod('GET', integration);

    // Add API Gateway authorizer for JWT validation
    const authorizer = new apigateway.RequestAuthorizer(this, 'ApiAuthorizer', {
      handler: managementApiFunction,
      identitySources: [apigateway.IdentitySource.header('Authorization')],
      authorizerName: 'CloudOpsAuthorizer',
      resultsCacheTtl: cdk.Duration.minutes(5),
    });

    // Apply authorizer to protected endpoints (all except health)
    const protectedResources = [
      configurations,
      configurationById,
      recommendations,
      recommendationById,
      approveRecommendation,
      rejectRecommendation,
      accounts,
      accountById,
      workflows,
      workflowById,
    ];

    protectedResources.forEach(resource => {
      resource.addMethod('OPTIONS', integration, {
        authorizationType: apigateway.AuthorizationType.NONE,
      });
    });

    // Add usage plan for API rate limiting
    const usagePlan = api.addUsagePlan('CloudOpsUsagePlan', {
      name: `cloudops-usage-plan-${this.node.tryGetContext('environment') || 'dev'}`,
      description: 'Usage plan for CloudOps Agent API',
      throttle: {
        rateLimit: 1000,
        burstLimit: 2000,
      },
      quota: {
        limit: 100000,
        period: apigateway.Period.DAY,
      },
    });

    usagePlan.addApiStage({
      stage: api.deploymentStage,
    });

    // Output API Gateway URL
    new cdk.CfnOutput(this, 'ApiGatewayUrl', {
      value: api.url,
      description: 'CloudOps Agent Management API URL',
    });

    return api;
  }

  private createOutputs(workflows: any, approvalTopic: sns.Topic) {
    new cdk.CfnOutput(this, 'OptimizationWorkflowArn', {
      value: workflows.optimizationWorkflow.stateMachineArn,
      description: 'ARN of the resource optimization workflow',
    });

    new cdk.CfnOutput(this, 'EmergencyWorkflowArn', {
      value: workflows.emergencyWorkflow.stateMachineArn,
      description: 'ARN of the emergency response workflow',
    });

    new cdk.CfnOutput(this, 'ApprovalTopicArn', {
      value: approvalTopic.topicArn,
      description: 'ARN of the approval requests SNS topic',
    });
  }
}