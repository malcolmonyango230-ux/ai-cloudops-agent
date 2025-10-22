import { Handler } from 'aws-lambda';
import { EnvironmentPolicyManager } from '../../lib/environment-policy-manager';
import { CrossAccountManager } from '../../lib/cross-account-manager';
import { StructuredLogger } from '../monitoring/structured-logger';
import { 
  Decision, 
  EnvironmentPolicyViolationError,
  EnvironmentPolicy,
  EnvironmentBoundary 
} from '../../types';

interface PolicyEnforcementEvent {
  action: string;
  accountId: string;
  environment: string;
  resourceId: string;
  resourceType: string;
  resourceTags?: Record<string, string>;
  estimatedCost?: number;
  decision?: Decision;
  sourceEnvironment?: string;
  targetEnvironment?: string;
  interactionType?: string;
}

export const handler: Handler<PolicyEnforcementEvent> = async (event, context) => {
  const logger = new StructuredLogger('PolicyEnforcement');
  const policyManager = new EnvironmentPolicyManager();
  const crossAccountManager = new CrossAccountManager();

  logger.info('Starting policy enforcement', {
    requestId: context.awsRequestId,
    action: event.action,
    accountId: event.accountId,
    environment: event.environment,
    resourceId: event.resourceId
  });

  try {
    // Validate account is registered and active
    const accountConfig = await crossAccountManager.getAccountConfiguration(event.accountId);
    if (!accountConfig || !accountConfig.isActive) {
      throw new Error(`Account ${event.accountId} is not registered or inactive`);
    }

    // Validate environment matches account configuration
    if (accountConfig.environment !== event.environment) {
      throw new EnvironmentPolicyViolationError(
        `Account environment mismatch: expected ${accountConfig.environment}, got ${event.environment}`,
        'ENV_MISMATCH',
        event.environment,
        { accountId: event.accountId, expectedEnv: accountConfig.environment }
      );
    }

    // Validate the action against environment policies
    const validation = await policyManager.validateAction(
      event.environment,
      event.accountId,
      event.action,
      event.resourceId,
      event.resourceType,
      event.resourceTags || {},
      event.estimatedCost
    );

    if (!validation.allowed) {
      logger.warn('Action blocked by policy', {
        action: event.action,
        accountId: event.accountId,
        environment: event.environment,
        violations: validation.violations
      });

      throw new EnvironmentPolicyViolationError(
        `Action blocked by environment policy: ${validation.violations.join(', ')}`,
        'ACTION_BLOCKED',
        event.environment,
        { 
          action: event.action,
          violations: validation.violations,
          accountId: event.accountId
        }
      );
    }

    // Check environment boundary violations if cross-environment interaction
    if (event.sourceEnvironment && event.targetEnvironment && event.interactionType) {
      const boundaryValidation = await policyManager.validateEnvironmentInteraction(
        event.sourceEnvironment,
        event.targetEnvironment,
        event.interactionType
      );

      if (!boundaryValidation.allowed) {
        throw new EnvironmentPolicyViolationError(
          `Environment boundary violation: ${boundaryValidation.reason}`,
          'BOUNDARY_VIOLATION',
          event.sourceEnvironment,
          { 
            targetEnvironment: event.targetEnvironment,
            interactionType: event.interactionType
          }
        );
      }
    }

    // Get optimization strategies for the environment
    const optimizationStrategies = await policyManager.getOptimizationStrategies(event.environment);

    const response = {
      statusCode: 200,
      body: JSON.stringify({
        allowed: true,
        requiresApproval: validation.requiresApproval,
        approvalRequirements: validation.approvalRequirements,
        optimizationStrategies,
        message: 'Action allowed by environment policy'
      })
    };

    logger.info('Policy enforcement completed successfully', {
      action: event.action,
      accountId: event.accountId,
      environment: event.environment,
      allowed: true,
      requiresApproval: validation.requiresApproval
    });

    return response;

  } catch (error) {
    logger.error('Policy enforcement failed', {
      action: event.action,
      accountId: event.accountId,
      environment: event.environment,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });

    if (error instanceof EnvironmentPolicyViolationError) {
      return {
        statusCode: 403,
        body: JSON.stringify({
          allowed: false,
          error: 'Policy violation',
          message: error.message,
          policyId: error.policyId,
          environment: error.environment,
          context: error.context
        })
      };
    }

    return {
      statusCode: 500,
      body: JSON.stringify({
        allowed: false,
        error: 'Policy enforcement error',
        message: error instanceof Error ? error.message : String(error)
      })
    };
  }
};

/**
 * Policy management handler for CRUD operations
 */
