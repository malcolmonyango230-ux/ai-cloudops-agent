import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { RecommendationStorageService, DecisionFilter } from '../bedrock-agent/recommendation-storage';
import { CloudOpsError } from '../../types';

/**
 * API Gateway Lambda function for recommendation management
 * Provides REST endpoints for retrieving and filtering recommendations
 */

const storageService = new RecommendationStorageService();

/**
 * Main Lambda handler for recommendations API
 */
export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  console.log('Recommendations API request:', JSON.stringify(event, null, 2));

  try {
    const { httpMethod, path, pathParameters, queryStringParameters } = event;
    const resource = path.split('/')[2]; // Extract resource from path like /api/recommendations/{resource}

    // CORS headers
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
    };

    // Handle preflight requests
    if (httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: ''
      };
    }

    let result;

    switch (httpMethod) {
      case 'GET':
        result = await handleGetRequest(resource, pathParameters, queryStringParameters);
        break;
      case 'PUT':
        result = await handlePutRequest(resource, pathParameters, event.body);
        break;
      default:
        return {
          statusCode: 405,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Method not allowed' })
        };
    }

    return {
      statusCode: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(result)
    };

  } catch (error) {
    console.error('API error:', error);
    
    const statusCode = error instanceof CloudOpsError ? 400 : 500;
    const errorMessage = error instanceof Error ? error.message : 'Internal server error';

    return {
      statusCode,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        error: errorMessage,
        code: error instanceof CloudOpsError ? error.code : 'INTERNAL_ERROR'
      })
    };
  }
};

/**
 * Handle GET requests for retrieving recommendations
 */
async function handleGetRequest(
  resource: string,
  pathParameters: { [name: string]: string | undefined } | null,
  queryStringParameters: { [name: string]: string | undefined } | null
) {
  const params = queryStringParameters || {};
  
  switch (resource) {
    case 'decision':
      // GET /api/recommendations/decision/{decisionId}
      const decisionId = pathParameters?.decisionId;
      if (!decisionId) {
        throw new CloudOpsError('Decision ID is required', 'MISSING_PARAMETER');
      }
      return await storageService.getDecision(decisionId);

    case 'resource':
      // GET /api/recommendations/resource/{resourceId}
      const resourceId = pathParameters?.resourceId;
      if (!resourceId) {
        throw new CloudOpsError('Resource ID is required', 'MISSING_PARAMETER');
      }
      
      const options = {
        limit: params.limit ? parseInt(params.limit) : undefined,
        startKey: params.nextToken ? JSON.parse(params.nextToken) : undefined
      };
      
      return await storageService.getDecisionsByResource(resourceId, options);

    case 'status':
      // GET /api/recommendations/status/{status}
      const status = pathParameters?.status as 'PENDING' | 'APPROVED' | 'EXECUTED' | 'REJECTED';
      if (!status || !['PENDING', 'APPROVED', 'EXECUTED', 'REJECTED'].includes(status)) {
        throw new CloudOpsError('Valid status is required', 'INVALID_PARAMETER');
      }
      
      const statusOptions = {
        limit: params.limit ? parseInt(params.limit) : undefined,
        startKey: params.nextToken ? JSON.parse(params.nextToken) : undefined
      };
      
      return await storageService.getDecisionsByStatus(status, statusOptions);

    case 'approvals':
      // GET /api/recommendations/approvals
      const approvalOptions = {
        limit: params.limit ? parseInt(params.limit) : undefined,
        startKey: params.nextToken ? JSON.parse(params.nextToken) : undefined
      };
      
      return await storageService.getDecisionsRequiringApproval(approvalOptions);

    case 'filter':
      // GET /api/recommendations/filter
      const filter = buildFilterFromParams(params);
      const filterOptions = {
        limit: params.limit ? parseInt(params.limit) : undefined,
        startKey: params.nextToken ? JSON.parse(params.nextToken) : undefined
      };
      
      return await storageService.filterDecisions(filter, filterOptions);

    case 'metrics':
      // GET /api/recommendations/metrics
      const metricsFilter = buildFilterFromParams(params);
      const timeRange = buildTimeRangeFromParams(params);
      
      return await storageService.getDecisionMetrics(metricsFilter, timeRange);

    case 'history':
      // GET /api/recommendations/history/{decisionId}
      const historyDecisionId = pathParameters?.decisionId;
      if (!historyDecisionId) {
        throw new CloudOpsError('Decision ID is required', 'MISSING_PARAMETER');
      }
      
      return await storageService.getDecisionHistory(historyDecisionId);

    default:
      throw new CloudOpsError('Invalid resource', 'INVALID_RESOURCE');
  }
}

