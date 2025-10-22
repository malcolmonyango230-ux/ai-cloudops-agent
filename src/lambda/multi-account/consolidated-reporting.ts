import { Handler, ScheduledEvent } from 'aws-lambda';
import { ConsolidatedReportingService, ReportGenerationOptions } from '../../lib/consolidated-reporting';
import { StructuredLogger } from '../monitoring/structured-logger';
import { CrossAccountReport } from '../../types';

interface ReportingEvent extends ScheduledEvent {
  reportType?: 'COST_OPTIMIZATION' | 'PERFORMANCE' | 'SECURITY' | 'COMPLIANCE';
  accounts?: string[];
  environments?: string[];
  includeRecommendations?: boolean;
  aggregationLevel?: 'ACCOUNT' | 'ENVIRONMENT' | 'ORGANIZATION';
}

export const handler: Handler<ReportingEvent> = async (event, context) => {
  const logger = new StructuredLogger('ConsolidatedReporting');
  const reportingService = new ConsolidatedReportingService();

  logger.info('Starting consolidated report generation', {
    requestId: context.awsRequestId,
    reportType: event.reportType || 'COST_OPTIMIZATION',
    accounts: event.accounts?.length || 'all',
    environments: event.environments?.length || 'all'
  });

  try {
    const options: ReportGenerationOptions = {
      reportType: event.reportType || 'COST_OPTIMIZATION',
      accounts: event.accounts,
      environments: event.environments,
      includeRecommendations: event.includeRecommendations !== false,
      aggregationLevel: event.aggregationLevel || 'ACCOUNT',
      startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
      endDate: new Date()
    };

    const report = await reportingService.generateConsolidatedReport(options);

    logger.info('Consolidated report generated successfully', {
      reportId: report.reportId,
      accountCount: report.accounts.length,
      environmentCount: report.environments.length,
      totalCost: report.summary.totalCost,
      totalSavings: report.summary.totalSavings,
      recommendationCount: report.recommendations.length
    });

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Consolidated report generated successfully',
        reportId: report.reportId,
        summary: report.summary,
        reportType: report.reportType,
        generatedAt: report.generatedAt,
        accounts: report.accounts.length,
        environments: report.environments.length
      })
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    logger.error('Failed to generate consolidated report', error instanceof Error ? error : undefined);

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Failed to generate consolidated report',
        error: errorMessage
      })
    };
  }
};

/**
 * API handler for on-demand report generation
 */
export const generateReportHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('ReportGeneration');
  const reportingService = new ConsolidatedReportingService();

  logger.info('Processing on-demand report generation request', {
    requestId: context.awsRequestId
  });

  try {
    const {
      reportType = 'COST_OPTIMIZATION',
      accounts,
      environments,
      includeRecommendations = true,
      aggregationLevel = 'ACCOUNT',
      startDate,
      endDate
    } = JSON.parse(event.body || '{}');

    const options: ReportGenerationOptions = {
      reportType,
      accounts,
      environments,
      includeRecommendations,
      aggregationLevel,
      startDate: startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      endDate: endDate ? new Date(endDate) : new Date()
    };

    const report = await reportingService.generateConsolidatedReport(options);

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Report generated successfully',
        report: {
          reportId: report.reportId,
          reportType: report.reportType,
          generatedAt: report.generatedAt,
          summary: report.summary,
          accounts: report.accounts,
          environments: report.environments,
          recommendationCount: report.recommendations.length
        }
      })
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    logger.error('Failed to generate on-demand report', error instanceof Error ? error : undefined);

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Failed to generate report',
        error: errorMessage
      })
    };
  }
};

/**
 * Get consolidated metrics handler
 */
export const getMetricsHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('ConsolidatedMetrics');
  const reportingService = new ConsolidatedReportingService();

  logger.info('Processing consolidated metrics request', {
    requestId: context.awsRequestId
  });

  try {
    const {
      metricName,
      resourceType,
      accounts,
      environments,
      startDate,
      endDate
    } = event.queryStringParameters || {};

    if (!metricName) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: 'Missing required parameter: metricName'
        })
      };
    }

    const metrics = await reportingService.aggregateMetrics(
      metricName,
      resourceType,
      accounts ? accounts.split(',') : undefined,
      environments ? environments.split(',') : undefined,
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined
    );

    return {
      statusCode: 200,
      body: JSON.stringify({
        metricName,
        resourceType,
        metrics,
        message: 'Metrics aggregated successfully'
      })
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    logger.error('Failed to get consolidated metrics', error instanceof Error ? error : undefined);

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Failed to get consolidated metrics',
        error: errorMessage
      })
    };
  }
};

/**
 * Get cost savings handler
 */
