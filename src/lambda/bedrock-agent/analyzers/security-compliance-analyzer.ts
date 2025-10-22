import { ResourceMetrics, ConfigurationItem, CloudOpsError } from '../../../types';

export interface SecurityRecommendation {
  type: 'SECURITY_GROUP_FIX' | 'IAM_POLICY_UPDATE' | 'ENCRYPTION_ENABLE' | 'ACCESS_RESTRICTION' | 'COMPLIANCE_FIX';
  resourceId: string;
  resourceType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  finding: SecurityFinding;
  recommendation: string;
  implementationSteps: string[];
  complianceFrameworks: string[];
  estimatedResolutionTime: number; // minutes
  requiresApproval: boolean;
}

export interface SecurityFinding {
  findingId: string;
  title: string;
  description: string;
  riskScore: number; // 0-100
  category: 'NETWORK' | 'IAM' | 'ENCRYPTION' | 'ACCESS' | 'COMPLIANCE' | 'CONFIGURATION';
  cweId?: string; // Common Weakness Enumeration ID
  cvssScore?: number;
  affectedResources: string[];
  detectionTime: Date;
}

export interface SecurityGroupMisconfiguration {
  groupId: string;
  groupName: string;
  vpcId: string;
  issues: SecurityGroupIssue[];
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  recommendedActions: string[];
}

export interface SecurityGroupIssue {
  type: 'OPEN_TO_WORLD' | 'UNRESTRICTED_PORT' | 'UNUSED_RULE' | 'OVERPERMISSIVE' | 'MISSING_DESCRIPTION';
  protocol: string;
  port: string | number;
  source: string;
  description: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

export interface ComplianceViolation {
  violationId: string;
  resourceId: string;
  resourceType: string;
  framework: 'SOC2' | 'PCI_DSS' | 'HIPAA' | 'GDPR' | 'CIS' | 'AWS_CONFIG';
  rule: string;
  status: 'NON_COMPLIANT' | 'COMPLIANT' | 'NOT_APPLICABLE';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  remediation: string;
  lastEvaluated: Date;
}

export interface AnomalousAccessPattern {
  patternId: string;
  resourceId: string;
  anomalyType: 'UNUSUAL_LOCATION' | 'OFF_HOURS_ACCESS' | 'PRIVILEGE_ESCALATION' | 'BULK_DATA_ACCESS' | 'FAILED_LOGINS';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidence: number; // 0-1
  description: string;
  timeWindow: {
    start: Date;
    end: Date;
  };
  affectedUsers: string[];
  recommendedActions: string[];
}

export class SecurityComplianceAnalyzer {
  private readonly HIGH_RISK_PORTS = [22, 3389, 1433, 3306, 5432, 6379, 27017];
  private readonly CRITICAL_PORTS = [22, 3389]; // SSH and RDP
  private readonly COMPLIANCE_FRAMEWORKS = ['SOC2', 'PCI_DSS', 'HIPAA', 'GDPR', 'CIS', 'AWS_CONFIG'];

  /**
   * Analyze resources for security and compliance issues
   */
  async analyzeSecurityCompliance(
    resources: ResourceMetrics[],
    configItems: ConfigurationItem[] = []
  ): Promise<SecurityRecommendation[]> {
    console.log(`Analyzing ${resources.length} resources and ${configItems.length} config items for security compliance`);
    
    const recommendations: SecurityRecommendation[] = [];

    try {
      // Analyze security group misconfigurations
      const sgMisconfigurations = await this.detectSecurityGroupMisconfigurations(configItems);
      for (const misconfiguration of sgMisconfigurations) {
        recommendations.push(...this.convertSGMisconfigurationToRecommendations(misconfiguration));
      }

      // Validate compliance policies
      const complianceViolations = await this.validateCompliancePolicies(resources, configItems);
      for (const violation of complianceViolations) {
        recommendations.push(this.convertComplianceViolationToRecommendation(violation));
      }

      // Detect anomalous access patterns
      const anomalousPatterns = await this.detectAnomalousAccessPatterns(resources);
      for (const pattern of anomalousPatterns) {
        recommendations.push(this.convertAnomalousPatternToRecommendation(pattern));
      }

      // Check encryption compliance
      const encryptionIssues = await this.checkEncryptionCompliance(configItems);
      recommendations.push(...encryptionIssues);

      // Analyze IAM policies
      const iamIssues = await this.analyzeIAMPolicies(configItems);
      recommendations.push(...iamIssues);

      // Sort by severity and risk score
      recommendations.sort((a, b) => {
        const severityOrder = { 'CRITICAL': 4, 'HIGH': 3, 'MEDIUM': 2, 'LOW': 1 };
        const severityDiff = severityOrder[b.severity] - severityOrder[a.severity];
        if (severityDiff !== 0) return severityDiff;
        return b.finding.riskScore - a.finding.riskScore;
      });

      console.log(`Generated ${recommendations.length} security and compliance recommendations`);
      return recommendations;

    } catch (error) {
      console.error('Error analyzing security and compliance:', error);
      throw new CloudOpsError(
        'Failed to analyze security and compliance',
        'SECURITY_ANALYSIS_ERROR',
        undefined,
        { resourceCount: resources.length, configItemCount: configItems.length }
      );
    }
  }

