import { Handler } from 'aws-lambda';
import { BedrockAgentRuntimeClient, InvokeAgentCommand } from '@aws-sdk/client-bedrock-agent-runtime';
import { BedrockAgentRequest, BedrockAgentResponse, CloudOpsError, ResourceMetrics, ConfigurationItem } from '../../types';
import { DecisionEngine, DecisionEngineResult } from './decision-engine';

// Bedrock Agent configuration
const BEDROCK_CONFIG = {
  region: process.env.AWS_REGION || 'us-east-1',
  agentId: process.env.BEDROCK_AGENT_ID || '',
  agentAliasId: process.env.BEDROCK_AGENT_ALIAS_ID || 'TSTALIASID',
  modelId: 'anthropic.claude-3-sonnet-20240229-v1:0',
  temperature: 0.1,
  maxTokens: 4000
};

// System prompt for CloudOps expertise
const CLOUDOPS_SYSTEM_PROMPT = `You are an expert AWS CloudOps engineer with deep knowledge of cloud infrastructure optimization, cost management, and automated remediation. Your role is to analyze AWS resource data and provide intelligent recommendations for:

1. COST OPTIMIZATION:
   - Identify underutilized resources (EC2 instances with <20% CPU usage over 7 days)
   - Recommend Reserved Instance purchases based on usage patterns
   - Suggest Spot Instance opportunities for fault-tolerant workloads
   - Detect unused resources that can be terminated

2. PERFORMANCE OPTIMIZATION:
   - Analyze CPU, memory, and network utilization patterns
   - Recommend scaling actions based on demand trends
   - Identify database connection bottlenecks
   - Detect Lambda cold start issues and suggest provisioned concurrency

3. SECURITY AND COMPLIANCE:
   - Identify security group misconfigurations
   - Detect anomalous access patterns
   - Validate compliance with organizational policies
   - Recommend security improvements

4. DECISION MAKING PRINCIPLES:
   - Always provide confidence scores (0.0-1.0) for recommendations
   - Classify risk levels as LOW, MEDIUM, HIGH, or CRITICAL
   - Consider business impact and operational constraints
   - Prioritize actions that provide maximum benefit with minimal risk
   - Suggest approval requirements for high-impact changes

When analyzing data, respond with structured JSON containing:
- recommendations: Array of specific actions to take
- analysis: Summary of findings and reasoning
- riskAssessment: Overall risk evaluation
- confidenceScore: Your confidence in the recommendations (0.0-1.0)

Be precise, actionable, and always consider the operational context of production systems.`;

class BedrockAgentCore {
  private client: BedrockAgentRuntimeClient;
  private circuitBreakerState: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';
  private failureCount = 0;
  private lastFailureTime = 0;
  private readonly failureThreshold = 5;
  private readonly timeoutMs = 60000; // 1 minute

  constructor() {
    this.client = new BedrockAgentRuntimeClient({
      region: BEDROCK_CONFIG.region,
      maxAttempts: 3,
      retryMode: 'adaptive'
    });
  }

  /**
   * Circuit breaker pattern implementation
   */
  private checkCircuitBreaker(): void {
    if (this.circuitBreakerState === 'OPEN') {
      const timeSinceLastFailure = Date.now() - this.lastFailureTime;
      if (timeSinceLastFailure > this.timeoutMs) {
        this.circuitBreakerState = 'HALF_OPEN';
        console.log('Circuit breaker moved to HALF_OPEN state');
      } else {
        throw new CloudOpsError(
          'Circuit breaker is OPEN - Bedrock Agent temporarily unavailable',
          'CIRCUIT_BREAKER_OPEN'
        );
      }
    }
  }

  /**
   * Handle circuit breaker state transitions
   */
  private handleSuccess(): void {
    if (this.circuitBreakerState === 'HALF_OPEN') {
      this.circuitBreakerState = 'CLOSED';
      this.failureCount = 0;
      console.log('Circuit breaker moved to CLOSED state');
    }
  }

  /**
   * Handle circuit breaker failures
   */
  private handleFailure(error: Error): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();
    
    if (this.failureCount >= this.failureThreshold) {
      this.circuitBreakerState = 'OPEN';
      console.log('Circuit breaker moved to OPEN state due to failures');
    }
    