export const getCostSavingsHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('CostSavings');
  const reportingService = new ConsolidatedReportingService();

  logger.info('Processing cost savings request', {
    requestId: context.awsRequestId
  });

  try {
    const {
      accounts,
      environments,
      startDate,
      endDate
    } = event.queryStringParameters || {};

    const costSavings = await reportingService.getConsolidatedCostSavings(
      accounts ? accounts.split(',') : undefined,
      environments ? environments.split(',') : undefined,
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined
    );

    return {
      statusCode: 200,
      body: JSON.stringify({
        costSavings,
        message: 'Cost savings retrieved successfully'
      })
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    logger.error('Failed to get cost savings', error instanceof Error ? error : undefined);

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Failed to get cost savings',
        error: errorMessage
      })
    };
  }
};

/**
 * Get unified dashboard data handler
 */
export const getDashboardDataHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('DashboardData');
  const reportingService = new ConsolidatedReportingService();

  logger.info('Processing dashboard data request', {
    requestId: context.awsRequestId
  });

  try {
    const {
      accounts,
      environments
    } = event.queryStringParameters || {};

    const dashboardData = await reportingService.createUnifiedDashboardData(
      accounts ? accounts.split(',') : undefined,
      environments ? environments.split(',') : undefined
    );

    return {
      statusCode: 200,
      body: JSON.stringify({
        dashboardData,
        message: 'Dashboard data retrieved successfully'
      })
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    logger.error('Failed to get dashboard data', error instanceof Error ? error : undefined);

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Failed to get dashboard data',
        error: errorMessage
      })
    };
  }
};

/**
 * Get report by ID handler
 */
export const getReportHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('GetReport');

  logger.info('Processing get report request', {
    requestId: context.awsRequestId,
    reportId: event.pathParameters?.reportId
  });

  try {
    const { reportId } = event.pathParameters || {};

    if (!reportId) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: 'Missing reportId parameter'
        })
      };
    }

    // Get report from DynamoDB
    const { DynamoDBDocument } = require('@aws-sdk/lib-dynamodb');
    const { DynamoDB } = require('@aws-sdk/client-dynamodb');
    const dynamoClient = DynamoDBDocument.from(new DynamoDB({}));

    const response = await dynamoClient.get({
      TableName: process.env.REPORTS_TABLE_NAME!,
      Key: {
        pk: `REPORT#${reportId}`,
        sk: 'METADATA'
      }
    });

    if (!response.Item) {
      return {
        statusCode: 404,
        body: JSON.stringify({
          message: 'Report not found'
        })
      };
    }

    const { pk, sk, gsi1pk, gsi1sk, ttl, ...report } = response.Item;

    return {
      statusCode: 200,
      body: JSON.stringify({
        report,
        message: 'Report retrieved successfully'
      })
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    logger.error('Failed to get report', error instanceof Error ? error : undefined, {
      resourceId: event.pathParameters?.reportId
    });

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Failed to get report',
        error: errorMessage
      })
    };
  }
};

/**
 * List reports handler
 */
export const listReportsHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('ListReports');

  logger.info('Processing list reports request', {
    requestId: context.awsRequestId
  });

  try {
    const {
      reportType,
      limit = '50',
      startKey
    } = event.queryStringParameters || {};

    const { DynamoDBDocument } = require('@aws-sdk/lib-dynamodb');
    const { DynamoDB } = require('@aws-sdk/client-dynamodb');
    const dynamoClient = DynamoDBDocument.from(new DynamoDB({}));

    let params: any = {
      TableName: process.env.REPORTS_TABLE_NAME!,
      Limit: parseInt(limit),
      ScanIndexForward: false // Most recent first
    };

    if (reportType) {
      params.IndexName = 'GSI1';
      params.KeyConditionExpression = 'gsi1pk = :pk';
      params.ExpressionAttributeValues = {
        ':pk': `TYPE#${reportType}`
      };
    } else {
      params.FilterExpression = 'begins_with(pk, :prefix)';
      params.ExpressionAttributeValues = {
        ':prefix': 'REPORT#'
      };
    }

    if (startKey) {
      params.ExclusiveStartKey = JSON.parse(decodeURIComponent(startKey));
    }

    const response = reportType 
      ? await dynamoClient.query(params)
      : await dynamoClient.scan(params);

    const reports = (response.Items || []).map((item: any) => {
      const { pk, sk, gsi1pk, gsi1sk, ttl, ...report } = item;
      return {
        reportId: report.reportId,
        reportType: report.reportType,
        generatedAt: report.generatedAt,
        accounts: report.accounts?.length || 0,
        environments: report.environments?.length || 0,
        summary: report.summary
      };
    });

    const result: any = {
      reports,
      count: reports.length,
      message: 'Reports retrieved successfully'
    };

    if (response.LastEvaluatedKey) {
      result.nextKey = encodeURIComponent(JSON.stringify(response.LastEvaluatedKey));
    }

    return {
      statusCode: 200,
      body: JSON.stringify(result)
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    logger.error('Failed to list reports', error instanceof Error ? error : undefined);

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Failed to list reports',
        error: errorMessage
      })
    };
  }
};