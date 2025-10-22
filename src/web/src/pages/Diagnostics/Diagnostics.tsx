import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  Typography,
  Button,
  Card,
  CardContent,
  Alert,
  Chip,
  Grid,
  CircularProgress,
  Divider
} from '@mui/material';
import {
  CheckCircle as CheckCircleIcon,
  Error as ErrorIcon,
  Refresh as RefreshIcon,
  Api as ApiIcon,
  Cloud as CloudIcon
} from '@mui/icons-material';
import { useApi } from '../../contexts/ApiContext';

interface TestResult {
  name: string;
  status: 'success' | 'error' | 'loading';
  data?: any;
  error?: string;
  timestamp?: string;
}

const Diagnostics: React.FC = () => {
  const { apiCall } = useApi();
  const [tests, setTests] = useState<TestResult[]>([]);
  const [isRunning, setIsRunning] = useState(false);

  const testEndpoints = [
    { name: 'Health Check', endpoint: '/health' },
    { name: 'Dashboard Metrics', endpoint: '/dashboard/metrics' },
    { name: 'Dashboard Resources', endpoint: '/dashboard/resources' },
    { name: 'AI Recommendations', endpoint: '/recommendations' },
    { name: 'AI Analysis', endpoint: '/ai-analyze' }
  ];

  const runDiagnostics = async () => {
    setIsRunning(true);
    const results: TestResult[] = [];

    for (const test of testEndpoints) {
      const result: TestResult = {
        name: test.name,
        status: 'loading'
      };
      
      results.push(result);
      setTests([...results]);

      try {
        console.log(`🧪 Testing ${test.name} at ${test.endpoint}`);
        const data = await apiCall(test.endpoint);
        
        result.status = 'success';
        result.data = data;
        result.timestamp = new Date().toISOString();
        
        console.log(`✅ ${test.name} SUCCESS:`, data);
      } catch (error) {
        result.status = 'error';
        result.error = (error as Error).message;
        result.timestamp = new Date().toISOString();
        
        console.error(`❌ ${test.name} FAILED:`, error);
      }

      setTests([...results]);
    }

    setIsRunning(false);
  };

  useEffect(() => {
    runDiagnostics();
  }, []);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'success':
        return <CheckCircleIcon color="success" />;
      case 'error':
        return <ErrorIcon color="error" />;
      case 'loading':
        return <CircularProgress size={24} />;
      default:
        return null;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'success':
        return 'success';
      case 'error':
        return 'error';
      case 'loading':
        return 'info';
      default:
        return 'default';
    }
  };

  const renderTestData = (test: TestResult) => {
    if (!test.data) return null;

    if (test.name === 'Dashboard Metrics') {
      return (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" color="text.secondary">
            <strong>Total Resources:</strong> {test.data.totalResources}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>S3 Buckets:</strong> {test.data.resourceBreakdown?.s3Buckets || 0}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>EC2 Instances:</strong> {test.data.resourceBreakdown?.ec2Instances || 0}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>Monthly Savings:</strong> ${test.data.monthlySavings}
          </Typography>
        </Box>
      );
    }

    if (test.name === 'AI Recommendations') {
      return (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" color="text.secondary">
            <strong>Total Recommendations:</strong> {test.data.summary?.total || test.data.recommendations?.length || 0}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>Total Savings:</strong> ${test.data.summary?.totalSavings || 0}
          </Typography>
        </Box>
      );
    }

    if (test.name === 'AI Analysis') {
      return (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" color="text.secondary">
            <strong>AI Model:</strong> {test.data.analysis?.modelUsed || 'Unknown'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>Cost Score:</strong> {test.data.analysis?.costOptimizationScore || 0}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>Security Score:</strong> {test.data.analysis?.securityScore || 0}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>Risk Level:</strong> {test.data.analysis?.riskLevel || 'Unknown'}
          </Typography>
        </Box>
      );
    }

    if (test.name === 'Health Check') {
      return (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" color="text.secondary">
            <strong>Status:</strong> {test.data.status}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>Region:</strong> {test.data.region}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>Environment:</strong> {test.data.environment}
          </Typography>
        </Box>
      );
    }

    return null;
  };

  const successCount = tests.filter(t => t.status === 'success').length;
  const errorCount = tests.filter(t => t.status === 'error').length;

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <ApiIcon color="primary" />
          Real AWS Connection Diagnostics
        </Typography>
        <Typography variant="body1" color="text.secondary">
          This page tests the connection to your real AWS APIs to verify live data integration.
        </Typography>
      </Box>

      {/* Environment Info */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>Environment Configuration</Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Typography variant="body2">
                <strong>API Base URL:</strong> {process.env.REACT_APP_API_BASE_URL}
              </Typography>
              <Typography variant="body2">
                <strong>Demo Mode:</strong> {process.env.REACT_APP_DEMO_MODE}
              </Typography>
              <Typography variant="body2">
                <strong>Environment:</strong> {process.env.REACT_APP_ENVIRONMENT}
              </Typography>
            </Grid>
            <Grid item xs={12} md={6}>
              <Typography variant="body2">
                <strong>AWS Region:</strong> {process.env.REACT_APP_AWS_REGION}
              </Typography>
              <Typography variant="body2">
                <strong>AWS Account:</strong> {process.env.REACT_APP_AWS_ACCOUNT_ID}
              </Typography>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Test Results Summary */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Typography variant="h6">Connection Test Results</Typography>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={runDiagnostics}
              disabled={isRunning}
            >
              {isRunning ? 'Testing...' : 'Run Tests'}
            </Button>
          </Box>
          
          <Box sx={{ display: 'flex', gap: 2, mb: 2 }}>
            <Chip
              icon={<CheckCircleIcon />}
              label={`${successCount} Passed`}
              color="success"
              variant="outlined"
            />
            <Chip
              icon={<ErrorIcon />}
              label={`${errorCount} Failed`}
              color="error"
              variant="outlined"
            />
          </Box>

          {successCount === tests.length && tests.length > 0 && (
            <Alert severity="success" sx={{ mb: 2 }}>
              🎉 All tests passed! Your app is successfully connected to real AWS APIs.
            </Alert>
          )}

          {errorCount > 0 && (
            <Alert severity="error" sx={{ mb: 2 }}>
              ⚠️ Some tests failed. Check the details below and verify your AWS configuration.
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Individual Test Results */}
      <Grid container spacing={2}>
        {tests.map((test, index) => (
          <Grid item xs={12} md={6} key={index}>
            <Card>
              <CardContent>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                  {getStatusIcon(test.status)}
                  <Typography variant="h6">{test.name}</Typography>
                  <Chip
                    label={test.status}
                    color={getStatusColor(test.status) as any}
                    size="small"
                  />
                </Box>

                {test.error && (
                  <Alert severity="error" sx={{ mb: 2 }}>
                    {test.error}
                  </Alert>
                )}

                {renderTestData(test)}

                {test.timestamp && (
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
                    Last tested: {new Date(test.timestamp).toLocaleString()}
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Instructions */}
      <Card sx={{ mt: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CloudIcon color="primary" />
            What This Means
          </Typography>
          <Divider sx={{ mb: 2 }} />
          
          <Typography variant="body2" paragraph>
            <strong>✅ All tests passing:</strong> Your app is connected to real AWS APIs and showing live data from your AWS account.
          </Typography>
          
          <Typography variant="body2" paragraph>
            <strong>❌ Tests failing:</strong> The app may be falling back to mock data. Check:
          </Typography>
          
          <Box component="ul" sx={{ pl: 3 }}>
            <li>AWS Lambda function is deployed and running</li>
            <li>API Gateway is properly configured</li>
            <li>Lambda has correct AWS permissions</li>
            <li>Network connectivity to AWS services</li>
          </Box>

          <Typography variant="body2" sx={{ mt: 2 }}>
            <strong>Real Data Indicators:</strong> Look for actual resource counts (like 3 S3 buckets) that match your AWS CLI output.
          </Typography>
        </CardContent>
      </Card>
    </Container>
  );
};

export default Diagnostics;