  /**
   * Detect security group misconfigurations
   */
  async detectSecurityGroupMisconfigurations(configItems: ConfigurationItem[]): Promise<SecurityGroupMisconfiguration[]> {
    const misconfigurations: SecurityGroupMisconfiguration[] = [];

    const securityGroups = configItems.filter(item => item.resourceType === 'AWS::EC2::SecurityGroup');

    for (const sg of securityGroups) {
      const configuration = sg.configuration;
      const groupId = configuration.groupId || sg.resourceId;
      const groupName = configuration.groupName || 'Unknown';
      const vpcId = configuration.vpcId || 'Unknown';
      
      const issues: SecurityGroupIssue[] = [];

      // Check inbound rules
      const inboundRules = configuration.ipPermissions || [];
      for (const rule of inboundRules) {
        const protocol = rule.ipProtocol || 'unknown';
        const fromPort = rule.fromPort;
        const toPort = rule.toPort;
        
        // Check for rules open to the world (0.0.0.0/0)
        const ipRanges = rule.ipRanges || [];
        for (const ipRange of ipRanges) {
          if (ipRange.cidrIp === '0.0.0.0/0') {
            const severity = this.CRITICAL_PORTS.includes(fromPort) ? 'CRITICAL' : 
                           this.HIGH_RISK_PORTS.includes(fromPort) ? 'HIGH' : 'MEDIUM';
            
            issues.push({
              type: 'OPEN_TO_WORLD',
              protocol,
              port: fromPort === toPort ? fromPort : `${fromPort}-${toPort}`,
              source: '0.0.0.0/0',
              description: `Port ${fromPort} is open to the entire internet`,
              severity
            });
          }
        }

        // Check for unrestricted port ranges
        if (fromPort !== toPort && (toPort - fromPort) > 100) {
          issues.push({
            type: 'UNRESTRICTED_PORT',
            protocol,
            port: `${fromPort}-${toPort}`,
            source: 'Any',
            description: `Large port range (${toPort - fromPort + 1} ports) is open`,
            severity: 'MEDIUM'
          });
        }

        // Check for missing descriptions
        if (!rule.description || rule.description.trim() === '') {
          issues.push({
            type: 'MISSING_DESCRIPTION',
            protocol,
            port: fromPort,
            source: 'Any',
            description: 'Security group rule lacks descriptive comment',
            severity: 'LOW'
          });
        }
      }

      if (issues.length > 0) {
        const riskLevel = this.calculateSecurityGroupRiskLevel(issues);
        const recommendedActions = this.generateSecurityGroupRecommendations(issues);

        misconfigurations.push({
          groupId,
          groupName,
          vpcId,
          issues,
          riskLevel,
          recommendedActions
        });
      }
    }

    return misconfigurations.sort((a, b) => {
      const riskOrder = { 'CRITICAL': 4, 'HIGH': 3, 'MEDIUM': 2, 'LOW': 1 };
      return riskOrder[b.riskLevel] - riskOrder[a.riskLevel];
    });
  }

