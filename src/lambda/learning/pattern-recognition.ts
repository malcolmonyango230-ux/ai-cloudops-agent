import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { OutcomeMetrics, HistoricalAnalysis } from './historical-analysis';
import { Decision } from '../../types';

export interface RecognizedPattern {
  patternId: string;
  patternType: 'SUCCESS' | 'FAILURE' | 'ANOMALY' | 'SEASONAL' | 'RESOURCE_SPECIFIC';
  name: string;
  description: string;
  conditions: PatternCondition[];
  outcomes: PatternOutcome;
  confidence: number; // 0-1
  frequency: number; // How often this pattern occurs
  lastSeen: Date;
  firstSeen: Date;
  examples: string[]; // Decision IDs that match this pattern
  actionableInsights: string[];
  recommendedActions: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PatternCondition {
  field: string;
  operator: 'EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'BETWEEN' | 'CONTAINS' | 'IN';
  value: any;
  weight: number; // Importance of this condition (0-1)
}

export interface PatternOutcome {
  averageSuccessScore: number;
  averageCostSavings: number;
  averagePerformanceImpact: number;
  commonIssues: string[];
  rollbackRate: number;
  sampleSize: number;
}

export interface ModelImprovement {
  improvementId: string;
  targetModel: 'DECISION_ENGINE' | 'COST_OPTIMIZER' | 'PERFORMANCE_ANALYZER' | 'RISK_ASSESSOR';
  improvementType: 'THRESHOLD_ADJUSTMENT' | 'WEIGHT_UPDATE' | 'RULE_ADDITION' | 'RULE_REMOVAL';
  description: string;
  basedOnPattern: string;
  oldValue: any;
  newValue: any;
  expectedImpact: string;
  confidence: number;
  implementedAt?: Date;
  validatedAt?: Date;
  validationResults?: ValidationResults;
  createdAt: Date;
}

export interface ValidationResults {
  testPeriodDays: number;
  beforeMetrics: ModelMetrics;
  afterMetrics: ModelMetrics;
  improvement: number; // Percentage improvement
  statisticalSignificance: number;
  approved: boolean;
  notes: string;
}

export interface ModelMetrics {
  successRate: number;
  averageConfidence: number;
  falsePositiveRate: number;
  falseNegativeRate: number;
  averageCostSavings: number;
  averagePerformanceImpact: number;
}

export class PatternRecognitionService {
  private docClient: DynamoDBDocumentClient;
  private patternsTableName: string;
  private improvementsTableName: string;
  private outcomesTableName: string;

  constructor() {
    const dynamoClient = new DynamoDBClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.docClient = DynamoDBDocumentClient.from(dynamoClient);
    this.patternsTableName = process.env.PATTERNS_TABLE_NAME || 'cloudops-patterns-dev';
    this.improvementsTableName = process.env.IMPROVEMENTS_TABLE_NAME || 'cloudops-improvements-dev';
    this.outcomesTableName = process.env.OUTCOMES_TABLE_NAME || 'cloudops-outcomes-dev';
  }

  /**
   * Analyze outcomes and identify patterns
   */
  async recognizePatterns(outcomes: OutcomeMetrics[]): Promise<RecognizedPattern[]> {
    const patterns: RecognizedPattern[] = [];

    // Identify success patterns
    const successPatterns = await this.identifySuccessPatterns(outcomes);
    patterns.push(...successPatterns);

    // Identify failure patterns
    const failurePatterns = await this.identifyFailurePatterns(outcomes);
    patterns.push(...failurePatterns);

    // Identify resource-specific patterns
    const resourcePatterns = await this.identifyResourceSpecificPatterns(outcomes);
    patterns.push(...resourcePatterns);

    // Identify seasonal patterns
    const seasonalPatterns = await this.identifySeasonalPatterns(outcomes);
    patterns.push(...seasonalPatterns);

    // Identify anomaly patterns
    const anomalyPatterns = await this.identifyAnomalyPatterns(outcomes);
    patterns.push(...anomalyPatterns);

    // Store or update patterns
    for (const pattern of patterns) {
      await this.storePattern(pattern);
    }

    return patterns;
  }

