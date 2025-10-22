import { ResourceMetrics, ConfigurationItem, Decision, CloudOpsError } from '../../types';
import { 
  CostOptimizationAnalyzer, 
  CostOptimizationRecommendation,
  PerformanceAnalyzer,
  PerformanceRecommendation,
  SecurityComplianceAnalyzer,
  SecurityRecommendation
} from './analyzers';

export interface DecisionEngineResult {
  decisions: Decision[];
  summary: AnalysisSummary;
  recommendations: {
    cost: CostOptimizationRecommendation[];
    performance: PerformanceRecommendation[];
    security: SecurityRecommendation[];
  };
  metadata: {
    analysisTime: number;
    resourcesAnalyzed: number;
    configItemsAnalyzed: number;
    totalRecommendations: number;
  };
}

export interface CoordinatedDecisionResult extends DecisionEngineResult {
  coordinationSummary: CoordinationSummary;
  categorizedDecisions: CategorizedDecisions;
  processingTime: number;
}

export interface DecisionCoordinationOptions {
  minConfidenceThreshold?: number;
  maxRiskLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  maxCostImpact?: number;
  excludedResourceTypes?: string[];
  priorityWeights?: Record<string, number>;
  allowedTimeWindows?: TimeWindow[];
  emergencyOverride?: boolean;
}

export interface CategorizedDecisions {
  immediate: Decision[];
  approvalRequired: Decision[];
  emergency: Decision[];
  deferred: Decision[];
  all: Decision[];
}

export interface CoordinationSummary {
  totalDecisions: number;
  averageConfidenceScore: number;
  totalPotentialSavings: number;
  processingTimeMs: number;
  categoryCounts: {
    immediate: number;
    approvalRequired: number;
    emergency: number;
    deferred: number;
  };
  riskDistribution: Record<string, number>;
  recommendationTypeDistribution: Record<string, number>;
  criticalIssuesCount: number;
  complianceViolationsCount: number;
}

export interface TimeWindow {
  startHour: number;
  endHour: number;
  daysOfWeek: number[]; // 0-6, Sunday = 0
  timezone: string;
}

export interface AnalysisSummary {
  totalPotentialSavings: number;
  criticalIssues: number;
  highPriorityRecommendations: number;
  complianceViolations: number;
  performanceIssues: number;
  securityFindings: number;
}

/**
 * Main decision engine that orchestrates all analyzer modules
 */
export class DecisionEngine {
  private costAnalyzer: CostOptimizationAnalyzer;
  private performanceAnalyzer: PerformanceAnalyzer;
  private securityAnalyzer: SecurityComplianceAnalyzer;

  constructor() {
    this.costAnalyzer = new CostOptimizationAnalyzer();
    this.performanceAnalyzer = new PerformanceAnalyzer();
    this.securityAnalyzer = new SecurityComplianceAnalyzer();
  }

  /**
   * Main decision coordination loop that orchestrates all analyzer modules
   * Implements confidence scoring, risk assessment, and recommendation prioritization
   */
  async coordinateDecisions(
    resources: ResourceMetrics[],
    configItems: ConfigurationItem[] = [],
    options: DecisionCoordinationOptions = {}
  ): Promise<CoordinatedDecisionResult> {
    const startTime = Date.now();
    
    console.log(`Starting decision coordination for ${resources.length} resources and ${configItems.length} config items`);

    try {
      // Step 1: Run all analyzers in parallel
      const analysisResult = await this.analyzeResources(resources, configItems);

      // Step 2: Apply confidence scoring and risk assessment
      const scoredDecisions = this.applyConfidenceScoring(analysisResult.decisions, options);

      // Step 3: Prioritize and filter recommendations
      const prioritizedDecisions = this.prioritizeRecommendations(scoredDecisions, options);

      // Step 4: Apply business rules and constraints
      const filteredDecisions = this.applyBusinessRules(prioritizedDecisions, options);

      // Step 5: Categorize decisions by approval requirements
      const categorizedDecisions = this.categorizeDecisions(filteredDecisions);

      // Step 6: Generate coordination summary
      const coordinationSummary = this.generateCoordinationSummary(
        categorizedDecisions,
        analysisResult.summary,
        Date.now() - startTime
      );

      const result: CoordinatedDecisionResult = {
        ...analysisResult,
        decisions: categorizedDecisions.all,
        coordinationSummary,
        categorizedDecisions,
        processingTime: Date.now() - startTime
      };

      console.log(`Decision coordination completed in ${result.processingTime}ms. Generated ${result.decisions.length} coordinated decisions`);
      return result;

    } catch (error) {
      console.error('Decision coordination failed:', error);
      throw new CloudOpsError(
        'Failed to coordinate decisions',
        'DECISION_COORDINATION_ERROR',
        undefined,
        { 
          resourceCount: resources.length,
          configItemCount: configItems.length,
          processingTime: Date.now() - startTime
        }
      );
    }
  }

