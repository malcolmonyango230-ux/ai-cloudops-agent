import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';
import { 
  EnvironmentPolicy, 
  PolicyRestriction, 
  ApprovalRequirement,
  ResourceFilter,
  EnvironmentBoundary,
  Decision,
  EnvironmentPolicyViolationError 
} from '../types';
import { StructuredLogger } from '../lambda/monitoring/structured-logger';

export class EnvironmentPolicyManager {
  private dynamoClient: DynamoDBDocument;
  private logger: StructuredLogger;
  private policyCache: Map<string, EnvironmentPolicy[]> = new Map();
  private readonly CACHE_TTL_MINUTES = 15;
  private cacheTimestamp: Date = new Date(0);

  constructor() {
    this.dynamoClient = DynamoDBDocument.from(new DynamoDB({}));
    this.logger = new StructuredLogger('EnvironmentPolicyManager');
  }

  /**
   * Create or update an environment policy
   */
  async createPolicy(policy: Omit<EnvironmentPolicy, 'createdAt' | 'updatedAt'>): Promise<void> {
    try {
      const now = new Date();
      const fullPolicy: EnvironmentPolicy = {
        ...policy,
        createdAt: now,
        updatedAt: now
      };

      await this.dynamoClient.put({
        TableName: process.env.POLICIES_TABLE_NAME!,
        Item: {
          ...fullPolicy,
          pk: `ENV#${policy.environment}`,
          sk: `POLICY#${policy.policyId}`,
          gsi1pk: `POLICY#${policy.policyId}`,
          gsi1sk: policy.environment
        }
      });

      // Invalidate cache
      this.policyCache.clear();

      this.logger.info('Created environment policy', {
        policyId: policy.policyId,
        environment: policy.environment,
        isActive: policy.isActive
      });
    } catch (error) {
      this.logger.error('Failed to create environment policy', {
        policyId: policy.policyId,
        environment: policy.environment,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Get policies for a specific environment
   */
  async getPoliciesForEnvironment(environment: string): Promise<EnvironmentPolicy[]> {
    // Check cache first
    const cacheKey = environment;
    const now = new Date();
    const cacheAge = now.getTime() - this.cacheTimestamp.getTime();
    
    if (cacheAge < this.CACHE_TTL_MINUTES * 60 * 1000 && this.policyCache.has(cacheKey)) {
      return this.policyCache.get(cacheKey)!;
    }

    try {
      const response = await this.dynamoClient.query({
        TableName: process.env.POLICIES_TABLE_NAME!,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: {
          ':pk': `ENV#${environment}`
        }
      });

      const policies = (response.Items || []).map(item => {
        const { pk, sk, gsi1pk, gsi1sk, ...policy } = item;
        return policy as EnvironmentPolicy;
      }).filter(policy => policy.isActive);

      // Update cache
      this.policyCache.set(cacheKey, policies);
      this.cacheTimestamp = now;

      return policies;
    } catch (error) {
      this.logger.error('Failed to get policies for environment', {
        environment,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Validate if an action is allowed by environment policies
   */
  async validateAction(
    environment: string,
    accountId: string,
    action: string,
    resourceId: string,
    resourceType: string,
    resourceTags: Record<string, string> = {},
    estimatedCost?: number
  ): Promise<{ allowed: boolean; violations: string[]; requiresApproval: boolean; approvalRequirements?: ApprovalRequirement[] }> {
    try {
      const policies = await this.getPoliciesForEnvironment(environment);
      const violations: string[] = [];
      let requiresApproval = false;
      const approvalRequirements: ApprovalRequirement[] = [];

      for (const policy of policies) {
        // Check if action is explicitly denied
        if (policy.deniedActions.includes(action) || policy.deniedActions.includes('*')) {
          violations.push(`Action '${action}' is denied by policy '${policy.name}'`);
          continue;
        }

        // Check if action is in allowed list (if allowedActions is not empty)
        if (policy.allowedActions.length > 0 && 
            !policy.allowedActions.includes(action) && 
            !policy.allowedActions.includes('*')) {
          violations.push(`Action '${action}' is not in allowed actions for policy '${policy.name}'`);
          continue;
        }

        // Check resource filters
        if (!this.matchesResourceFilters(policy.resourceFilters, resourceType, resourceTags)) {
          violations.push(`Resource does not match filters for policy '${policy.name}'`);
          continue;
        }

        // Check restrictions
        const restrictionViolations = await this.checkRestrictions(
          policy.restrictions,
          accountId,
          resourceType,
          resourceTags,
          estimatedCost
        );
        violations.push(...restrictionViolations);

        // Check approval requirements
        for (const requirement of policy.approvalRequirements) {
          if (this.evaluateCondition(requirement.condition, {
            action,
            resourceType,
            resourceTags,
            estimatedCost: estimatedCost || 0,
            environment
          })) {
            requiresApproval = true;
            approvalRequirements.push(requirement);
          }
        }
      }

      const allowed = violations.length === 0;

      this.logger.info('Action validation completed', {
        environment,
        accountId,
        action,
        resourceId,
        allowed,
        requiresApproval,
        violationCount: violations.length
      });

      return {
        allowed,
        violations,
        requiresApproval,
        approvalRequirements: approvalRequirements.length > 0 ? approvalRequirements : undefined
      };
    } catch (error) {
      this.logger.error('Failed to validate action', {
        environment,
        accountId,
        action,
        resourceId,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Create environment boundary rules
   */
  async createEnvironmentBoundary(boundary: EnvironmentBoundary): Promise<void> {
    try {
      await this.dynamoClient.put({
        TableName: process.env.BOUNDARIES_TABLE_NAME!,
        Item: {
          ...boundary,
          pk: `BOUNDARY#${boundary.sourceEnvironment}`,
          sk: `TARGET#${boundary.targetEnvironment}`,
          gsi1pk: `BOUNDARY#${boundary.boundaryId}`,
          gsi1sk: 'METADATA'
        }
      });

      this.logger.info('Created environment boundary', {
        boundaryId: boundary.boundaryId,
        sourceEnvironment: boundary.sourceEnvironment,
        targetEnvironment: boundary.targetEnvironment,
        isolationLevel: boundary.isolationLevel
      });
    } catch (error) {
      this.logger.error('Failed to create environment boundary', {
        boundaryId: boundary.boundaryId,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Check if interaction between environments is allowed
   */
  async validateEnvironmentInteraction(
    sourceEnvironment: string,
    targetEnvironment: string,
    interactionType: string
  ): Promise<{ allowed: boolean; reason?: string }> {
    try {
      const response = await this.dynamoClient.get({
        TableName: process.env.BOUNDARIES_TABLE_NAME!,
        Key: {
          pk: `BOUNDARY#${sourceEnvironment}`,
          sk: `TARGET#${targetEnvironment}`
        }
      });

      if (!response.Item) {
        // No specific boundary rule, allow by default
        return { allowed: true };
      }

      const boundary = response.Item as EnvironmentBoundary;

      // Check if interaction is explicitly denied
      if (boundary.deniedInteractions.includes(interactionType) || 
          boundary.deniedInteractions.includes('*')) {
        return {
          allowed: false,
          reason: `Interaction '${interactionType}' is denied between ${sourceEnvironment} and ${targetEnvironment}`
        };
      }

      // Check if interaction is in allowed list (if not empty)
      if (boundary.allowedInteractions.length > 0 &&
          !boundary.allowedInteractions.includes(interactionType) &&
          !boundary.allowedInteractions.includes('*')) {
        return {
          allowed: false,
          reason: `Interaction '${interactionType}' is not allowed between ${sourceEnvironment} and ${targetEnvironment}`
        };
      }

      // Log the interaction if monitoring is enabled
      if (boundary.monitoringEnabled) {
        this.logger.info('Environment interaction detected', {
          sourceEnvironment,
          targetEnvironment,
          interactionType,
          boundaryId: boundary.boundaryId
        });
      }

      return { allowed: true };
    } catch (error) {
      this.logger.error('Failed to validate environment interaction', {
        sourceEnvironment,
        targetEnvironment,
        interactionType,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Get optimization strategies for environment
   */
  async getOptimizationStrategies(environment: string): Promise<Record<string, any>> {
    try {
      const policies = await this.getPoliciesForEnvironment(environment);
      const strategies: Record<string, any> = {
        costOptimization: {
          enabled: true,
          aggressiveness: 'moderate',
          maxCostImpact: 1000
        },
        performanceOptimization: {
          enabled: true,
          prioritizeAvailability: environment === 'production'
        },
        securityOptimization: {
          enabled: true,
          strictMode: environment === 'production'
        }
      };

      // Customize strategies based on policies
      for (const policy of policies) {
        for (const restriction of policy.restrictions) {
          if (restriction.type === 'COST_LIMIT') {
            strategies.costOptimization.maxCostImpact = Math.min(
              strategies.costOptimization.maxCostImpact,
              restriction.value
            );
          }
        }

        // Adjust aggressiveness based on environment
        if (environment === 'production') {
          strategies.costOptimization.aggressiveness = 'conservative';
        } else if (environment === 'development') {
          strategies.costOptimization.aggressiveness = 'aggressive';
        }
      }

      return strategies;
    } catch (error) {
      this.logger.error('Failed to get optimization strategies', {
        environment,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Check if resource matches filters
   */
  private matchesResourceFilters(
    filters: ResourceFilter[],
    resourceType: string,
    resourceTags: Record<string, string>
  ): boolean {
    if (filters.length === 0) return true;

    return filters.every(filter => {
      let fieldValue: string;

      if (filter.field === 'resourceType') {
        fieldValue = resourceType;
      } else if (filter.field.startsWith('tag:')) {
        const tagKey = filter.field.substring(4);
        fieldValue = resourceTags[tagKey] || '';
      } else {
        return true; // Unknown field, skip filter
      }

      const compareValue = filter.caseSensitive ? fieldValue : fieldValue.toLowerCase();
      const filterValue = filter.caseSensitive ? filter.value : filter.value.toLowerCase();

      switch (filter.operator) {
        case 'EQUALS':
          return compareValue === filterValue;
        case 'NOT_EQUALS':
          return compareValue !== filterValue;
        case 'CONTAINS':
          return compareValue.includes(filterValue);
        case 'NOT_CONTAINS':
          return !compareValue.includes(filterValue);
        case 'STARTS_WITH':
          return compareValue.startsWith(filterValue);
        default:
          return true;
      }
    });
  }

  /**
   * Check policy restrictions
   */
  private async checkRestrictions(
    restrictions: PolicyRestriction[],
    accountId: string,
    resourceType: string,
    resourceTags: Record<string, string>,
    estimatedCost?: number
  ): Promise<string[]> {
    const violations: string[] = [];

    for (const restriction of restrictions) {
      try {
        switch (restriction.type) {
          case 'COST_LIMIT':
            if (estimatedCost && estimatedCost > restriction.value) {
              violations.push(`Estimated cost ${estimatedCost} exceeds limit ${restriction.value}`);
            }
            break;

          case 'RESOURCE_COUNT':
            const count = await this.getResourceCount(accountId, resourceType, restriction.scope, restriction.scopeValue);
            if (count >= restriction.value) {
              violations.push(`Resource count ${count} exceeds limit ${restriction.value} for ${restriction.scope}`);
            }
            break;

          case 'ACTION_FREQUENCY':
            // This would require tracking action history - simplified for now
            break;

          case 'TIME_WINDOW':
            // This would require time-based restrictions - simplified for now
            break;
        }
      } catch (error) {
        this.logger.warn('Failed to check restriction', {
          restrictionType: restriction.type,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    return violations;
  }

  /**
   * Get resource count for restriction checking
   */
  private async getResourceCount(
    accountId: string,
    resourceType: string,
    scope: string,
    scopeValue?: string
  ): Promise<number> {
    // This is a simplified implementation
    // In a real system, this would query the resource inventory
    try {
      const params: any = {
        TableName: process.env.RESOURCES_TABLE_NAME!,
        FilterExpression: 'accountId = :accountId AND resourceType = :resourceType',
        ExpressionAttributeValues: {
          ':accountId': accountId,
          ':resourceType': resourceType
        },
        Select: 'COUNT'
      };

      if (scope === 'RESOURCE_TAG' && scopeValue) {
        params.FilterExpression += ' AND contains(tags, :tagKey)';
        params.ExpressionAttributeValues[':tagKey'] = scopeValue;
      }

      const response = await this.dynamoClient.scan(params);
      return response.Count || 0;
    } catch (error) {
      this.logger.warn('Failed to get resource count', {
        accountId,
        resourceType,
        scope,
        error: error instanceof Error ? error.message : String(error)
      });
      return 0;
    }
  }

  /**
   * Evaluate condition expression
   */
  private evaluateCondition(condition: string, context: Record<string, any>): boolean {
    try {
      // Simple condition evaluation - in production, use a proper expression evaluator
      // For now, support basic conditions like "estimatedCost > 100"
      const operators = ['>=', '<=', '>', '<', '==', '!='];
      
      for (const op of operators) {
        if (condition.includes(op)) {
          const [left, right] = condition.split(op).map(s => s.trim());
          const leftValue = context[left] || left;
          const rightValue = isNaN(Number(right)) ? right : Number(right);
          
          switch (op) {
            case '>':
              return Number(leftValue) > Number(rightValue);
            case '<':
              return Number(leftValue) < Number(rightValue);
            case '>=':
              return Number(leftValue) >= Number(rightValue);
            case '<=':
              return Number(leftValue) <= Number(rightValue);
            case '==':
              return leftValue == rightValue;
            case '!=':
              return leftValue != rightValue;
          }
        }
      }
      
      return false;
    } catch (error) {
      this.logger.warn('Failed to evaluate condition', {
        condition,
        error: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  /**
   * Clear policy cache
   */
  clearCache(): void {
    this.policyCache.clear();
    this.cacheTimestamp = new Date(0);
  }

  /**
   * List all policies
   */
  async listAllPolicies(): Promise<EnvironmentPolicy[]> {
    try {
      const response = await this.dynamoClient.scan({
        TableName: process.env.POLICIES_TABLE_NAME!,
        FilterExpression: 'begins_with(sk, :prefix)',
        ExpressionAttributeValues: {
          ':prefix': 'POLICY#'
        }
      });

      return (response.Items || []).map(item => {
        const { pk, sk, gsi1pk, gsi1sk, ...policy } = item;
        return policy as EnvironmentPolicy;
      });
    } catch (error) {
      this.logger.error('Failed to list all policies', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }
}