  /**
   * Validate compliance policies
   */
  async validateCompliancePolicies(
    resources: ResourceMetrics[],
    configItems: ConfigurationItem[]
  ): Promise<ComplianceViolation[]> {
    const violations: ComplianceViolation[] = [];

    // Check encryption compliance
    for (const item of configItems) {
      if (item.resourceType === 'AWS::S3::Bucket') {
        const encryption = item.configuration.serverSideEncryptionConfiguration;
        if (!encryption || !encryption.rules || encryption.rules.length === 0) {
          violations.push({
            violationId: `encryption-${item.resourceId}`,
            resourceId: item.resourceId,
            resourceType: item.resourceType,
            framework: 'SOC2',
            rule: 'Data must be encrypted at rest',
            status: 'NON_COMPLIANT',
            severity: 'HIGH',
            description: 'S3 bucket does not have server-side encryption enabled',
            remediation: 'Enable server-side encryption with AES-256 or KMS',
            lastEvaluated: new Date()
          });
        }
      }

      if (item.resourceType === 'AWS::RDS::DBInstance') {
        const encrypted = item.configuration.storageEncrypted;
        if (!encrypted) {
          violations.push({
            violationId: `encryption-${item.resourceId}`,
            resourceId: item.resourceId,
            resourceType: item.resourceType,
            framework: 'HIPAA',
            rule: 'Database storage must be encrypted',
            status: 'NON_COMPLIANT',
            severity: 'CRITICAL',
            description: 'RDS instance does not have storage encryption enabled',
            remediation: 'Enable storage encryption for the RDS instance',
            lastEvaluated: new Date()
          });
        }
      }
    }

    // Check access logging compliance
    for (const item of configItems) {
      if (item.resourceType === 'AWS::S3::Bucket') {
        const logging = item.configuration.loggingConfiguration;
        if (!logging || !logging.destinationBucketName) {
          violations.push({
            violationId: `logging-${item.resourceId}`,
            resourceId: item.resourceId,
            resourceType: item.resourceType,
            framework: 'SOC2',
            rule: 'Access logging must be enabled',
            status: 'NON_COMPLIANT',
            severity: 'MEDIUM',
            description: 'S3 bucket does not have access logging enabled',
            remediation: 'Enable S3 access logging to a dedicated logging bucket',
            lastEvaluated: new Date()
          });
        }
      }
    }

    // Check public access compliance
    for (const item of configItems) {
      if (item.resourceType === 'AWS::S3::Bucket') {
        const publicAccess = item.configuration.publicAccessBlockConfiguration;
        if (!publicAccess || 
            !publicAccess.blockPublicAcls || 
            !publicAccess.blockPublicPolicy ||
            !publicAccess.ignorePublicAcls ||
            !publicAccess.restrictPublicBuckets) {
          violations.push({
            violationId: `public-access-${item.resourceId}`,
            resourceId: item.resourceId,
            resourceType: item.resourceType,
            framework: 'GDPR',
            rule: 'Public access must be blocked',
            status: 'NON_COMPLIANT',
            severity: 'HIGH',
            description: 'S3 bucket allows public access',
            remediation: 'Enable all public access block settings',
            lastEvaluated: new Date()
          });
        }
      }
    }

    return violations;
  }

