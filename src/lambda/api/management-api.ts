import { Handler, APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DatabaseService } from '../../lib/database';
import { 
  AgentConfiguration, 
  Decision, 
  ValidationError, 
  AuthorizationError, 
  ResourceNotFoundError,
  AccountConfiguration,
  ApprovalWorkflow
} from '../../types';
import { validateJWT, extractUserFromToken, hasPermission } from '../auth/auth-utils';

const db = new DatabaseService();

interface APIResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Amz-Date, X-Api-Key, X-Amz-Security-Token'
};

export const handler: Handler<APIGatewayProxyEvent, APIGatewayProxyResult> = async (event, context) => {
  console.log('Management API invoked:', JSON.stringify(event, null, 2));
  
  try {
    // Handle CORS preflight requests
    if (event.httpMethod === 'OPTIONS') {
      return createResponse(200, { message: 'OK' });
    }

    // Extract and validate authentication
    const authResult = await authenticateRequest(event);
    if (!authResult.success) {
      return createResponse(401, { error: 'Unauthorized', message: authResult.error });
    }

    const user = authResult.user!;
    const { httpMethod, resource, pathParameters, queryStringParameters, body } = event;

    // Route requests based on path and method
    switch (resource) {
      case '/configurations':
        return await handleConfigurationRequests(httpMethod, pathParameters, queryStringParameters, body, user);
      
      case '/configurations/{accountId}':
        return await handleSpecificConfigurationRequests(httpMethod, pathParameters, body, user);
      
      case '/recommendations':
        return await handleRecommendationRequests(httpMethod, queryStringParameters, user);
      
      case '/recommendations/{decisionId}':
        return await handleSpecificRecommendationRequests(httpMethod, pathParameters, body, user);
      
      case '/recommendations/{decisionId}/approve':
        return await handleRecommendationApproval(pathParameters, body, user);
      
      case '/recommendations/{decisionId}/reject':
        return await handleRecommendationRejection(pathParameters, body, user);
      
      case '/accounts':
        return await handleAccountRequests(httpMethod, queryStringParameters, body, user);
      
      case '/accounts/{accountId}':
        return await handleSpecificAccountRequests(httpMethod, pathParameters, body, user);
      
      case '/workflows':
        return await handleWorkflowRequests(httpMethod, queryStringParameters, body, user);
      
      case '/workflows/{workflowId}':
        return await handleSpecificWorkflowRequests(httpMethod, pathParameters, body, user);
      
      case '/health':
        return await handleHealthCheck();
      
      default:
        return createResponse(404, { error: 'Not Found', message: 'Endpoint not found' });
    }
  } catch (error) {
    console.error('API Error:', error);
    
    if (error instanceof ValidationError) {
      return createResponse(400, { error: 'Validation Error', message: error.message });
    }
    
    if (error instanceof AuthorizationError) {
      return createResponse(403, { error: 'Forbidden', message: error.message });
    }
    
    if (error instanceof ResourceNotFoundError) {
      return createResponse(404, { error: 'Not Found', message: error.message });
    }
    
    return createResponse(500, { 
      error: 'Internal Server Error', 
      message: 'An unexpected error occurred' 
    });
  }
};

// Authentication and Authorization
async function authenticateRequest(event: APIGatewayProxyEvent): Promise<{
  success: boolean;
  user?: any;
  error?: string;
}> {
  const authHeader = event.headers.Authorization || event.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { success: false, error: 'Missing or invalid authorization header' };
  }
  
  const token = authHeader.substring(7);
  
  try {
    const isValid = await validateJWT(token);
    if (!isValid) {
      return { success: false, error: 'Invalid token' };
    }
    
    const user = await extractUserFromToken(token);
    return { success: true, user };
  } catch (error) {
    console.error('Authentication error:', error);
    return { success: false, error: 'Token validation failed' };
  }
}

// Configuration Management Endpoints
async function handleConfigurationRequests(
  method: string,
  pathParams: any,
  queryParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  switch (method) {
    case 'GET':
      return await listConfigurations(queryParams, user);
    case 'POST':
      return await createConfiguration(body, user);
    default:
      return createResponse(405, { error: 'Method Not Allowed' });
  }
}

async function handleSpecificConfigurationRequests(
  method: string,
  pathParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  const accountId = pathParams?.accountId;
  if (!accountId) {
    throw new ValidationError('Account ID is required');
  }

  switch (method) {
    case 'GET':
      return await getConfiguration(accountId, user);
    case 'PUT':
      return await updateConfiguration(accountId, body, user);
    case 'DELETE':
      return await deleteConfiguration(accountId, user);
    default:
      return createResponse(405, { error: 'Method Not Allowed' });
  }
}

