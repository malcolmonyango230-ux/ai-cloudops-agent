import { Handler, ScheduledEvent } from 'aws-lambda';
import { CrossAccountManager } from '../../lib/cross-account-manager';
import { EnvironmentPolicyManager } from '../../lib/environment-policy-manager';
import { StructuredLogger } from '../monitoring/structured-logger';
import { AccountConfiguration, EnvironmentPolicy } from '../../types';

interface AccountDiscoveryEvent extends ScheduledEvent {
  roleArnTemplate?: string;
  environment?: string;
  externalId?: string;
  autoRegister?: boolean;
}

export const handler: Handler<AccountDiscoveryEvent> = async (event, context) => {
  const logger = new StructuredLogger('AccountDiscovery');
  const crossAccountManager = new CrossAccountManager();
  const policyManager = new EnvironmentPolicyManager();

  logger.info('Starting account discovery process', {
    requestId: context.awsRequestId,
    autoRegister: event.autoRegister || false
  });

  try {
    // Discover accounts in the organization
    const discoveredAccounts = await crossAccountManager.discoverAccounts();
    
    if (discoveredAccounts.length === 0) {
      logger.info('No accounts discovered - not in an organization or no accounts found');
      return {
        statusCode: 200,
        body: JSON.stringify({
          message: 'No accounts discovered',
          discoveredCount: 0,
          registeredCount: 0
        })
      };
    }

    logger.info('Discovered accounts', {
      totalAccounts: discoveredAccounts.length,
      activeAccounts: discoveredAccounts.filter(a => a.status === 'ACTIVE').length
    });

    let registrationResult = { successful: [], failed: [] };

    // Auto-register if requested
    if (event.autoRegister && event.roleArnTemplate && event.environment) {
      registrationResult = await crossAccountManager.bulkRegisterAccounts(
        discoveredAccounts,
        event.roleArnTemplate,
        event.environment,
        event.externalId
      );

      logger.info('Bulk registration completed', {
        successful: registrationResult.successful.length,
        failed: registrationResult.failed.length
      });

      // Create default policies for newly registered accounts
      if (registrationResult.successful.length > 0) {
        await createDefaultPolicies(policyManager, event.environment, logger);
      }
    }

    // Get currently registered accounts for comparison
    const registeredAccounts = await crossAccountManager.listRegisteredAccounts();
    
    // Validate access to registered accounts
    const validationResults = await Promise.allSettled(
      registeredAccounts.map(async (account) => {
        const isValid = await crossAccountManager.validateAccountAccess(account.accountId);
        return { accountId: account.accountId, isValid };
      })
    );

    const accessValidation = validationResults.map(result => 
      result.status === 'fulfilled' ? result.value : { accountId: 'unknown', isValid: false }
    );

    const response = {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Account discovery completed successfully',
        discoveredAccounts: discoveredAccounts.length,
        registeredAccounts: registeredAccounts.length,
        autoRegistration: event.autoRegister ? {
          successful: registrationResult.successful.length,
          failed: registrationResult.failed.length,
          failures: registrationResult.failed
        } : null,
        accessValidation: {
          total: accessValidation.length,
          valid: accessValidation.filter(v => v.isValid).length,
          invalid: accessValidation.filter(v => !v.isValid).map(v => v.accountId)
        },
        accounts: discoveredAccounts.map(account => ({
          accountId: account.accountId,
          accountName: account.accountName,
          status: account.status,
          isRegistered: registeredAccounts.some(r => r.accountId === account.accountId),
          hasValidAccess: accessValidation.find(v => v.accountId === account.accountId)?.isValid || false
        }))
      })
    };

    logger.info('Account discovery completed successfully', {
      discoveredCount: discoveredAccounts.length,
      registeredCount: registeredAccounts.length,
      validAccessCount: accessValidation.filter(v => v.isValid).length
    });

    return response;

  } catch (error) {
    logger.error('Account discovery failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Account discovery failed',
        error: error instanceof Error ? error.message : String(error)
      })
    };
  }
};

/**
 * Create default environment policies for newly registered accounts
 */
