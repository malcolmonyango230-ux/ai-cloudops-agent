// Mock AI Service for Demo Purposes
// This simulates the Amazon Bedrock AI Agent responses

export interface AIDecision {
  id: string;
  type: 'cost-optimization' | 'performance' | 'security' | 'compliance';
  title: string;
  description: string;
  reasoning: string;
  confidence: number;
  priority: 'low' | 'medium' | 'high' | 'critical';
  estimatedSavings?: number;
  riskLevel: 'low' | 'medium' | 'high';
  autonomousAction: boolean;
  humanApprovalRequired: boolean;
  status: 'analyzing' | 'ready' | 'approved' | 'executing' | 'completed' | 'failed';
  createdAt: string;
  resourceId: string;
  resourceType: string;
  bedrockModelUsed: string;
  executionSteps: string[];
}

export interface AIAgentState {
  isActive: boolean;
  currentTask: string | null;
  decisionsToday: number;
  actionsExecuted: number;
  confidenceScore: number;
  learningProgress: number;
}

class MockAIService {
  private decisions: AIDecision[] = [];
  private agentState: AIAgentState = {
    isActive: true,
    currentTask: null,
    decisionsToday: 0,
    actionsExecuted: 0,
    confidenceScore: 0.85,
    learningProgress: 67
  };

  // Generate realistic mock decisions
  private generateMockDecisions(): AIDecision[] {
    const mockDecisions: AIDecision[] = [
      {
        id: 'ai-dec-001',
        type: 'cost-optimization',
        title: 'Optimize EC2 Instance Sizing',
        description: 'EC2 instance i-0123456789abcdef0 (t3.large) shows consistent low CPU utilization averaging 8.3% over the past 14 days. Current monthly cost: $67.20.',
        reasoning: 'AI analysis using CloudWatch metrics detected sustained low resource utilization patterns. The instance workload characteristics indicate it can be safely downsized to t3.medium, reducing costs by 50% while maintaining performance. Historical data shows peak CPU never exceeded 15%, with 95th percentile at 12%.',
        confidence: 0.89,
        priority: 'high',
        estimatedSavings: 156,
        riskLevel: 'low',
        autonomousAction: true,
        humanApprovalRequired: false,
        status: 'ready',
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        resourceId: 'i-0123456789abcdef0',
        resourceType: 'EC2 Instance',
        bedrockModelUsed: 'amazon.titan-text-express-v1',
        executionSteps: [
          'Create AMI snapshot of current instance',
          'Launch new t3.medium instance from AMI',
          'Update security groups and load balancer targets',
          'Perform health checks and validation',
          'Terminate original t3.large instance',
          'Update monitoring and alerting configurations'
        ]
      },
      {
        id: 'ai-dec-002',
        type: 'security',
        title: 'Enable S3 Bucket Encryption',
        description: 'S3 bucket "company-data-backup" (47.3 GB) lacks server-side encryption. Contains sensitive application logs and database backups.',
        reasoning: 'Security scan identified unencrypted S3 bucket storing sensitive data. This violates security best practices and compliance requirements (SOC 2, GDPR). Enabling AES-256 encryption will secure data at rest with minimal performance impact and no additional costs.',
        confidence: 0.98,
        priority: 'critical',
        estimatedSavings: 0,
        riskLevel: 'high',
        autonomousAction: false,
        humanApprovalRequired: true,
        status: 'ready',
        createdAt: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
        resourceId: 'company-data-backup',
        resourceType: 'S3 Bucket',
        bedrockModelUsed: 'amazon.titan-text-express-v1',
        executionSteps: [
          'Review bucket contents and access patterns',
          'Configure AES-256 server-side encryption',
          'Update bucket policy to enforce encryption',
          'Verify existing objects are encrypted',
          'Update application configurations if needed',
          'Document encryption implementation'
        ]
      },
      {
        id: 'ai-dec-003',
        type: 'performance',
        title: 'Implement RDS Read Replicas',
        description: 'Primary RDS instance db-prod-mysql shows high read load (78% CPU) during peak hours (9 AM - 5 PM EST). Query response times increased 40% over last month.',
        reasoning: 'Performance analysis indicates read-heavy workload causing bottlenecks on primary database. Implementing read replicas will distribute read queries, reducing primary instance load and improving response times. Cost increase is justified by performance gains and improved user experience.',
        confidence: 0.82,
        priority: 'medium',
        estimatedSavings: -145,
        riskLevel: 'low',
        autonomousAction: false,
        humanApprovalRequired: true,
        status: 'ready',
        createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        resourceId: 'db-prod-mysql',
        resourceType: 'RDS Instance',
        bedrockModelUsed: 'amazon.titan-text-express-v1',
        executionSteps: [
          'Analyze current read/write query patterns',
          'Create read replica in same AZ for testing',
          'Configure application connection pooling',
          'Implement read/write query routing',
          'Monitor performance improvements',
          'Scale read replicas based on demand'
        ]
      },
      {
        id: 'ai-dec-004',
        type: 'cost-optimization',
        title: 'Reserved Instance Opportunities',
        description: 'Analysis identified 3 EC2 instances running continuously for 6+ months. Converting to Reserved Instances could save $2,808 annually.',
        reasoning: 'Usage pattern analysis shows stable, predictable workloads suitable for 1-year Reserved Instance commitment. Instances have 99.8% uptime over past 6 months with consistent resource utilization. No planned architecture changes that would affect these instances.',
        confidence: 0.76,
        priority: 'medium',
        estimatedSavings: 234,
        riskLevel: 'low',
        autonomousAction: true,
        humanApprovalRequired: false,
        status: 'ready',
        createdAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
        resourceId: 'multiple-instances',
        resourceType: 'EC2 Instances',
        bedrockModelUsed: 'amazon.titan-text-express-v1',
        executionSteps: [
          'Verify instance usage patterns and stability',
          'Calculate exact savings with current pricing',
          'Purchase 1-year Standard Reserved Instances',
          'Apply reservations to target instances',
          'Monitor cost savings in billing dashboard',
          'Set up alerts for reservation utilization'
        ]
      },
      {
        id: 'ai-dec-005',
        type: 'compliance',
        title: 'Enable CloudTrail Logging',
        description: 'AWS CloudTrail is not enabled in us-west-2 region. This creates compliance gaps for audit requirements and security monitoring.',
        reasoning: 'Compliance audit identified missing CloudTrail logging in secondary region. This is required for SOC 2 compliance and security best practices. Enabling CloudTrail provides audit trail for all API calls and helps with security incident investigation.',
        confidence: 0.95,
        priority: 'high',
        estimatedSavings: -12,
        riskLevel: 'medium',
        autonomousAction: true,
        humanApprovalRequired: false,
        status: 'ready',
        createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        resourceId: 'us-west-2-cloudtrail',
        resourceType: 'CloudTrail',
        bedrockModelUsed: 'amazon.titan-text-express-v1',
        executionSteps: [
          'Create S3 bucket for CloudTrail logs',
          'Configure CloudTrail with appropriate settings',
          'Enable log file validation',
          'Set up CloudWatch integration',
          'Configure SNS notifications for critical events',
          'Test log delivery and monitoring'
        ]
      }
    ];

    return mockDecisions;
  }