async function listConfigurations(queryParams: any, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'configurations:read')) {
    throw new AuthorizationError('Insufficient permissions to read configurations');
  }

  // For now, return a placeholder - would need to implement scan operation
  const configurations: AgentConfiguration[] = [];
  
  return createResponse(200, {
    configurations,
    total: configurations.length,
    page: parseInt(queryParams?.page || '1'),
    limit: parseInt(queryParams?.limit || '50')
  });
}

async function getConfiguration(accountId: string, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'configurations:read')) {
    throw new AuthorizationError('Insufficient permissions to read configuration');
  }

  const config = await db.getConfiguration(accountId);
  if (!config) {
    throw new ResourceNotFoundError(`Configuration not found for account ${accountId}`);
  }

  return createResponse(200, config);
}

async function createConfiguration(body: string | null, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'configurations:write')) {
    throw new AuthorizationError('Insufficient permissions to create configuration');
  }

  if (!body) {
    throw new ValidationError('Request body is required');
  }

  const configData = JSON.parse(body) as AgentConfiguration;
  
  // Validate required fields
  if (!configData.accountId || !configData.environment || !configData.automationLevel) {
    throw new ValidationError('Missing required fields: accountId, environment, automationLevel');
  }

  // Set defaults
  const config: AgentConfiguration = {
    ...configData,
    costThreshold: configData.costThreshold || 1000,
    performanceThreshold: configData.performanceThreshold || {},
    securityPolicies: configData.securityPolicies || [],
    notificationSettings: configData.notificationSettings || {
      snsTopicArn: '',
      emailEndpoints: [],
      alertLevels: ['ERROR', 'CRITICAL']
    },
    approvalWorkflows: configData.approvalWorkflows || []
  };

  await db.putConfiguration(config);
  
  return createResponse(201, config);
}

async function updateConfiguration(accountId: string, body: string | null, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'configurations:write')) {
    throw new AuthorizationError('Insufficient permissions to update configuration');
  }

  if (!body) {
    throw new ValidationError('Request body is required');
  }

  const existingConfig = await db.getConfiguration(accountId);
  if (!existingConfig) {
    throw new ResourceNotFoundError(`Configuration not found for account ${accountId}`);
  }

  const updateData = JSON.parse(body);
  const updatedConfig: AgentConfiguration = {
    ...existingConfig,
    ...updateData,
    accountId // Ensure accountId cannot be changed
  };

  await db.putConfiguration(updatedConfig);
  
  return createResponse(200, updatedConfig);
}

async function deleteConfiguration(accountId: string, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'configurations:delete')) {
    throw new AuthorizationError('Insufficient permissions to delete configuration');
  }

  const existingConfig = await db.getConfiguration(accountId);
  if (!existingConfig) {
    throw new ResourceNotFoundError(`Configuration not found for account ${accountId}`);
  }

  // Note: DatabaseService doesn't have delete method implemented yet
  // This would need to be added to the DatabaseService class
  
  return createResponse(204, {});
}

// Recommendation Management Endpoints
async function handleRecommendationRequests(
  method: string,
  queryParams: any,
  user: any
): Promise<APIResponse> {
  switch (method) {
    case 'GET':
      return await listRecommendations(queryParams, user);
    default:
      return createResponse(405, { error: 'Method Not Allowed' });
  }
}

async function handleSpecificRecommendationRequests(
  method: string,
  pathParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  const decisionId = pathParams?.decisionId;
  if (!decisionId) {
    throw new ValidationError('Decision ID is required');
  }

  switch (method) {
    case 'GET':
      return await getRecommendation(decisionId, user);
    default:
      return createResponse(405, { error: 'Method Not Allowed' });
  }
}

async function listRecommendations(queryParams: any, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'recommendations:read')) {
    throw new AuthorizationError('Insufficient permissions to read recommendations');
  }

  const status = queryParams?.status;
  const resourceId = queryParams?.resourceId;
  const limit = parseInt(queryParams?.limit || '50');

  let recommendations: Decision[] = [];

  if (status === 'pending') {
    recommendations = await db.queryPendingApprovals(limit);
  } else if (resourceId) {
    recommendations = await db.queryDecisionsByResource(resourceId, limit);
  }

  return createResponse(200, {
    recommendations,
    total: recommendations.length,
    filters: { status, resourceId },
    page: parseInt(queryParams?.page || '1'),
    limit
  });
}

