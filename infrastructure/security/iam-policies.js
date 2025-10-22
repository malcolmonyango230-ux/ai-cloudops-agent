"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IAMPolicies = void 0;
const iam = require("aws-cdk-lib/aws-iam");
const cdk = require("aws-cdk-lib");
class IAMPolicies {
    /**
     * Creates a least-privilege policy for Lambda functions that collect metrics
     */
    static createMetricsCollectorPolicy(construct) {
        return new iam.PolicyDocument({
            statements: [
                // CloudWatch metrics access
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'cloudwatch:GetMetricStatistics',
                        'cloudwatch:GetMetricData',
                        'cloudwatch:ListMetrics'
                    ],
                    resources: ['*'],
                    conditions: {
                        StringEquals: {
                            'aws:RequestedRegion': ['us-east-1', 'us-west-2']
                        }
                    }
                }),
                // DynamoDB access for storing metrics
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'dynamodb:PutItem',
                        'dynamodb:UpdateItem',
                        'dynamodb:BatchWriteItem'
                    ],
                    resources: [
                        `arn:aws:dynamodb:*:*:table/cloudops-metrics-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-metrics-*/index/*`
                    ]
                }),
                // CloudWatch Logs
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'logs:CreateLogGroup',
                        'logs:CreateLogStream',
                        'logs:PutLogEvents'
                    ],
                    resources: [
                        `arn:aws:logs:*:*:log-group:/aws/lambda/CloudOpsAgent-*`
                    ]
                })
            ]
        });
    }
    /**
     * Creates a policy for configuration collection with minimal permissions
     */
    static createConfigCollectorPolicy(construct) {
        return new iam.PolicyDocument({
            statements: [
                // AWS Config access
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'config:GetResourceConfigHistory',
                        'config:ListDiscoveredResources',
                        'config:GetComplianceDetailsByResource',
                        'config:GetComplianceDetailsByConfigRule'
                    ],
                    resources: ['*'],
                    conditions: {
                        StringEquals: {
                            'aws:RequestedRegion': ['us-east-1', 'us-west-2']
                        }
                    }
                }),
                // DynamoDB access for storing configuration data
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'dynamodb:PutItem',
                        'dynamodb:UpdateItem',
                        'dynamodb:BatchWriteItem',
                        'dynamodb:Query',
                        'dynamodb:GetItem'
                    ],
                    resources: [
                        `arn:aws:dynamodb:*:*:table/cloudops-resource-config-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-resource-config-*/index/*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-configurations-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-configurations-*/index/*`
                    ]
                }),
                // CloudWatch Logs
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'logs:CreateLogGroup',
                        'logs:CreateLogStream',
                        'logs:PutLogEvents'
                    ],
                    resources: [
                        `arn:aws:logs:*:*:log-group:/aws/lambda/CloudOpsAgent-*`
                    ]
                })
            ]
        });
    }
    /**
     * Creates a policy for cost collection with read-only access
     */
    static createCostCollectorPolicy(construct) {
        return new iam.PolicyDocument({
            statements: [
                // Cost Explorer access
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'ce:GetCostAndUsage',
                        'ce:GetUsageReport',
                        'ce:GetReservationCoverage',
                        'ce:GetReservationPurchaseRecommendation',
                        'ce:GetReservationUtilization',
                        'ce:GetSavingsPlansUtilization',
                        'ce:ListCostCategoryDefinitions'
                    ],
                    resources: ['*']
                }),
                // Billing access
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'budgets:ViewBudget',
                        'budgets:DescribeBudgets'
                    ],
                    resources: ['*']
                }),
                // DynamoDB access for storing cost data
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'dynamodb:PutItem',
                        'dynamodb:UpdateItem',
                        'dynamodb:BatchWriteItem'
                    ],
                    resources: [
                        `arn:aws:dynamodb:*:*:table/cloudops-metrics-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-metrics-*/index/*`
                    ]
                }),
                // CloudWatch Logs
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'logs:CreateLogGroup',
                        'logs:CreateLogStream',
                        'logs:PutLogEvents'
                    ],
                    resources: [
                        `arn:aws:logs:*:*:log-group:/aws/lambda/CloudOpsAgent-*`
                    ]
                })
            ]
        });
    }
    /**
     * Creates a policy for Bedrock agent with AI model access
     */
    static createBedrockAgentPolicy(construct) {
        return new iam.PolicyDocument({
            statements: [
                // Bedrock model access
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'bedrock:InvokeModel'
                    ],
                    resources: [
                        'arn:aws:bedrock:*::foundation-model/anthropic.claude-3-sonnet-20240229-v1:0',
                        'arn:aws:bedrock:*::foundation-model/anthropic.claude-3-haiku-20240307-v1:0'
                    ]
                }),
                // DynamoDB access for decisions and recommendations
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'dynamodb:PutItem',
                        'dynamodb:UpdateItem',
                        'dynamodb:GetItem',
                        'dynamodb:Query',
                        'dynamodb:Scan',
                        'dynamodb:BatchGetItem'
                    ],
                    resources: [
                        `arn:aws:dynamodb:*:*:table/cloudops-decisions-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-decisions-*/index/*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-metrics-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-metrics-*/index/*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-configurations-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-configurations-*/index/*`
                    ]
                }),
                // SNS publishing for notifications
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'sns:Publish'
                    ],
                    resources: [
                        `arn:aws:sns:*:*:cloudops-approvals-*`,
                        `arn:aws:sns:*:*:cloudops-alerts-*`
                    ]
                }),
                // Step Functions execution
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'states:StartExecution'
                    ],
                    resources: [
                        `arn:aws:states:*:*:stateMachine:cloudops-*`
                    ]
                }),
                // CloudWatch Logs
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'logs:CreateLogGroup',
                        'logs:CreateLogStream',
                        'logs:PutLogEvents'
                    ],
                    resources: [
                        `arn:aws:logs:*:*:log-group:/aws/lambda/CloudOpsAgent-*`
                    ]
                })
            ]
        });
    }
    /**
     * Creates a policy for action executors with controlled resource access
     */
    static createActionExecutorPolicy(construct, environment) {
        const isProduction = environment === 'prod';
        return new iam.PolicyDocument({
            statements: [
                // EC2 instance management
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'ec2:DescribeInstances',
                        'ec2:DescribeInstanceStatus',
                        'ec2:DescribeInstanceAttribute',
                        ...(isProduction ? [] : ['ec2:StartInstances', 'ec2:StopInstances']),
                        'ec2:ModifyInstanceAttribute'
                    ],
                    resources: ['*'],
                    conditions: {
                        StringEquals: {
                            'aws:RequestedRegion': ['us-east-1', 'us-west-2']
                        },
                        ...(isProduction ? {
                            'StringLike': {
                                'ec2:ResourceTag/Environment': environment
                            }
                        } : {})
                    }
                }),
                // RDS instance management
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'rds:DescribeDBInstances',
                        'rds:DescribeDBClusters',
                        'rds:ModifyDBInstance',
                        'rds:ModifyDBCluster'
                    ],
                    resources: ['*'],
                    conditions: {
                        StringEquals: {
                            'aws:RequestedRegion': ['us-east-1', 'us-west-2']
                        },
                        ...(isProduction ? {
                            'StringLike': {
                                'rds:ResourceTag/Environment': environment
                            }
                        } : {})
                    }
                }),
                // Auto Scaling management
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'autoscaling:DescribeAutoScalingGroups',
                        'autoscaling:UpdateAutoScalingGroup',
                        'autoscaling:DescribeScalingActivities'
                    ],
                    resources: ['*'],
                    conditions: {
                        StringEquals: {
                            'aws:RequestedRegion': ['us-east-1', 'us-west-2']
                        }
                    }
                }),
                // DynamoDB access for audit logging
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'dynamodb:PutItem',
                        'dynamodb:UpdateItem',
                        'dynamodb:GetItem'
                    ],
                    resources: [
                        `arn:aws:dynamodb:*:*:table/cloudops-audit-logs-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-decisions-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-decisions-*/index/*`
                    ]
                }),
                // SNS publishing for notifications
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'sns:Publish'
                    ],
                    resources: [
                        `arn:aws:sns:*:*:cloudops-alerts-*`,
                        `arn:aws:sns:*:*:cloudops-emergency-*`
                    ]
                }),
                // CloudWatch Logs
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'logs:CreateLogGroup',
                        'logs:CreateLogStream',
                        'logs:PutLogEvents'
                    ],
                    resources: [
                        `arn:aws:logs:*:*:log-group:/aws/lambda/CloudOpsAgent-*`
                    ]
                })
            ]
        });
    }
    /**
     * Creates a policy for API Gateway Lambda with minimal permissions
     */
    static createApiGatewayPolicy(construct) {
        return new iam.PolicyDocument({
            statements: [
                // DynamoDB access for API operations
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'dynamodb:GetItem',
                        'dynamodb:PutItem',
                        'dynamodb:UpdateItem',
                        'dynamodb:DeleteItem',
                        'dynamodb:Query',
                        'dynamodb:Scan',
                        'dynamodb:BatchGetItem'
                    ],
                    resources: [
                        `arn:aws:dynamodb:*:*:table/cloudops-*`,
                        `arn:aws:dynamodb:*:*:table/cloudops-*/index/*`
                    ]
                }),
                // Step Functions execution
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'states:StartExecution',
                        'states:DescribeExecution',
                        'states:ListExecutions'
                    ],
                    resources: [
                        `arn:aws:states:*:*:stateMachine:cloudops-*`,
                        `arn:aws:states:*:*:execution:cloudops-*:*`
                    ]
                }),
                // SNS publishing for notifications
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'sns:Publish'
                    ],
                    resources: [
                        `arn:aws:sns:*:*:cloudops-*`
                    ]
                }),
                // Parameter Store access for configuration
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'ssm:GetParameter',
                        'ssm:GetParameters',
                        'ssm:GetParametersByPath'
                    ],
                    resources: [
                        `arn:aws:ssm:*:*:parameter/cloudops-agent/*`
                    ]
                }),
                // CloudWatch Logs
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'logs:CreateLogGroup',
                        'logs:CreateLogStream',
                        'logs:PutLogEvents'
                    ],
                    resources: [
                        `arn:aws:logs:*:*:log-group:/aws/lambda/CloudOpsAgent-*`
                    ]
                })
            ]
        });
    }
    /**
     * Creates a policy for Step Functions execution role
     */
    static createStepFunctionsPolicy(construct) {
        return new iam.PolicyDocument({
            statements: [
                // Lambda invocation
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'lambda:InvokeFunction'
                    ],
                    resources: [
                        `arn:aws:lambda:*:*:function:CloudOpsAgent-*`
                    ]
                }),
                // SNS publishing
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'sns:Publish'
                    ],
                    resources: [
                        `arn:aws:sns:*:*:cloudops-*`
                    ]
                }),
                // CloudWatch Logs
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        'logs:CreateLogGroup',
                        'logs:CreateLogStream',
                        'logs:PutLogEvents',
                        'logs:CreateLogDelivery',
                        'logs:GetLogDelivery',
                        'logs:UpdateLogDelivery',
                        'logs:DeleteLogDelivery',
                        'logs:ListLogDeliveries',
                        'logs:PutResourcePolicy',
                        'logs:DescribeResourcePolicies',
                        'logs:DescribeLogGroups'
                    ],
                    resources: ['*']
                })
            ]
        });
    }
    /**
     * Creates a cross-account role for multi-account access
     */
    static createCrossAccountRole(construct, trustedAccountIds) {
        const crossAccountRole = new iam.Role(construct, 'CrossAccountRole', {
            roleName: 'CloudOpsAgent-CrossAccountRole',
            assumedBy: new iam.CompositePrincipal(...trustedAccountIds.map(accountId => new iam.AccountPrincipal(accountId))),
            description: 'Cross-account role for CloudOps Agent access',
            maxSessionDuration: cdk.Duration.hours(1),
            inlinePolicies: {
                CrossAccountPolicy: new iam.PolicyDocument({
                    statements: [
                        // Read-only access to resources
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                'ec2:Describe*',
                                'rds:Describe*',
                                'cloudwatch:Get*',
                                'cloudwatch:List*',
                                'config:Get*',
                                'config:List*',
                                'ce:Get*',
                                'ce:List*'
                            ],
                            resources: ['*']
                        }),
                        // Limited write access with conditions
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                'ec2:ModifyInstanceAttribute',
                                'rds:ModifyDBInstance',
                                'autoscaling:UpdateAutoScalingGroup'
                            ],
                            resources: ['*'],
                            conditions: {
                                StringEquals: {
                                    'aws:RequestTag/ManagedBy': 'CloudOpsAgent'
                                }
                            }
                        })
                    ]
                })
            }
        });
        return crossAccountRole;
    }
}
exports.IAMPolicies = IAMPolicies;
