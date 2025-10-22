import { ResourceMetrics, ConfigurationItem, AgentConfiguration, Decision } from '../../types';
import { DecisionEngine, CoordinatedDecisionResult, DecisionCoordinationOptions } from './decision-engine';
import { ApprovalWorkflowEngine, ApprovalWorkflowResult } from './approval-workflow';
import { RecommendationStorageService } from './recommendation-storage';

/**
 * Main Decision Coordinator
 * Orchestrates the complete decision-making workflow:
 * 1. Analyzes resources and generates recommendations
 * 2. Applies confidence scoring and risk assessment
 * 3. Determines approval workflows
 * 4. Stores decisions and tracks status
 */
export class DecisionCoordinator {
  private decisionEngine: DecisionEngine;
  private approvalEngine: ApprovalWorkflowEngine;
  private storageService: RecommendationStorageService;

  constructor() {
    this.decisionEngine = new DecisionEngine();
    this.approvalEngine = new ApprovalWorkflowEngine();
    this.storageService = new RecommendationStorageService();
  }

  /**
   * Complete decision coordination workflow
   */
  async coordinateDecisions(
    resources: ResourceMetrics[],
    configItems: ConfigurationItem[],
    configuration: AgentConfiguration,
    options: DecisionCoordinationOptions = {}
  ): Promise<{
    coordinatedResult: CoordinatedDecisionResult;
    approvalWorkflows: Map<string, ApprovalWorkflowResult>;
    storedDecisions: string[];
  }> {
    console.log(`Starting complete decision coordination for ${resources.length} resources`);

    try {
      // Step 1: Coordinate decisions using the decision engine
      const coordinatedResult = await this.decisionEngine.coordinateDecisions(
        resources,
        configItems,
        options
      );

      console.log(`Generated ${coordinatedResult.decisions.length} coordinated decisions`);

      // Step 2: Determine approval workflows for each decision
      const approvalWorkflows = new Map<string, ApprovalWorkflowResult>();
      
      for (const decision of coordinatedResult.decisions) {
        const approvalResult = await this.approvalEngine.determineApprovalWorkflow(
          decision,
          configuration
        );
        
        approvalWorkflows.set(decision.decisionId, approvalResult);
        
        // Update decision with approval requirements
        decision.requiresApproval = approvalResult.requiresApproval;
      }

      console.log(`Determined approval workflows for ${approvalWorkflows.size} decisions`);

      // Step 3: Store all decisions
      const batchResult = await this.storageService.storeDecisionsBatch(coordinatedResult.decisions);
      
      const storedDecisions = coordinatedResult.decisions
        .slice(0, batchResult.processedCount)
        .map(d => d.decisionId);

      console.log(`Stored ${batchResult.processedCount} decisions successfully`);

      return {
        coordinatedResult,
        approvalWorkflows,
        storedDecisions
      };

    } catch (error) {
      console.error('Error in decision coordination workflow:', error);
      throw error;
    }
  }

  /**
   * Get decisions ready for immediate execution
   */
  async getImmediateActions(): Promise<Decision[]> {
    const result = await this.storageService.getDecisionsByStatus('PENDING');
    return result.decisions.filter(decision => 
      !decision.requiresApproval && 
      decision.confidenceScore >= 0.8
    );
  }

  /**
   * Get decisions requiring approval
   */
  async getPendingApprovals(): Promise<Decision[]> {
    const result = await this.storageService.getDecisionsRequiringApproval();
    return result.decisions;
  }

  /**
   * Approve a decision
   */
  async approveDecision(decisionId: string, approvedBy: string): Promise<void> {
    await this.storageService.updateDecisionStatus(decisionId, 'APPROVED', approvedBy);
  }

  /**
   * Reject a decision
   */
  async rejectDecision(decisionId: string, rejectedBy: string, reason?: string): Promise<void> {
    await this.storageService.updateDecisionStatus(
      decisionId, 
      'REJECTED', 
      rejectedBy,
      { rejectionReason: reason }
    );
  }

  /**
   * Mark decision as executed
   */
  async markDecisionExecuted(
    decisionId: string, 
    executedBy: string, 
    outcome?: any
  ): Promise<void> {
    await this.storageService.updateDecisionStatus(
      decisionId, 
      'EXECUTED', 
      executedBy,
      { outcome }
    );
  }

  /**
   * Get decision metrics and analytics
   */
  async getDecisionAnalytics(timeRange?: { start: Date; end: Date }) {
    return await this.storageService.getDecisionMetrics(undefined, timeRange);
  }
}

/**
 * Lambda handler for decision coordination
 */
export const handler = async (event: any) => {
  console.log('Decision coordination event:', JSON.stringify(event, null, 2));

  const coordinator = new DecisionCoordinator();

  try {
    const { resources, configItems, configuration, options } = event;

    if (!resources || !Array.isArray(resources)) {
      throw new Error('Resources array is required');
    }

    if (!configuration) {
      throw new Error('Agent configuration is required');
    }

    const result = await coordinator.coordinateDecisions(
      resources,
      configItems || [],
      configuration,
      options || {}
    );

    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        totalDecisions: result.coordinatedResult.decisions.length,
        immediateActions: result.coordinatedResult.categorizedDecisions.immediate.length,
        approvalRequired: result.coordinatedResult.categorizedDecisions.approvalRequired.length,
        emergencyActions: result.coordinatedResult.categorizedDecisions.emergency.length,
        storedDecisions: result.storedDecisions.length,
        processingTime: result.coordinatedResult.processingTime,
        summary: result.coordinatedResult.coordinationSummary
      })
    };

  } catch (error) {
    console.error('Decision coordination failed:', error);
    
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
    };
  }
};