/**
 * Handle PUT requests for updating recommendations
 */
async function handlePutRequest(
  resource: string,
  pathParameters: { [name: string]: string | undefined } | null,
  body: string | null
) {
  if (!body) {
    throw new CloudOpsError('Request body is required', 'MISSING_BODY');
  }

  const requestData = JSON.parse(body);

  switch (resource) {
    case 'decision':
      // PUT /api/recommendations/decision/{decisionId}/status
      const decisionId = pathParameters?.decisionId;
      if (!decisionId) {
        throw new CloudOpsError('Decision ID is required', 'MISSING_PARAMETER');
      }

      const { status, updatedBy, additionalFields } = requestData;
      if (!status || !updatedBy) {
        throw new CloudOpsError('Status and updatedBy are required', 'MISSING_PARAMETER');
      }

      if (!['PENDING', 'APPROVED', 'EXECUTED', 'REJECTED'].includes(status)) {
        throw new CloudOpsError('Invalid status', 'INVALID_PARAMETER');
      }

      await storageService.updateDecisionStatus(decisionId, status, updatedBy, additionalFields);
      
      return { 
        success: true, 
        message: `Decision ${decisionId} status updated to ${status}` 
      };

    default:
      throw new CloudOpsError('Invalid resource for PUT operation', 'INVALID_RESOURCE');
  }
}

/**
 * Build filter object from query parameters
 */
function buildFilterFromParams(params: { [name: string]: string | undefined }): DecisionFilter {
  const filter: DecisionFilter = {};

  if (params.resourceId) {
    filter.resourceId = params.resourceId;
  }

  if (params.status) {
    filter.status = params.status as 'PENDING' | 'APPROVED' | 'EXECUTED' | 'REJECTED';
  }

  if (params.riskLevel) {
    filter.riskLevel = params.riskLevel as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  }

  if (params.recommendationType) {
    filter.recommendationType = params.recommendationType;
  }

  if (params.requiresApproval) {
    filter.requiresApproval = params.requiresApproval === 'true';
  }

  if (params.createdAfter) {
    filter.createdAfter = new Date(params.createdAfter);
  }

  if (params.createdBefore) {
    filter.createdBefore = new Date(params.createdBefore);
  }

  if (params.minConfidenceScore) {
    filter.minConfidenceScore = parseFloat(params.minConfidenceScore);
  }

  if (params.maxConfidenceScore) {
    filter.maxConfidenceScore = parseFloat(params.maxConfidenceScore);
  }

  return filter;
}

/**
 * Build time range from query parameters
 */
function buildTimeRangeFromParams(params: { [name: string]: string | undefined }): { start: Date; end: Date } | undefined {
  if (params.startDate && params.endDate) {
    return {
      start: new Date(params.startDate),
      end: new Date(params.endDate)
    };
  }
  return undefined;
}

/**
 * Batch operations handler for bulk recommendation management
 */
export const batchHandler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  console.log('Batch recommendations API request:', JSON.stringify(event, null, 2));

  try {
    const { httpMethod, body } = event;

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
      'Access-Control-Allow-Methods': 'POST,OPTIONS'
    };

    if (httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: ''
      };
    }

    if (httpMethod !== 'POST') {
      return {
        statusCode: 405,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Method not allowed' })
      };
    }

    if (!body) {
      throw new CloudOpsError('Request body is required', 'MISSING_BODY');
    }

    const { decisions } = JSON.parse(body);
    if (!Array.isArray(decisions)) {
      throw new CloudOpsError('Decisions array is required', 'INVALID_PARAMETER');
    }

    const result = await storageService.storeDecisionsBatch(decisions);

    return {
      statusCode: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(result)
    };

  } catch (error) {
    console.error('Batch API error:', error);
    
    const statusCode = error instanceof CloudOpsError ? 400 : 500;
    const errorMessage = error instanceof Error ? error.message : 'Internal server error';

    return {
      statusCode,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        error: errorMessage,
        code: error instanceof CloudOpsError ? error.code : 'INTERNAL_ERROR'
      })
    };
  }
};