  /**
   * Apply advanced confidence scoring based on multiple factors
   */
  private applyConfidenceScoring(
    decisions: Decision[],
    options: DecisionCoordinationOptions
  ): Decision[] {
    return decisions.map(decision => {
      let adjustedConfidence = decision.confidenceScore;

      // Factor 1: Historical success rate for similar decisions
      const historicalFactor = this.getHistoricalSuccessFactor(decision.recommendationType);
      adjustedConfidence *= historicalFactor;

      // Factor 2: Resource criticality assessment
      const criticalityFactor = this.assessResourceCriticality(decision.resourceId);
      adjustedConfidence *= criticalityFactor;

      // Factor 3: Environmental stability factor
      const environmentFactor = this.getEnvironmentStabilityFactor(decision.resourceId);
      adjustedConfidence *= environmentFactor;

      // Factor 4: Time-based confidence decay
      const timeFactor = this.getTimeBasedConfidenceFactor(decision.createdAt);
      adjustedConfidence *= timeFactor;

      // Factor 5: Cross-analyzer consensus
      const consensusFactor = this.calculateCrossAnalyzerConsensus(decision, decisions);
      adjustedConfidence *= consensusFactor;

      // Ensure confidence stays within bounds
      adjustedConfidence = Math.max(0.1, Math.min(1.0, adjustedConfidence));

      return {
        ...decision,
        confidenceScore: adjustedConfidence,
        originalConfidence: decision.confidenceScore
      };
    });
  }

  /**
   * Prioritize recommendations based on multiple criteria
   */
  private prioritizeRecommendations(
    decisions: Decision[],
    options: DecisionCoordinationOptions
  ): Decision[] {
    return decisions
      .map(decision => ({
        ...decision,
        priorityScore: this.calculatePriorityScore(decision, options)
      }))
      .sort((a, b) => b.priorityScore - a.priorityScore);
  }

  /**
   * Calculate comprehensive priority score for a decision
   */
  private calculatePriorityScore(
    decision: Decision,
    options: DecisionCoordinationOptions
  ): number {
    let score = 0;

    // Risk level weight (higher risk = higher priority)
    const riskWeights = { 'CRITICAL': 40, 'HIGH': 30, 'MEDIUM': 20, 'LOW': 10 };
    score += riskWeights[decision.riskLevel] || 0;

    // Confidence score weight
    score += decision.confidenceScore * 25;

    // Financial impact weight
    if (decision.estimatedSavings) {
      const savingsWeight = Math.min(decision.estimatedSavings / 100, 20); // Cap at 20 points
      score += savingsWeight;
    }

    // Urgency factor based on resource health
    const urgencyFactor = this.calculateUrgencyFactor(decision);
    score += urgencyFactor * 15;

    // Business impact factor
    const businessImpactFactor = this.calculateBusinessImpactFactor(decision);
    score += businessImpactFactor * 10;

    // Apply user-defined priority weights
    if (options.priorityWeights) {
      score *= options.priorityWeights[decision.recommendationType] || 1.0;
    }

    return Math.round(score * 100) / 100; // Round to 2 decimal places
  }

