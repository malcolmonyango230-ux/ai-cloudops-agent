import { Decision, AgentConfiguration, ApprovalWorkflow, TriggerCondition, CloudOpsError } from '../../types';

export interface ApprovalWorkflowResult {
  requiresApproval: boolean;
  workflowId?: string;
  approvers: string[];
  timeoutMinutes: number;
  escalationPath: string[];
  riskAssessment: RiskAssessment;
  justification: string;
}

export interface RiskAssessment {
  overallRisk: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  riskFactors: RiskFactor[];
  impactScope: 'SINGLE_RESOURCE' | 'MULTIPLE_RESOURCES' | 'SERVICE_WIDE' | 'ACCOUNT_WIDE';
  reversibility: 'FULLY_REVERSIBLE' | 'PARTIALLY_REVERSIBLE' | 'IRREVERSIBLE';
  businessCriticality: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

export interface RiskFactor {
  category: 'FINANCIAL' | 'OPERATIONAL' | 'SECURITY' | 'COMPLIANCE' | 'PERFORMANCE';
  description: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  weight: number; // 0-1
}

export interface ResourceCriticalityInfo {
  resourceId: string;
  environment: string;
  businessFunction: string;
  dependencies: string[];
  slaRequirements: string[];
  criticalityScore: number; // 0-100
}

/**
 * Approval Workflow Determination Engine
 * Classifies actions as immediate, approval-required, or emergency
 * Implements risk assessment and role-based approval routing
 */
export class ApprovalWorkflowEngine {
  private readonly EMERGENCY_RISK_THRESHOLD = 95;
  private readonly HIGH_RISK_THRESHOLD = 75;
  private readonly MEDIUM_RISK_THRESHOLD = 50;
  private readonly IMMEDIATE_ACTION_CONFIDENCE_THRESHOLD = 0.85;

  /**
   * Determine approval workflow for a decision
   */
  async determineApprovalWorkflow(
    decision: Decision,
    configuration: AgentConfiguration,
    resourceCriticality?: ResourceCriticalityInfo
  ): Promise<ApprovalWorkflowResult> {
    console.log(`Determining approval workflow for decision ${decision.decisionId}`);

    try {
      // Step 1: Assess risk comprehensively
      const riskAssessment = await this.assessRisk(decision, resourceCriticality);

      // Step 2: Check for emergency scenarios
      if (this.isEmergencyScenario(decision, riskAssessment)) {
        return this.createEmergencyWorkflowResult(decision, riskAssessment, configuration);
      }

      // Step 3: Evaluate approval requirements based on multiple factors
      const requiresApproval = this.evaluateApprovalRequirement(
        decision,
        riskAssessment,
        configuration
      );

      if (!requiresApproval) {
        return this.createImmediateActionResult(decision, riskAssessment);
      }

      // Step 4: Find matching approval workflow
      const matchingWorkflow = this.findMatchingWorkflow(decision, configuration.approvalWorkflows);

      // Step 5: Apply role-based approval routing
      const approvalRouting = this.determineApprovalRouting(
        decision,
        riskAssessment,
        matchingWorkflow,
        configuration
      );

      return {
        requiresApproval: true,
        workflowId: matchingWorkflow?.workflowId,
        approvers: approvalRouting.approvers,
        timeoutMinutes: approvalRouting.timeoutMinutes,
        escalationPath: approvalRouting.escalationPath,
        riskAssessment,
        justification: this.generateApprovalJustification(decision, riskAssessment)
      };

    } catch (error) {
      console.error('Error determining approval workflow:', error);
      throw new CloudOpsError(
        'Failed to determine approval workflow',
        'APPROVAL_WORKFLOW_ERROR',
        decision.resourceId,
        { decisionId: decision.decisionId }
      );
    }
  }