  // Simulate API delay
  private async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Get AI decisions
  async getAIDecisions(): Promise<{ decisions: AIDecision[], summary: any, agentState: AIAgentState }> {
    await this.delay(800); // Simulate API call

    if (this.decisions.length === 0) {
      this.decisions = this.generateMockDecisions();
      this.agentState.decisionsToday = this.decisions.length;
    }

    return {
      decisions: this.decisions,
      summary: {
        decisionsToday: this.agentState.decisionsToday,
        actionsExecuted: this.agentState.actionsExecuted,
        totalSavings: this.decisions.reduce((sum, d) => sum + (d.estimatedSavings || 0), 0)
      },
      agentState: this.agentState
    };
  }

  // Trigger AI analysis
  async triggerAIAnalysis(): Promise<{ success: boolean, message: string }> {
    await this.delay(2000); // Simulate analysis time

    // Generate new decisions or update existing ones
    const newDecision: AIDecision = {
      id: `ai-dec-${Date.now()}`,
      type: 'security',
      title: 'Update Security Group Rules',
      description: 'Security group sg-0987654321fedcba has overly permissive inbound rules allowing 0.0.0.0/0 access on port 22.',
      reasoning: 'AI security analysis detected SSH access open to the internet, creating significant security risk. Recommend restricting access to specific IP ranges or implementing bastion host architecture.',
      confidence: 0.92,
      priority: 'critical',
      estimatedSavings: 0,
      riskLevel: 'high',
      autonomousAction: false,
      humanApprovalRequired: true,
      status: 'ready',
      createdAt: new Date().toISOString(),
      resourceId: 'sg-0987654321fedcba',
      resourceType: 'Security Group',
      bedrockModelUsed: 'amazon.titan-text-express-v1',
      executionSteps: [
        'Identify current SSH access patterns',
        'Create new security group with restricted rules',
        'Update instances to use new security group',
        'Verify connectivity from authorized sources',
        'Remove old permissive security group',
        'Document new access procedures'
      ]
    };

    this.decisions.unshift(newDecision);
    this.agentState.decisionsToday += 1;
    this.agentState.currentTask = 'Infrastructure Security Analysis';

    return {
      success: true,
      message: 'AI analysis completed. Found 1 new security recommendation.'
    };
  }

  // Approve decision
  async approveDecision(decisionId: string): Promise<{ success: boolean }> {
    await this.delay(500);

    const decision = this.decisions.find(d => d.id === decisionId);
    if (decision) {
      decision.status = 'approved';
    }

    return { success: true };
  }

  // Execute decision
  async executeDecision(decisionId: string): Promise<{ success: boolean }> {
    await this.delay(3000); // Simulate execution time

    const decision = this.decisions.find(d => d.id === decisionId);
    if (decision) {
      decision.status = 'completed';
      this.agentState.actionsExecuted += 1;
    }

    return { success: true };
  }

  // Get agent health
  async getAgentHealth(): Promise<any> {
    await this.delay(300);

    return {
      status: 'healthy',
      environment: 'demo',
      timestamp: new Date().toISOString(),
      version: '2.0.0',
      services: {
        api: 'healthy',
        database: 'healthy',
        ai_engine: 'healthy',
        bedrock: 'healthy'
      },
      capabilities: {
        bedrockIntegration: true,
        autonomousDecisionMaking: true,
        realTimeAnalysis: true,
        multiServiceIntegration: true
      }
    };
  }
}

export const mockAIService = new MockAIService();