  /**
   * Detect anomalous access patterns
   */
  async detectAnomalousAccessPatterns(resources: ResourceMetrics[]): Promise<AnomalousAccessPattern[]> {
    const patterns: AnomalousAccessPattern[] = [];

    for (const resource of resources) {
      // Check for unusual access times (simplified analysis)
      const accessCount = resource.metrics['RequestCount'] || 0;
      const errorCount = resource.metrics['4XXError'] || 0;
      const currentHour = new Date().getHours();

      // Detect off-hours access (assuming business hours are 9-17)
      if (accessCount > 0 && (currentHour < 9 || currentHour > 17)) {
        patterns.push({
          patternId: `off-hours-${resource.resourceId}`,
          resourceId: resource.resourceId,
          anomalyType: 'OFF_HOURS_ACCESS',
          severity: 'MEDIUM',
          confidence: 0.7,
          description: `Unusual access activity detected during off-hours (${currentHour}:00)`,
          timeWindow: {
            start: new Date(Date.now() - 3600000), // 1 hour ago
            end: new Date()
          },
          affectedUsers: ['Unknown'], // Would be populated from CloudTrail logs
          recommendedActions: [
            'Review CloudTrail logs for user activity',
            'Verify legitimate business need for off-hours access',
            'Consider implementing time-based access controls'
          ]
        });
      }

      // Detect high error rates (potential brute force or scanning)
      if (errorCount > 0 && accessCount > 0) {
        const errorRate = errorCount / accessCount;
        if (errorRate > 0.5) { // More than 50% error rate
          patterns.push({
            patternId: `high-errors-${resource.resourceId}`,
            resourceId: resource.resourceId,
            anomalyType: 'FAILED_LOGINS',
            severity: errorRate > 0.8 ? 'HIGH' : 'MEDIUM',
            confidence: 0.8,
            description: `High error rate detected: ${(errorRate * 100).toFixed(1)}% of requests failed`,
            timeWindow: {
              start: new Date(Date.now() - 3600000),
              end: new Date()
            },
            affectedUsers: ['Unknown'],
            recommendedActions: [
              'Investigate source of failed requests',
              'Consider implementing rate limiting',
              'Review authentication logs',
              'Enable AWS WAF if not already configured'
            ]
          });
        }
      }

      // Detect bulk data access patterns
      const dataTransfer = resource.metrics['BytesDownloaded'] || 0;
      if (dataTransfer > 1000000000) { // More than 1GB transferred
        patterns.push({
          patternId: `bulk-access-${resource.resourceId}`,
          resourceId: resource.resourceId,
          anomalyType: 'BULK_DATA_ACCESS',
          severity: 'MEDIUM',
          confidence: 0.6,
          description: `Large data transfer detected: ${(dataTransfer / 1000000000).toFixed(2)}GB`,
          timeWindow: {
            start: new Date(Date.now() - 3600000),
            end: new Date()
          },
          affectedUsers: ['Unknown'],
          recommendedActions: [
            'Verify legitimate business need for large data transfer',
            'Review data access patterns and user permissions',
            'Consider implementing data loss prevention (DLP) controls'
          ]
        });
      }
    }

    return patterns.sort((a, b) => {
      const severityOrder = { 'CRITICAL': 4, 'HIGH': 3, 'MEDIUM': 2, 'LOW': 1 };
      const severityDiff = severityOrder[b.severity] - severityOrder[a.severity];
      if (severityDiff !== 0) return severityDiff;
      return b.confidence - a.confidence;
    });
  }

  /**
   * Check encryption compliance
   */
  private async checkEncryptionCompliance(configItems: ConfigurationItem[]): Promise<SecurityRecommendation[]> {
    const recommendations: SecurityRecommendation[] = [];

    for (const item of configItems) {
      if (item.resourceType === 'AWS::EBS::Volume') {
        const encrypted = item.configuration.encrypted;
        if (!encrypted) {
          recommendations.push({
            type: 'ENCRYPTION_ENABLE',
            resourceId: item.resourceId,
            resourceType: item.resourceType,
            severity: 'HIGH',
            finding: {
              findingId: `ebs-encryption-${item.resourceId}`,
              title: 'EBS Volume Not Encrypted',
              description: 'EBS volume does not have encryption enabled',
              riskScore: 75,
              category: 'ENCRYPTION',
              affectedResources: [item.resourceId],
              detectionTime: new Date()
            },
            recommendation: 'Enable encryption for EBS volume',
            implementationSteps: [
              'Create encrypted snapshot of the volume',
              'Create new encrypted volume from snapshot',
              'Replace original volume with encrypted volume',
              'Update instance attachments'
            ],
            complianceFrameworks: ['SOC2', 'HIPAA', 'PCI_DSS'],
            estimatedResolutionTime: 60,
            requiresApproval: true
          });
        }
      }
    }

    return recommendations;
  }