  /**
   * Comprehensive risk assessment for a decision
   */
  private async assessRisk(
    decision: Decision,
    resourceCriticality?: ResourceCriticalityInfo
  ): Promise<RiskAssessment> {
    const riskFactors: RiskFactor[] = [];

    // Financial risk assessment
    if (decision.estimatedSavings) {
      const financialRisk = this.assessFinancialRisk(decision.estimatedSavings);
      riskFactors.push(financialRisk);
    }

    // Operational risk assessment
    const operationalRisk = this.assessOperationalRisk(decision, resourceCriticality);
    riskFactors.push(operationalRisk);

    // Security risk assessment
    const securityRisk = this.assessSecurityRisk(decision);
    riskFactors.push(securityRisk);

    // Compliance risk assessment
    const complianceRisk = this.assessComplianceRisk(decision);
    riskFactors.push(complianceRisk);

    // Performance risk assessment
    const performanceRisk = this.assessPerformanceRisk(decision);
    riskFactors.push(performanceRisk);

    // Calculate overall risk
    const overallRisk = this.calculateOverallRisk(riskFactors);

    // Determine impact scope
    const impactScope = this.determineImpactScope(decision, resourceCriticality);

    // Assess reversibility
    const reversibility = this.assessReversibility(decision);

    // Determine business criticality
    const businessCriticality = this.determineBusinessCriticality(decision, resourceCriticality);

    return {
      overallRisk,
      riskFactors,
      impactScope,
      reversibility,
      businessCriticality
    };
  }

  /**
   * Assess financial risk based on cost impact
   */
  private assessFinancialRisk(estimatedSavings: number): RiskFactor {
    let severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    let weight: number;

    if (estimatedSavings > 10000) {
      severity = 'CRITICAL';
      weight = 0.9;
    } else if (estimatedSavings > 1000) {
      severity = 'HIGH';
      weight = 0.7;
    } else if (estimatedSavings > 100) {
      severity = 'MEDIUM';
      weight = 0.5;
    } else {
      severity = 'LOW';
      weight = 0.3;
    }

    return {
      category: 'FINANCIAL',
      description: `Potential cost impact of $${estimatedSavings.toFixed(2)}`,
      severity,
      weight
    };
  }

  /**
   * Assess operational risk based on resource type and action
   */
  private assessOperationalRisk(
    decision: Decision,
    resourceCriticality?: ResourceCriticalityInfo
  ): RiskFactor {
    let severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'LOW';
    let weight = 0.6;

    // High-risk operations
    const highRiskOperations = ['TERMINATE', 'SCALE_DOWN', 'SECURITY_GROUP_FIX'];
    if (highRiskOperations.includes(decision.recommendationType)) {
      severity = 'HIGH';
      weight = 0.8;
    }

    // Critical operations
    const criticalOperations = ['TERMINATE'];
    if (criticalOperations.includes(decision.recommendationType)) {
      severity = 'CRITICAL';
      weight = 0.9;
    }

    // Adjust based on resource criticality
    if (resourceCriticality && resourceCriticality.criticalityScore > 80) {
      severity = this.escalateSeverity(severity);
      weight = Math.min(1.0, weight + 0.2);
    }

    return {
      category: 'OPERATIONAL',
      description: `${decision.recommendationType} operation on ${decision.resourceId}`,
      severity,
      weight
    };
  }

  /**
   * Assess security risk based on recommendation type
   */
  private assessSecurityRisk(decision: Decision): RiskFactor {
    let severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'LOW';
    let weight = 0.4;

    const securityOperations = ['SECURITY_GROUP_FIX', 'ENCRYPTION_ENABLE', 'IAM_POLICY_UPDATE'];
    if (securityOperations.includes(decision.recommendationType)) {
      severity = 'MEDIUM';
      weight = 0.7;
    }

    // Critical security operations
    if (decision.recommendationType === 'SECURITY_GROUP_FIX' && decision.riskLevel === 'CRITICAL') {
      severity = 'CRITICAL';
      weight = 0.9;
    }

    return {
      category: 'SECURITY',
      description: `Security implications of ${decision.recommendationType}`,
      severity,
      weight
    };
  }

  /**
   * Assess compliance risk
   */
  private assessComplianceRisk(decision: Decision): RiskFactor {
    let severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'LOW';
    let weight = 0.5;

    if (decision.recommendationType === 'COMPLIANCE_FIX') {
      severity = 'MEDIUM';
      weight = 0.6;
    }

    // High compliance risk for certain operations
    const complianceRiskyOperations = ['ENCRYPTION_ENABLE', 'IAM_POLICY_UPDATE'];
    if (complianceRiskyOperations.includes(decision.recommendationType)) {
      severity = 'MEDIUM';
      weight = 0.7;
    }

    return {
      category: 'COMPLIANCE',
      description: `Compliance implications of ${decision.recommendationType}`,
      severity,
      weight
    };
  }

