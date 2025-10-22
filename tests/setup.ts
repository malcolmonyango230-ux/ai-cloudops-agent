// Jest setup file for test configuration

// Mock AWS SDK
jest.mock('aws-sdk', () => ({
  CloudWatch: jest.fn(() => ({
    getMetricStatistics: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        Datapoints: []
      })
    }),
    listMetrics: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        Metrics: []
      })
    })
  })),
  DynamoDB: {
    DocumentClient: jest.fn(() => ({
      put: jest.fn().mockReturnValue({
        promise: jest.fn().mockResolvedValue({})
      }),
      get: jest.fn().mockReturnValue({
        promise: jest.fn().mockResolvedValue({
          Item: {}
        })
      }),
      query: jest.fn().mockReturnValue({
        promise: jest.fn().mockResolvedValue({
          Items: []
        })
      }),
      scan: jest.fn().mockReturnValue({
        promise: jest.fn().mockResolvedValue({
          Items: []
        })
      })
    }))
  },
  SNS: jest.fn(() => ({
    publish: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        MessageId: 'test-message-id'
      })
    })
  })),
  StepFunctions: jest.fn(() => ({
    startExecution: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        executionArn: 'test-execution-arn'
      })
    })
  }))
}));

// Set test environment variables
process.env.METRICS_TABLE_NAME = 'test-metrics-table';
process.env.DECISIONS_TABLE_NAME = 'test-decisions-table';
process.env.CONFIGURATIONS_TABLE_NAME = 'test-configurations-table';
process.env.APPROVAL_TOPIC_ARN = 'arn:aws:sns:us-east-1:123456789012:test-approval-topic';
process.env.ALERT_TOPIC_ARN = 'arn:aws:sns:us-east-1:123456789012:test-alert-topic';
process.env.ENVIRONMENT = 'test';