  /**
   * Apply business rules and constraints to filter decisions
   */
  private applyBusinessRules(
    decisions: Decision[],
    options: DecisionCoordinationOptions
  ): Decision[] {
    return decisions.filter(decision => {
      // Rule 1: Minimum confidence threshold
      const minConfidence = options.minConfidenceThreshold || 0.6;
      if (decision.confidenceScore < minConfidence) {
        console.log(`Filtering decision ${decision.decisionId}: confidence ${decision.confidenceScore} below threshold ${minConfidence}`);
        return false;
      }

      // Rule 2: Maximum risk level constraint
      const maxRiskLevel = options.maxRiskLevel || 'CRITICAL';
      const riskOrder = { 'LOW': 1, 'MEDIUM': 2, 'HIGH': 3, 'CRITICAL': 4 };
      if (riskOrder[decision.riskLevel] > riskOrder[maxRiskLevel]) {
        console.log(`Filtering decision ${decision.decisionId}: risk level ${decision.riskLevel} exceeds maximum ${maxRiskLevel}`);
        return false;
      }

      // Rule 3: Cost impact threshold
      if (options.maxCostImpact && decision.estimatedSavings && decision.estimatedSavings > options.maxCostImpact) {
        console.log(`Filtering decision ${decision.decisionId}: cost impact ${decision.estimatedSavings} exceeds threshold ${options.maxCostImpact}`);
        return false;
      }

      // Rule 4: Resource type exclusions
      if (options.excludedResourceTypes && options.excludedResourceTypes.includes(decision.recommendationType)) {
        console.log(`Filtering decision ${decision.decisionId}: recommendation type ${decision.recommendationType} is excluded`);
        return false;
      }

      // Rule 5: Time-based constraints (e.g., maintenance windows)
      if (!this.isWithinAllowedTimeWindow(decision, options)) {
        console.log(`Filtering decision ${decision.decisionId}: outside allowed time window`);
        return false;
      }

      return true;
    });
  }

  /**
   * Categorize decisions by approval requirements and execution readiness
   */
  private categorizeDecisions(decisions: Decision[]): CategorizedDecisions {
    const immediate: Decision[] = [];
    const approvalRequired: Decision[] = [];
    const emergency: Decision[] = [];
    const deferred: Decision[] = [];

    for (const decision of decisions) {
      if (decision.riskLevel === 'CRITICAL' && this.isEmergencyScenario(decision)) {
        emergency.push(decision);
      } else if (decision.requiresApproval) {
        approvalRequired.push(decision);
      } else if (this.canExecuteImmediately(decision)) {
        immediate.push(decision);
      } else {
        deferred.push(decision);
      }
    }

    return {
      immediate,
      approvalRequired,
      emergency,
      deferred,
      all: decisions
    };
  }

  /**
   * Generate comprehensive coordination summary
   */
  private generateCoordinationSummary(
    categorizedDecisions: CategorizedDecisions,
    analysisSummary: AnalysisSummary,
    processingTime: number
  ): CoordinationSummary {
    const totalDecisions = categorizedDecisions.all.length;
    const avgConfidence = totalDecisions > 0 
      ? categorizedDecisions.all.reduce((sum, d) => sum + d.confidenceScore, 0) / totalDecisions 
      : 0;

    const totalPotentialSavings = categorizedDecisions.all
      .filter(d => d.estimatedSavings)
      .reduce((sum, d) => sum + (d.estimatedSavings || 0), 0);

    const riskDistribution = this.calculateRiskDistribution(categorizedDecisions.all);
    const recommendationTypeDistribution = this.calculateRecommendationTypeDistribution(categorizedDecisions.all);

    return {
      totalDecisions,
      averageConfidenceScore: Math.round(avgConfidence * 100) / 100,
      totalPotentialSavings,
      processingTimeMs: processingTime,
      categoryCounts: {
        immediate: categorizedDecisions.immediate.length,
        approvalRequired: categorizedDecisions.approvalRequired.length,
        emergency: categorizedDecisions.emergency.length,
        deferred: categorizedDecisions.deferred.length
      },
      riskDistribution,
      recommendationTypeDistribution,
      criticalIssuesCount: analysisSummary.criticalIssues,
      complianceViolationsCount: analysisSummary.complianceViolations
    };
  }

