import { OutcomeTracker } from './outcome-tracker';
import { CostSavingsCalculator } from './cost-savings-calculator';
import { PerformanceImpactAssessor } from './performance-impact-assessor';
import { HistoricalAnalysisService } from './historical-analysis';
import { PatternRecognitionService } from './pattern-recognition';
import { ConfidenceAdjustmentService } from './confidence-adjustment';
import { AdaptiveDecisionEngine } from './adaptive-decision-engine';
import { KnowledgeSharingService } from './knowledge-sharing';
import { Decision } from '../../types';

export interface LearningOrchestrationEvent {
  action: 'TRACK_OUTCOME' | 'ANALYZE_PATTERNS' | 'UPDATE_MODELS' | 'SHARE_KNOWLEDGE' | 'GENERATE_INSIGHTS';
  decisionId?: string;
  outcomeId?: string;
  environment?: string;
  timeRange?: {
    start: string;
    end: string;
  };
  parameters?: Record<string, any>;
}

export interface LearningInsights {
  totalOutcomes: number;
  successRate: number;
  totalCostSavings: number;
  averagePerformanceScore: number;
  patternsIdentified: number;
  confidenceAdjustments: number;
  knowledgeShared: number;
  recommendations: string[];
  keyFindings: string[];
  nextActions: string[];
}

export class LearningOrchestrator {
  private outcomeTracker: OutcomeTracker;
  private costCalculator: CostSavingsCalculator;
  private performanceAssessor: PerformanceImpactAssessor;
  private historicalAnalysis: HistoricalAnalysisService;
  private patternRecognition: PatternRecognitionService;
  private confidenceAdjustment: ConfidenceAdjustmentService;
  private adaptiveEngine: AdaptiveDecisionEngine;
  private knowledgeSharing: KnowledgeSharingService;

  constructor() {
    this.outcomeTracker = new OutcomeTracker();
    this.costCalculator = new CostSavingsCalculator();
    this.performanceAssessor = new PerformanceImpactAssessor();
    this.historicalAnalysis = new HistoricalAnalysisService();
    this.patternRecognition = new PatternRecognitionService();
    this.confidenceAdjustment = new ConfidenceAdjustmentService();
    this.adaptiveEngine = new AdaptiveDecisionEngine();
    this.knowledgeSharing = new KnowledgeSharingService();
  }

  /**
   * Main orchestration method for learning workflows
   */
  async orchestrateLearning(event: LearningOrchestrationEvent): Promise<any> {
    try {
      switch (event.action) {
        case 'TRACK_OUTCOME':
          return await this.handleOutcomeTracking(event);

        case 'ANALYZE_PATTERNS':
          return await this.handlePatternAnalysis(event);

        case 'UPDATE_MODELS':
          return await this.handleModelUpdates(event);

        case 'SHARE_KNOWLEDGE':
          return await this.handleKnowledgeSharing(event);

        case 'GENERATE_INSIGHTS':
          return await this.handleInsightGeneration(event);

        default:
          throw new Error(`Unknown action: ${event.action}`);
      }
    } catch (error) {
      console.error('Error in learning orchestration:', error);
      throw error;
    }
  }

  /**
   * Handle outcome tracking workflow
   */
  private async handleOutcomeTracking(event: LearningOrchestrationEvent): Promise<any> {
    if (!event.decisionId) {
      throw new Error('Decision ID is required for outcome tracking');
    }

    if (event.outcomeId) {
      // Complete existing outcome tracking
      const completedOutcome = await this.outcomeTracker.completeOutcomeTracking(event.outcomeId);
      
      // Generate cost savings analysis
      const decision = { 
        decisionId: event.decisionId,
        executedAt: completedOutcome.executedAt,
        estimatedSavings: completedOutcome.costImpact.estimatedSavings,
        recommendationType: completedOutcome.actionType,
        resourceId: completedOutcome.resourceId
      } as Decision;

      const costAnalysis = await this.costCalculator.calculateCostSavings(decision);
      
      // Generate performance impact assessment
      const performanceAssessment = await this.performanceAssessor.assessPerformanceImpact(decision);

      return {
        outcome: completedOutcome,
        costAnalysis,
        performanceAssessment,
        message: 'Outcome tracking completed with detailed analysis',
      };
    } else {
      // Start new outcome tracking
      const outcomeId = await this.outcomeTracker.startOutcomeTracking(event.decisionId);
      
      return {
        outcomeId,
        message: 'Outcome tracking started',
      };
    }
  }

