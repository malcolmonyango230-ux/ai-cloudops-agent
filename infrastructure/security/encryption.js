"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EncryptionConfig = void 0;
const kms = require("aws-cdk-lib/aws-kms");
const iam = require("aws-cdk-lib/aws-iam");
const cdk = require("aws-cdk-lib");
const dynamodb = require("aws-cdk-lib/aws-dynamodb");
const s3 = require("aws-cdk-lib/aws-s3");
const ec2 = require("aws-cdk-lib/aws-ec2");
const wafv2 = require("aws-cdk-lib/aws-wafv2");
const logs = require("aws-cdk-lib/aws-logs");
const cloudtrail = require("aws-cdk-lib/aws-cloudtrail");
class EncryptionConfig {
    /**
     * Creates a KMS key for encrypting CloudOps Agent data
     */
    static createCloudOpsKMSKey(construct, environment) {
        const key = new kms.Key(construct, 'CloudOpsKMSKey', {
            alias: `cloudops-agent-${environment}`,
            description: `KMS key for CloudOps Agent ${environment} environment encryption`,
            enableKeyRotation: true,
            rotationPeriod: cdk.Duration.days(365),
            removalPolicy: environment === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
            policy: new iam.PolicyDocument({
                statements: [
                    // Root account access
                    new iam.PolicyStatement({
                        sid: 'EnableRootAccess',
                        effect: iam.Effect.ALLOW,
                        principals: [new iam.AccountRootPrincipal()],
                        actions: ['kms:*'],
                        resources: ['*']
                    }),
                    // CloudOps Agent service access
                    new iam.PolicyStatement({
                        sid: 'AllowCloudOpsAgentAccess',
                        effect: iam.Effect.ALLOW,
                        principals: [new iam.ServicePrincipal('lambda.amazonaws.com')],
                        actions: [
                            'kms:Decrypt',
                            'kms:DescribeKey',
                            'kms:Encrypt',
                            'kms:GenerateDataKey',
                            'kms:GenerateDataKeyWithoutPlaintext',
                            'kms:ReEncrypt*'
                        ],
                        resources: ['*'],
                        conditions: {
                            StringEquals: {
                                'kms:ViaService': [
                                    `dynamodb.${cdk.Aws.REGION}.amazonaws.com`,
                                    `s3.${cdk.Aws.REGION}.amazonaws.com`,
                                    `sns.${cdk.Aws.REGION}.amazonaws.com`
                                ]
                            }
                        }
                    }),
                    // DynamoDB service access
                    new iam.PolicyStatement({
                        sid: 'AllowDynamoDBAccess',
                        effect: iam.Effect.ALLOW,
                        principals: [new iam.ServicePrincipal('dynamodb.amazonaws.com')],
                        actions: [
                            'kms:Decrypt',
                            'kms:DescribeKey',
                            'kms:Encrypt',
                            'kms:GenerateDataKey',
                            'kms:ReEncrypt*'
                        ],
                        resources: ['*']
                    }),
                    // SNS service access
                    new iam.PolicyStatement({
                        sid: 'AllowSNSAccess',
                        effect: iam.Effect.ALLOW,
                        principals: [new iam.ServicePrincipal('sns.amazonaws.com')],
                        actions: [
                            'kms:Decrypt',
                            'kms:DescribeKey',
                            'kms:Encrypt',
                            'kms:GenerateDataKey',
                            'kms:ReEncrypt*'
                        ],
                        resources: ['*']
                    }),
                    // CloudWatch Logs access
                    new iam.PolicyStatement({
                        sid: 'AllowCloudWatchLogsAccess',
                        effect: iam.Effect.ALLOW,
                        principals: [new iam.ServicePrincipal(`logs.${cdk.Aws.REGION}.amazonaws.com`)],
                        actions: [
                            'kms:Decrypt',
                            'kms:DescribeKey',
                            'kms:Encrypt',
                            'kms:GenerateDataKey',
                            'kms:ReEncrypt*'
                        ],
                        resources: ['*']
                    }),
                    // Cross-account access for multi-account scenarios
                    new iam.PolicyStatement({
                        sid: 'AllowCrossAccountAccess',
                        effect: iam.Effect.ALLOW,
                        principals: [new iam.ArnPrincipal(`arn:aws:iam::*:role/CloudOpsAgent-CrossAccountRole`)],
                        actions: [
                            'kms:Decrypt',
                            'kms:DescribeKey'
                        ],
                        resources: ['*'],
                        conditions: {
                            StringEquals: {
                                'kms:ViaService': [
                                    `dynamodb.${cdk.Aws.REGION}.amazonaws.com`
                                ]
                            }
                        }
                    })
                ]
            })
        });
        // Add tags for compliance and management
        cdk.Tags.of(key).add('Environment', environment);
        cdk.Tags.of(key).add('Service', 'CloudOpsAgent');
        cdk.Tags.of(key).add('DataClassification', 'Internal');
        cdk.Tags.of(key).add('Compliance', 'SOC2');
        return key;
    }
    /**
     * Creates encryption configuration for DynamoDB tables
     */
    static getDynamoDBEncryptionConfig(kmsKey) {
        return {
            encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
            encryptionKey: kmsKey
        };
    }
    /**
     * Creates encryption configuration for SNS topics
     */
    static getSNSEncryptionConfig(kmsKey) {
        return {
            masterKey: kmsKey
        };
    }
    /**
     * Creates encryption configuration for Lambda environment variables
     */
    static getLambdaEncryptionConfig(kmsKey) {
        return {
            kmsKey: kmsKey
        };
    }
    /**
     * Creates encryption configuration for CloudWatch Logs
     */
    static getCloudWatchLogsEncryptionConfig(kmsKey) {
        return {
            encryptionKey: kmsKey
        };
    }
    /**
     * Creates encryption configuration for S3 buckets (if used)
     */
    static getS3EncryptionConfig(kmsKey) {
        return {
            encryption: s3.BucketEncryption.KMS,
            encryptionKey: kmsKey,
            bucketKeyEnabled: true
        };
    }
    /**
     * Creates encryption configuration for API Gateway
     */
    static getApiGatewayEncryptionConfig() {
        return {
            // API Gateway uses TLS 1.2 by default
            // Additional security headers can be configured
            defaultCorsPreflightOptions: {
                allowOrigins: ['https://*.company.com'], // Restrict to company domains
                allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
                allowHeaders: [
                    'Content-Type',
                    'Authorization',
                    'X-Amz-Date',
                    'X-Api-Key',
                    'X-Amz-Security-Token'
                ],
                maxAge: cdk.Duration.hours(1)
            }
        };
    }
    /**
     * Creates security headers for API Gateway responses
     */
    static getSecurityHeaders() {
        return {
            'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'X-XSS-Protection': '1; mode=block',
            'Referrer-Policy': 'strict-origin-when-cross-origin',
            'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none';"
        };
    }
    /**
     * Creates VPC configuration for enhanced network security
     */
    static createSecureVPCConfig(construct, environment) {
        const vpc = new ec2.Vpc(construct, 'CloudOpsVPC', {
            maxAzs: 2,
            natGateways: environment === 'prod' ? 2 : 1,
            subnetConfiguration: [
                {
                    cidrMask: 24,
                    name: 'Public',
                    subnetType: ec2.SubnetType.PUBLIC
                },
                {
                    cidrMask: 24,
                    name: 'Private',
                    subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS
                },
                {
                    cidrMask: 24,
                    name: 'Isolated',
                    subnetType: ec2.SubnetType.PRIVATE_ISOLATED
                }
            ],
            enableDnsHostnames: true,
            enableDnsSupport: true
        });
        // VPC Flow Logs for security monitoring
        const flowLogRole = new iam.Role(construct, 'VPCFlowLogRole', {
            assumedBy: new iam.ServicePrincipal('vpc-flow-logs.amazonaws.com'),
            inlinePolicies: {
                FlowLogPolicy: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                'logs:CreateLogGroup',
                                'logs:CreateLogStream',
                                'logs:PutLogEvents',
                                'logs:DescribeLogGroups',
                                'logs:DescribeLogStreams'
                            ],
                            resources: ['*']
                        })
                    ]
                })
            }
        });
        new ec2.FlowLog(construct, 'VPCFlowLog', {
            resourceType: ec2.FlowLogResourceType.fromVpc(vpc),
            destination: ec2.FlowLogDestination.toCloudWatchLogs(new logs.LogGroup(construct, 'VPCFlowLogGroup', {
                logGroupName: `/aws/vpc/flowlogs/${environment}`,
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: cdk.RemovalPolicy.DESTROY
            }), flowLogRole),
            trafficType: ec2.FlowLogTrafficType.ALL
        });
        // Security Groups
        const lambdaSecurityGroup = new ec2.SecurityGroup(construct, 'LambdaSecurityGroup', {
            vpc,
            description: 'Security group for CloudOps Agent Lambda functions',
            allowAllOutbound: false
        });
        // Allow HTTPS outbound for API calls
        lambdaSecurityGroup.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'HTTPS outbound for AWS API calls');
        // Allow DNS outbound
        lambdaSecurityGroup.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(53), 'DNS TCP outbound');
        lambdaSecurityGroup.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.udp(53), 'DNS UDP outbound');
        return {
            vpc,
            lambdaSecurityGroup
        };
    }
    /**
     * Creates WAF configuration for API Gateway protection
     */
    static createWAFConfiguration(construct, environment) {
        const webAcl = new wafv2.CfnWebACL(construct, 'CloudOpsWebACL', {
            scope: 'REGIONAL',
            defaultAction: { allow: {} },
            name: `CloudOpsAgent-${environment}-WebACL`,
            description: 'WAF for CloudOps Agent API Gateway',
            rules: [
                // Rate limiting rule
                {
                    name: 'RateLimitRule',
                    priority: 1,
                    statement: {
                        rateBasedStatement: {
                            limit: 2000,
                            aggregateKeyType: 'IP'
                        }
                    },
                    action: { block: {} },
                    visibilityConfig: {
                        sampledRequestsEnabled: true,
                        cloudWatchMetricsEnabled: true,
                        metricName: 'RateLimitRule'
                    }
                },
                // AWS Managed Rules - Core Rule Set
                {
                    name: 'AWSManagedRulesCommonRuleSet',
                    priority: 2,
                    overrideAction: { none: {} },
                    statement: {
                        managedRuleGroupStatement: {
                            vendorName: 'AWS',
                            name: 'AWSManagedRulesCommonRuleSet'
                        }
                    },
                    visibilityConfig: {
                        sampledRequestsEnabled: true,
                        cloudWatchMetricsEnabled: true,
                        metricName: 'CommonRuleSetMetric'
                    }
                },
                // AWS Managed Rules - Known Bad Inputs
                {
                    name: 'AWSManagedRulesKnownBadInputsRuleSet',
                    priority: 3,
                    overrideAction: { none: {} },
                    statement: {
                        managedRuleGroupStatement: {
                            vendorName: 'AWS',
                            name: 'AWSManagedRulesKnownBadInputsRuleSet'
                        }
                    },
                    visibilityConfig: {
                        sampledRequestsEnabled: true,
                        cloudWatchMetricsEnabled: true,
                        metricName: 'KnownBadInputsRuleSetMetric'
                    }
                },
                // Geo-blocking rule (if required)
                {
                    name: 'GeoBlockingRule',
                    priority: 4,
                    statement: {
                        geoMatchStatement: {
                            countryCodes: ['CN', 'RU', 'KP'] // Block specific countries
                        }
                    },
                    action: { block: {} },
                    visibilityConfig: {
                        sampledRequestsEnabled: true,
                        cloudWatchMetricsEnabled: true,
                        metricName: 'GeoBlockingRule'
                    }
                }
            ],
            visibilityConfig: {
                sampledRequestsEnabled: true,
                cloudWatchMetricsEnabled: true,
                metricName: `CloudOpsAgent-${environment}-WebACL`
            }
        });
        return webAcl;
    }
    /**
     * Creates CloudTrail configuration for audit logging
     */
    static createCloudTrailConfig(construct, environment, kmsKey) {
        // S3 bucket for CloudTrail logs
        const cloudTrailBucket = new s3.Bucket(construct, 'CloudTrailBucket', {
            bucketName: `cloudops-agent-cloudtrail-${environment}-${cdk.Aws.ACCOUNT_ID}`,
            encryption: s3.BucketEncryption.KMS,
            encryptionKey: kmsKey,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            versioned: true,
            lifecycleRules: [
                {
                    id: 'CloudTrailLogRetention',
                    enabled: true,
                    expiration: cdk.Duration.days(environment === 'prod' ? 2555 : 90), // 7 years for prod, 90 days for others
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
        // CloudTrail
        const cloudTrail = new cloudtrail.Trail(construct, 'CloudOpsCloudTrail', {
            trailName: `CloudOpsAgent-${environment}-Trail`,
            bucket: cloudTrailBucket,
            encryptionKey: kmsKey,
            includeGlobalServiceEvents: true,
            isMultiRegionTrail: true,
            enableFileValidation: true,
            sendToCloudWatchLogs: true,
            cloudWatchLogGroup: new logs.LogGroup(construct, 'CloudTrailLogGroup', {
                logGroupName: `/aws/cloudtrail/${environment}`,
                retention: logs.RetentionDays.ONE_YEAR,
                encryptionKey: kmsKey,
                removalPolicy: cdk.RemovalPolicy.DESTROY
            })
        });
        // Add event selectors for CloudOps Agent resources
        cloudTrail.addEventSelector(cloudtrail.DataResourceType.S3_OBJECT, [`${cloudTrailBucket.bucketArn}/*`]);
        return {
            cloudTrail,
            cloudTrailBucket
        };
    }
}
exports.EncryptionConfig = EncryptionConfig;