  /**
   * Assess performance risk
   */
  private assessPerformanceRisk(decision: Decision): RiskFactor {
    let severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'LOW';
    let weight = 0.5;

    const performanceOperations = ['SCALE_DOWN', 'DOWNSIZE', 'TERMINATE'];
    if (performanceOperations.includes(decision.recommendationType)) {
      severity = 'MEDIUM';
      weight = 0.6;
    }

    // High performance risk for downsizing operations
    if (decision.recommendationType === 'DOWNSIZE' && decision.confidenceScore < 0.8) {
      severity = 'HIGH';
      weight = 0.8;
    }

    return {
      category: 'PERFORMANCE',
      description: `Performance implications of ${decision.recommendationType}`,
      severity,
      weight
    };
  }

  /**
   * Calculate overall risk from individual risk factors
   */
  private calculateOverallRisk(riskFactors: RiskFactor[]): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    const severityScores = { 'LOW': 1, 'MEDIUM': 2, 'HIGH': 3, 'CRITICAL': 4 };
    
    // Calculate weighted average risk score
    let totalWeightedScore = 0;
    let totalWeight = 0;

    for (const factor of riskFactors) {
      const score = severityScores[factor.severity];
      totalWeightedScore += score * factor.weight;
      totalWeight += factor.weight;
    }

    const averageScore = totalWeight > 0 ? totalWeightedScore / totalWeight : 1;

    if (averageScore >= 3.5) return 'CRITICAL';
    if (averageScore >= 2.5) return 'HIGH';
    if (averageScore >= 1.5) return 'MEDIUM';
    return 'LOW';
  }

  /**
   * Determine impact scope of the decision
   */
  private determineImpactScope(
    decision: Decision,
    resourceCriticality?: ResourceCriticalityInfo
  ): 'SINGLE_RESOURCE' | 'MULTIPLE_RESOURCES' | 'SERVICE_WIDE' | 'ACCOUNT_WIDE' {
    // Check for operations that affect multiple resources
    const multiResourceOperations = ['AUTO_SCALING', 'SECURITY_GROUP_FIX'];
    if (multiResourceOperations.includes(decision.recommendationType)) {
      return 'MULTIPLE_RESOURCES';
    }

    // Check for service-wide impact based on resource criticality
    if (resourceCriticality && resourceCriticality.dependencies.length > 5) {
      return 'SERVICE_WIDE';
    }

    // Account-wide operations
    const accountWideOperations = ['IAM_POLICY_UPDATE'];
    if (accountWideOperations.includes(decision.recommendationType)) {
      return 'ACCOUNT_WIDE';
    }

    return 'SINGLE_RESOURCE';
  }

  /**
   * Assess reversibility of the decision
   */
  private assessReversibility(decision: Decision): 'FULLY_REVERSIBLE' | 'PARTIALLY_REVERSIBLE' | 'IRREVERSIBLE' {
    const fullyReversible = ['SCALE_UP', 'SCALE_DOWN', 'PROVISION_CONCURRENCY'];
    const partiallyReversible = ['DOWNSIZE', 'SECURITY_GROUP_FIX', 'ENCRYPTION_ENABLE'];
    const irreversible = ['TERMINATE'];

    if (fullyReversible.includes(decision.recommendationType)) {
      return 'FULLY_REVERSIBLE';
    }
    if (partiallyReversible.includes(decision.recommendationType)) {
      return 'PARTIALLY_REVERSIBLE';
    }
    if (irreversible.includes(decision.recommendationType)) {
      return 'IRREVERSIBLE';
    }

    return 'PARTIALLY_REVERSIBLE'; // Default
  }

  /**
   * Determine business criticality
   */
  private determineBusinessCriticality(
    decision: Decision,
    resourceCriticality?: ResourceCriticalityInfo
  ): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    if (!resourceCriticality) return 'MEDIUM';

