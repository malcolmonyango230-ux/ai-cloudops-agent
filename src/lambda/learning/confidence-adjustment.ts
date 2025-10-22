import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { RecognizedPattern, ModelImprovement } from './pattern-recognition';
import { OutcomeMetrics } from './outcome-tracker';
import { Decision } from '../../types';

export interface ConfidenceAdjustment {
  adjustmentId: string;
  targetScenario: ScenarioDefinition;
  adjustmentType: 'INCREASE' | 'DECREASE' | 'CALIBRATE';
  originalConfidence: number;
  adjustedConfidence: number;
  adjustmentFactor: number;
  basedOnOutcomes: number; // Number of outcomes used for adjustment
  effectiveDate: Date;
  expirationDate?: Date;
  validationMetrics: ValidationMetrics;
  createdAt: Date;
  updatedAt: Date;
}

export interface ScenarioDefinition {
  actionType: string;
  resourceType?: string;
  riskLevel?: string;
  conditions: Record<string, any>;
  contextFactors: string[];
}

export interface ValidationMetrics {
  beforeAdjustment: PerformanceMetrics;
  afterAdjustment: PerformanceMetrics;
  improvement: number; // Percentage improvement
  statisticalSignificance: number;
  sampleSize: number;
}

export interface PerformanceMetrics {
  accuracy: number; // How often high confidence predictions were correct
  precision: number; // True positives / (True positives + False positives)
  recall: number; // True positives / (True positives + False negatives)
  f1Score: number; // Harmonic mean of precision and recall
  calibration: number; // How well confidence scores match actual success rates
}

export interface ConfidenceModel {
  modelId: string;
  modelType: 'DECISION_CONFIDENCE' | 'RISK_ASSESSMENT' | 'SUCCESS_PREDICTION';
  baseWeights: Record<string, number>;
  adjustmentFactors: Record<string, number>;
  scenarioAdjustments: ConfidenceAdjustment[];
  lastUpdated: Date;
  version: string;
  performanceMetrics: PerformanceMetrics;
}

export class ConfidenceAdjustmentService {
  private docClient: DynamoDBDocumentClient;
  private adjustmentsTableName: string;
  private modelsTableName: string;
  private outcomesTableName: string;

  constructor() {
    const dynamoClient = new DynamoDBClient({
      region: process.env.AWS_REGION || 'us-east-1',
    });
    this.docClient = DynamoDBDocumentClient.from(dynamoClient);
    this.adjustmentsTableName = process.env.ADJUSTMENTS_TABLE_NAME || 'cloudops-adjustments-dev';
    this.modelsTableName = process.env.MODELS_TABLE_NAME || 'cloudops-models-dev';
    this.outcomesTableName = process.env.OUTCOMES_TABLE_NAME || 'cloudops-outcomes-dev';
  }

  /**
   * Analyze historical outcomes and adjust confidence scores
   */
  async adjustConfidenceScores(
    outcomes: OutcomeMetrics[],
    patterns: RecognizedPattern[]
  ): Promise<ConfidenceAdjustment[]> {
    const adjustments: ConfidenceAdjustment[] = [];

    // Group outcomes by scenario characteristics
    const scenarioGroups = this.groupOutcomesByScenario(outcomes);

    for (const [scenarioKey, scenarioOutcomes] of scenarioGroups) {
      if (scenarioOutcomes.length < 5) continue; // Need minimum sample size

      const adjustment = await this.calculateConfidenceAdjustment(scenarioKey, scenarioOutcomes);
      if (adjustment) {
        adjustments.push(adjustment);
        await this.storeAdjustment(adjustment);
      }
    }

    // Apply pattern-based adjustments
    const patternAdjustments = await this.generatePatternBasedAdjustments(patterns);
    adjustments.push(...patternAdjustments);

    return adjustments;
  }