export const policyManagementHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('PolicyManagement');
  const policyManager = new EnvironmentPolicyManager();

  logger.info('Processing policy management request', {
    requestId: context.awsRequestId,
    httpMethod: event.httpMethod,
    path: event.path
  });

  try {
    const { httpMethod, pathParameters, body } = event;
    const { environment, policyId } = pathParameters || {};

    switch (httpMethod) {
      case 'GET':
        if (policyId) {
          // Get specific policy - not implemented in this simplified version
          return {
            statusCode: 501,
            body: JSON.stringify({ message: 'Get specific policy not implemented' })
          };
        } else if (environment) {
          // Get policies for environment
          const policies = await policyManager.getPoliciesForEnvironment(environment);
          return {
            statusCode: 200,
            body: JSON.stringify({ policies })
          };
        } else {
          // Get all policies
          const policies = await policyManager.listAllPolicies();
          return {
            statusCode: 200,
            body: JSON.stringify({ policies })
          };
        }

      case 'POST':
        // Create new policy
        const newPolicy = JSON.parse(body || '{}');
        if (!newPolicy.policyId || !newPolicy.environment) {
          return {
            statusCode: 400,
            body: JSON.stringify({ message: 'Missing required fields: policyId, environment' })
          };
        }

        await policyManager.createPolicy(newPolicy);
        return {
          statusCode: 201,
          body: JSON.stringify({ message: 'Policy created successfully', policyId: newPolicy.policyId })
        };

      case 'PUT':
        // Update policy
        const updatedPolicy = JSON.parse(body || '{}');
        if (!policyId) {
          return {
            statusCode: 400,
            body: JSON.stringify({ message: 'Missing policyId in path' })
          };
        }

        updatedPolicy.policyId = policyId;
        await policyManager.createPolicy(updatedPolicy); // createPolicy handles updates too
        return {
          statusCode: 200,
          body: JSON.stringify({ message: 'Policy updated successfully', policyId })
        };

      case 'DELETE':
        // Deactivate policy (we don't actually delete for audit purposes)
        if (!policyId || !environment) {
          return {
            statusCode: 400,
            body: JSON.stringify({ message: 'Missing policyId or environment in path' })
          };
        }

        const deactivatedPolicy = {
          policyId,
          environment,
          isActive: false,
          name: `Deactivated Policy ${policyId}`,
          restrictions: [],
          approvalRequirements: [],
          allowedActions: [],
          deniedActions: [],
          resourceFilters: []
        };

        await policyManager.createPolicy(deactivatedPolicy);
        return {
          statusCode: 200,
          body: JSON.stringify({ message: 'Policy deactivated successfully', policyId })
        };

      default:
        return {
          statusCode: 405,
          body: JSON.stringify({ message: 'Method not allowed' })
        };
    }

  } catch (error) {
    logger.error('Policy management failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Policy management failed',
        error: error instanceof Error ? error.message : String(error)
      })
    };
  }
};

/**
 * Environment boundary management handler
 */
export const boundaryManagementHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('BoundaryManagement');
  const policyManager = new EnvironmentPolicyManager();

  logger.info('Processing boundary management request', {
    requestId: context.awsRequestId,
    httpMethod: event.httpMethod
  });

  try {
    const { httpMethod, body } = event;

    switch (httpMethod) {
      case 'POST':
        // Create environment boundary
        const boundary: EnvironmentBoundary = JSON.parse(body || '{}');
        
        if (!boundary.boundaryId || !boundary.sourceEnvironment || !boundary.targetEnvironment) {
          return {
            statusCode: 400,
            body: JSON.stringify({ 
              message: 'Missing required fields: boundaryId, sourceEnvironment, targetEnvironment' 
            })
          };
        }

        await policyManager.createEnvironmentBoundary(boundary);
        return {
          statusCode: 201,
          body: JSON.stringify({ 
            message: 'Environment boundary created successfully', 
            boundaryId: boundary.boundaryId 
          })
        };

      case 'GET':
        // Validate environment interaction
        const { sourceEnvironment, targetEnvironment, interactionType } = event.queryStringParameters || {};
        
        if (!sourceEnvironment || !targetEnvironment || !interactionType) {
          return {
            statusCode: 400,
            body: JSON.stringify({ 
              message: 'Missing required query parameters: sourceEnvironment, targetEnvironment, interactionType' 
            })
          };
        }

        const validation = await policyManager.validateEnvironmentInteraction(
          sourceEnvironment,
          targetEnvironment,
          interactionType
        );

        return {
          statusCode: 200,
          body: JSON.stringify(validation)
        };

      default:
        return {
          statusCode: 405,
          body: JSON.stringify({ message: 'Method not allowed' })
        };
    }

  } catch (error) {
    logger.error('Boundary management failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Boundary management failed',
        error: error instanceof Error ? error.message : String(error)
      })
    };
  }
};

/**
 * Environment optimization strategy handler
 */
export const optimizationStrategyHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('OptimizationStrategy');
  const policyManager = new EnvironmentPolicyManager();

  logger.info('Processing optimization strategy request', {
    requestId: context.awsRequestId,
    environment: event.pathParameters?.environment
  });

  try {
    const { environment } = event.pathParameters || {};

    if (!environment) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: 'Missing environment parameter' })
      };
    }

    const strategies = await policyManager.getOptimizationStrategies(environment);

    return {
      statusCode: 200,
      body: JSON.stringify({
        environment,
        strategies,
        message: 'Optimization strategies retrieved successfully'
      })
    };

  } catch (error) {
    logger.error('Failed to get optimization strategies', {
      environment: event.pathParameters?.environment,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Failed to get optimization strategies',
        error: error instanceof Error ? error.message : String(error)
      })
    };
  }
};