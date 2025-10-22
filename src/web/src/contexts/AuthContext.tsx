import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface User {
  username: string;
  email: string;
  roles: string[];
  permissions: string[];
  accountId?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (token: string, user: User) => void;
  logout: () => void;
  isAuthenticated: boolean;
  hasPermission: (permission: string) => boolean;
  hasRole: (role: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    // For demo purposes, auto-login with a default user
    const defaultUser: User = {
      username: 'demo-user',
      email: 'demo@cloudops.com',
      roles: ['admin'],
      permissions: [
        'configurations:read',
        'configurations:write',
        'recommendations:read',
        'recommendations:approve',
        'accounts:read',
        'workflows:read',
        'metrics:read'
      ],
      accountId: 'demo-account'
    };
    
    // Check for stored authentication on app load
    const storedToken = localStorage.getItem('cloudops_token');
    const storedUser = localStorage.getItem('cloudops_user');
    
    if (storedToken && storedUser) {
      try {
        const parsedUser = JSON.parse(storedUser);
        setToken(storedToken);
        setUser(parsedUser);
      } catch (error) {
        console.error('Failed to parse stored user data:', error);
        localStorage.removeItem('cloudops_token');
        localStorage.removeItem('cloudops_user');
        // Auto-login with default user
        setToken('demo-token');
        setUser(defaultUser);
      }
    } else {
      // Auto-login with default user for demo
      setToken('demo-token');
      setUser(defaultUser);
    }
  }, []);

  const login = (newToken: string, newUser: User) => {
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('cloudops_token', newToken);
    localStorage.setItem('cloudops_user', JSON.stringify(newUser));
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('cloudops_token');
    localStorage.removeItem('cloudops_user');
  };

  const hasPermission = (permission: string): boolean => {
    if (!user) return false;
    return user.permissions.includes(permission) || hasRolePermission(permission);
  };

  const hasRole = (role: string): boolean => {
    if (!user) return false;
    return user.roles.includes(role);
  };

  const hasRolePermission = (permission: string): boolean => {
    if (!user) return false;
    
    const rolePermissions: Record<string, string[]> = {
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

    return user.roles.some(role => 
      rolePermissions[role.toLowerCase()]?.includes(permission)
    );
  };

  const value: AuthContextType = {
    user,
    token,
    login,
    logout,
    isAuthenticated: !!token && !!user,
    hasPermission,
    hasRole,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};