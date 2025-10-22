import React, { createContext, useContext, ReactNode } from 'react';
import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import { useAuth } from './AuthContext';
import { mockAIService } from '../services/mockAIService';

interface ApiContextType {
  api: AxiosInstance;
  get: <T = any>(url: string, config?: AxiosRequestConfig) => Promise<T>;
  post: <T = any>(url: string, data?: any, config?: AxiosRequestConfig) => Promise<T>;
  put: <T = any>(url: string, data?: any, config?: AxiosRequestConfig) => Promise<T>;
  delete: <T = any>(url: string, config?: AxiosRequestConfig) => Promise<T>;
  apiCall: (endpoint: string, options?: { method?: string; data?: any }) => Promise<any>;
}

const ApiContext = createContext<ApiContextType | undefined>(undefined);

interface ApiProviderProps {
  children: ReactNode;
}

export const ApiProvider: React.FC<ApiProviderProps> = ({ children }) => {
  const { token, logout } = useAuth();

  // Create axios instance with base configuration
  const api = axios.create({
    baseURL: process.env.REACT_APP_API_BASE_URL || 'https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod',
    timeout: 30000,
    headers: {
      'Content-Type': 'application/json',
    },
  });

  // Request interceptor to add authentication token (optional for demo)
  api.interceptors.request.use(
    (config) => {
      // For demo purposes, we'll skip authentication
      // if (token) {
      //   config.headers.Authorization = `Bearer ${token}`;
      // }
      return config;
    },
    (error) => {
      return Promise.reject(error);
    }
  );

  // Response interceptor to handle authentication errors
  api.interceptors.response.use(
    (response) => {
      return response;
    },
    (error) => {
      // Skip auth errors for demo
      // if (error.response?.status === 401) {
      //   logout();
      //   window.location.href = '/login';
      // }
      return Promise.reject(error);
    }
  );

  // Wrapper methods that return data directly
  const get = async <T = any>(url: string, config?: AxiosRequestConfig): Promise<T> => {
    const response = await api.get<T>(url, config);
    return response.data;
  };

  const post = async <T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> => {
    const response = await api.post<T>(url, data, config);
    return response.data;
  };

  const put = async <T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> => {
    const response = await api.put<T>(url, data, config);
    return response.data;
  };

  const del = async <T = any>(url: string, config?: AxiosRequestConfig): Promise<T> => {
    const response = await api.delete<T>(url, config);
    return response.data;
  };

  // Enhanced API call method that prioritizes real API calls
  const apiCall = async (endpoint: string, options: { method?: string; data?: any } = {}): Promise<any> => {
    const { method = 'GET', data } = options;
    const isDemoMode = process.env.REACT_APP_DEMO_MODE === 'true';
    const isProduction = process.env.REACT_APP_ENVIRONMENT === 'production';

    console.log(`🔗 API Call: ${method} ${endpoint} (Demo: ${isDemoMode}, Prod: ${isProduction})`);

    // Always try real API first in production mode
    if (isProduction && !isDemoMode) {
      console.log(`🚀 Making REAL API call to: ${endpoint}`);
      try {
        const apiEndpoint = endpoint.startsWith('/v1') ? endpoint : `/v1${endpoint}`;
        
        let result;
        switch (method.toUpperCase()) {
          case 'GET':
            result = await get(apiEndpoint);
            break;
          case 'POST':
            result = await post(apiEndpoint, data);
            break;
          case 'PUT':
            result = await put(apiEndpoint, data);
            break;
          case 'DELETE':
            result = await del(apiEndpoint);
            break;
          default:
            throw new Error(`Unsupported method: ${method}`);
        }
        
        console.log(`✅ Real API call successful for ${endpoint}:`, result);
        return result;
      } catch (error) {
        console.error(`❌ Real API call failed for ${endpoint}:`, error);
        throw error; // Don't fall back to mock data - throw the error
      }
    }

    // Use mock service only when explicitly in demo mode
    if (isDemoMode) {
      console.log(`🎭 Using MOCK data for ${endpoint} (Demo Mode)`);
      
      // Route AI-related endpoints to mock service for demo
      if (endpoint.includes('/ai-decisions')) {
        if (method === 'GET') {
          return await mockAIService.getAIDecisions();
        }
      }
      
      if (endpoint.includes('/ai-analyze')) {
        return await mockAIService.triggerAIAnalysis();
      }
      
      if (endpoint.includes('/approve')) {
        const decisionId = endpoint.split('/')[2];
        return await mockAIService.approveDecision(decisionId);
      }
      
      if (endpoint.includes('/execute')) {
        const decisionId = endpoint.split('/')[2];
        return await mockAIService.executeDecision(decisionId);
      }
      
      if (endpoint.includes('/health')) {
        return await mockAIService.getAgentHealth();
      }
      
      // Default mock fallback for demo mode
      console.log('🎭 Using mock fallback data');
      return {
        message: 'Mock data - Demo mode enabled',
        timestamp: new Date().toISOString()
      };
    }

    // For non-production or when production API fails, try real API
    console.log(`🔄 Attempting real API call to: ${endpoint}`);
    try {
      // Ensure endpoint starts with /v1 for API Gateway
      const apiEndpoint = endpoint.startsWith('/v1') ? endpoint : `/v1${endpoint}`;
      
      let result;
      switch (method.toUpperCase()) {
        case 'GET':
          result = await get(apiEndpoint);
          break;
        case 'POST':
          result = await post(apiEndpoint, data);
          break;
        case 'PUT':
          result = await put(apiEndpoint, data);
          break;
        case 'DELETE':
          result = await del(apiEndpoint);
          break;
        default:
          throw new Error(`Unsupported method: ${method}`);
      }
      
      console.log(`✅ API call successful for ${endpoint}:`, result);
      return result;
    } catch (error) {
      console.error(`❌ API call failed for ${endpoint}:`, error);
      throw error; // Don't use fallback data - let the error bubble up
    }
  };

  const value: ApiContextType = {
    api,
    get,
    post,
    put,
    delete: del,
    apiCall,
  };

  return (
    <ApiContext.Provider value={value}>
      {children}
    </ApiContext.Provider>
  );
};

export const useApi = (): ApiContextType => {
  const context = useContext(ApiContext);
  if (context === undefined) {
    throw new Error('useApi must be used within an ApiProvider');
  }
  return context;
};