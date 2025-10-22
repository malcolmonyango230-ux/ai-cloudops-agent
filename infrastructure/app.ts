#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { CloudOpsAgentStack } from './stacks/cloudops-agent-stack';

const app = new cdk.App();

// Get environment configuration
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION || 'us-east-1';
const environment = process.env.ENVIRONMENT || 'dev';

new CloudOpsAgentStack(app, `CloudOpsAgent-${environment}`, {
  env: {
    account: account,
    region: region,
  },
  environment: environment,
  description: `AI CloudOps Agent infrastructure for ${environment} environment`,
  tags: {
    Project: 'AI-CloudOps-Agent',
    Environment: environment,
    ManagedBy: 'CDK'
  }
});