  /**
   * Main analysis method that coordinates all analyzers
   */
  async analyzeResources(
    resources: ResourceMetrics[],
    configItems: ConfigurationItem[] = []
  ): Promise<DecisionEngineResult> {
    const startTime = Date.now();
    
    console.log(`Starting comprehensive analysis of ${resources.length} resources and ${configItems.length} config items`);

    try {
      // Run all analyzers in parallel for better performance
      const [costRecommendations, performanceRecommendations, securityRecommendations] = await Promise.all([
        this.costAnalyzer.analyzeResourcesForCostOptimization(resources),
        this.performanceAnalyzer.analyzeResourcesForPerformance(resources),
        this.securityAnalyzer.analyzeSecurityCompliance(resources, configItems)
      ]);

      // Convert recommendations to decisions
      const decisions = this.convertRecommendationsToDecisions(
        costRecommendations,
        performanceRecommendations,
        securityRecommendations
      );

      // Generate analysis summary
      const summary = this.generateAnalysisSummary(
        costRecommendations,
        performanceRecommendations,
        securityRecommendations
      );

      const analysisTime = Date.now() - startTime;

      const result: DecisionEngineResult = {
        decisions,
        summary,
        recommendations: {
          cost: costRecommendations,
          performance: performanceRecommendations,
          security: securityRecommendations
        },
        metadata: {
          analysisTime,
          resourcesAnalyzed: resources.length,
          configItemsAnalyzed: configItems.length,
          totalRecommendations: costRecommendations.length + performanceRecommendations.length + securityRecommendations.length
        }
      };

      console.log(`Analysis completed in ${analysisTime}ms. Generated ${result.metadata.totalRecommendations} recommendations`);
      return result;

    } catch (error) {
      console.error('Decision engine analysis failed:', error);
      throw new CloudOpsError(
        'Failed to analyze resources with decision engine',
        'DECISION_ENGINE_ERROR',
        undefined,
        { 
          resourceCount: resources.length,
          configItemCount: configItems.length,
          analysisTime: Date.now() - startTime
        }
      );
    }
  }

  /**
   * Convert analyzer recommendations to Decision objects
   */
  private convertRecommendationsToDecisions(
    costRecommendations: CostOptimizationRecommendation[],
    performanceRecommendations: PerformanceRecommendation[],
    securityRecommendations: SecurityRecommendation[]
  ): Decision[] {
    const decisions: Decision[] = [];

    // Convert cost recommendations
    for (const rec of costRecommendations) {
      decisions.push({
        decisionId: `cost-${rec.resourceId}-${Date.now()}`,
        resourceId: rec.resourceId,
        recommendationType: rec.type,
        confidenceScore: rec.confidenceScore,
        riskLevel: rec.riskLevel,
        estimatedSavings: rec.projectedSavings,
        estimatedImpact: `Cost savings: $${rec.projectedSavings.toFixed(2)}/month`,
        requiresApproval: rec.requiresApproval,
        createdAt: new Date(),
        status: 'PENDING'
      });
    }

    // Convert performance recommendations
    for (const rec of performanceRecommendations) {
      const riskLevel = this.mapUrgencyToRiskLevel(rec.urgency);
      decisions.push({
        decisionId: `perf-${rec.resourceId}-${Date.now()}`,
        resourceId: rec.resourceId,
        recommendationType: rec.type,
        confidenceScore: rec.confidenceScore,
        riskLevel,
        estimatedImpact: rec.estimatedImpact,
        requiresApproval: rec.requiresApproval,
        createdAt: new Date(),
        status: 'PENDING'
      });
    }

    // Convert security recommendations
    for (const rec of securityRecommendations) {
      decisions.push({
        decisionId: `sec-${rec.resourceId}-${Date.now()}`,
        resourceId: rec.resourceId,
        recommendationType: rec.type,
        confidenceScore: rec.finding.riskScore / 100,
        riskLevel: rec.severity,
        estimatedImpact: `Security improvement: ${rec.finding.title}`,
        requiresApproval: rec.requiresApproval,
        createdAt: new Date(),
        status: 'PENDING'
      });
    }

    // Sort decisions by priority (risk level and confidence)
    return decisions.sort((a, b) => {
      const riskOrder = { 'CRITICAL': 4, 'HIGH': 3, 'MEDIUM': 2, 'LOW': 1 };
      const riskDiff = riskOrder[b.riskLevel] - riskOrder[a.riskLevel];
      if (riskDiff !== 0) return riskDiff;
      return b.confidenceScore - a.confidenceScore;
    });
  }

