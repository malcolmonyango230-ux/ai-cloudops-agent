import { verify } from 'jsonwebtoken';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';

const secretsManager = new SecretsManagerClient({
  region: process.env.AWS_REGION || 'us-east-1'
});

interface UserClaims {
  username: string;
  email: string;
  roles: string[];
  permissions: string[];
  accountId?: string;
  sub: string;
  iat: number;
  exp: number;
}

// Cache for JWT secret to avoid repeated API calls
let jwtSecret: string | null = null;

/**
 * Validates a JWT token
 */
export async function validateJWT(token: string): Promise<boolean> {
  try {
    const secret = await getJWTSecret();
    verify(token, secret);
    return true;
  } catch (error) {
    console.error('JWT validation failed:', error);
    return false;
  }
}

/**
 * Extracts user information from a JWT token
 */
export async function extractUserFromToken(token: string): Promise<UserClaims> {
  try {
    const secret = await getJWTSecret();
    const decoded = verify(token, secret) as UserClaims;
    
    return {
      username: decoded.username || decoded.sub,
      email: decoded.email,
      roles: decoded.roles || [],
      permissions: decoded.permissions || [],
      accountId: decoded.accountId,
      sub: decoded.sub,
      iat: decoded.iat,
      exp: decoded.exp
    };
  } catch (error) {
    console.error('Token extraction failed:', error);
    throw new Error('Invalid token');
  }
}

/**
 * Checks if a user has a specific permission
 */
export function hasPermission(user: UserClaims, permission: string): boolean {
  // Check direct permissions
  if (user.permissions.includes(permission)) {
    return true;
  }
  
  // Check role-based permissions
  const rolePermissions = getRolePermissions(user.roles);
  return rolePermissions.includes(permission);
}

/**
 * Checks if a user has any of the specified roles
 */
export function hasRole(user: UserClaims, roles: string[]): boolean {
  return user.roles.some(role => roles.includes(role));
}

/**
 * Gets permissions for given roles
 */
function getRolePermissions(roles: string[]): string[] {
  const rolePermissionMap: Record<string, string[]> = {
    'admin': [
      'configurations:read',
      'configurations:write',
      'configurations:delete',
      'recommendations:read',
      'recommendations:approve',
      'accounts:read',
      'accounts:write',
      'accounts:delete',
      'workflows:read',
      'workflows:write',
      'workflows:delete',
      'metrics:read',
      'audit:read'
    ],
    'operator': [
      'configurations:read',
      'configurations:write',
      'recommendations:read',
      'recommendations:approve',
      'accounts:read',
      'workflows:read',
      'metrics:read'
    ],
    'viewer': [
      'configurations:read',
      'recommendations:read',
      'accounts:read',
      'workflows:read',
      'metrics:read'
    ],
    'approver': [
      'recommendations:read',
      'recommendations:approve',
      'workflows:read'
    ]
  };
  
  const permissions: string[] = [];
  roles.forEach(role => {
    const rolePerms = rolePermissionMap[role.toLowerCase()];
    if (rolePerms) {
      permissions.push(...rolePerms);
    }
  });
  
  return [...new Set(permissions)]; // Remove duplicates
}

/**
 * Retrieves JWT secret from AWS Secrets Manager
 */
async function getJWTSecret(): Promise<string> {
  if (jwtSecret) {
    return jwtSecret;
  }
  
  const secretName = process.env.JWT_SECRET_NAME || 'cloudops-agent/jwt-secret';
  
  try {
    const command = new GetSecretValueCommand({
      SecretId: secretName
    });
    
    const response = await secretsManager.send(command);
    
    if (response.SecretString) {
      const secret = JSON.parse(response.SecretString);
      jwtSecret = secret.key || secret.secret || response.SecretString;
    } else if (response.SecretBinary) {
      jwtSecret = Buffer.from(response.SecretBinary).toString('utf-8');
    } else {
      throw new Error('No secret value found');
    }
    
    return jwtSecret;
  } catch (error) {
    console.error('Failed to retrieve JWT secret:', error);
    
    // Fallback to environment variable for development
    const envSecret = process.env.JWT_SECRET;
    if (envSecret) {
      console.warn('Using JWT secret from environment variable (not recommended for production)');
      jwtSecret = envSecret;
      return jwtSecret;
    }
    
    throw new Error('JWT secret not available');
  }
}

/**
 * Generates a JWT token for testing purposes
 */
export function generateTestToken(user: Partial<UserClaims>, secret: string): string {
  const jwt = require('jsonwebtoken');
  
  const payload: UserClaims = {
    username: user.username || 'test-user',
    email: user.email || 'test@example.com',
    roles: user.roles || ['viewer'],
    permissions: user.permissions || [],
    accountId: user.accountId,
    sub: user.sub || user.username || 'test-user',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + (60 * 60) // 1 hour
  };
  
  return jwt.sign(payload, secret);
}

/**
 * Validates API key authentication (alternative to JWT)
 */
export async function validateAPIKey(apiKey: string): Promise<UserClaims | null> {
  // This would typically validate against a database or external service
  // For now, return null to indicate API key auth is not implemented
  return null;
}

/**
 * Extracts user context from various authentication methods
 */
export async function extractUserContext(authHeader: string): Promise<UserClaims> {
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    return await extractUserFromToken(token);
  } else if (authHeader.startsWith('ApiKey ')) {
    const apiKey = authHeader.substring(7);
    const user = await validateAPIKey(apiKey);
    if (!user) {
      throw new Error('Invalid API key');
    }
    return user;
  } else {
    throw new Error('Unsupported authentication method');
  }
}

/**
 * Middleware for request rate limiting (placeholder)
 */
export function checkRateLimit(user: UserClaims, endpoint: string): boolean {
  // Placeholder for rate limiting logic
  // Would typically check against Redis or DynamoDB
  return true;
}

/**
 * Logs authentication events for audit purposes
 */
export async function logAuthEvent(
  event: 'LOGIN' | 'LOGOUT' | 'TOKEN_REFRESH' | 'PERMISSION_DENIED',
  user: UserClaims,
  details?: Record<string, any>
): Promise<void> {
  console.log('Auth Event:', {
    event,
    username: user.username,
    timestamp: new Date().toISOString(),
    details
  });
  
  // In a real implementation, this would write to an audit log
}