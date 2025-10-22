"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CloudOpsAgentStack = void 0;
const cdk = require("aws-cdk-lib");
const lambda = require("aws-cdk-lib/aws-lambda");
const dynamodb = require("aws-cdk-lib/aws-dynamodb");
const sns = require("aws-cdk-lib/aws-sns");
const stepfunctions = require("aws-cdk-lib/aws-stepfunctions");
const sfnTasks = require("aws-cdk-lib/aws-stepfunctions-tasks");
const events = require("aws-cdk-lib/aws-events");
const targets = require("aws-cdk-lib/aws-events-targets");
const iam = require("aws-cdk-lib/aws-iam");
const apigateway = require("aws-cdk-lib/aws-apigateway");
const encryption_1 = require("../security/encryption");
const compliance_1 = require("../security/compliance");
class CloudOpsAgentStack extends cdk.Stack {
    constructor(scope, id, props) {
        super(scope, id, props);
        // Security and Encryption Setup
        const kmsKey = encryption_1.EncryptionConfig.createCloudOpsKMSKey(this, props.environment);
        const vpcConfig = encryption_1.EncryptionConfig.createSecureVPCConfig(this, props.environment);
        const webAcl = encryption_1.EncryptionConfig.createWAFConfiguration(this, props.environment);
        const cloudTrailConfig = encryption_1.EncryptionConfig.createCloudTrailConfig(this, props.environment, kmsKey);
        // Compliance Configuration
        const configRecorder = compliance_1.ComplianceConfig.createConfigRecorder(this, props.environment);
        const complianceRules = compliance_1.ComplianceConfig.createComplianceRules(this, props.environment);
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
        const lambdaFunctions = this.createLambdaFunctions(metricsTable, decisionsTable, configurationsTable, resourceConfigTable, auditLogTable, approvalTopic, alertTopic);
        // Step Functions
        const workflows = this.createStepFunctions(lambdaFunctions, approvalTopic, alertTopic, emergencyTopic);
        // EventBridge Rules
        this.createEventRules(lambdaFunctions);
        // API Gateway
        this.createApiGateway(lambdaFunctions.managementApi);
        // Outputs
        this.createOutputs(workflows, approvalTopic);
    }
    createMetricsTable(kmsKey) {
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
    createDecisionsTable(kmsKey) {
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
    createConfigurationsTable(kmsKey) {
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
    createResourceConfigTable(kmsKey) {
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
    createAuditLogTable(kmsKey) {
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
    createApprovalTopic(kmsKey) {
        const environment = this.node.tryGetContext('environment') || 'dev';
        return new sns.Topic(this, 'ApprovalTopic', {
            topicName: `cloudops-approvals-${environment}`,
            displayName: 'CloudOps Agent Approval Requests',
            masterKey: kmsKey,
        });
    }
    createAlertTopic(kmsKey) {
        const environment = this.node.tryGetContext('environment') || 'dev';
        return new sns.Topic(this, 'AlertTopic', {
            topicName: `cloudops-alerts-${environment}`,
            displayName: 'CloudOps Agent Alerts',
            masterKey: kmsKey,
        });
    }
    createEmergencyTopic(kmsKey) {
        const environment = this.node.tryGetContext('environment') || 'dev';
        return new sns.Topic(this, 'EmergencyTopic', {
            topicName: `cloudops-emergency-${environment}`,
            displayName: 'CloudOps Agent Emergency Notifications',
            masterKey: kmsKey,
        });
    }
    createLambdaFunctions(metricsTable, decisionsTable, configurationsTable, resourceConfigTable, auditLogTable, approvalTopic, alertTopic) {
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
        this.grantPermissions([metricsCollector, configCollector, costCollector, bedrockAgent, validationFunction, ec2Actions, rdsActions, managementApi], metricsTable, decisionsTable, configurationsTable, resourceConfigTable, auditLogTable, approvalTopic, alertTopic);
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
    grantPermissions(functions, metricsTable, decisionsTable, configurationsTable, resourceConfigTable, auditLogTable, approvalTopic, alertTopic) {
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
            // Bedrock permissions
            fn.addToRolePolicy(new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                    'bedrock:InvokeAgent',
                    'bedrock:InvokeModel',
                ],
                resources: ['*'],
            }));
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
    createStepFunctions(lambdaFunctions, approvalTopic, alertTopic, emergencyTopic) {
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
    createOptimizationWorkflowDefinition(lambdaFunctions, approvalTopic) {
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
            .when(stepfunctions.Condition.booleanEquals('$.success', false), new stepfunctions.Fail(this, 'ValidationFailed'))
            .otherwise(new stepfunctions.Choice(this, 'CheckApproval')
            .when(stepfunctions.Condition.booleanEquals('$.requiresApproval', true), requestApproval)
            .otherwise(new stepfunctions.Choice(this, 'ChooseAction')
            .when(stepfunctions.Condition.stringEquals('$.action', 'EC2_ACTION'), executeEC2Action)
            .when(stepfunctions.Condition.stringEquals('$.action', 'RDS_ACTION'), executeRDSAction)
            .otherwise(new stepfunctions.Fail(this, 'UnsupportedAction')))));
        return definition;
    }
    createEmergencyWorkflowDefinition(lambdaFunctions, alertTopic, emergencyTopic) {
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
            .when(stepfunctions.Condition.stringEquals('$.riskLevel', 'CRITICAL'), new stepfunctions.Parallel(this, 'EmergencyResponse')
            .branch(executeEmergencyAction)
            .branch(sendEmergencyNotification))
            .otherwise(new stepfunctions.Succeed(this, 'EmergencyHandled')));
        return definition;
    }
    createEventRules(lambdaFunctions) {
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
    createApiGateway(managementApiFunction) {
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
    createOutputs(workflows, approvalTopic) {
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
exports.CloudOpsAgentStack = CloudOpsAgentStack;
