"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ComplianceConfig = void 0;
const config = require("aws-cdk-lib/aws-config");
const iam = require("aws-cdk-lib/aws-iam");
const s3 = require("aws-cdk-lib/aws-s3");
const cloudwatch = require("aws-cdk-lib/aws-cloudwatch");
const cloudwatch_actions = require("aws-cdk-lib/aws-cloudwatch-actions");
const cdk = require("aws-cdk-lib");
class ComplianceConfig {
    /**
     * Creates AWS Config configuration recorder and delivery channel
     */
    static createConfigRecorder(construct, environment) {
        // S3 bucket for Config snapshots and history
        const configBucket = new s3.Bucket(construct, 'ConfigBucket', {
            bucketName: `cloudops-agent-config-${environment}-${cdk.Aws.ACCOUNT_ID}`,
            encryption: s3.BucketEncryption.S3_MANAGED,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            versioned: true,
            lifecycleRules: [
                {
                    id: 'ConfigLogRetention',
                    enabled: true,
                    expiration: cdk.Duration.days(environment === 'prod' ? 2555 : 365), // 7 years for prod, 1 year for others
                    transitions: [
                        {
                            storageClass: s3.StorageClass.INFREQUENT_ACCESS,
                            transitionAfter: cdk.Duration.days(30)
                        },
                        {
                            storageClass: s3.StorageClass.GLACIER,
                            transitionAfter: cdk.Duration.days(90)
                        }
                    ]
                }
            ],
            removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY
        });
        // Config service role
        const configRole = new iam.Role(construct, 'ConfigRole', {
            assumedBy: new iam.ServicePrincipal('config.amazonaws.com'),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/ConfigRole')
            ],
            inlinePolicies: {
                ConfigBucketPolicy: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                's3:GetBucketAcl',
                                's3:GetBucketLocation',
                                's3:ListBucket'
                            ],
                            resources: [configBucket.bucketArn]
                        }),
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                's3:PutObject',
                                's3:GetObject'
                            ],
                            resources: [`${configBucket.bucketArn}/*`],
                            conditions: {
                                StringEquals: {
                                    's3:x-amz-acl': 'bucket-owner-full-control'
                                }
                            }
                        })
                    ]
                })
            }
        });
        // Configuration recorder
        const configRecorder = new config.CfnConfigurationRecorder(construct, 'ConfigRecorder', {
            name: `CloudOpsAgent-${environment}-Recorder`,
            roleArn: configRole.roleArn,
            recordingGroup: {
                allSupported: true,
                includeGlobalResourceTypes: true,
                resourceTypes: []
            }
        });
        // Delivery channel
        const deliveryChannel = new config.CfnDeliveryChannel(construct, 'ConfigDeliveryChannel', {
            name: `CloudOpsAgent-${environment}-DeliveryChannel`,
            s3BucketName: configBucket.bucketName,
            configSnapshotDeliveryProperties: {
                deliveryFrequency: 'TwentyFour_Hours'
            }
        });
        // Ensure proper dependency
        deliveryChannel.addDependency(configRecorder);
        return {
            configBucket,
            configRecorder,
            deliveryChannel
        };
    }
    /**
     * Creates AWS Config rules for compliance monitoring
     */
    static createComplianceRules(construct, environment) {
        const rules = [];
        // Rule: Ensure DynamoDB tables are encrypted
        rules.push(new config.CfnConfigRule(construct, 'DynamoDBEncryptionRule', {
            configRuleName: `cloudops-dynamodb-encryption-${environment}`,
            description: 'Checks if DynamoDB tables are encrypted',
            source: {
                owner: 'AWS',
                sourceIdentifier: 'DYNAMODB_TABLE_ENCRYPTION_ENABLED'
            },
            scope: {
                complianceResourceTypes: ['AWS::DynamoDB::Table']
            }
        }));
        // Rule: Ensure Lambda functions have dead letter queues
        rules.push(new config.CfnConfigRule(construct, 'LambdaDLQRule', {
            configRuleName: `cloudops-lambda-dlq-${environment}`,
            description: 'Checks if Lambda functions have dead letter queues configured',
            source: {
                owner: 'AWS',
                sourceIdentifier: 'LAMBDA_DLQ_CHECK'
            },
            scope: {
                complianceResourceTypes: ['AWS::Lambda::Function']
            }
        }));
        // Rule: Ensure IAM policies are not overly permissive
        rules.push(new config.CfnConfigRule(construct, 'IAMPolicyRule', {
            configRuleName: `cloudops-iam-policy-${environment}`,
            description: 'Checks if IAM policies grant admin access',
            source: {
                owner: 'AWS',
                sourceIdentifier: 'IAM_POLICY_NO_STATEMENTS_WITH_ADMIN_ACCESS'
            },
            scope: {
                complianceResourceTypes: ['AWS::IAM::Policy']
            }
        }));
        // Rule: Ensure S3 buckets have public access blocked
        rules.push(new config.CfnConfigRule(construct, 'S3PublicAccessRule', {
            configRuleName: `cloudops-s3-public-access-${environment}`,
            description: 'Checks if S3 buckets have public access blocked',
            source: {
                owner: 'AWS',
                sourceIdentifier: 'S3_BUCKET_PUBLIC_ACCESS_PROHIBITED'
            },
            scope: {
                complianceResourceTypes: ['AWS::S3::Bucket']
            }
        }));
        // Rule: Ensure CloudTrail is enabled
        rules.push(new config.CfnConfigRule(construct, 'CloudTrailRule', {
            configRuleName: `cloudops-cloudtrail-enabled-${environment}`,
            description: 'Checks if CloudTrail is enabled',
            source: {
                owner: 'AWS',
                sourceIdentifier: 'CLOUD_TRAIL_ENABLED'
            }
        }));
        // Rule: Ensure VPC flow logs are enabled
        rules.push(new config.CfnConfigRule(construct, 'VPCFlowLogsRule', {
            configRuleName: `cloudops-vpc-flow-logs-${environment}`,
            description: 'Checks if VPC flow logs are enabled',
            source: {
                owner: 'AWS',
                sourceIdentifier: 'VPC_FLOW_LOGS_ENABLED'
            },
            scope: {
                complianceResourceTypes: ['AWS::EC2::VPC']
            }
        }));
        // Rule: Ensure API Gateway has logging enabled
        rules.push(new config.CfnConfigRule(construct, 'APIGatewayLoggingRule', {
            configRuleName: `cloudops-api-gateway-logging-${environment}`,
            description: 'Checks if API Gateway has execution logging enabled',
            source: {
                owner: 'AWS',
                sourceIdentifier: 'API_GW_EXECUTION_LOGGING_ENABLED'
            },
            scope: {
                complianceResourceTypes: ['AWS::ApiGateway::Stage']
            }
        }));
        // Custom rule: Ensure CloudOps resources have required tags
        rules.push(new config.CfnConfigRule(construct, 'RequiredTagsRule', {
            configRuleName: `cloudops-required-tags-${environment}`,
            description: 'Checks if CloudOps resources have required tags',
            source: {
                owner: 'AWS',
                sourceIdentifier: 'REQUIRED_TAGS'
            },
            inputParameters: JSON.stringify({
                tag1Key: 'Environment',
                tag1Value: environment,
                tag2Key: 'Service',
                tag2Value: 'CloudOpsAgent',
                tag3Key: 'ManagedBy',
                tag3Value: 'CDK'
            }),
            scope: {
                complianceResourceTypes: [
                    'AWS::Lambda::Function',
                    'AWS::DynamoDB::Table',
                    'AWS::SNS::Topic',
                    'AWS::StepFunctions::StateMachine'
                ]
            }
        }));
        return rules;
    }
    /**
     * Creates compliance monitoring dashboard
     */
    static createComplianceDashboard(construct, environment, rules) {
        const dashboard = new cloudwatch.Dashboard(construct, 'ComplianceDashboard', {
            dashboardName: `CloudOpsAgent-Compliance-${environment}`,
            widgets: [
                [
                    new cloudwatch.TextWidget({
                        markdown: `# CloudOps Agent Compliance Dashboard - ${environment.toUpperCase()}
            
This dashboard shows compliance status for the CloudOps Agent infrastructure.

## Key Metrics
- Configuration compliance status
- Security rule violations
- Resource tagging compliance
- Encryption status`,
                        width: 24,
                        height: 4
                    })
                ],
                [
                    // Config rules compliance
                    new cloudwatch.GraphWidget({
                        title: 'Config Rules Compliance',
                        left: rules.map(rule => new cloudwatch.Metric({
                            namespace: 'AWS/Config',
                            metricName: 'ComplianceByConfigRule',
                            dimensionsMap: {
                                ConfigRuleName: rule.configRuleName
                            },
                            statistic: 'Average'
                        })),
                        width: 12,
                        height: 6
                    }),
                    // Non-compliant resources count
                    new cloudwatch.SingleValueWidget({
                        title: 'Non-Compliant Resources',
                        metrics: [
                            new cloudwatch.Metric({
                                namespace: 'AWS/Config',
                                metricName: 'ComplianceByConfigRule',
                                statistic: 'Sum'
                            })
                        ],
                        width: 12,
                        height: 6
                    })
                ],
                [
                    // CloudTrail events
                    new cloudwatch.GraphWidget({
                        title: 'CloudTrail Events',
                        left: [
                            new cloudwatch.Metric({
                                namespace: 'AWS/CloudTrailMetrics',
                                metricName: 'ErrorCount',
                                statistic: 'Sum'
                            }),
                            new cloudwatch.Metric({
                                namespace: 'AWS/CloudTrailMetrics',
                                metricName: 'TotalEvents',
                                statistic: 'Sum'
                            })
                        ],
                        width: 24,
                        height: 6
                    })
                ]
            ]
        });
        return dashboard;
    }
    /**
     * Creates compliance alarms
     */
    static createComplianceAlarms(construct, environment, notificationTopic, rules) {
        const alarms = [];
        // Alarm for non-compliant resources
        rules.forEach((rule, index) => {
            const alarm = new cloudwatch.Alarm(construct, `ComplianceAlarm${index}`, {
                alarmName: `CloudOps-NonCompliant-${rule.configRuleName}`,
                alarmDescription: `Alarm when ${rule.configRuleName} has non-compliant resources`,
                metric: new cloudwatch.Metric({
                    namespace: 'AWS/Config',
                    metricName: 'ComplianceByConfigRule',
                    dimensionsMap: {
                        ConfigRuleName: rule.configRuleName,
                        Compliance: 'NON_COMPLIANT'
                    },
                    statistic: 'Maximum'
                }),
                threshold: 0,
                comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
                evaluationPeriods: 1,
                treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
            });
            alarm.addAlarmAction(new cloudwatch_actions.SnsAction(notificationTopic));
            alarms.push(alarm);
        });
        // Alarm for CloudTrail errors
        const cloudTrailAlarm = new cloudwatch.Alarm(construct, 'CloudTrailErrorAlarm', {
            alarmName: `CloudOps-CloudTrail-Errors-${environment}`,
            alarmDescription: 'Alarm when CloudTrail has errors',
            metric: new cloudwatch.Metric({
                namespace: 'AWS/CloudTrailMetrics',
                metricName: 'ErrorCount',
                statistic: 'Sum'
            }),
            threshold: 5,
            comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
            evaluationPeriods: 2,
            treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
        });
        cloudTrailAlarm.addAlarmAction(new cloudwatch_actions.SnsAction(notificationTopic));
        alarms.push(cloudTrailAlarm);
        return alarms;
    }
    /**
     * Creates security monitoring rules
     */
    static createSecurityMonitoring(construct, environment, notificationTopic) {
        const securityAlarms = [];
        // Alarm for failed API Gateway requests
        const apiGatewayErrorAlarm = new cloudwatch.Alarm(construct, 'APIGatewayErrorAlarm', {
            alarmName: `CloudOps-APIGateway-Errors-${environment}`,
            alarmDescription: 'Alarm when API Gateway has high error rate',
            metric: new cloudwatch.Metric({
                namespace: 'AWS/ApiGateway',
                metricName: '4XXError',
                statistic: 'Sum'
            }),
            threshold: 10,
            comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
            evaluationPeriods: 2,
            treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
        });
        apiGatewayErrorAlarm.addAlarmAction(new cloudwatch_actions.SnsAction(notificationTopic));
        securityAlarms.push(apiGatewayErrorAlarm);
        // Alarm for Lambda function errors
        const lambdaErrorAlarm = new cloudwatch.Alarm(construct, 'LambdaErrorAlarm', {
            alarmName: `CloudOps-Lambda-Errors-${environment}`,
            alarmDescription: 'Alarm when Lambda functions have high error rate',
            metric: new cloudwatch.Metric({
                namespace: 'AWS/Lambda',
                metricName: 'Errors',
                statistic: 'Sum'
            }),
            threshold: 5,
            comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
            evaluationPeriods: 2,
            treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
        });
        lambdaErrorAlarm.addAlarmAction(new cloudwatch_actions.SnsAction(notificationTopic));
        securityAlarms.push(lambdaErrorAlarm);
        // Alarm for DynamoDB throttling
        const dynamoThrottleAlarm = new cloudwatch.Alarm(construct, 'DynamoThrottleAlarm', {
            alarmName: `CloudOps-DynamoDB-Throttles-${environment}`,
            alarmDescription: 'Alarm when DynamoDB has throttling events',
            metric: new cloudwatch.Metric({
                namespace: 'AWS/DynamoDB',
                metricName: 'ThrottledRequests',
                statistic: 'Sum'
            }),
            threshold: 0,
            comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
            evaluationPeriods: 1,
            treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
        });
        dynamoThrottleAlarm.addAlarmAction(new cloudwatch_actions.SnsAction(notificationTopic));
        securityAlarms.push(dynamoThrottleAlarm);
        // Security monitoring dashboard
        const securityDashboard = new cloudwatch.Dashboard(construct, 'SecurityDashboard', {
            dashboardName: `CloudOpsAgent-Security-${environment}`,
            widgets: [
                [
                    new cloudwatch.TextWidget({
                        markdown: `# CloudOps Agent Security Dashboard - ${environment.toUpperCase()}
            
This dashboard shows security metrics and alerts for the CloudOps Agent infrastructure.

## Security Metrics
- API Gateway request patterns
- Lambda function errors
- DynamoDB access patterns
- WAF blocked requests`,
                        width: 24,
                        height: 4
                    })
                ],
                [
                    new cloudwatch.GraphWidget({
                        title: 'API Gateway Requests',
                        left: [
                            new cloudwatch.Metric({
                                namespace: 'AWS/ApiGateway',
                                metricName: 'Count',
                                statistic: 'Sum'
                            }),
                            new cloudwatch.Metric({
                                namespace: 'AWS/ApiGateway',
                                metricName: '4XXError',
                                statistic: 'Sum'
                            }),
                            new cloudwatch.Metric({
                                namespace: 'AWS/ApiGateway',
                                metricName: '5XXError',
                                statistic: 'Sum'
                            })
                        ],
                        width: 12,
                        height: 6
                    }),
                    new cloudwatch.GraphWidget({
                        title: 'Lambda Function Metrics',
                        left: [
                            new cloudwatch.Metric({
                                namespace: 'AWS/Lambda',
                                metricName: 'Invocations',
                                statistic: 'Sum'
                            }),
                            new cloudwatch.Metric({
                                namespace: 'AWS/Lambda',
                                metricName: 'Errors',
                                statistic: 'Sum'
                            }),
                            new cloudwatch.Metric({
                                namespace: 'AWS/Lambda',
                                metricName: 'Throttles',
                                statistic: 'Sum'
                            })
                        ],
                        width: 12,
                        height: 6
                    })
                ],
                [
                    new cloudwatch.GraphWidget({
                        title: 'DynamoDB Operations',
                        left: [
                            new cloudwatch.Metric({
                                namespace: 'AWS/DynamoDB',
                                metricName: 'ConsumedReadCapacityUnits',
                                statistic: 'Sum'
                            }),
                            new cloudwatch.Metric({
                                namespace: 'AWS/DynamoDB',
                                metricName: 'ConsumedWriteCapacityUnits',
                                statistic: 'Sum'
                            }),
                            new cloudwatch.Metric({
                                namespace: 'AWS/DynamoDB',
                                metricName: 'ThrottledRequests',
                                statistic: 'Sum'
                            })
                        ],
                        width: 24,
                        height: 6
                    })
                ]
            ]
        });
        return {
            securityAlarms,
            securityDashboard
        };
    }
    /**
     * Creates data retention policies
     */
    static createDataRetentionPolicies(construct, environment) {
        const retentionPolicies = {
            // CloudWatch Logs retention (days)
            lambdaLogs: environment === 'prod' ? 365 : 30,
            apiGatewayLogs: environment === 'prod' ? 365 : 30,
            vpcFlowLogs: environment === 'prod' ? 90 : 30,
            cloudTrailLogs: environment === 'prod' ? 2555 : 365, // 7 years for prod
            // DynamoDB TTL (seconds)
            metricsData: environment === 'prod' ? 7776000 : 2592000, // 90 days prod, 30 days others
            auditLogs: environment === 'prod' ? 31536000 : 7776000, // 365 days prod, 90 days others
            // S3 lifecycle (days)
            configSnapshots: environment === 'prod' ? 2555 : 365,
            cloudTrailFiles: environment === 'prod' ? 2555 : 365,
            // Parameter Store (manual cleanup required)
            configParameters: -1 // No automatic cleanup
        };
        // Create lifecycle policies for S3 buckets
        const lifecycleRules = [
            {
                id: 'DataRetentionPolicy',
                enabled: true,
                expiration: cdk.Duration.days(retentionPolicies.configSnapshots),
                transitions: [
                    {
                        storageClass: s3.StorageClass.INFREQUENT_ACCESS,
                        transitionAfter: cdk.Duration.days(30)
                    },
                    {
                        storageClass: s3.StorageClass.GLACIER,
                        transitionAfter: cdk.Duration.days(90)
                    },
                    {
                        storageClass: s3.StorageClass.DEEP_ARCHIVE,
                        transitionAfter: cdk.Duration.days(365)
                    }
                ]
            }
        ];
        return {
            retentionPolicies
        };
    }
}
exports.ComplianceConfig = ComplianceConfig;