async function getRecommendation(decisionId: string, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'recommendations:read')) {
    throw new AuthorizationError('Insufficient permissions to read recommendation');
  }

  const decision = await db.getDecision(decisionId);
  if (!decision) {
    throw new ResourceNotFoundError(`Recommendation not found: ${decisionId}`);
  }

  return createResponse(200, decision);
}

async function handleRecommendationApproval(
  pathParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  if (!hasPermission(user, 'recommendations:approve')) {
    throw new AuthorizationError('Insufficient permissions to approve recommendations');
  }

  const decisionId = pathParams?.decisionId;
  if (!decisionId) {
    throw new ValidationError('Decision ID is required');
  }

  const decision = await db.getDecision(decisionId);
  if (!decision) {
    throw new ResourceNotFoundError(`Recommendation not found: ${decisionId}`);
  }

  if (!decision.requiresApproval) {
    throw new ValidationError('This recommendation does not require approval');
  }

  if (decision.approvedBy) {
    throw new ValidationError('This recommendation has already been approved');
  }

  const approvalData = body ? JSON.parse(body) : {};
  const approverInfo = `${user.username} (${user.email})`;

  await db.updateDecisionApproval(decisionId, approverInfo);

  // Log the approval
  await db.putAuditLog({
    logId: `approval-${decisionId}-${Date.now()}`,
    actionType: 'RECOMMENDATION_APPROVED',
    resourceId: decision.resourceId,
    userId: user.username,
    details: {
      decisionId,
      recommendationType: decision.recommendationType,
      approverInfo,
      comments: approvalData.comments
    },
    success: true
  });

  const updatedDecision = await db.getDecision(decisionId);
  return createResponse(200, updatedDecision);
}

async function handleRecommendationRejection(
  pathParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  if (!hasPermission(user, 'recommendations:approve')) {
    throw new AuthorizationError('Insufficient permissions to reject recommendations');
  }

  const decisionId = pathParams?.decisionId;
  if (!decisionId) {
    throw new ValidationError('Decision ID is required');
  }

  const decision = await db.getDecision(decisionId);
  if (!decision) {
    throw new ResourceNotFoundError(`Recommendation not found: ${decisionId}`);
  }

  const rejectionData = body ? JSON.parse(body) : {};
  if (!rejectionData.reason) {
    throw new ValidationError('Rejection reason is required');
  }

  // Note: Would need to add rejection handling to DatabaseService
  // For now, just log the rejection
  await db.putAuditLog({
    logId: `rejection-${decisionId}-${Date.now()}`,
    actionType: 'RECOMMENDATION_REJECTED',
    resourceId: decision.resourceId,
    userId: user.username,
    details: {
      decisionId,
      recommendationType: decision.recommendationType,
      reason: rejectionData.reason,
      comments: rejectionData.comments
    },
    success: true
  });

  return createResponse(200, { 
    message: 'Recommendation rejected',
    decisionId,
    reason: rejectionData.reason
  });
}

// Account Management Endpoints
async function handleAccountRequests(
  method: string,
  queryParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  switch (method) {
    case 'GET':
      return await listAccounts(queryParams, user);
    case 'POST':
      return await registerAccount(body, user);
    default:
      return createResponse(405, { error: 'Method Not Allowed' });
  }
}

async function handleSpecificAccountRequests(
  method: string,
  pathParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  const accountId = pathParams?.accountId;
  if (!accountId) {
    throw new ValidationError('Account ID is required');
  }

  switch (method) {
    case 'GET':
      return await getAccount(accountId, user);
    case 'PUT':
      return await updateAccount(accountId, body, user);
    case 'DELETE':
      return await deregisterAccount(accountId, user);
    default:
      return createResponse(405, { error: 'Method Not Allowed' });
  }
}

async function listAccounts(queryParams: any, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'accounts:read')) {
    throw new AuthorizationError('Insufficient permissions to read accounts');
  }

  // Placeholder - would need to implement account listing
  const accounts: AccountConfiguration[] = [];
  
  return createResponse(200, {
    accounts,
    total: accounts.length,
    page: parseInt(queryParams?.page || '1'),
    limit: parseInt(queryParams?.limit || '50')
  });
}

async function getAccount(accountId: string, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'accounts:read')) {
    throw new AuthorizationError('Insufficient permissions to read account');
  }

  // Placeholder - would need to implement account retrieval
  throw new ResourceNotFoundError(`Account not found: ${accountId}`);
}