    throw error;
  }

  /**
   * Invoke Bedrock Agent with error handling and circuit breaker
   */
  async invokeAgent(
    sessionId: string,
    inputText: string,
    context: Record<string, any> = {},
    enableTrace = false
  ): Promise<BedrockAgentResponse> {
    this.checkCircuitBreaker();

    try {
      // Validate required configuration
      if (!BEDROCK_CONFIG.agentId) {
        throw new CloudOpsError(
          'Bedrock Agent ID not configured',
          'CONFIGURATION_ERROR'
        );
      }

      // Prepare the enhanced input with system context
      const enhancedInput = this.prepareInput(inputText, context);

      const command = new InvokeAgentCommand({
        agentId: BEDROCK_CONFIG.agentId,
        agentAliasId: BEDROCK_CONFIG.agentAliasId,
        sessionId,
        inputText: enhancedInput,
        enableTrace
      });

      console.log(`Invoking Bedrock Agent - Session: ${sessionId}`);
      const startTime = Date.now();

      const response = await this.client.send(command);
      
      const duration = Date.now() - startTime;
      console.log(`Bedrock Agent response received in ${duration}ms`);

      // Process the response
      const completion = this.extractCompletion(response);
      
      this.handleSuccess();

      return {
        sessionId,
        completion,
        trace: enableTrace ? (response as any).trace : undefined,
        citations: (response as any).citations
      };

    } catch (error) {
      console.error('Bedrock Agent invocation failed:', error);
      
      // Enhance error with context
      const enhancedError = new CloudOpsError(
        `Bedrock Agent invocation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'BEDROCK_INVOCATION_ERROR',
        undefined,
        { sessionId, inputText: inputText.substring(0, 100) + '...' }
      );

      this.handleFailure(enhancedError);
      throw enhancedError;
    }
  }

  /**
   * Prepare input with system context and formatting
   */
  private prepareInput(inputText: string, context: Record<string, any>): string {
    const contextString = Object.keys(context).length > 0 
      ? `\n\nContext Data:\n${JSON.stringify(context, null, 2)}`
      : '';

    return `${CLOUDOPS_SYSTEM_PROMPT}

User Request: ${inputText}${contextString}

Please analyze the provided data and respond with structured recommendations in JSON format.`;
  }

  /**
   * Extract completion text from Bedrock response
   */
  private extractCompletion(response: any): string {
    try {
      // Handle streaming response
      if (response.completion) {
        return response.completion;
      }

      // Handle event stream response
      if (response.completionStream) {
        let completion = '';
        for (const event of response.completionStream) {
          if (event.chunk?.bytes) {
            const chunk = new TextDecoder().decode(event.chunk.bytes);
            completion += chunk;
          }
        }
        return completion;
      }

      return 'No completion received from Bedrock Agent';
    } catch (error) {
      console.error('Error extracting completion:', error);
      return 'Error processing Bedrock Agent response';
    }
  }

  /**
   * Get agent health status
   */
  getHealthStatus(): {
    status: string;
    circuitBreakerState: string;
    failureCount: number;
    lastFailureTime: number;
  } {
    return {
      status: this.circuitBreakerState === 'CLOSED' ? 'healthy' : 'degraded',
      circuitBreakerState: this.circuitBreakerState,
      failureCount: this.failureCount,
      lastFailureTime: this.lastFailureTime
    };
  }
}

// Global instances for reuse across Lambda invocations
let agentCore: BedrockAgentCore;
let decisionEngine: DecisionEngine;

/**
 * Lambda handler for Bedrock Agent invocations
 */
export const handler: Handler<BedrockAgentRequest, BedrockAgentResponse> = async (event, context) => {
  console.log('Bedrock Agent Lambda invoked:', {
    sessionId: event.sessionId,
    inputLength: event.inputText?.length || 0,
    hasContext: Object.keys(event.context || {}).length > 0,
    enableTrace: event.enableTrace
  });

  try {
    // Initialize agent core and decision engine if not already done
    if (!agentCore) {
      agentCore = new BedrockAgentCore();
      console.log('Bedrock Agent Core initialized');
    }
    
    if (!decisionEngine) {
      decisionEngine = new DecisionEngine();
      console.log('Decision Engine initialized');
    }

    // Validate input
    if (!event.sessionId) {
      throw new CloudOpsError(
        'Session ID is required',
        'VALIDATION_ERROR'
      );
    }

    if (!event.inputText || event.inputText.trim().length === 0) {
      throw new CloudOpsError(
        'Input text is required',
        'VALIDATION_ERROR'
      );
    }

    // Invoke the agent
    const response = await agentCore.invokeAgent(
      event.sessionId,
      event.inputText,
      event.context || {},
      event.enableTrace || false
    );

    console.log('Bedrock Agent invocation completed successfully');
    return response;

  } catch (error) {
    console.error('Bedrock Agent handler error:', error);

    // Return error response
    return {
      sessionId: event.sessionId || 'unknown',
      completion: JSON.stringify({
        error: true,
        message: error instanceof Error ? error.message : 'Unknown error occurred',
        code: error instanceof CloudOpsError ? error.code : 'INTERNAL_ERROR'
      })
    };
  }
};

/**
 * Comprehensive analysis handler that uses the decision engine
 */
export const analyzeResources = async (
  resources: ResourceMetrics[],
  configItems: ConfigurationItem[] = []
): Promise<DecisionEngineResult> => {
  console.log('Starting comprehensive resource analysis');

  try {
    // Initialize decision engine if not already done
    if (!decisionEngine) {
      decisionEngine = new DecisionEngine();
      console.log('Decision Engine initialized');
    }

    // Run comprehensive analysis
    const result = await decisionEngine.analyzeResources(resources, configItems);
    
    console.log('Comprehensive analysis completed successfully');
    return result;

  } catch (error) {
    console.error('Comprehensive analysis failed:', error);
    throw new CloudOpsError(
      'Failed to perform comprehensive resource analysis',
      'ANALYSIS_ERROR',
      undefined,
      { resourceCount: resources.length, configItemCount: configItems.length }
    );
  }
};

/**
 * Health check handler
 */
export const healthCheck = async (): Promise<any> => {
  if (!agentCore) {
    agentCore = new BedrockAgentCore();
  }

  if (!decisionEngine) {
    decisionEngine = new DecisionEngine();
  }

  return {
    service: 'bedrock-agent-core',
    status: 'healthy',
    timestamp: new Date().toISOString(),
    agent: agentCore.getHealthStatus(),
    decisionEngine: {
      status: 'initialized',
      analyzers: ['cost-optimization', 'performance', 'security-compliance']
    },
    configuration: {
      region: BEDROCK_CONFIG.region,
      agentId: BEDROCK_CONFIG.agentId ? 'configured' : 'missing',
      agentAliasId: BEDROCK_CONFIG.agentAliasId
    }
  };
};