  /**
   * Generate comprehensive analysis summary
   */
  private generateAnalysisSummary(
    costRecommendations: CostOptimizationRecommendation[],
    performanceRecommendations: PerformanceRecommendation[],
    securityRecommendations: SecurityRecommendation[]
  ): AnalysisSummary {
    // Calculate total potential savings
    const totalPotentialSavings = costRecommendations.reduce(
      (sum, rec) => sum + rec.projectedSavings, 
      0
    );

    // Count critical issues
    const criticalPerformance = performanceRecommendations.filter(r => r.urgency === 'CRITICAL').length;
    const criticalSecurity = securityRecommendations.filter(r => r.severity === 'CRITICAL').length;
    const criticalIssues = criticalPerformance + criticalSecurity;

    // Count high priority recommendations
    const highPriorityPerformance = performanceRecommendations.filter(r => r.urgency === 'HIGH').length;
    const highPrioritySecurity = securityRecommendations.filter(r => r.severity === 'HIGH').length;
    const highPriorityRecommendations = highPriorityPerformance + highPrioritySecurity;

    // Count compliance violations
    const complianceViolations = securityRecommendations.filter(r => r.type === 'COMPLIANCE_FIX').length;

    return {
      totalPotentialSavings,
      criticalIssues,
      highPriorityRecommendations,
      complianceViolations,
      performanceIssues: performanceRecommendations.length,
      securityFindings: securityRecommendations.length
    };
  }

  /**
   * Map performance urgency to risk level
   */
  private mapUrgencyToRiskLevel(urgency: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    return urgency; // Direct mapping in this case
  }

  /**
   * Filter decisions by criteria
   */
  filterDecisions(
    decisions: Decision[],
    criteria: {
      riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      requiresApproval?: boolean;
      minConfidenceScore?: number;
      recommendationType?: string;
    }
  ): Decision[] {
    return decisions.filter(decision => {
      if (criteria.riskLevel && decision.riskLevel !== criteria.riskLevel) {
        return false;
      }
      if (criteria.requiresApproval !== undefined && decision.requiresApproval !== criteria.requiresApproval) {
        return false;
      }
      if (criteria.minConfidenceScore && decision.confidenceScore < criteria.minConfidenceScore) {
        return false;
      }
      if (criteria.recommendationType && decision.recommendationType !== criteria.recommendationType) {
        return false;
      }
      return true;
    });
  }

  /**
   * Get decisions that can be executed immediately (no approval required)
   */
  getImmediateActions(decisions: Decision[]): Decision[] {
    return this.filterDecisions(decisions, { 
      requiresApproval: false,
      minConfidenceScore: 0.7 
    });
  }

  /**
   * Get decisions that require approval
   */
  getApprovalRequiredActions(decisions: Decision[]): Decision[] {
    return this.filterDecisions(decisions, { requiresApproval: true });
  }

  /**
   * Get critical decisions that need immediate attention
   */
  getCriticalActions(decisions: Decision[]): Decision[] {
    return this.filterDecisions(decisions, { riskLevel: 'CRITICAL' });
  }

  /**
   * Generate executive summary for reporting
   */
  generateExecutiveSummary(result: DecisionEngineResult): string {
    const { summary, metadata } = result;
    
    return `
CloudOps Analysis Summary
========================

Analysis completed in ${metadata.analysisTime}ms
Resources analyzed: ${metadata.resourcesAnalyzed}
Configuration items analyzed: ${metadata.configItemsAnalyzed}
Total recommendations: ${metadata.totalRecommendations}

Key Findings:
- Potential monthly savings: $${summary.totalPotentialSavings.toFixed(2)}
- Critical issues requiring immediate attention: ${summary.criticalIssues}
- High priority recommendations: ${summary.highPriorityRecommendations}
- Compliance violations: ${summary.complianceViolations}
- Performance issues identified: ${summary.performanceIssues}
- Security findings: ${summary.securityFindings}

Immediate Actions Available: ${result.decisions.filter(d => !d.requiresApproval).length}
Actions Requiring Approval: ${result.decisions.filter(d => d.requiresApproval).length}
    `.trim();
  }

