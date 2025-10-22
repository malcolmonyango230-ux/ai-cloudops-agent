import { Handler, Context } from 'aws-lambda';
import { 
  ConfigServiceClient, 
  GetResourceConfigHistoryCommand,
  ListDiscoveredResourcesCommand,
  GetComplianceDetailsByResourceCommand,
  ResourceType,
  ConfigurationItem as AWSConfigurationItem,
  ComplianceByResource
} from '@aws-sdk/client-config-service';
import { DatabaseService } from '../../lib/database';
import { SchemaValidator } from '../../lib/schema-validator';
import { DataRetentionManager } from '../../lib/data-retention';
import { 
  CloudWatchEvent, 
  ConfigurationItem,
  CloudOpsError 
} from '../../types';

interface ConfigChangeEvent {
  configurationItemDiff?: {
    changeType: string;
    changedProperties: Record<string, any>;
  };
  configurationItem: AWSConfigurationItem;
  notificationCreationTime: string;
  messageType: string;
  recordVersion: string;
}

export class ConfigCollector {
  private configClient: ConfigServiceClient;
  private dbService: DatabaseService;
  private region: string;
  private accountId: string;

  // Supported resource types for configuration tracking
  private static readonly SUPPORTED_RESOURCE_TYPES: ResourceType[] = [
    'AWS::EC2::Instance',
    'AWS::RDS::DBInstance',
    'AWS::Lambda::Function',
    'AWS::S3::Bucket',
    'AWS::IAM::Role',
    'AWS::IAM::Policy',
    'AWS::EC2::SecurityGroup',
    'AWS::EC2::VPC',
    'AWS::ECS::Service',
    'AWS::ECS::Cluster',
    'AWS::AutoScaling::AutoScalingGroup'
  ];

  constructor() {
    this.region = process.env.AWS_REGION || 'us-east-1';
    this.accountId = process.env.AWS_ACCOUNT_ID || 'unknown';
    
    this.configClient = new ConfigServiceClient({ region: this.region });
    this.dbService = new DatabaseService();
  }