  /**
   * Calculate confidence adjustment for a specific scenario
   */
  private async calculateConfidenceAdjustment(
    scenarioKey: string,
    outcomes: OutcomeMetrics[]
  ): Promise<ConfidenceAdjustment | null> {
    // Parse scenario from key
    const scenario = this.parseScenarioKey(scenarioKey);
    
    // Calculate actual success rate
    const actualSuccessRate = outcomes.filter(o => o.successScore > 0.5).length / outcomes.length;
    
    // Get original confidence scores from decisions
    const originalConfidences = await this.getOriginalConfidences(outcomes.map(o => o.decisionId));
    if (originalConfidences.length === 0) return null;

    const averageOriginalConfidence = originalConfidences.reduce((sum, conf) => sum + conf, 0) / originalConfidences.length;

    // Calculate calibration error
    const calibrationError = Math.abs(averageOriginalConfidence - actualSuccessRate);
    
    // Only adjust if calibration error is significant
    if (calibrationError < 0.1) return null;

    // Determine adjustment type and factor
    let adjustmentType: ConfidenceAdjustment['adjustmentType'];
    let adjustmentFactor: number;

    if (actualSuccessRate > averageOriginalConfidence + 0.1) {
      // Model was too conservative
      adjustmentType = 'INCREASE';
      adjustmentFactor = Math.min(1.5, 1 + (calibrationError * 2));
    } else if (actualSuccessRate < averageOriginalConfidence - 0.1) {
      // Model was too optimistic
      adjustmentType = 'DECREASE';
      adjustmentFactor = Math.max(0.5, 1 - (calibrationError * 2));
    } else {
      // Fine-tune calibration
      adjustmentType = 'CALIBRATE';
      adjustmentFactor = actualSuccessRate / averageOriginalConfidence;
    }

    const adjustedConfidence = Math.max(0.1, Math.min(0.95, averageOriginalConfidence * adjustmentFactor));

    // Calculate validation metrics
    const validationMetrics = this.calculateValidationMetrics(outcomes, originalConfidences, adjustedConfidence);

    return {
      adjustmentId: `adj-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      targetScenario: scenario,
      adjustmentType,
      originalConfidence: averageOriginalConfidence,
      adjustedConfidence,
      adjustmentFactor,
      basedOnOutcomes: outcomes.length,
      effectiveDate: new Date(),
      expirationDate: new Date(Date.now() + (90 * 24 * 60 * 60 * 1000)), // 90 days
      validationMetrics,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  /**
   * Generate confidence adjustments based on recognized patterns
   */
  private async generatePatternBasedAdjustments(patterns: RecognizedPattern[]): Promise<ConfidenceAdjustment[]> {
    const adjustments: ConfidenceAdjustment[] = [];

    for (const pattern of patterns) {
      if (pattern.confidence < 0.7) continue; // Only use high-confidence patterns

      let adjustmentType: ConfidenceAdjustment['adjustmentType'];
      let adjustmentFactor: number;

      switch (pattern.patternType) {
        case 'SUCCESS':
          if (pattern.outcomes.averageSuccessScore > 0.8) {
            adjustmentType = 'INCREASE';
            adjustmentFactor = 1.2;
          } else {
            continue;
          }
          break;

        case 'FAILURE':
          if (pattern.outcomes.averageSuccessScore < 0.3) {
            adjustmentType = 'DECREASE';
            adjustmentFactor = 0.7;
          } else {
            continue;
          }
          break;

        default:
          continue;
      }

      const scenario = this.extractScenarioFromPattern(pattern);
      const validationMetrics = this.estimateValidationMetrics(pattern);

      const adjustment: ConfidenceAdjustment = {
        adjustmentId: `pattern-adj-${pattern.patternId}`,
        targetScenario: scenario,
        adjustmentType,
        originalConfidence: 0.5, // Default baseline
        adjustedConfidence: 0.5 * adjustmentFactor,
        adjustmentFactor,
        basedOnOutcomes: pattern.outcomes.sampleSize,
        effectiveDate: new Date(),
        expirationDate: new Date(Date.now() + (60 * 24 * 60 * 60 * 1000)), // 60 days
        validationMetrics,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      adjustments.push(adjustment);
      await this.storeAdjustment(adjustment);
    }

    return adjustments;
  }

  /**
   * Apply confidence adjustments to a new decision
   */
  async applyConfidenceAdjustments(decision: Decision): Promise<number> {
    let adjustedConfidence = decision.confidenceScore;

    // Get applicable adjustments
    const applicableAdjustments = await this.getApplicableAdjustments(decision);

    for (const adjustment of applicableAdjustments) {
      // Apply adjustment with decay based on age
      const ageInDays = (Date.now() - adjustment.effectiveDate.getTime()) / (1000 * 60 * 60 * 24);
      const decayFactor = Math.max(0.5, 1 - (ageInDays / 90)); // Decay over 90 days

      const weightedAdjustmentFactor = 1 + ((adjustment.adjustmentFactor - 1) * decayFactor);
      adjustedConfidence *= weightedAdjustmentFactor;
    }

    // Ensure confidence stays within bounds
    return Math.max(0.05, Math.min(0.95, adjustedConfidence));
  }

  /**
   * Update confidence model based on new adjustments
   */
  async updateConfidenceModel(adjustments: ConfidenceAdjustment[]): Promise<ConfidenceModel> {
    const existingModel = await this.getConfidenceModel('DECISION_CONFIDENCE');
    
    const updatedModel: ConfidenceModel = {
      modelId: existingModel?.modelId || 'decision-confidence-v1',
      modelType: 'DECISION_CONFIDENCE',
      baseWeights: existingModel?.baseWeights || this.getDefaultBaseWeights(),
      adjustmentFactors: this.calculateAdjustmentFactors(adjustments),
      scenarioAdjustments: adjustments,
      lastUpdated: new Date(),
      version: this.incrementVersion(existingModel?.version || '1.0.0'),
      performanceMetrics: await this.calculateModelPerformanceMetrics(adjustments),
    };

    await this.storeConfidenceModel(updatedModel);
    return updatedModel;
  }

  /**
   * Validate confidence adjustments against recent outcomes
   */
  async validateAdjustments(adjustments: ConfidenceAdjustment[]): Promise<ValidationMetrics[]> {
    const validationResults: ValidationMetrics[] = [];

    for (const adjustment of adjustments) {
      // Get recent outcomes that match the adjustment scenario
      const recentOutcomes = await this.getRecentOutcomesForScenario(adjustment.targetScenario);
      
      if (recentOutcomes.length < 5) continue; // Need minimum sample size

      const originalConfidences = await this.getOriginalConfidences(recentOutcomes.map(o => o.decisionId));
      const adjustedConfidences = originalConfidences.map(conf => conf * adjustment.adjustmentFactor);

      const beforeMetrics = this.calculatePerformanceMetrics(recentOutcomes, originalConfidences);
      const afterMetrics = this.calculatePerformanceMetrics(recentOutcomes, adjustedConfidences);

      const validationMetrics: ValidationMetrics = {
        beforeAdjustment: beforeMetrics,
        afterAdjustment: afterMetrics,
        improvement: ((afterMetrics.f1Score - beforeMetrics.f1Score) / beforeMetrics.f1Score) * 100,
        statisticalSignificance: this.calculateStatisticalSignificance(beforeMetrics, afterMetrics, recentOutcomes.length),
        sampleSize: recentOutcomes.length,
      };

      validationResults.push(validationMetrics);

      // Update adjustment with validation results
      adjustment.validationMetrics = validationMetrics;
      await this.updateAdjustment(adjustment);
    }

    return validationResults;
  }

  /**
   * Helper methods
   */
  private groupOutcomesByScenario(outcomes: OutcomeMetrics[]): Map<string, OutcomeMetrics[]> {
    const groups = new Map<string, OutcomeMetrics[]>();

    outcomes.forEach(outcome => {
      const scenarioKey = this.generateScenarioKey(outcome);
      if (!groups.has(scenarioKey)) {
        groups.set(scenarioKey, []);
      }
      groups.get(scenarioKey)!.push(outcome);
    });

    return groups;
  }

  private generateScenarioKey(outcome: OutcomeMetrics): string {
    const resourceType = this.inferResourceType(outcome.resourceId);
    const cpuRange = this.getCpuRange(outcome.preActionMetrics.cpuUtilization);
    
    return `${outcome.actionType}|${resourceType}|${cpuRange}`;
  }

  private parseScenarioKey(scenarioKey: string): ScenarioDefinition {
    const [actionType, resourceType, cpuRange] = scenarioKey.split('|');
    
    return {
      actionType,
      resourceType,
      conditions: {
        cpuRange,
      },
      contextFactors: [resourceType, cpuRange],
    };
  }

  private extractScenarioFromPattern(pattern: RecognizedPattern): ScenarioDefinition {
    const actionTypeCondition = pattern.conditions.find(c => c.field === 'actionType');
    const resourceTypeCondition = pattern.conditions.find(c => c.field === 'resourceType');

    return {
      actionType: actionTypeCondition?.value || 'UNKNOWN',
      resourceType: resourceTypeCondition?.value,
      conditions: pattern.conditions.reduce((acc, condition) => {
        acc[condition.field] = condition.value;
        return acc;
      }, {} as Record<string, any>),
      contextFactors: pattern.conditions.map(c => c.field),
    };
  }

  private async getOriginalConfidences(decisionIds: string[]): Promise<number[]> {
    const confidences: number[] = [];

    // This would typically query the decisions table
    // For now, return mock data
    return decisionIds.map(() => 0.7 + (Math.random() * 0.2)); // Mock confidence scores
  }

  private calculateValidationMetrics(
    outcomes: OutcomeMetrics[],
    originalConfidences: number[],
    adjustedConfidence: number
  ): ValidationMetrics {
    const beforeMetrics = this.calculatePerformanceMetrics(outcomes, originalConfidences);
    const adjustedConfidences = originalConfidences.map(() => adjustedConfidence);
    const afterMetrics = this.calculatePerformanceMetrics(outcomes, adjustedConfidences);

    return {
      beforeAdjustment: beforeMetrics,
      afterAdjustment: afterMetrics,
      improvement: ((afterMetrics.f1Score - beforeMetrics.f1Score) / beforeMetrics.f1Score) * 100,
      statisticalSignificance: this.calculateStatisticalSignificance(beforeMetrics, afterMetrics, outcomes.length),
      sampleSize: outcomes.length,
    };
  }

  private calculatePerformanceMetrics(outcomes: OutcomeMetrics[], confidences: number[]): PerformanceMetrics {
    const threshold = 0.5; // Confidence threshold for positive prediction
    
    let truePositives = 0;
    let falsePositives = 0;
    let trueNegatives = 0;
    let falseNegatives = 0;
    let calibrationError = 0;

    outcomes.forEach((outcome, index) => {
      const predicted = confidences[index] > threshold;
      const actual = outcome.successScore > 0.5;

      if (predicted && actual) truePositives++;
      else if (predicted && !actual) falsePositives++;
      else if (!predicted && !actual) trueNegatives++;
      else if (!predicted && actual) falseNegatives++;

      // Calibration error
      calibrationError += Math.abs(confidences[index] - outcome.successScore);
    });

    const precision = truePositives / (truePositives + falsePositives) || 0;
    const recall = truePositives / (truePositives + falseNegatives) || 0;
    const accuracy = (truePositives + trueNegatives) / outcomes.length;
    const f1Score = 2 * (precision * recall) / (precision + recall) || 0;
    const calibration = 1 - (calibrationError / outcomes.length); // Higher is better

    return {
      accuracy,
      precision,
      recall,
      f1Score,
      calibration,
    };
  }

  private estimateValidationMetrics(pattern: RecognizedPattern): ValidationMetrics {
    // Estimate validation metrics based on pattern characteristics
    const baseAccuracy = pattern.outcomes.averageSuccessScore;
    const improvement = pattern.confidence * 10; // Rough estimate

    const beforeMetrics: PerformanceMetrics = {
      accuracy: baseAccuracy,
      precision: baseAccuracy,
      recall: baseAccuracy,
      f1Score: baseAccuracy,
      calibration: 0.7,
    };

    const afterMetrics: PerformanceMetrics = {
      accuracy: Math.min(0.95, baseAccuracy * 1.1),
      precision: Math.min(0.95, baseAccuracy * 1.1),
      recall: Math.min(0.95, baseAccuracy * 1.1),
      f1Score: Math.min(0.95, baseAccuracy * 1.1),
      calibration: Math.min(0.95, 0.7 * 1.2),
    };

    return {
      beforeAdjustment: beforeMetrics,
      afterAdjustment: afterMetrics,
      improvement,
      statisticalSignificance: pattern.confidence,
      sampleSize: pattern.outcomes.sampleSize,
    };
  }

  private async getApplicableAdjustments(decision: Decision): Promise<ConfidenceAdjustment[]> {
    // This would query the adjustments table for applicable adjustments
    // For now, return empty array
    return [];
  }

  private async getRecentOutcomesForScenario(scenario: ScenarioDefinition): Promise<OutcomeMetrics[]> {
    // This would query recent outcomes matching the scenario
    // For now, return empty array
    return [];
  }

  private calculateStatisticalSignificance(
    beforeMetrics: PerformanceMetrics,
    afterMetrics: PerformanceMetrics,
    sampleSize: number
  ): number {
    // Simplified statistical significance calculation
    const effectSize = Math.abs(afterMetrics.f1Score - beforeMetrics.f1Score);
    const standardError = Math.sqrt(2 / sampleSize);
    const zScore = effectSize / standardError;
    
    // Convert z-score to p-value approximation
    return Math.max(0, Math.min(1, 1 - (zScore / 3))); // Simplified
  }

  private getDefaultBaseWeights(): Record<string, number> {
    return {
      actionType: 0.3,
      resourceType: 0.2,
      riskLevel: 0.25,
      historicalSuccess: 0.15,
      resourceUtilization: 0.1,
    };
  }

  private calculateAdjustmentFactors(adjustments: ConfidenceAdjustment[]): Record<string, number> {
    const factors: Record<string, number> = {};

    adjustments.forEach(adjustment => {
      const key = `${adjustment.targetScenario.actionType}_${adjustment.targetScenario.resourceType}`;
      factors[key] = adjustment.adjustmentFactor;
    });

    return factors;
  }

  private incrementVersion(currentVersion: string): string {
    const parts = currentVersion.split('.');
    const patch = parseInt(parts[2]) + 1;
    return `${parts[0]}.${parts[1]}.${patch}`;
  }

  private async calculateModelPerformanceMetrics(adjustments: ConfidenceAdjustment[]): Promise<PerformanceMetrics> {
    // Calculate aggregate performance metrics across all adjustments
    if (adjustments.length === 0) {
      return {
        accuracy: 0.7,
        precision: 0.7,
        recall: 0.7,
        f1Score: 0.7,
        calibration: 0.7,
      };
    }

    const avgAccuracy = adjustments.reduce((sum, adj) => sum + adj.validationMetrics.afterAdjustment.accuracy, 0) / adjustments.length;
    const avgPrecision = adjustments.reduce((sum, adj) => sum + adj.validationMetrics.afterAdjustment.precision, 0) / adjustments.length;
    const avgRecall = adjustments.reduce((sum, adj) => sum + adj.validationMetrics.afterAdjustment.recall, 0) / adjustments.length;
    const avgF1Score = adjustments.reduce((sum, adj) => sum + adj.validationMetrics.afterAdjustment.f1Score, 0) / adjustments.length;
    const avgCalibration = adjustments.reduce((sum, adj) => sum + adj.validationMetrics.afterAdjustment.calibration, 0) / adjustments.length;

    return {
      accuracy: avgAccuracy,
      precision: avgPrecision,
      recall: avgRecall,
      f1Score: avgF1Score,
      calibration: avgCalibration,
    };
  }

  private inferResourceType(resourceId: string): string {
    if (resourceId.startsWith('i-')) return 'EC2';
    if (resourceId.startsWith('db-')) return 'RDS';
    if (resourceId.startsWith('vol-')) return 'EBS';
    return 'Unknown';
  }

  private getCpuRange(cpuUtilization: number): string {
    if (cpuUtilization < 20) return 'LOW';
    if (cpuUtilization < 50) return 'MEDIUM';
    if (cpuUtilization < 80) return 'HIGH';
    return 'VERY_HIGH';
  }

  /**
   * Storage methods
   */
  private async storeAdjustment(adjustment: ConfidenceAdjustment): Promise<void> {
    try {
      const item = {
        adjustmentId: adjustment.adjustmentId,
        targetScenario: adjustment.targetScenario,
        adjustmentType: adjustment.adjustmentType,
        originalConfidence: adjustment.originalConfidence,
        adjustedConfidence: adjustment.adjustedConfidence,
        adjustmentFactor: adjustment.adjustmentFactor,
        basedOnOutcomes: adjustment.basedOnOutcomes,
        effectiveDate: adjustment.effectiveDate.toISOString(),
        expirationDate: adjustment.expirationDate?.toISOString(),
        validationMetrics: adjustment.validationMetrics,
        createdAt: adjustment.createdAt.toISOString(),
        updatedAt: adjustment.updatedAt.toISOString(),
        ttl: adjustment.expirationDate ? Math.floor(adjustment.expirationDate.getTime() / 1000) : undefined,
      };

      await this.docClient.send(new PutCommand({
        TableName: this.adjustmentsTableName,
        Item: item,
      }));
    } catch (error) {
      console.error('Error storing confidence adjustment:', error);
    }
  }

  private async updateAdjustment(adjustment: ConfidenceAdjustment): Promise<void> {
    try {
      await this.docClient.send(new UpdateCommand({
        TableName: this.adjustmentsTableName,
        Key: { adjustmentId: adjustment.adjustmentId },
        UpdateExpression: 'SET validationMetrics = :validationMetrics, updatedAt = :updatedAt',
        ExpressionAttributeValues: {
          ':validationMetrics': adjustment.validationMetrics,
          ':updatedAt': adjustment.updatedAt.toISOString(),
        },
      }));
    } catch (error) {
      console.error('Error updating confidence adjustment:', error);
    }
  }

  private async storeConfidenceModel(model: ConfidenceModel): Promise<void> {
    try {
      const item = {
        modelId: model.modelId,
        modelType: model.modelType,
        baseWeights: model.baseWeights,
        adjustmentFactors: model.adjustmentFactors,
        scenarioAdjustments: model.scenarioAdjustments.map(adj => ({
          ...adj,
          effectiveDate: adj.effectiveDate.toISOString(),
          expirationDate: adj.expirationDate?.toISOString(),
          createdAt: adj.createdAt.toISOString(),
          updatedAt: adj.updatedAt.toISOString(),
        })),
        lastUpdated: model.lastUpdated.toISOString(),
        version: model.version,
        performanceMetrics: model.performanceMetrics,
      };

      await this.docClient.send(new PutCommand({
        TableName: this.modelsTableName,
        Item: item,
      }));
    } catch (error) {
      console.error('Error storing confidence model:', error);
    }
  }

  private async getConfidenceModel(modelType: string): Promise<ConfidenceModel | null> {
    try {
      const response = await this.docClient.send(new QueryCommand({
        TableName: this.modelsTableName,
        KeyConditionExpression: 'modelType = :modelType',
        ExpressionAttributeValues: {
          ':modelType': modelType,
        },
        ScanIndexForward: false,
        Limit: 1,
      }));

      if (!response.Items || response.Items.length === 0) {
        return null;
      }

      const item = response.Items[0];
      return {
        modelId: item.modelId,
        modelType: item.modelType,
        baseWeights: item.baseWeights,
        adjustmentFactors: item.adjustmentFactors,
        scenarioAdjustments: item.scenarioAdjustments.map((adj: any) => ({
          ...adj,
          effectiveDate: new Date(adj.effectiveDate),
          expirationDate: adj.expirationDate ? new Date(adj.expirationDate) : undefined,
          createdAt: new Date(adj.createdAt),
          updatedAt: new Date(adj.updatedAt),
        })),
        lastUpdated: new Date(item.lastUpdated),
        version: item.version,
        performanceMetrics: item.performanceMetrics,
      };
    } catch (error) {
      console.error('Error getting confidence model:', error);
      return null;
    }
  }
}