  // Helper methods for decision coordination

  /**
   * Get historical success factor for a recommendation type
   */
  private getHistoricalSuccessFactor(recommendationType: string): number {
    // In a real implementation, this would query historical data
    // For now, return default factors based on recommendation type
    const successFactors: Record<string, number> = {
      'DOWNSIZE': 0.95,
      'TERMINATE': 0.90,
      'SCALE_UP': 0.98,
      'SCALE_DOWN': 0.85,
      'RESERVED_INSTANCE': 0.99,
      'SPOT_INSTANCE': 0.80,
      'SECURITY_GROUP_FIX': 0.95,
      'ENCRYPTION_ENABLE': 0.98,
      'COMPLIANCE_FIX': 0.92
    };
    
    return successFactors[recommendationType] || 0.85;
  }

  /**
   * Assess resource criticality based on tags and usage patterns
   */
  private assessResourceCriticality(resourceId: string): number {
    // In a real implementation, this would analyze resource tags, dependencies, etc.
    // For now, return a default factor
    // Production resources would have lower factor (more conservative)
    // Development resources would have higher factor (less critical)
    return 0.9; // Default conservative factor
  }

  /**
   * Get environment stability factor
   */
  private getEnvironmentStabilityFactor(resourceId: string): number {
    // In a real implementation, this would check recent incidents, change frequency, etc.
    return 0.95; // Default stable environment factor
  }

  /**
   * Calculate time-based confidence decay
   */
  private getTimeBasedConfidenceFactor(createdAt: Date): number {
    const ageInHours = (Date.now() - createdAt.getTime()) / (1000 * 60 * 60);
    
    // Confidence decays over time - decisions are most reliable when fresh
    if (ageInHours < 1) return 1.0;
    if (ageInHours < 6) return 0.95;
    if (ageInHours < 24) return 0.90;
    if (ageInHours < 72) return 0.85;
    return 0.80; // Minimum factor for old decisions
  }

  /**
   * Calculate cross-analyzer consensus factor
   */
  private calculateCrossAnalyzerConsensus(decision: Decision, allDecisions: Decision[]): number {
    // Find decisions for the same resource from different analyzers
    const sameResourceDecisions = allDecisions.filter(d => 
      d.resourceId === decision.resourceId && d.decisionId !== decision.decisionId
    );

    if (sameResourceDecisions.length === 0) return 1.0;

    // Check for conflicting recommendations
    const conflictingDecisions = sameResourceDecisions.filter(d => 
      this.areRecommendationsConflicting(decision.recommendationType, d.recommendationType)
    );

    if (conflictingDecisions.length > 0) {
      return 0.7; // Reduce confidence when there are conflicts
    }

    // Check for supporting recommendations
    const supportingDecisions = sameResourceDecisions.filter(d => 
      this.areRecommendationsSupporting(decision.recommendationType, d.recommendationType)
    );

    if (supportingDecisions.length > 0) {
      return 1.1; // Boost confidence when there's support (capped at 1.0 in main function)
    }

    return 1.0; // No significant consensus impact
  }

  /**
   * Check if two recommendation types are conflicting
   */
  private areRecommendationsConflicting(type1: string, type2: string): boolean {
    const conflicts: Record<string, string[]> = {
      'SCALE_UP': ['SCALE_DOWN', 'DOWNSIZE', 'TERMINATE'],
      'SCALE_DOWN': ['SCALE_UP'],
      'DOWNSIZE': ['SCALE_UP'],
      'TERMINATE': ['SCALE_UP', 'DOWNSIZE']
    };

    return conflicts[type1]?.includes(type2) || conflicts[type2]?.includes(type1) || false;
  }

