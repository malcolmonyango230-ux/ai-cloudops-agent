import { STS, STSClient, AssumeRoleCommand, GetCallerIdentityCommand } from '@aws-sdk/client-sts';
import { Organizations, OrganizationsClient, ListAccountsCommand, DescribeAccountCommand } from '@aws-sdk/client-organizations';
import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';
import { 
  AccountConfiguration, 
  CrossAccountCredentials, 
  AccountDiscoveryResult,
  CrossAccountError,
  EnvironmentPolicy 
} from '../types';
import { StructuredLogger } from '../lambda/monitoring/structured-logger';

export class CrossAccountManager {
  private stsClient: STSClient;
  private organizationsClient: OrganizationsClient;
  private dynamoClient: DynamoDBDocument;
  private logger: StructuredLogger;
  private credentialsCache: Map<string, CrossAccountCredentials> = new Map();
  private readonly CACHE_TTL_MINUTES = 45; // Refresh before 1-hour expiration

  constructor() {
    this.stsClient = new STSClient({});
    this.organizationsClient = new OrganizationsClient({});
    this.dynamoClient = DynamoDBDocument.from(new DynamoDB({}));
    this.logger = new StructuredLogger('CrossAccountManager');
  }

  /**
   * Assume a cross-account role and return temporary credentials
   */
  async assumeRole(
    accountId: string,
    roleArn: string,
    externalId?: string,
    sessionName?: string
  ): Promise<CrossAccountCredentials> {
    const cacheKey = `${accountId}-${roleArn}`;
    
    // Check cache first
    const cachedCredentials = this.credentialsCache.get(cacheKey);
    if (cachedCredentials && this.isCredentialsValid(cachedCredentials)) {
      this.logger.info('Using cached credentials', { accountId, roleArn });
      return cachedCredentials;
    }

    try {
      const command = new AssumeRoleCommand({
        RoleArn: roleArn,
        RoleSessionName: sessionName || `CloudOpsAgent-${Date.now()}`,
        ExternalId: externalId,
        DurationSeconds: 3600 // 1 hour
      });

      const response = await this.stsClient.send(command);
      
      if (!response.Credentials) {
        throw new CrossAccountError(
          'Failed to assume role - no credentials returned',
          accountId,
          roleArn
        );
      }

      const credentials: CrossAccountCredentials = {
        accountId,
        accessKeyId: response.Credentials.AccessKeyId!,
        secretAccessKey: response.Credentials.SecretAccessKey!,
        sessionToken: response.Credentials.SessionToken!,
        expiration: response.Credentials.Expiration!,
        region: process.env.AWS_REGION || 'us-east-1'
      };

      // Cache the credentials
      this.credentialsCache.set(cacheKey, credentials);

      this.logger.info('Successfully assumed cross-account role', {
        accountId,
        roleArn,
        expiration: credentials.expiration
      });

      return credentials;
    } catch (error) {
      this.logger.error('Failed to assume cross-account role', {
        accountId,
        roleArn,
        error: error instanceof Error ? error.message : String(error)
      });
      
      throw new CrossAccountError(
        `Failed to assume role: ${error instanceof Error ? error.message : String(error)}`,
        accountId,
        roleArn,
        { originalError: error }
      );
    }
  }

  /**
   * Get AWS client with cross-account credentials
   */
  async getClientWithAssumedRole<T>(
    ClientClass: new (config: any) => T,
    accountId: string,
    roleArn: string,
    externalId?: string
  ): Promise<T> {
    const credentials = await this.assumeRole(accountId, roleArn, externalId);
    
    return new ClientClass({
      region: credentials.region,
      credentials: {
        accessKeyId: credentials.accessKeyId,
        secretAccessKey: credentials.secretAccessKey,
        sessionToken: credentials.sessionToken
      }
    });
  }

  /**
   * Discover accounts in the organization
   */
  async discoverAccounts(): Promise<AccountDiscoveryResult[]> {
    try {
      const command = new ListAccountsCommand({});
      const response = await this.organizationsClient.send(command);
      
      if (!response.Accounts) {
        return [];
      }

      const accounts: AccountDiscoveryResult[] = response.Accounts.map(account => ({
        accountId: account.Id!,
        accountName: account.Name,
        organizationId: account.Arn?.split('/')[1],
        status: account.Status as 'ACTIVE' | 'SUSPENDED' | 'CLOSED',
        joinedMethod: account.JoinedMethod as 'INVITED' | 'CREATED',
        joinedTimestamp: account.JoinedTimestamp,
        tags: {} // Organizations API doesn't return tags in list operation
      }));

      this.logger.info('Discovered organization accounts', {
        accountCount: accounts.length
      });

      return accounts;
    } catch (error) {
      this.logger.error('Failed to discover accounts', {
        error: error instanceof Error ? error.message : String(error)
      });
      
      // If not in an organization, return empty array
      if (error instanceof Error && error.name === 'AWSOrganizationsNotInUseException') {
        return [];
      }
      
      throw error;
    }
  }