  /**
   * Analyze IAM policies for security issues
   */
  private async analyzeIAMPolicies(configItems: ConfigurationItem[]): Promise<SecurityRecommendation[]> {
    const recommendations: SecurityRecommendation[] = [];

    const iamRoles = configItems.filter(item => item.resourceType === 'AWS::IAM::Role');
    const iamPolicies = configItems.filter(item => item.resourceType === 'AWS::IAM::Policy');

    // Check for overly permissive policies
    for (const policy of iamPolicies) {
      const policyDocument = policy.configuration.policyDocument;
      if (policyDocument && policyDocument.Statement) {
        for (const statement of policyDocument.Statement) {
          if (statement.Effect === 'Allow' && 
              (statement.Action === '*' || (Array.isArray(statement.Action) && statement.Action.includes('*'))) &&
              (statement.Resource === '*' || (Array.isArray(statement.Resource) && statement.Resource.includes('*')))) {
            
            recommendations.push({
              type: 'IAM_POLICY_UPDATE',
              resourceId: policy.resourceId,
              resourceType: policy.resourceType,
              severity: 'HIGH',
              finding: {
                findingId: `iam-overpermissive-${policy.resourceId}`,
                title: 'Overly Permissive IAM Policy',
                description: 'IAM policy grants excessive permissions with wildcard actions and resources',
                riskScore: 85,
                category: 'IAM',
                affectedResources: [policy.resourceId],
                detectionTime: new Date()
              },
              recommendation: 'Apply principle of least privilege to IAM policy',
              implementationSteps: [
                'Review current policy usage and requirements',
                'Identify minimum required permissions',
                'Create new policy with specific actions and resources',
                'Test new policy with affected users/roles',
                'Replace overly permissive policy'
              ],
              complianceFrameworks: ['SOC2', 'CIS'],
              estimatedResolutionTime: 120,
              requiresApproval: true
            });
          }
        }
      }
    }

    // Check for unused IAM roles
    for (const role of iamRoles) {
      const lastUsed = role.configuration.roleLastUsed;
      if (!lastUsed || (new Date().getTime() - new Date(lastUsed.lastUsedDate).getTime()) > 90 * 24 * 60 * 60 * 1000) {
        recommendations.push({
          type: 'IAM_POLICY_UPDATE',
          resourceId: role.resourceId,
          resourceType: role.resourceType,
          severity: 'MEDIUM',
          finding: {
            findingId: `iam-unused-${role.resourceId}`,
            title: 'Unused IAM Role',
            description: 'IAM role has not been used in the last 90 days',
            riskScore: 40,
            category: 'IAM',
            affectedResources: [role.resourceId],
            detectionTime: new Date()
          },
          recommendation: 'Remove unused IAM role to reduce attack surface',
          implementationSteps: [
            'Verify role is truly unused by checking CloudTrail logs',
            'Document role purpose and dependencies',
            'Remove role if confirmed unused',
            'Monitor for any issues after removal'
          ],
          complianceFrameworks: ['CIS'],
          estimatedResolutionTime: 30,
          requiresApproval: false
        });
      }
    }

    return recommendations;
  }

  // Helper methods
  private calculateSecurityGroupRiskLevel(issues: SecurityGroupIssue[]): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    const criticalIssues = issues.filter(i => i.severity === 'CRITICAL').length;
    const highIssues = issues.filter(i => i.severity === 'HIGH').length;
    const mediumIssues = issues.filter(i => i.severity === 'MEDIUM').length;

    if (criticalIssues > 0) return 'CRITICAL';
    if (highIssues > 2) return 'HIGH';
    if (highIssues > 0 || mediumIssues > 3) return 'MEDIUM';
    return 'LOW';
  }

  private generateSecurityGroupRecommendations(issues: SecurityGroupIssue[]): string[] {
    const recommendations: string[] = [];

    if (issues.some(i => i.type === 'OPEN_TO_WORLD' && i.severity === 'CRITICAL')) {
      recommendations.push('Immediately restrict SSH/RDP access to specific IP ranges');
    }

    if (issues.some(i => i.type === 'OPEN_TO_WORLD')) {
      recommendations.push('Replace 0.0.0.0/0 with specific IP ranges or security groups');
    }

    if (issues.some(i => i.type === 'UNRESTRICTED_PORT')) {
      recommendations.push('Narrow port ranges to only required ports');
    }

    if (issues.some(i => i.type === 'MISSING_DESCRIPTION')) {
      recommendations.push('Add descriptive comments to all security group rules');
    }

    return recommendations;
  }

  private convertSGMisconfigurationToRecommendations(misconfiguration: SecurityGroupMisconfiguration): SecurityRecommendation[] {
    const recommendations: SecurityRecommendation[] = [];

    for (const issue of misconfiguration.issues) {
      recommendations.push({
        type: 'SECURITY_GROUP_FIX',
        resourceId: misconfiguration.groupId,
        resourceType: 'AWS::EC2::SecurityGroup',
        severity: issue.severity,
        finding: {
          findingId: `sg-${misconfiguration.groupId}-${issue.type}`,
          title: `Security Group ${issue.type.replace('_', ' ')}`,
          description: issue.description,
          riskScore: this.calculateRiskScore(issue.severity),
          category: 'NETWORK',
          affectedResources: [misconfiguration.groupId],
          detectionTime: new Date()
        },
        recommendation: `Fix ${issue.type.toLowerCase().replace('_', ' ')} in security group ${misconfiguration.groupName}`,
        implementationSteps: this.generateSGImplementationSteps(issue),
        complianceFrameworks: ['CIS', 'SOC2'],
        estimatedResolutionTime: 15,
        requiresApproval: issue.severity === 'CRITICAL'
      });
    }

    return recommendations;
  }