  /**
   * Check if two recommendation types are supporting each other
   */
  private areRecommendationsSupporting(type1: string, type2: string): boolean {
    const supports: Record<string, string[]> = {
      'DOWNSIZE': ['RESERVED_INSTANCE', 'SPOT_INSTANCE'],
      'TERMINATE': ['SECURITY_GROUP_FIX'],
      'SCALE_DOWN': ['RESERVED_INSTANCE']
    };

    return supports[type1]?.includes(type2) || supports[type2]?.includes(type1) || false;
  }

  /**
   * Calculate urgency factor based on resource health and metrics
   */
  private calculateUrgencyFactor(decision: Decision): number {
    // Higher urgency for critical risk levels and certain recommendation types
    const riskUrgency = { 'CRITICAL': 1.0, 'HIGH': 0.8, 'MEDIUM': 0.5, 'LOW': 0.2 };
    const typeUrgency: Record<string, number> = {
      'SECURITY_GROUP_FIX': 0.9,
      'COMPLIANCE_FIX': 0.8,
      'SCALE_UP': 0.7,
      'TERMINATE': 0.3,
      'DOWNSIZE': 0.2
    };

    const riskFactor = riskUrgency[decision.riskLevel] || 0.5;
    const typeFactor = typeUrgency[decision.recommendationType] || 0.5;

    return (riskFactor + typeFactor) / 2;
  }

  /**
   * Calculate business impact factor
   */
  private calculateBusinessImpactFactor(decision: Decision): number {
    // Higher impact for cost savings and security improvements
    let impact = 0.5; // Base impact

    if (decision.estimatedSavings && decision.estimatedSavings > 100) {
      impact += 0.3; // Significant cost savings
    }

    if (decision.recommendationType.includes('SECURITY') || decision.recommendationType.includes('COMPLIANCE')) {
      impact += 0.2; // Security/compliance improvements
    }

    return Math.min(1.0, impact);
  }

  /**
   * Check if decision is within allowed time window
   */
  private isWithinAllowedTimeWindow(decision: Decision, options: DecisionCoordinationOptions): boolean {
    if (!options.allowedTimeWindows || options.allowedTimeWindows.length === 0) {
      return true; // No time restrictions
    }

    const now = new Date();
    const currentHour = now.getHours();
    const currentDay = now.getDay();

    return options.allowedTimeWindows.some(window => {
      const isWithinHours = currentHour >= window.startHour && currentHour <= window.endHour;
      const isWithinDays = window.daysOfWeek.includes(currentDay);
      return isWithinHours && isWithinDays;
    });
  }

  /**
   * Check if this is an emergency scenario requiring immediate action
   */
  private isEmergencyScenario(decision: Decision): boolean {
    // Emergency scenarios: critical security issues, imminent failures, etc.
    const emergencyTypes = [
      'SECURITY_GROUP_FIX',
      'COMPLIANCE_FIX',
      'ENCRYPTION_ENABLE'
    ];

    return decision.riskLevel === 'CRITICAL' && 
           emergencyTypes.includes(decision.recommendationType);
  }

  /**
   * Check if decision can be executed immediately
   */
  private canExecuteImmediately(decision: Decision): boolean {
    return !decision.requiresApproval && 
           decision.confidenceScore >= 0.8 && 
           decision.riskLevel !== 'CRITICAL';
  }

  /**
   * Calculate risk distribution across all decisions
   */
  private calculateRiskDistribution(decisions: Decision[]): Record<string, number> {
    const distribution: Record<string, number> = {
      'LOW': 0,
      'MEDIUM': 0,
      'HIGH': 0,
      'CRITICAL': 0
    };

    decisions.forEach(decision => {
      distribution[decision.riskLevel]++;
    });

    return distribution;
  }

  /**
   * Calculate recommendation type distribution
   */
  private calculateRecommendationTypeDistribution(decisions: Decision[]): Record<string, number> {
    const distribution: Record<string, number> = {};

    decisions.forEach(decision => {
      distribution[decision.recommendationType] = (distribution[decision.recommendationType] || 0) + 1;
    });

    return distribution;
  }
}