async function createDefaultPolicies(
  policyManager: EnvironmentPolicyManager,
  environment: string,
  logger: StructuredLogger
): Promise<void> {
  try {
    const defaultPolicies: Omit<EnvironmentPolicy, 'createdAt' | 'updatedAt'>[] = [
      {
        policyId: `default-${environment}-cost-control`,
        name: `Default Cost Control - ${environment}`,
        environment,
        restrictions: [
          {
            type: 'COST_LIMIT',
            value: environment === 'production' ? 10000 : environment === 'staging' ? 5000 : 1000,
            unit: 'USD',
            scope: 'ACCOUNT'
          }
        ],
        approvalRequirements: [
          {
            condition: 'estimatedCost > 1000',
            approverRoles: ['CloudOpsManager', 'FinanceApprover'],
            minimumApprovers: environment === 'production' ? 2 : 1,
            timeoutMinutes: 60,
            escalationRoles: ['CloudOpsDirector']
          }
        ],
        allowedActions: ['*'],
        deniedActions: environment === 'production' ? ['TERMINATE_PRODUCTION_DB'] : [],
        resourceFilters: [],
        isActive: true
      },
      {
        policyId: `default-${environment}-security`,
        name: `Default Security Policy - ${environment}`,
        environment,
        restrictions: [],
        approvalRequirements: [
          {
            condition: 'action == "MODIFY_SECURITY_GROUP"',
            approverRoles: ['SecurityTeam'],
            minimumApprovers: 1,
            timeoutMinutes: 30,
            escalationRoles: ['SecurityManager']
          }
        ],
        allowedActions: ['*'],
        deniedActions: ['DISABLE_ENCRYPTION', 'OPEN_ALL_PORTS'],
        resourceFilters: [],
        isActive: true
      }
    ];

    for (const policy of defaultPolicies) {
      try {
        await policyManager.createPolicy(policy);
        logger.info('Created default policy', {
          policyId: policy.policyId,
          environment
        });
      } catch (error) {
        logger.warn('Failed to create default policy', {
          policyId: policy.policyId,
          environment,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  } catch (error) {
    logger.error('Failed to create default policies', {
      environment,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

/**
 * Manual account registration handler
 */
export const registerAccountHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('AccountRegistration');
  const crossAccountManager = new CrossAccountManager();

  logger.info('Processing manual account registration', {
    requestId: context.awsRequestId
  });

  try {
    const { 
      accountId, 
      accountName, 
      environment, 
      region, 
      crossAccountRoleArn, 
      externalId, 
      tags 
    } = JSON.parse(event.body || '{}');

    if (!accountId || !environment || !crossAccountRoleArn) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: 'Missing required fields: accountId, environment, crossAccountRoleArn'
        })
      };
    }

    const accountConfig: Omit<AccountConfiguration, 'registeredAt'> = {
      accountId,
      accountName: accountName || `Account-${accountId}`,
      environment,
      region: region || process.env.AWS_REGION || 'us-east-1',
      crossAccountRoleArn,
      externalId,
      isActive: true,
      policies: [],
      tags: tags || {}
    };

    await crossAccountManager.registerAccount(accountConfig);

    logger.info('Account registered successfully', {
      accountId,
      environment
    });

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Account registered successfully',
        accountId,
        environment
      })
    };

  } catch (error) {
    logger.error('Account registration failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Account registration failed',
        error: error instanceof Error ? error.message : String(error)
      })
    };
  }
};

/**
 * Account validation handler
 */
export const validateAccountHandler: Handler = async (event, context) => {
  const logger = new StructuredLogger('AccountValidation');
  const crossAccountManager = new CrossAccountManager();

  logger.info('Processing account validation', {
    requestId: context.awsRequestId
  });

  try {
    const { accountId } = event.pathParameters || {};

    if (!accountId) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: 'Missing accountId parameter'
        })
      };
    }

    const isValid = await crossAccountManager.validateAccountAccess(accountId);
    const config = await crossAccountManager.getAccountConfiguration(accountId);

    return {
      statusCode: 200,
      body: JSON.stringify({
        accountId,
        isValid,
        isRegistered: !!config,
        config: config ? {
          accountName: config.accountName,
          environment: config.environment,
          region: config.region,
          isActive: config.isActive,
          lastAccessedAt: config.lastAccessedAt
        } : null
      })
    };

  } catch (error) {
    logger.error('Account validation failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });

    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Account validation failed',
        error: error instanceof Error ? error.message : String(error)
      })
    };
  }
};