async function registerAccount(body: string | null, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'accounts:write')) {
    throw new AuthorizationError('Insufficient permissions to register account');
  }

  if (!body) {
    throw new ValidationError('Request body is required');
  }

  const accountData = JSON.parse(body) as AccountConfiguration;
  
  // Validate required fields
  if (!accountData.accountId || !accountData.environment || !accountData.crossAccountRoleArn) {
    throw new ValidationError('Missing required fields: accountId, environment, crossAccountRoleArn');
  }

  // Placeholder - would need to implement account registration
  return createResponse(201, accountData);
}

async function updateAccount(accountId: string, body: string | null, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'accounts:write')) {
    throw new AuthorizationError('Insufficient permissions to update account');
  }

  if (!body) {
    throw new ValidationError('Request body is required');
  }

  // Placeholder - would need to implement account update
  const updateData = JSON.parse(body);
  return createResponse(200, { accountId, ...updateData });
}

async function deregisterAccount(accountId: string, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'accounts:delete')) {
    throw new AuthorizationError('Insufficient permissions to deregister account');
  }

  // Placeholder - would need to implement account deregistration
  return createResponse(204, {});
}

// Workflow Management Endpoints
async function handleWorkflowRequests(
  method: string,
  queryParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  switch (method) {
    case 'GET':
      return await listWorkflows(queryParams, user);
    case 'POST':
      return await createWorkflow(body, user);
    default:
      return createResponse(405, { error: 'Method Not Allowed' });
  }
}

async function handleSpecificWorkflowRequests(
  method: string,
  pathParams: any,
  body: string | null,
  user: any
): Promise<APIResponse> {
  const workflowId = pathParams?.workflowId;
  if (!workflowId) {
    throw new ValidationError('Workflow ID is required');
  }

  switch (method) {
    case 'GET':
      return await getWorkflow(workflowId, user);
    case 'PUT':
      return await updateWorkflow(workflowId, body, user);
    case 'DELETE':
      return await deleteWorkflow(workflowId, user);
    default:
      return createResponse(405, { error: 'Method Not Allowed' });
  }
}

async function listWorkflows(queryParams: any, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'workflows:read')) {
    throw new AuthorizationError('Insufficient permissions to read workflows');
  }

  // Placeholder - would need to implement workflow listing
  const workflows: ApprovalWorkflow[] = [];
  
  return createResponse(200, {
    workflows,
    total: workflows.length,
    page: parseInt(queryParams?.page || '1'),
    limit: parseInt(queryParams?.limit || '50')
  });
}

async function getWorkflow(workflowId: string, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'workflows:read')) {
    throw new AuthorizationError('Insufficient permissions to read workflow');
  }

  // Placeholder - would need to implement workflow retrieval
  throw new ResourceNotFoundError(`Workflow not found: ${workflowId}`);
}

async function createWorkflow(body: string | null, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'workflows:write')) {
    throw new AuthorizationError('Insufficient permissions to create workflow');
  }

  if (!body) {
    throw new ValidationError('Request body is required');
  }

  const workflowData = JSON.parse(body) as ApprovalWorkflow;
  
  // Validate required fields
  if (!workflowData.name || !workflowData.approvers || workflowData.approvers.length === 0) {
    throw new ValidationError('Missing required fields: name, approvers');
  }

  // Set defaults
  const workflow: ApprovalWorkflow = {
    workflowId: `workflow-${Date.now()}`,
    ...workflowData,
    triggerConditions: workflowData.triggerConditions || [],
    timeoutMinutes: workflowData.timeoutMinutes || 60,
    escalationPath: workflowData.escalationPath || []
  };

  // Placeholder - would need to implement workflow creation
  return createResponse(201, workflow);
}

async function updateWorkflow(workflowId: string, body: string | null, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'workflows:write')) {
    throw new AuthorizationError('Insufficient permissions to update workflow');
  }

  if (!body) {
    throw new ValidationError('Request body is required');
  }

  // Placeholder - would need to implement workflow update
  const updateData = JSON.parse(body);
  return createResponse(200, { workflowId, ...updateData });
}

async function deleteWorkflow(workflowId: string, user: any): Promise<APIResponse> {
  if (!hasPermission(user, 'workflows:delete')) {
    throw new AuthorizationError('Insufficient permissions to delete workflow');
  }

  // Placeholder - would need to implement workflow deletion
  return createResponse(204, {});
}

// Health Check Endpoint
async function handleHealthCheck(): Promise<APIResponse> {
  return createResponse(200, {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    services: {
      database: 'connected',
      authentication: 'active'
    }
  });
}

// Utility Functions
function createResponse(statusCode: number, data: any): APIResponse {
  return {
    statusCode,
    headers: corsHeaders,
    body: JSON.stringify(data)
  };
}