  async processConfigChange(event: CloudWatchEvent): Promise<void> {
    console.log('Processing Config change event...');
    
    try {
      // Parse the Config change event
      const configEvent = this.parseConfigEvent(event);
      
      if (!configEvent) {
        console.log('No valid configuration item found in event');
        return;
      }

      // Process the configuration change
      await this.processConfigurationItem(configEvent.configurationItem);
      
      // If this is a change event, track the change
      if (configEvent.configurationItemDiff) {
        await this.trackConfigurationChange(
          configEvent.configurationItem,
          configEvent.configurationItemDiff
        );
      }

      console.log(`Successfully processed configuration change for resource: ${configEvent.configurationItem.resourceId}`);
      
    } catch (error) {
      console.error('Error processing Config change:', error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new CloudOpsError(
        'Failed to process Config change',
        'CONFIG_PROCESSING_ERROR',
        undefined,
        { error: errorMessage, event }
      );
    }
  }

  async collectAllConfigurations(): Promise<void> {
    console.log('Starting full configuration collection...');
    
    try {
      let totalProcessed = 0;
      
      for (const resourceType of ConfigCollector.SUPPORTED_RESOURCE_TYPES) {
        try {
          const count = await this.collectConfigurationsForResourceType(resourceType);
          totalProcessed += count;
          console.log(`Processed ${count} resources of type ${resourceType}`);
        } catch (error) {
          console.error(`Error collecting configurations for ${resourceType}:`, error);
          // Continue with other resource types
        }
      }
      
      console.log(`Successfully collected configurations for ${totalProcessed} resources`);
      
    } catch (error) {
      console.error('Error in full configuration collection:', error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new CloudOpsError(
        'Failed to collect configurations',
        'CONFIG_COLLECTION_ERROR',
        undefined,
        { error: errorMessage }
      );
    }
  }

  private parseConfigEvent(event: CloudWatchEvent): ConfigChangeEvent | null {
    try {
      // Config events come through CloudWatch Events with the configuration item in the detail
      if (event.source === 'aws.config' && event.detail) {
        return event.detail as ConfigChangeEvent;
      }
      
      return null;
    } catch (error) {
      console.error('Error parsing Config event:', error);
      return null;
    }
  }

  private async collectConfigurationsForResourceType(resourceType: ResourceType): Promise<number> {
    console.log(`Collecting configurations for resource type: ${resourceType}`);
    
    let processedCount = 0;
    let nextToken: string | undefined;
    
    do {
      try {
        const command = new ListDiscoveredResourcesCommand({
          resourceType,
          nextToken,
          limit: 100
        });
        
        const result = await this.configClient.send(command);
        
        if (result.resourceIdentifiers) {
          for (const resource of result.resourceIdentifiers) {
            if (resource.resourceId) {
              try {
                await this.collectResourceConfiguration(
                  resource.resourceId,
                  resourceType
                );
                processedCount++;
              } catch (error) {
                console.error(`Error collecting config for ${resource.resourceId}:`, error);
                // Continue with other resources
              }
            }
          }
        }
        
        nextToken = result.nextToken;
        
      } catch (error) {
        console.error(`Error listing resources for ${resourceType}:`, error);
        break; // Exit the loop on API errors
      }
      
    } while (nextToken);
    
    return processedCount;
  }

  private async collectResourceConfiguration(
    resourceId: string,
    resourceType: ResourceType
  ): Promise<void> {
    try {
      // Get the latest configuration
      const configCommand = new GetResourceConfigHistoryCommand({
        resourceType,
        resourceId,
        limit: 1,
        laterTime: new Date(),
        chronologicalOrder: 'Reverse' // Get most recent first
      });
      
      const configResult = await this.configClient.send(configCommand);
      
      if (configResult.configurationItems && configResult.configurationItems.length > 0) {
        const configItem = configResult.configurationItems[0];
        await this.processConfigurationItem(configItem);
      }
      
      // Get compliance information
      await this.collectComplianceInfo(resourceId, resourceType);
      
    } catch (error) {
      console.error(`Error collecting configuration for ${resourceId}:`, error);
      throw error;
    }
  }

  private async processConfigurationItem(configItem: AWSConfigurationItem): Promise<void> {
    if (!configItem.resourceId || !configItem.resourceType) {
      console.log('Skipping configuration item with missing resourceId or resourceType');
      return;
    }

    try {
      // Convert AWS Config item to our internal format
      const internalConfigItem: ConfigurationItem = {
        resourceId: configItem.resourceId,
        resourceType: configItem.resourceType,
        configuration: configItem.configuration ? JSON.parse(configItem.configuration) : {},
        configurationItemStatus: configItem.configurationItemStatus || 'Unknown',
        configurationStateId: configItem.configurationStateId || 'unknown',
        resourceCreationTime: configItem.resourceCreationTime,
        tags: this.extractTags(configItem.tags),
        accountId: configItem.accountId || this.accountId,
        region: configItem.awsRegion || this.region,
        complianceStatus: 'NOT_APPLICABLE', // Will be updated by compliance check
        lastModified: new Date(),
        ttl: DataRetentionManager.getResourceConfigTTL()
      };

      // Validate the configuration item
      const validatedItem = SchemaValidator.validateConfigurationItem(internalConfigItem);
      
      // Store in database
      await this.dbService.putResourceConfig(validatedItem);
      
      // Log the action
      await this.logConfigurationChange(validatedItem, 'CONFIGURATION_STORED');
      
    } catch (error) {
      console.error(`Error processing configuration item for ${configItem.resourceId}:`, error);
      throw error;
    }
  }

  private async collectComplianceInfo(
    resourceId: string,
    resourceType: ResourceType
  ): Promise<void> {
    try {
      const complianceCommand = new GetComplianceDetailsByResourceCommand({
        ResourceType: resourceType,
        ResourceId: resourceId
      });
      
      const complianceResult = await this.configClient.send(complianceCommand);
      
      if (complianceResult.EvaluationResults) {
        // Determine overall compliance status
        let overallCompliance = 'COMPLIANT';
        
        for (const evaluation of complianceResult.EvaluationResults) {
          if (evaluation.ComplianceType === 'NON_COMPLIANT') {
            overallCompliance = 'NON_COMPLIANT';
            break;
          } else if (evaluation.ComplianceType === 'NOT_APPLICABLE' && overallCompliance === 'COMPLIANT') {
            overallCompliance = 'NOT_APPLICABLE';
          }
        }
        
        // Update the stored configuration with compliance status
        // This would require a separate update operation
        console.log(`Compliance status for ${resourceId}: ${overallCompliance}`);
      }
      
    } catch (error) {
      // Compliance information might not be available for all resources
      console.log(`No compliance information available for ${resourceId}:`, error);
    }
  }

  private async trackConfigurationChange(
    configItem: AWSConfigurationItem,
    diff: { changeType: string; changedProperties: Record<string, any> }
  ): Promise<void> {
    if (!configItem.resourceId) return;

    try {
      // Log the configuration change
      await this.logConfigurationChange(
        {
          resourceId: configItem.resourceId,
          resourceType: configItem.resourceType || 'Unknown',
          configuration: configItem.configuration ? JSON.parse(configItem.configuration) : {},
          configurationItemStatus: configItem.configurationItemStatus || 'Unknown',
          configurationStateId: configItem.configurationStateId || 'unknown',
          tags: this.extractTags(configItem.tags),
          accountId: configItem.accountId || this.accountId,
          region: configItem.awsRegion || this.region
        },
        'CONFIGURATION_CHANGED',
        {
          changeType: diff.changeType,
          changedProperties: diff.changedProperties
        }
      );
      
    } catch (error) {
      console.error(`Error tracking configuration change for ${configItem.resourceId}:`, error);
    }
  }

  private async logConfigurationChange(
    configItem: Partial<ConfigurationItem>,
    actionType: string,
    additionalDetails?: Record<string, any>
  ): Promise<void> {
    try {
      const logId = `config-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      
      await this.dbService.putAuditLog({
        logId,
        actionType,
        resourceId: configItem.resourceId || 'unknown',
        userId: 'system:config-collector',
        details: {
          resourceType: configItem.resourceType,
          configurationStateId: configItem.configurationStateId,
          accountId: configItem.accountId,
          region: configItem.region,
          ...additionalDetails
        },
        success: true
      });
      
    } catch (error) {
      console.error('Error logging configuration change:', error);
      // Don't throw here as this is just logging
    }
  }

  private extractTags(tags: Record<string, string> | undefined): Record<string, string> {
    if (!tags) return {};
    
    // AWS Config tags are already in the correct format
    return tags;
  }

  // Circuit breaker for handling API rate limits
  private async withRetry<T>(
    operation: () => Promise<T>,
    maxRetries: number = 3,
    baseDelay: number = 1000
  ): Promise<T> {
    let lastError: Error;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error as Error;
        
        if (attempt === maxRetries) {
          throw lastError;
        }
        
        // Exponential backoff with jitter
        const delay = baseDelay * Math.pow(2, attempt - 1) + Math.random() * 1000;
        console.log(`Attempt ${attempt} failed, retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError!;
  }
}

export const handler: Handler<CloudWatchEvent, void> = async (event: CloudWatchEvent, context: Context) => {
  console.log('Config collector triggered:', JSON.stringify(event, null, 2));
  console.log('Lambda context:', {
    functionName: context.functionName,
    functionVersion: context.functionVersion,
    remainingTimeInMillis: context.getRemainingTimeInMillis()
  });
  
  const collector = new ConfigCollector();
  
  try {
    if (event.source === 'aws.config') {
      // This is a Config change event
      await collector.processConfigChange(event);
      console.log('Config change processed successfully');
    } else {
      // This might be a scheduled event for full collection
      await collector.collectAllConfigurations();
      console.log('Full configuration collection completed successfully');
    }
  } catch (error) {
    console.error('Config collection failed:', error);
    throw error; // Re-throw to trigger Lambda error handling
  }
};