  private convertComplianceViolationToRecommendation(violation: ComplianceViolation): SecurityRecommendation {
    return {
      type: 'COMPLIANCE_FIX',
      resourceId: violation.resourceId,
      resourceType: violation.resourceType,
      severity: violation.severity,
      finding: {
        findingId: violation.violationId,
        title: `${violation.framework} Compliance Violation`,
        description: violation.description,
        riskScore: this.calculateRiskScore(violation.severity),
        category: 'COMPLIANCE',
        affectedResources: [violation.resourceId],
        detectionTime: violation.lastEvaluated
      },
      recommendation: violation.remediation,
      implementationSteps: this.generateComplianceImplementationSteps(violation),
      complianceFrameworks: [violation.framework],
      estimatedResolutionTime: this.estimateComplianceResolutionTime(violation),
      requiresApproval: violation.severity === 'CRITICAL' || violation.severity === 'HIGH'
    };
  }

  private convertAnomalousPatternToRecommendation(pattern: AnomalousAccessPattern): SecurityRecommendation {
    return {
      type: 'ACCESS_RESTRICTION',
      resourceId: pattern.resourceId,
      resourceType: 'Unknown', // Would be determined from resource analysis
      severity: pattern.severity,
      finding: {
        findingId: pattern.patternId,
        title: `Anomalous Access Pattern: ${pattern.anomalyType.replace('_', ' ')}`,
        description: pattern.description,
        riskScore: Math.round(pattern.confidence * 100),
        category: 'ACCESS',
        affectedResources: [pattern.resourceId],
        detectionTime: pattern.timeWindow.start
      },
      recommendation: `Investigate and address ${pattern.anomalyType.toLowerCase().replace('_', ' ')}`,
      implementationSteps: pattern.recommendedActions,
      complianceFrameworks: ['SOC2'],
      estimatedResolutionTime: 45,
      requiresApproval: pattern.severity === 'HIGH' || pattern.severity === 'CRITICAL'
    };
  }

  private calculateRiskScore(severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'): number {
    const scores = { 'LOW': 25, 'MEDIUM': 50, 'HIGH': 75, 'CRITICAL': 95 };
    return scores[severity];
  }

  private generateSGImplementationSteps(issue: SecurityGroupIssue): string[] {
    switch (issue.type) {
      case 'OPEN_TO_WORLD':
        return [
          'Identify legitimate source IP ranges',
          'Update security group rule to use specific CIDR blocks',
          'Test connectivity from allowed sources',
          'Remove 0.0.0.0/0 rule'
        ];
      case 'UNRESTRICTED_PORT':
        return [
          'Identify specific ports required by application',
          'Create separate rules for each required port',
          'Remove broad port range rule',
          'Test application functionality'
        ];
      case 'MISSING_DESCRIPTION':
        return [
          'Document purpose of each security group rule',
          'Add descriptive comments to rules',
          'Include business justification in descriptions'
        ];
      default:
        return ['Review and fix security group configuration'];
    }
  }

  private generateComplianceImplementationSteps(violation: ComplianceViolation): string[] {
    switch (violation.framework) {
      case 'SOC2':
        return [
          'Review SOC2 control requirements',
          'Implement required security controls',
          'Document compliance evidence',
          'Test control effectiveness'
        ];
      case 'HIPAA':
        return [
          'Review HIPAA security requirements',
          'Implement required safeguards',
          'Document security measures',
          'Conduct risk assessment'
        ];
      default:
        return [
          'Review compliance requirements',
          'Implement necessary controls',
          'Document compliance measures'
        ];
    }
  }

  private estimateComplianceResolutionTime(violation: ComplianceViolation): number {
    switch (violation.severity) {
      case 'CRITICAL': return 120; // 2 hours
      case 'HIGH': return 60;      // 1 hour
      case 'MEDIUM': return 30;    // 30 minutes
      case 'LOW': return 15;       // 15 minutes
      default: return 30;
    }
  }
}