  /**
   * Handle pattern analysis workflow
   */
  private async handlePatternAnalysis(event: LearningOrchestrationEvent): Promise<any> {
    const timeRange = event.timeRange || {
      start: new Date(Date.now() - (30 * 24 * 60 * 60 * 1000)).toISOString(), // 30 days ago
      end: new Date().toISOString(),
    };

    // Generate historical analysis
    const analysis = await this.historicalAnalysis.generateHistoricalAnalysis(
      new Date(timeRange.start),
      new Date(timeRange.end),
      event.parameters?.resourceType,
      event.parameters?.actionType
    );

    // Get outcomes for pattern recognition
    const outcomes = await this.getOutcomesForPeriod(
      new Date(timeRange.start),
      new Date(timeRange.end)
    );

    // Recognize patterns
    const patterns = await this.patternRecognition.recognizePatterns(outcomes);

    // Generate model improvements
    const improvements = await this.patternRecognition.generateModelImprovements(patterns);

    return {
      analysis,
      patterns: patterns.length,
      improvements: improvements.length,
      insights: analysis.insights,
      recommendations: analysis.recommendations,
      message: 'Pattern analysis completed',
    };
  }

  /**
   * Handle model updates workflow
   */
  private async handleModelUpdates(event: LearningOrchestrationEvent): Promise<any> {
    const timeRange = event.timeRange || {
      start: new Date(Date.now() - (14 * 24 * 60 * 60 * 1000)).toISOString(), // 14 days ago
      end: new Date().toISOString(),
    };

    // Get recent outcomes
    const outcomes = await this.getOutcomesForPeriod(
      new Date(timeRange.start),
      new Date(timeRange.end)
    );

    // Get recent patterns
    const patterns = await this.patternRecognition.recognizePatterns(outcomes);

    // Adjust confidence scores
    const confidenceAdjustments = await this.confidenceAdjustment.adjustConfidenceScores(outcomes, patterns);

    // Update adaptive decision making
    await this.adaptiveEngine.adaptDecisionMaking(outcomes, patterns, confidenceAdjustments);

    // Validate adjustments
    const validationResults = await this.confidenceAdjustment.validateAdjustments(confidenceAdjustments);

    return {
      confidenceAdjustments: confidenceAdjustments.length,
      validationResults: validationResults.length,
      averageImprovement: validationResults.length > 0 
        ? validationResults.reduce((sum, v) => sum + v.improvement, 0) / validationResults.length
        : 0,
      message: 'Model updates completed',
    };
  }

  /**
   * Handle knowledge sharing workflow
   */
  private async handleKnowledgeSharing(event: LearningOrchestrationEvent): Promise<any> {
    if (!event.environment) {
      throw new Error('Environment is required for knowledge sharing');
    }

    const timeRange = event.timeRange || {
      start: new Date(Date.now() - (30 * 24 * 60 * 60 * 1000)).toISOString(), // 30 days ago
      end: new Date().toISOString(),
    };

    // Get patterns and knowledge for the environment
    const outcomes = await this.getOutcomesForPeriod(
      new Date(timeRange.start),
      new Date(timeRange.end)
    );

    const patterns = await this.patternRecognition.recognizePatterns(outcomes);
    const knowledgeBase = await this.getKnowledgeBase(event.environment);

    // Share knowledge across similar environments
    const sharedKnowledge = await this.knowledgeSharing.shareKnowledgeAcrossEnvironments(
      event.environment,
      patterns,
      knowledgeBase
    );

    // Generate recommendations for other environments
    const recommendations = await this.knowledgeSharing.generateKnowledgeRecommendations(event.environment);

    return {
      sharedKnowledge: sharedKnowledge.length,
      recommendations: recommendations.length,
      targetEnvironments: [...new Set(sharedKnowledge.flatMap(k => k.targetEnvironments))],
      message: 'Knowledge sharing completed',
    };
  }