  /**
   * Register a new account for cross-account access
   */
  async registerAccount(accountConfig: Omit<AccountConfiguration, 'registeredAt'>): Promise<void> {
    try {
      // Validate the role can be assumed
      await this.assumeRole(
        accountConfig.accountId,
        accountConfig.crossAccountRoleArn,
        accountConfig.externalId
      );

      const fullConfig: AccountConfiguration = {
        ...accountConfig,
        registeredAt: new Date()
      };

      await this.dynamoClient.put({
        TableName: process.env.ACCOUNTS_TABLE_NAME!,
        Item: {
          ...fullConfig,
          pk: `ACCOUNT#${accountConfig.accountId}`,
          sk: 'CONFIG',
          ttl: accountConfig.ttl
        }
      });

      this.logger.info('Successfully registered account', {
        accountId: accountConfig.accountId,
        environment: accountConfig.environment
      });
    } catch (error) {
      this.logger.error('Failed to register account', {
        accountId: accountConfig.accountId,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Get account configuration
   */
  async getAccountConfiguration(accountId: string): Promise<AccountConfiguration | null> {
    try {
      const response = await this.dynamoClient.get({
        TableName: process.env.ACCOUNTS_TABLE_NAME!,
        Key: {
          pk: `ACCOUNT#${accountId}`,
          sk: 'CONFIG'
        }
      });

      if (!response.Item) {
        return null;
      }

      const { pk, sk, ...config } = response.Item;
      return config as AccountConfiguration;
    } catch (error) {
      this.logger.error('Failed to get account configuration', {
        accountId,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * List all registered accounts
   */
  async listRegisteredAccounts(environment?: string): Promise<AccountConfiguration[]> {
    try {
      const params: any = {
        TableName: process.env.ACCOUNTS_TABLE_NAME!,
        FilterExpression: 'sk = :sk AND isActive = :active',
        ExpressionAttributeValues: {
          ':sk': 'CONFIG',
          ':active': true
        }
      };

      if (environment) {
        params.FilterExpression += ' AND environment = :env';
        params.ExpressionAttributeValues[':env'] = environment;
      }

      const response = await this.dynamoClient.scan(params);
      
      if (!response.Items) {
        return [];
      }

      return response.Items.map(item => {
        const { pk, sk, ...config } = item;
        return config as AccountConfiguration;
      });
    } catch (error) {
      this.logger.error('Failed to list registered accounts', {
        environment,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Update account access timestamp
   */
  async updateLastAccessed(accountId: string): Promise<void> {
    try {
      await this.dynamoClient.update({
        TableName: process.env.ACCOUNTS_TABLE_NAME!,
        Key: {
          pk: `ACCOUNT#${accountId}`,
          sk: 'CONFIG'
        },
        UpdateExpression: 'SET lastAccessedAt = :timestamp',
        ExpressionAttributeValues: {
          ':timestamp': new Date()
        }
      });
    } catch (error) {
      this.logger.warn('Failed to update last accessed timestamp', {
        accountId,
        error: error instanceof Error ? error.message : String(error)
      });
      // Don't throw - this is not critical
    }
  }

  /**
   * Validate account access
   */
  async validateAccountAccess(accountId: string): Promise<boolean> {
    try {
      const config = await this.getAccountConfiguration(accountId);
      if (!config || !config.isActive) {
        return false;
      }

      // Try to assume the role
      await this.assumeRole(
        accountId,
        config.crossAccountRoleArn,
        config.externalId
      );

      await this.updateLastAccessed(accountId);
      return true;
    } catch (error) {
      this.logger.error('Account access validation failed', {
        accountId,
        error: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  /**
   * Get current caller identity
   */
  async getCurrentIdentity(): Promise<{ accountId: string; arn: string; userId: string }> {
    try {
      const command = new GetCallerIdentityCommand({});
      const response = await this.stsClient.send(command);
      
      return {
        accountId: response.Account!,
        arn: response.Arn!,
        userId: response.UserId!
      };
    } catch (error) {
      this.logger.error('Failed to get caller identity', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Cleanup expired credentials from cache
   */
  cleanupExpiredCredentials(): void {
    const now = new Date();
    for (const [key, credentials] of this.credentialsCache.entries()) {
      if (credentials.expiration <= now) {
        this.credentialsCache.delete(key);
        this.logger.debug('Removed expired credentials from cache', { key });
      }
    }
  }

  /**
   * Check if credentials are still valid
   */
  private isCredentialsValid(credentials: CrossAccountCredentials): boolean {
    const now = new Date();
    const expirationBuffer = new Date(credentials.expiration.getTime() - (this.CACHE_TTL_MINUTES * 60 * 1000));
    return now < expirationBuffer;
  }

  /**
   * Bulk register accounts from discovery
   */
  async bulkRegisterAccounts(
    discoveredAccounts: AccountDiscoveryResult[],
    roleArnTemplate: string,
    environment: string,
    externalId?: string
  ): Promise<{ successful: string[]; failed: Array<{ accountId: string; error: string }> }> {
    const successful: string[] = [];
    const failed: Array<{ accountId: string; error: string }> = [];

    for (const account of discoveredAccounts) {
      try {
        if (account.status !== 'ACTIVE') {
          failed.push({
            accountId: account.accountId,
            error: `Account status is ${account.status}`
          });
          continue;
        }

        const roleArn = roleArnTemplate.replace('{ACCOUNT_ID}', account.accountId);
        
        const accountConfig: Omit<AccountConfiguration, 'registeredAt'> = {
          accountId: account.accountId,
          accountName: account.accountName || `Account-${account.accountId}`,
          environment: environment as any,
          region: process.env.AWS_REGION || 'us-east-1',
          crossAccountRoleArn: roleArn,
          externalId,
          isActive: true,
          policies: [],
          tags: account.tags
        };

        await this.registerAccount(accountConfig);
        successful.push(account.accountId);
      } catch (error) {
        failed.push({
          accountId: account.accountId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    this.logger.info('Bulk account registration completed', {
      successful: successful.length,
      failed: failed.length,
      environment
    });

    return { successful, failed };
  }
}