  /**
   * Identify patterns that lead to successful outcomes
   */
  private async identifySuccessPatterns(outcomes: OutcomeMetrics[]): Promise<RecognizedPattern[]> {
    const successfulOutcomes = outcomes.filter(o => o.successScore > 0.8);
    const patterns: RecognizedPattern[] = [];

    if (successfulOutcomes.length < 5) return patterns; // Need minimum sample size

    // Group by action type and analyze conditions
    const actionGroups = new Map<string, OutcomeMetrics[]>();
    successfulOutcomes.forEach(outcome => {
      if (!actionGroups.has(outcome.actionType)) {
        actionGroups.set(outcome.actionType, []);
      }
      actionGroups.get(outcome.actionType)!.push(outcome);
    });

    for (const [actionType, actionOutcomes] of actionGroups) {
      if (actionOutcomes.length < 3) continue;

      // Analyze common characteristics
      const conditions = this.extractCommonConditions(actionOutcomes);
      const outcome = this.calculatePatternOutcome(actionOutcomes);

      if (conditions.length > 0) {
        const pattern: RecognizedPattern = {
          patternId: `success-${actionType}-${Date.now()}`,
          patternType: 'SUCCESS',
          name: `Successful ${actionType} Pattern`,
          description: `Pattern for successful ${actionType} actions with high success scores`,
          conditions,
          outcomes: outcome,
          confidence: this.calculatePatternConfidence(actionOutcomes, conditions),
          frequency: actionOutcomes.length / outcomes.length,
          lastSeen: new Date(Math.max(...actionOutcomes.map(o => o.executedAt.getTime()))),
          firstSeen: new Date(Math.min(...actionOutcomes.map(o => o.executedAt.getTime()))),
          examples: actionOutcomes.slice(0, 5).map(o => o.decisionId),
          actionableInsights: this.generateSuccessInsights(actionType, conditions, outcome),
          recommendedActions: this.generateSuccessRecommendations(actionType, conditions),
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        patterns.push(pattern);
      }
    }

    return patterns;
  }

  /**
   * Identify patterns that lead to failed outcomes
   */
  private async identifyFailurePatterns(outcomes: OutcomeMetrics[]): Promise<RecognizedPattern[]> {
    const failedOutcomes = outcomes.filter(o => o.successScore < 0.3 || o.rollbackRequired);
    const patterns: RecognizedPattern[] = [];

    if (failedOutcomes.length < 3) return patterns;

    // Group by common failure characteristics
    const issueGroups = new Map<string, OutcomeMetrics[]>();
    failedOutcomes.forEach(outcome => {
      outcome.issuesDetected.forEach(issue => {
        const issueCategory = this.categorizeIssue(issue);
        if (!issueGroups.has(issueCategory)) {
          issueGroups.set(issueCategory, []);
        }
        issueGroups.get(issueCategory)!.push(outcome);
      });
    });

    for (const [issueCategory, issueOutcomes] of issueGroups) {
      if (issueOutcomes.length < 2) continue;

      const conditions = this.extractCommonConditions(issueOutcomes);
      const outcome = this.calculatePatternOutcome(issueOutcomes);

      const pattern: RecognizedPattern = {
        patternId: `failure-${issueCategory}-${Date.now()}`,
        patternType: 'FAILURE',
        name: `${issueCategory} Failure Pattern`,
        description: `Pattern leading to failures related to ${issueCategory}`,
        conditions,
        outcomes: outcome,
        confidence: this.calculatePatternConfidence(issueOutcomes, conditions),
        frequency: issueOutcomes.length / outcomes.length,
        lastSeen: new Date(Math.max(...issueOutcomes.map(o => o.executedAt.getTime()))),
        firstSeen: new Date(Math.min(...issueOutcomes.map(o => o.executedAt.getTime()))),
        examples: issueOutcomes.slice(0, 5).map(o => o.decisionId),
        actionableInsights: this.generateFailureInsights(issueCategory, conditions, outcome),
        recommendedActions: this.generateFailureRecommendations(issueCategory, conditions),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      patterns.push(pattern);
    }

    return patterns;
  }

  /**
   * Identify resource-specific patterns
   */
  private async identifyResourceSpecificPatterns(outcomes: OutcomeMetrics[]): Promise<RecognizedPattern[]> {
    const patterns: RecognizedPattern[] = [];
    const resourceGroups = new Map<string, OutcomeMetrics[]>();

    // Group by resource type
    outcomes.forEach(outcome => {
      const resourceType = this.inferResourceType(outcome.resourceId);
      if (!resourceGroups.has(resourceType)) {
        resourceGroups.set(resourceType, []);
      }
      resourceGroups.get(resourceType)!.push(outcome);
    });

    for (const [resourceType, resourceOutcomes] of resourceGroups) {
      if (resourceOutcomes.length < 5) continue;

      // Analyze performance characteristics specific to this resource type
      const avgSuccessScore = resourceOutcomes.reduce((sum, o) => sum + o.successScore, 0) / resourceOutcomes.length;
      const avgCostSavings = resourceOutcomes.reduce((sum, o) => sum + (o.costImpact.actualSavings || 0), 0) / resourceOutcomes.length;

      // Find resource-specific conditions
      const conditions = this.extractResourceSpecificConditions(resourceOutcomes, resourceType);
      const outcome = this.calculatePatternOutcome(resourceOutcomes);

      if (conditions.length > 0 && (avgSuccessScore > 0.7 || avgSuccessScore < 0.4)) {
        const pattern: RecognizedPattern = {
          patternId: `resource-${resourceType}-${Date.now()}`,
          patternType: 'RESOURCE_SPECIFIC',
          name: `${resourceType} Resource Pattern`,
          description: `Performance pattern specific to ${resourceType} resources`,
          conditions,
          outcomes: outcome,
          confidence: this.calculatePatternConfidence(resourceOutcomes, conditions),
          frequency: resourceOutcomes.length / outcomes.length,
          lastSeen: new Date(Math.max(...resourceOutcomes.map(o => o.executedAt.getTime()))),
          firstSeen: new Date(Math.min(...resourceOutcomes.map(o => o.executedAt.getTime()))),
          examples: resourceOutcomes.slice(0, 5).map(o => o.decisionId),
          actionableInsights: this.generateResourceInsights(resourceType, conditions, outcome),
          recommendedActions: this.generateResourceRecommendations(resourceType, conditions, avgSuccessScore),
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        patterns.push(pattern);
      }
    }

    return patterns;
  }

  /**
   * Identify seasonal or time-based patterns
   */
  private async identifySeasonalPatterns(outcomes: OutcomeMetrics[]): Promise<RecognizedPattern[]> {
    const patterns: RecognizedPattern[] = [];

    // Group by day of week
    const dayOfWeekGroups = new Map<number, OutcomeMetrics[]>();
    outcomes.forEach(outcome => {
      const dayOfWeek = outcome.executedAt.getDay();
      if (!dayOfWeekGroups.has(dayOfWeek)) {
        dayOfWeekGroups.set(dayOfWeek, []);
      }
      dayOfWeekGroups.get(dayOfWeek)!.push(outcome);
    });

    const overallSuccessRate = outcomes.filter(o => o.successScore > 0.5).length / outcomes.length;
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    for (const [dayOfWeek, dayOutcomes] of dayOfWeekGroups) {
      if (dayOutcomes.length < 5) continue;

      const daySuccessRate = dayOutcomes.filter(o => o.successScore > 0.5).length / dayOutcomes.length;
      const deviation = Math.abs(daySuccessRate - overallSuccessRate);

      if (deviation > 0.15) { // Significant deviation
        const conditions: PatternCondition[] = [
          {
            field: 'dayOfWeek',
            operator: 'EQUALS',
            value: dayOfWeek,
            weight: 1.0,
          },
        ];

        const outcome = this.calculatePatternOutcome(dayOutcomes);

        const pattern: RecognizedPattern = {
          patternId: `seasonal-${dayOfWeek}-${Date.now()}`,
          patternType: 'SEASONAL',
          name: `${dayNames[dayOfWeek]} Pattern`,
          description: `Actions performed on ${dayNames[dayOfWeek]} show ${daySuccessRate > overallSuccessRate ? 'better' : 'worse'} performance`,
          conditions,
          outcomes: outcome,
          confidence: Math.min(0.9, dayOutcomes.length / 20),
          frequency: dayOutcomes.length / outcomes.length,
          lastSeen: new Date(Math.max(...dayOutcomes.map(o => o.executedAt.getTime()))),
          firstSeen: new Date(Math.min(...dayOutcomes.map(o => o.executedAt.getTime()))),
          examples: dayOutcomes.slice(0, 5).map(o => o.decisionId),
          actionableInsights: [`Actions on ${dayNames[dayOfWeek]} have ${(deviation * 100).toFixed(1)}% ${daySuccessRate > overallSuccessRate ? 'higher' : 'lower'} success rate`],
          recommendedActions: daySuccessRate > overallSuccessRate 
            ? [`Consider scheduling more actions on ${dayNames[dayOfWeek]}`]
            : [`Exercise caution when performing actions on ${dayNames[dayOfWeek]}`],
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        patterns.push(pattern);
      }
    }

    return patterns;
  }

  /**
   * Identify anomalous patterns
   */
  private async identifyAnomalyPatterns(outcomes: OutcomeMetrics[]): Promise<RecognizedPattern[]> {
    const patterns: RecognizedPattern[] = [];

    // Statistical anomaly detection
    const successScores = outcomes.map(o => o.successScore);
    const mean = successScores.reduce((sum, score) => sum + score, 0) / successScores.length;
    const stdDev = Math.sqrt(successScores.reduce((sum, score) => sum + Math.pow(score - mean, 2), 0) / successScores.length);

    const anomalies = outcomes.filter(o => Math.abs(o.successScore - mean) > 2 * stdDev);

    if (anomalies.length >= 3) {
      const conditions = this.extractCommonConditions(anomalies);
      const outcome = this.calculatePatternOutcome(anomalies);

      const pattern: RecognizedPattern = {
        patternId: `anomaly-${Date.now()}`,
        patternType: 'ANOMALY',
        name: 'Statistical Anomaly Pattern',
        description: 'Actions with statistically unusual success scores',
        conditions,
        outcomes: outcome,
        confidence: 0.7, // Lower confidence for anomalies
        frequency: anomalies.length / outcomes.length,
        lastSeen: new Date(Math.max(...anomalies.map(o => o.executedAt.getTime()))),
        firstSeen: new Date(Math.min(...anomalies.map(o => o.executedAt.getTime()))),
        examples: anomalies.slice(0, 5).map(o => o.decisionId),
        actionableInsights: [`${anomalies.length} actions with unusual success scores detected`],
        recommendedActions: ['Investigate common factors in anomalous actions', 'Review decision-making criteria'],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      patterns.push(pattern);
    }

    return patterns;
  }

  /**
   * Generate model improvements based on recognized patterns
   */
  async generateModelImprovements(patterns: RecognizedPattern[]): Promise<ModelImprovement[]> {
    const improvements: ModelImprovement[] = [];

    for (const pattern of patterns) {
      const patternImprovements = await this.generateImprovementsFromPattern(pattern);
      improvements.push(...patternImprovements);
    }

    // Store improvements
    for (const improvement of improvements) {
      await this.storeImprovement(improvement);
    }

    return improvements;
  }

  /**
   * Generate specific improvements from a pattern
   */
  private async generateImprovementsFromPattern(pattern: RecognizedPattern): Promise<ModelImprovement[]> {
    const improvements: ModelImprovement[] = [];

    switch (pattern.patternType) {
      case 'SUCCESS':
        improvements.push(...this.generateSuccessBasedImprovements(pattern));
        break;
      case 'FAILURE':
        improvements.push(...this.generateFailureBasedImprovements(pattern));
        break;
      case 'RESOURCE_SPECIFIC':
        improvements.push(...this.generateResourceBasedImprovements(pattern));
        break;
      case 'SEASONAL':
        improvements.push(...this.generateSeasonalBasedImprovements(pattern));
        break;
      case 'ANOMALY':
        improvements.push(...this.generateAnomalyBasedImprovements(pattern));
        break;
    }

    return improvements;
  }

  /**
   * Generate improvements based on success patterns
   */
  private generateSuccessBasedImprovements(pattern: RecognizedPattern): ModelImprovement[] {
    const improvements: ModelImprovement[] = [];

    // Increase confidence for similar conditions
    if (pattern.outcomes.averageSuccessScore > 0.8) {
      improvements.push({
        improvementId: `conf-boost-${pattern.patternId}`,
        targetModel: 'DECISION_ENGINE',
        improvementType: 'WEIGHT_UPDATE',
        description: `Increase confidence weight for conditions leading to high success rates`,
        basedOnPattern: pattern.patternId,
        oldValue: 'current_weights',
        newValue: 'increased_weights',
        expectedImpact: `Expected to improve decision confidence by ${(pattern.confidence * 10).toFixed(1)}%`,
        confidence: pattern.confidence,
        createdAt: new Date(),
      });
    }

    // Lower cost thresholds for successful patterns
    if (pattern.outcomes.averageCostSavings > 50) {
      improvements.push({
        improvementId: `cost-threshold-${pattern.patternId}`,
        targetModel: 'COST_OPTIMIZER',
        improvementType: 'THRESHOLD_ADJUSTMENT',
        description: `Lower cost threshold for actions matching successful pattern`,
        basedOnPattern: pattern.patternId,
        oldValue: 'current_threshold',
        newValue: 'lowered_threshold',
        expectedImpact: `Expected to increase cost optimization opportunities by 15%`,
        confidence: pattern.confidence * 0.8,
        createdAt: new Date(),
      });
    }

    return improvements;
  }

  /**
   * Generate improvements based on failure patterns
   */
  private generateFailureBasedImprovements(pattern: RecognizedPattern): ModelImprovement[] {
    const improvements: ModelImprovement[] = [];

    // Add rules to avoid failure conditions
    if (pattern.outcomes.rollbackRate > 0.3) {
      improvements.push({
        improvementId: `avoid-rule-${pattern.patternId}`,
        targetModel: 'RISK_ASSESSOR',
        improvementType: 'RULE_ADDITION',
        description: `Add rule to flag high-risk conditions that lead to rollbacks`,
        basedOnPattern: pattern.patternId,
        oldValue: 'no_rule',
        newValue: 'new_risk_rule',
        expectedImpact: `Expected to reduce rollback rate by ${(pattern.outcomes.rollbackRate * 50).toFixed(1)}%`,
        confidence: pattern.confidence,
        createdAt: new Date(),
      });
    }

    // Increase risk assessment for failure conditions
    improvements.push({
      improvementId: `risk-increase-${pattern.patternId}`,
      targetModel: 'RISK_ASSESSOR',
      improvementType: 'WEIGHT_UPDATE',
      description: `Increase risk weight for conditions leading to failures`,
      basedOnPattern: pattern.patternId,
      oldValue: 'current_risk_weights',
      newValue: 'increased_risk_weights',
      expectedImpact: `Expected to reduce failure rate by ${((1 - pattern.outcomes.averageSuccessScore) * 30).toFixed(1)}%`,
      confidence: pattern.confidence,
      createdAt: new Date(),
    });

    return improvements;
  }

  /**
   * Generate improvements based on resource-specific patterns
   */
  private generateResourceBasedImprovements(pattern: RecognizedPattern): ModelImprovement[] {
    const improvements: ModelImprovement[] = [];

    // Adjust performance thresholds for specific resource types
    improvements.push({
      improvementId: `perf-threshold-${pattern.patternId}`,
      targetModel: 'PERFORMANCE_ANALYZER',
      improvementType: 'THRESHOLD_ADJUSTMENT',
      description: `Adjust performance thresholds for specific resource type`,
      basedOnPattern: pattern.patternId,
      oldValue: 'generic_thresholds',
      newValue: 'resource_specific_thresholds',
      expectedImpact: `Expected to improve resource-specific decision accuracy by 20%`,
      confidence: pattern.confidence,
      createdAt: new Date(),
    });

    return improvements;
  }

  /**
   * Generate improvements based on seasonal patterns
   */
  private generateSeasonalBasedImprovements(pattern: RecognizedPattern): ModelImprovement[] {
    const improvements: ModelImprovement[] = [];

    // Add temporal factors to decision making
    improvements.push({
      improvementId: `temporal-factor-${pattern.patternId}`,
      targetModel: 'DECISION_ENGINE',
      improvementType: 'RULE_ADDITION',
      description: `Add temporal factors to decision-making process`,
      basedOnPattern: pattern.patternId,
      oldValue: 'no_temporal_factors',
      newValue: 'temporal_factors_included',
      expectedImpact: `Expected to improve timing-sensitive decision accuracy by 10%`,
      confidence: pattern.confidence,
      createdAt: new Date(),
    });

    return improvements;
  }

  /**
   * Generate improvements based on anomaly patterns
   */
  private generateAnomalyBasedImprovements(pattern: RecognizedPattern): ModelImprovement[] {
    const improvements: ModelImprovement[] = [];

    // Add anomaly detection rules
    improvements.push({
      improvementId: `anomaly-detection-${pattern.patternId}`,
      targetModel: 'DECISION_ENGINE',
      improvementType: 'RULE_ADDITION',
      description: `Add anomaly detection to flag unusual decision scenarios`,
      basedOnPattern: pattern.patternId,
      oldValue: 'no_anomaly_detection',
      newValue: 'anomaly_detection_enabled',
      expectedImpact: `Expected to flag 90% of anomalous scenarios for human review`,
      confidence: pattern.confidence * 0.7,
      createdAt: new Date(),
    });

    return improvements;
  }

  /**
   * Helper methods for pattern analysis
   */
  private extractCommonConditions(outcomes: OutcomeMetrics[]): PatternCondition[] {
    const conditions: PatternCondition[] = [];

    // Analyze action types
    const actionTypes = outcomes.map(o => o.actionType);
    const mostCommonAction = this.getMostFrequent(actionTypes);
    if (actionTypes.filter(a => a === mostCommonAction).length / actionTypes.length > 0.7) {
      conditions.push({
        field: 'actionType',
        operator: 'EQUALS',
        value: mostCommonAction,
        weight: 0.8,
      });
    }

    // Analyze resource patterns
    const resourceTypes = outcomes.map(o => this.inferResourceType(o.resourceId));
    const mostCommonResourceType = this.getMostFrequent(resourceTypes);
    if (resourceTypes.filter(r => r === mostCommonResourceType).length / resourceTypes.length > 0.6) {
      conditions.push({
        field: 'resourceType',
        operator: 'EQUALS',
        value: mostCommonResourceType,
        weight: 0.6,
      });
    }

    // Analyze performance metrics ranges
    const cpuUtilizations = outcomes.map(o => o.preActionMetrics.cpuUtilization);
    if (cpuUtilizations.length > 0) {
      const avgCpu = cpuUtilizations.reduce((sum, cpu) => sum + cpu, 0) / cpuUtilizations.length;
      const stdDev = Math.sqrt(cpuUtilizations.reduce((sum, cpu) => sum + Math.pow(cpu - avgCpu, 2), 0) / cpuUtilizations.length);
      
      if (stdDev < avgCpu * 0.3) { // Low variance indicates a pattern
        conditions.push({
          field: 'preActionCpuUtilization',
          operator: 'BETWEEN',
          value: [avgCpu - stdDev, avgCpu + stdDev],
          weight: 0.5,
        });
      }
    }

    return conditions;
  }

  private extractResourceSpecificConditions(outcomes: OutcomeMetrics[], resourceType: string): PatternCondition[] {
    const conditions: PatternCondition[] = [];

    conditions.push({
      field: 'resourceType',
      operator: 'EQUALS',
      value: resourceType,
      weight: 1.0,
    });

    // Add resource-specific metric conditions based on the resource type
    if (resourceType === 'EC2') {
      const instanceSizes = outcomes.map(o => this.extractInstanceSize(o.resourceId));
      const mostCommonSize = this.getMostFrequent(instanceSizes);
      if (instanceSizes.filter(s => s === mostCommonSize).length / instanceSizes.length > 0.5) {
        conditions.push({
          field: 'instanceSize',
          operator: 'EQUALS',
          value: mostCommonSize,
          weight: 0.7,
        });
      }
    }

    return conditions;
  }

  private calculatePatternOutcome(outcomes: OutcomeMetrics[]): PatternOutcome {
    const averageSuccessScore = outcomes.reduce((sum, o) => sum + o.successScore, 0) / outcomes.length;
    const averageCostSavings = outcomes.reduce((sum, o) => sum + (o.costImpact.actualSavings || 0), 0) / outcomes.length;
    const averagePerformanceImpact = outcomes.reduce((sum, o) => sum + o.performanceImpact.overallImpactScore, 0) / outcomes.length;
    const rollbackCount = outcomes.filter(o => o.rollbackRequired).length;
    const rollbackRate = rollbackCount / outcomes.length;

    // Collect all issues
    const allIssues = outcomes.flatMap(o => o.issuesDetected);
    const issueFrequency = new Map<string, number>();
    allIssues.forEach(issue => {
      issueFrequency.set(issue, (issueFrequency.get(issue) || 0) + 1);
    });
    const commonIssues = Array.from(issueFrequency.entries())
      .filter(([_, count]) => count >= outcomes.length * 0.2)
      .map(([issue, _]) => issue);

    return {
      averageSuccessScore,
      averageCostSavings,
      averagePerformanceImpact,
      commonIssues,
      rollbackRate,
      sampleSize: outcomes.length,
    };
  }

  private calculatePatternConfidence(outcomes: OutcomeMetrics[], conditions: PatternCondition[]): number {
    let confidence = 0.5; // Base confidence

    // Increase confidence based on sample size
    const sampleSizeBonus = Math.min(0.3, outcomes.length / 50);
    confidence += sampleSizeBonus;

    // Increase confidence based on condition strength
    const conditionStrength = conditions.reduce((sum, c) => sum + c.weight, 0) / conditions.length;
    confidence += conditionStrength * 0.2;

    // Increase confidence based on outcome consistency
    const successScores = outcomes.map(o => o.successScore);
    const variance = this.calculateVariance(successScores);
    const consistencyBonus = Math.max(0, 0.2 - variance);
    confidence += consistencyBonus;

    return Math.min(1.0, confidence);
  }

  private generateSuccessInsights(actionType: string, conditions: PatternCondition[], outcome: PatternOutcome): string[] {
    const insights: string[] = [];

    insights.push(`${actionType} actions with these conditions have ${(outcome.averageSuccessScore * 100).toFixed(1)}% average success score`);
    
    if (outcome.averageCostSavings > 0) {
      insights.push(`Average cost savings: $${outcome.averageCostSavings.toFixed(2)}`);
    }

    if (outcome.rollbackRate < 0.1) {
      insights.push(`Very low rollback rate: ${(outcome.rollbackRate * 100).toFixed(1)}%`);
    }

    return insights;
  }

  private generateSuccessRecommendations(actionType: string, conditions: PatternCondition[]): string[] {
    return [
      `Prioritize ${actionType} actions that match these conditions`,
      'Consider lowering approval thresholds for similar scenarios',
      'Use this pattern to improve confidence scoring',
    ];
  }

  private generateFailureInsights(issueCategory: string, conditions: PatternCondition[], outcome: PatternOutcome): string[] {
    const insights: string[] = [];

    insights.push(`${issueCategory} issues occur in ${(outcome.rollbackRate * 100).toFixed(1)}% of cases with these conditions`);
    insights.push(`Average success score: ${(outcome.averageSuccessScore * 100).toFixed(1)}%`);

    if (outcome.commonIssues.length > 0) {
      insights.push(`Common issues: ${outcome.commonIssues.slice(0, 2).join(', ')}`);
    }

    return insights;
  }

  private generateFailureRecommendations(issueCategory: string, conditions: PatternCondition[]): string[] {
    return [
      `Add validation rules to prevent ${issueCategory} issues`,
      'Increase risk assessment for these conditions',
      'Consider requiring approval for similar scenarios',
    ];
  }

  private generateResourceInsights(resourceType: string, conditions: PatternCondition[], outcome: PatternOutcome): string[] {
    return [
      `${resourceType} resources show specific performance patterns`,
      `Average success score: ${(outcome.averageSuccessScore * 100).toFixed(1)}%`,
      `Performance impact: ${outcome.averagePerformanceImpact > 0 ? 'Positive' : 'Negative'}`,
    ];
  }

  private generateResourceRecommendations(resourceType: string, conditions: PatternCondition[], avgSuccessScore: number): string[] {
    const recommendations: string[] = [];

    if (avgSuccessScore > 0.7) {
      recommendations.push(`${resourceType} resources are good candidates for automation`);
    } else {
      recommendations.push(`Exercise caution with ${resourceType} resources`);
    }

    recommendations.push(`Develop ${resourceType}-specific optimization strategies`);
    return recommendations;
  }

  /**
   * Utility methods
   */
  private getMostFrequent<T>(array: T[]): T {
    const frequency = new Map<T, number>();
    array.forEach(item => {
      frequency.set(item, (frequency.get(item) || 0) + 1);
    });

    let mostFrequent = array[0];
    let maxCount = 0;
    frequency.forEach((count, item) => {
      if (count > maxCount) {
        maxCount = count;
        mostFrequent = item;
      }
    });

    return mostFrequent;
  }

  private inferResourceType(resourceId: string): string {
    if (resourceId.startsWith('i-')) return 'EC2';
    if (resourceId.startsWith('db-')) return 'RDS';
    if (resourceId.startsWith('vol-')) return 'EBS';
    if (resourceId.includes('lambda')) return 'Lambda';
    return 'Unknown';
  }

  private extractInstanceSize(resourceId: string): string {
    // This would typically come from resource metadata
    // Simplified for this example
    return 'medium'; // Default
  }

  private categorizeIssue(issue: string): string {
    if (issue.includes('PERFORMANCE')) return 'Performance';
    if (issue.includes('COST')) return 'Cost';
    if (issue.includes('CRITICAL')) return 'Critical';
    return 'General';
  }

  private calculateVariance(values: number[]): number {
    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const squaredDiffs = values.map(val => Math.pow(val - mean, 2));
    return squaredDiffs.reduce((sum, val) => sum + val, 0) / values.length;
  }

  private async storePattern(pattern: RecognizedPattern): Promise<void> {
    try {
      const item = {
        patternId: pattern.patternId,
        patternType: pattern.patternType,
        name: pattern.name,
        description: pattern.description,
        conditions: pattern.conditions,
        outcomes: pattern.outcomes,
        confidence: pattern.confidence,
        frequency: pattern.frequency,
        lastSeen: pattern.lastSeen.toISOString(),
        firstSeen: pattern.firstSeen.toISOString(),
        examples: pattern.examples,
        actionableInsights: pattern.actionableInsights,
        recommendedActions: pattern.recommendedActions,
        createdAt: pattern.createdAt.toISOString(),
        updatedAt: pattern.updatedAt.toISOString(),
        ttl: Math.floor(Date.now() / 1000) + (180 * 24 * 60 * 60), // 180 days TTL
      };

      await this.docClient.send(new PutCommand({
        TableName: this.patternsTableName,
        Item: item,
      }));
    } catch (error) {
      console.error('Error storing pattern:', error);
    }
  }

  private async storeImprovement(improvement: ModelImprovement): Promise<void> {
    try {
      const item = {
        improvementId: improvement.improvementId,
        targetModel: improvement.targetModel,
        improvementType: improvement.improvementType,
        description: improvement.description,
        basedOnPattern: improvement.basedOnPattern,
        oldValue: improvement.oldValue,
        newValue: improvement.newValue,
        expectedImpact: improvement.expectedImpact,
        confidence: improvement.confidence,
        implementedAt: improvement.implementedAt?.toISOString(),
        validatedAt: improvement.validatedAt?.toISOString(),
        validationResults: improvement.validationResults,
        createdAt: improvement.createdAt.toISOString(),
        ttl: Math.floor(Date.now() / 1000) + (365 * 24 * 60 * 60), // 1 year TTL
      };

      await this.docClient.send(new PutCommand({
        TableName: this.improvementsTableName,
        Item: item,
      }));
    } catch (error) {
      console.error('Error storing improvement:', error);
    }
  }
}