    if (resourceCriticality.criticalityScore >= 90) return 'CRITICAL';
    if (resourceCriticality.criticalityScore >= 70) return 'HIGH';
    if (resourceCriticality.criticalityScore >= 40) return 'MEDIUM';
    return 'LOW';
  }

  /**
   * Check if this is an emergency scenario
   */
  private isEmergencyScenario(decision: Decision, riskAssessment: RiskAssessment): boolean {
    // Emergency criteria:
    // 1. Critical security issues
    // 2. Imminent system failures
    // 3. Compliance violations with immediate impact

    const emergencyTypes = ['SECURITY_GROUP_FIX', 'COMPLIANCE_FIX'];
    const isCriticalSecurity = emergencyTypes.includes(decision.recommendationType) && 
                              decision.riskLevel === 'CRITICAL';

    const hasHighRiskFactors = riskAssessment.riskFactors.some(
      factor => factor.severity === 'CRITICAL' && factor.weight > 0.8
    );

    return isCriticalSecurity || hasHighRiskFactors;
  }

  /**
   * Evaluate if approval is required
   */
  private evaluateApprovalRequirement(
    decision: Decision,
    riskAssessment: RiskAssessment,
    configuration: AgentConfiguration
  ): boolean {
    // Always require approval for critical risk
    if (riskAssessment.overallRisk === 'CRITICAL') {
      return true;
    }

    // Require approval for irreversible actions
    if (riskAssessment.reversibility === 'IRREVERSIBLE') {
      return true;
    }

    // Require approval for high business criticality
    if (riskAssessment.businessCriticality === 'CRITICAL') {
      return true;
    }

    // Check automation level configuration
    if (configuration.automationLevel === 'APPROVAL_REQUIRED') {
      return true;
    }

    if (configuration.automationLevel === 'MONITORING_ONLY') {
      return true; // All actions require approval in monitoring mode
    }

    // Check cost threshold
    if (decision.estimatedSavings && decision.estimatedSavings > configuration.costThreshold) {
      return true;
    }

    // Check confidence threshold
    if (decision.confidenceScore < this.IMMEDIATE_ACTION_CONFIDENCE_THRESHOLD) {
      return true;
    }

    // Default to no approval for low-risk, high-confidence decisions
    return false;
  }

  /**
   * Find matching approval workflow
   */
  private findMatchingWorkflow(
    decision: Decision,
    workflows: ApprovalWorkflow[]
  ): ApprovalWorkflow | undefined {
    for (const workflow of workflows) {
      if (this.matchesTriggerConditions(decision, workflow.triggerConditions)) {
        return workflow;
      }
    }
    return undefined;
  }

  /**
   * Check if decision matches trigger conditions
   */
  private matchesTriggerConditions(
    decision: Decision,
    conditions: TriggerCondition[]
  ): boolean {
    return conditions.every(condition => {
      const fieldValue = this.getFieldValue(decision, condition.field);
      return this.evaluateCondition(fieldValue, condition.operator, condition.value);
    });
  }

  /**
   * Get field value from decision object
   */
  private getFieldValue(decision: Decision, field: string): any {
    switch (field) {
      case 'estimatedSavings':
        return decision.estimatedSavings || 0;
      case 'riskLevel':
        return decision.riskLevel;
      case 'recommendationType':
        return decision.recommendationType;
      case 'confidenceScore':
        return decision.confidenceScore;
      default:
        return undefined;
    }
  }

  /**
   * Evaluate trigger condition
   */
  private evaluateCondition(
    fieldValue: any,
    operator: 'EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'CONTAINS',
    conditionValue: string | number
  ): boolean {
    switch (operator) {
      case 'EQUALS':
        return fieldValue === conditionValue;
      case 'GREATER_THAN':
        return typeof fieldValue === 'number' && fieldValue > conditionValue;
      case 'LESS_THAN':
        return typeof fieldValue === 'number' && fieldValue < conditionValue;
      case 'CONTAINS':
        return typeof fieldValue === 'string' && fieldValue.includes(String(conditionValue));
      default:
        return false;
    }
  }

  /**
   * Determine approval routing based on risk and configuration
   */
  private determineApprovalRouting(
    decision: Decision,
    riskAssessment: RiskAssessment,
    workflow: ApprovalWorkflow | undefined,
    configuration: AgentConfiguration
  ): { approvers: string[]; timeoutMinutes: number; escalationPath: string[] } {
    if (workflow) {
      return {
        approvers: workflow.approvers,
        timeoutMinutes: workflow.timeoutMinutes,
        escalationPath: workflow.escalationPath
      };
    }

    // Default routing based on risk level
    const defaultApprovers = this.getDefaultApprovers(riskAssessment.overallRisk, configuration);
    const defaultTimeout = this.getDefaultTimeout(riskAssessment.overallRisk);
    const defaultEscalation = this.getDefaultEscalation(riskAssessment.overallRisk, configuration);

    return {
      approvers: defaultApprovers,
      timeoutMinutes: defaultTimeout,
      escalationPath: defaultEscalation
    };
  }

  /**
   * Get default approvers based on risk level
   */
  private getDefaultApprovers(
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    configuration: AgentConfiguration
  ): string[] {
    // In a real implementation, this would be configurable
    // For now, return default approvers based on risk level
    switch (riskLevel) {
      case 'CRITICAL':
        return ['senior-engineer@company.com', 'manager@company.com'];
      case 'HIGH':
        return ['senior-engineer@company.com'];
      case 'MEDIUM':
        return ['engineer@company.com'];
      case 'LOW':
        return ['engineer@company.com'];
      default:
        return ['engineer@company.com'];
    }
  }

  /**
   * Get default timeout based on risk level
   */
  private getDefaultTimeout(riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'): number {
    switch (riskLevel) {
      case 'CRITICAL':
        return 30; // 30 minutes for critical
      case 'HIGH':
        return 60; // 1 hour for high
      case 'MEDIUM':
        return 240; // 4 hours for medium
      case 'LOW':
        return 480; // 8 hours for low
      default:
        return 240;
    }
  }

  /**
   * Get default escalation path
   */
  private getDefaultEscalation(
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    configuration: AgentConfiguration
  ): string[] {
    switch (riskLevel) {
      case 'CRITICAL':
        return ['director@company.com', 'vp@company.com'];
      case 'HIGH':
        return ['manager@company.com', 'director@company.com'];
      case 'MEDIUM':
        return ['senior-engineer@company.com', 'manager@company.com'];
      case 'LOW':
        return ['senior-engineer@company.com'];
      default:
        return ['senior-engineer@company.com'];
    }
  }

  /**
   * Create emergency workflow result
   */
  private createEmergencyWorkflowResult(
    decision: Decision,
    riskAssessment: RiskAssessment,
    configuration: AgentConfiguration
  ): ApprovalWorkflowResult {
    return {
      requiresApproval: false, // Emergency actions bypass approval
      approvers: [],
      timeoutMinutes: 0,
      escalationPath: this.getDefaultEscalation(riskAssessment.overallRisk, configuration),
      riskAssessment,
      justification: `Emergency action required: ${riskAssessment.overallRisk} risk level with immediate impact`
    };
  }

  /**
   * Create immediate action result
   */
  private createImmediateActionResult(
    decision: Decision,
    riskAssessment: RiskAssessment
  ): ApprovalWorkflowResult {
    return {
      requiresApproval: false,
      approvers: [],
      timeoutMinutes: 0,
      escalationPath: [],
      riskAssessment,
      justification: `Low risk action with high confidence (${(decision.confidenceScore * 100).toFixed(1)}%)`
    };
  }

  /**
   * Generate approval justification
   */
  private generateApprovalJustification(
    decision: Decision,
    riskAssessment: RiskAssessment
  ): string {
    const riskFactorDescriptions = riskAssessment.riskFactors
      .filter(factor => factor.severity !== 'LOW')
      .map(factor => `${factor.category}: ${factor.description}`)
      .join('; ');

    return `Approval required due to ${riskAssessment.overallRisk} risk level. ` +
           `Risk factors: ${riskFactorDescriptions}. ` +
           `Impact scope: ${riskAssessment.impactScope}. ` +
           `Reversibility: ${riskAssessment.reversibility}.`;
  }

  /**
   * Escalate severity level
   */
  private escalateSeverity(
    currentSeverity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  ): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    switch (currentSeverity) {
      case 'LOW':
        return 'MEDIUM';
      case 'MEDIUM':
        return 'HIGH';
      case 'HIGH':
        return 'CRITICAL';
      case 'CRITICAL':
        return 'CRITICAL';
      default:
        return currentSeverity;
    }
  }
}