  /**
   * Handle insight generation workflow
   */
  private async handleInsightGeneration(event: LearningOrchestrationEvent): Promise<LearningInsights> {
    const timeRange = event.timeRange || {
      start: new Date(Date.now() - (30 * 24 * 60 * 60 * 1000)).toISOString(), // 30 days ago
      end: new Date().toISOString(),
    };

    // Get comprehensive data
    const outcomes = await this.getOutcomesForPeriod(
      new Date(timeRange.start),
      new Date(timeRange.end)
    );

    const analysis = await this.historicalAnalysis.generateHistoricalAnalysis(
      new Date(timeRange.start),
      new Date(timeRange.end)
    );

    const patterns = await this.patternRecognition.recognizePatterns(outcomes);

    // Calculate key metrics
    const totalOutcomes = outcomes.length;
    const successRate = outcomes.filter(o => o.successScore > 0.5).length / totalOutcomes * 100;
    const totalCostSavings = outcomes.reduce((sum, o) => sum + (o.costImpact.actualSavings || 0), 0);
    const averagePerformanceScore = outcomes.reduce((sum, o) => sum + o.successScore, 0) / totalOutcomes * 100;

    // Generate insights
    const keyFindings = this.generateKeyFindings(analysis, patterns, outcomes);
    const recommendations = this.generateRecommendations(analysis, patterns);
    const nextActions = this.generateNextActions(analysis, patterns);

    return {
      totalOutcomes,
      successRate,
      totalCostSavings,
      averagePerformanceScore,
      patternsIdentified: patterns.length,
      confidenceAdjustments: 0, // Would be calculated from recent adjustments
      knowledgeShared: 0, // Would be calculated from recent sharing activities
      recommendations,
      keyFindings,
      nextActions,
    };
  }

  /**
   * Comprehensive learning cycle - runs all learning processes
   */
  async runComprehensiveLearningCycle(environment?: string): Promise<LearningInsights> {
    console.log('Starting comprehensive learning cycle...');

    const timeRange = {
      start: new Date(Date.now() - (30 * 24 * 60 * 60 * 1000)).toISOString(),
      end: new Date().toISOString(),
    };

    try {
      // Step 1: Analyze patterns
      console.log('Step 1: Analyzing patterns...');
      const patternAnalysis = await this.handlePatternAnalysis({ 
        action: 'ANALYZE_PATTERNS', 
        timeRange 
      });

      // Step 2: Update models
      console.log('Step 2: Updating models...');
      const modelUpdates = await this.handleModelUpdates({ 
        action: 'UPDATE_MODELS', 
        timeRange 
      });

      // Step 3: Share knowledge (if environment specified)
      let knowledgeSharing = null;
      if (environment) {
        console.log('Step 3: Sharing knowledge...');
        knowledgeSharing = await this.handleKnowledgeSharing({ 
          action: 'SHARE_KNOWLEDGE', 
          environment, 
          timeRange 
        });
      }

      // Step 4: Generate comprehensive insights
      console.log('Step 4: Generating insights...');
      const insights = await this.handleInsightGeneration({ 
        action: 'GENERATE_INSIGHTS', 
        timeRange 
      });

      // Enhance insights with cycle results
      insights.patternsIdentified = patternAnalysis.patterns;
      insights.confidenceAdjustments = modelUpdates.confidenceAdjustments;
      insights.knowledgeShared = knowledgeSharing?.sharedKnowledge || 0;

      console.log('Comprehensive learning cycle completed successfully');
      return insights;

    } catch (error) {
      console.error('Error in comprehensive learning cycle:', error);
      throw error;
    }
  }

  /**
   * Helper methods
   */
  private async getOutcomesForPeriod(startDate: Date, endDate: Date): Promise<any[]> {
    // This would typically query the outcomes table
    // For now, return empty array as placeholder
    return [];
  }

  private async getKnowledgeBase(environment: string): Promise<any[]> {
    // This would typically query the knowledge base
    // For now, return empty array as placeholder
    return [];
  }

  private generateKeyFindings(analysis: any, patterns: any[], outcomes: any[]): string[] {
    const findings: string[] = [];

    if (analysis.overallSuccessRate > 80) {
      findings.push(`High success rate of ${analysis.overallSuccessRate.toFixed(1)}% indicates effective decision-making`);
    } else if (analysis.overallSuccessRate < 60) {
      findings.push(`Low success rate of ${analysis.overallSuccessRate.toFixed(1)}% suggests need for model improvements`);
    }

    if (analysis.totalCostSavings > 1000) {
      findings.push(`Significant cost savings of $${analysis.totalCostSavings.toFixed(2)} achieved`);
    } else if (analysis.totalCostSavings < 0) {
      findings.push(`Net cost increase of $${Math.abs(analysis.totalCostSavings).toFixed(2)} requires attention`);
    }

    const successPatterns = patterns.filter(p => p.patternType === 'SUCCESS').length;
    const failurePatterns = patterns.filter(p => p.patternType === 'FAILURE').length;

    if (successPatterns > failurePatterns) {
      findings.push(`More success patterns (${successPatterns}) than failure patterns (${failurePatterns}) identified`);
    } else if (failurePatterns > successPatterns) {
      findings.push(`High number of failure patterns (${failurePatterns}) requires investigation`);
    }

    return findings;
  }

  private generateRecommendations(analysis: any, patterns: any[]): string[] {
    const recommendations: string[] = [];

    // Add analysis recommendations
    if (analysis.recommendations) {
      recommendations.push(...analysis.recommendations);
    }

    // Add pattern-based recommendations
    patterns.forEach(pattern => {
      if (pattern.recommendedActions && pattern.confidence > 0.8) {
        recommendations.push(...pattern.recommendedActions);
      }
    });

    // Remove duplicates and limit to top 10
    return [...new Set(recommendations)].slice(0, 10);
  }

  private generateNextActions(analysis: any, patterns: any[]): string[] {
    const actions: string[] = [];

    if (analysis.overallSuccessRate < 70) {
      actions.push('Review and improve decision-making algorithms');
    }

    if (analysis.totalCostSavings < 0) {
      actions.push('Investigate cost optimization strategies');
    }

    const highConfidencePatterns = patterns.filter(p => p.confidence > 0.9);
    if (highConfidencePatterns.length > 0) {
      actions.push('Implement high-confidence patterns in decision engine');
    }

    const failurePatterns = patterns.filter(p => p.patternType === 'FAILURE');
    if (failurePatterns.length > 0) {
      actions.push('Address identified failure patterns');
    }

    actions.push('Continue monitoring and data collection');
    actions.push('Schedule next learning cycle in 7 days');

    return actions;
  }
}

// Lambda handler
export const handler = async (event: LearningOrchestrationEvent) => {
  const orchestrator = new LearningOrchestrator();

  try {
    const result = await orchestrator.orchestrateLearning(event);
    
    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        result,
        timestamp: new Date().toISOString(),
      }),
    };
  } catch (error) {
    console.error('Error in learning orchestration handler:', error);
    
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
      }),
    };
  }
};

// Scheduled handler for comprehensive learning cycles
export const scheduledHandler = async (event: any) => {
  const orchestrator = new LearningOrchestrator();

  try {
    console.log('Starting scheduled comprehensive learning cycle');
    
    const insights = await orchestrator.runComprehensiveLearningCycle();
    
    console.log('Scheduled learning cycle completed:', insights);
    
    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        insights,
        timestamp: new Date().toISOString(),
      }),
    };
  } catch (error) {
    console.error('Error in scheduled learning cycle:', error);
    
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
      }),
    };
  }
};