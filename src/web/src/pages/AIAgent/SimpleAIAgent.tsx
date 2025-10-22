import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  Grid,
  Card,
  CardContent,
  Typography,
  Button,
  Chip,
  Alert,
  CircularProgress,
  Avatar,
  Paper,
} from '@mui/material';
import {
  SmartToy as SmartToyIcon,
  CloudQueue as CloudQueueIcon,
  Refresh as RefreshIcon,
  Analytics as AnalyticsIcon,
  CheckCircle as CheckCircleIcon,
} from '@mui/icons-material';
import { useApi } from '../../contexts/ApiContext';

interface AgentStatus {
  status: string;
  environment: string;
  timestamp: string;
  version: string;
  services: {
    api: string;
    database: string;
    ai_engine: string;
    ec2: string;
    rds: string;
  };
  region: string;
}

interface AccountData {
  accounts: Array<{
    accountId: string;
    accountName: string;
    environment: string;
    status: string;
    lastScan: string;
    resourceCount: number;
    recommendations: number;
    monthlyCost: number;
    resources: {
      ec2Instances: number;
      rdsInstances: number;
      s3Buckets: number;
    };
  }>;
  timestamp: string;
}

interface RecommendationData {
  recommendations: any[];
  summary: {
    total: number;
    pending: number;
    approved: number;
    implemented: number;
    totalSavings: number;
  };
  timestamp: string;
  aiEnhanced: boolean;
}

const SimpleAIAgent: React.FC = () => {
  const { apiCall } = useApi();
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [accountData, setAccountData] = useState<AccountData | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendationData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const checkHealth = async () => {
    try {
      setLoading(true);
      const health = await apiCall('/health');
      setAgentStatus(health);
      setSuccess('✅ Agent health check completed successfully');
    } catch (err) {
      setError('❌ Health check failed: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const loadAccountData = async () => {
    try {
      setLoading(true);
      const accounts = await apiCall('/accounts');
      setAccountData(accounts);
      setSuccess('✅ Account data loaded successfully');
    } catch (err) {
      setError('❌ Failed to load account data: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const loadRecommendations = async () => {
    try {
      setLoading(true);
      const recs = await apiCall('/recommendations');
      setRecommendations(recs);
      setSuccess('✅ Recommendations loaded successfully');
    } catch (err) {
      setError('❌ Failed to load recommendations: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const loadAllData = async () => {
    setError(null);
    await checkHealth();
    await loadAccountData();
    await loadRecommendations();
  };

  useEffect(() => {
    loadAllData();
  }, []);

  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      {/* Header */}
      <Box sx={{ mb: 4, textAlign: 'center' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', mb: 2 }}>
          <Avatar sx={{ width: 64, height: 64, mr: 2, bgcolor: 'primary.main' }}>
            <SmartToyIcon sx={{ fontSize: 32 }} />
          </Avatar>
          <Box>
            <Typography variant="h3" component="h1" sx={{ fontWeight: 'bold', color: 'primary.main' }}>
              🤖 AI CloudOps Agent
            </Typography>
            <Typography variant="h6" color="text.secondary">
              Real AWS Infrastructure Management • Live Data
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* Status Messages */}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      
      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      {/* Control Panel */}
      <Card sx={{ mb: 4 }}>
        <CardContent>
          <Typography variant="h5" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AnalyticsIcon color="primary" />
            Real-Time AI Agent Control Panel
          </Typography>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mt: 2 }}>
            <Button
              variant="contained"
              size="large"
              startIcon={loading ? <CircularProgress size={20} color="inherit" /> : <RefreshIcon />}
              onClick={loadAllData}
              disabled={loading}
              sx={{ minWidth: 200 }}
            >
              {loading ? 'Loading...' : 'Refresh All Data'}
            </Button>
            
            <Button
              variant="outlined"
              size="large"
              startIcon={<CloudQueueIcon />}
              onClick={checkHealth}
              disabled={loading}
            >
              Health Check
            </Button>
          </Box>
        </CardContent>
      </Card>

      {/* Real Data Dashboard */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        {/* Agent Status */}
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Avatar sx={{ 
                width: 56, 
                height: 56, 
                mx: 'auto', 
                mb: 2,
                bgcolor: agentStatus?.status === 'healthy' ? 'success.main' : 'error.main'
              }}>
                <SmartToyIcon />
              </Avatar>
              <Typography variant="h6" gutterBottom>Agent Status</Typography>
              <Chip 
                label={agentStatus?.status || 'Unknown'} 
                color={agentStatus?.status === 'healthy' ? 'success' : 'error'}
                sx={{ mb: 1 }}
              />
              <Typography variant="body2" color="text.secondary">
                Version {agentStatus?.version || 'Unknown'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Environment: {agentStatus?.environment || 'Unknown'}
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        {/* AWS Account Info */}
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Avatar sx={{ width: 56, height: 56, mx: 'auto', mb: 2, bgcolor: 'info.main' }}>
                <CloudQueueIcon />
              </Avatar>
              <Typography variant="h6" gutterBottom>AWS Account</Typography>
              {accountData?.accounts[0] && (
                <>
                  <Typography variant="body1" sx={{ fontWeight: 'bold' }}>
                    {accountData.accounts[0].accountId}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {accountData.accounts[0].accountName}
                  </Typography>
                  <Chip 
                    label={accountData.accounts[0].status} 
                    color="success"
                    size="small"
                    sx={{ mt: 1 }}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Resource Count */}
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Avatar sx={{ width: 56, height: 56, mx: 'auto', mb: 2, bgcolor: 'secondary.main' }}>
                <AnalyticsIcon />
              </Avatar>
              <Typography variant="h6" gutterBottom>Resources</Typography>
              {accountData?.accounts[0] && (
                <>
                  <Typography variant="h4" sx={{ fontWeight: 'bold', color: 'primary.main' }}>
                    {accountData.accounts[0].resourceCount}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Total Resources
                  </Typography>
                </>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Detailed Resource Breakdown */}
      {accountData?.accounts[0] && (
        <Card sx={{ mb: 4 }}>
          <CardContent>
            <Typography variant="h5" gutterBottom>
              📊 Real AWS Resource Analysis
            </Typography>
            <Grid container spacing={2} sx={{ mt: 1 }}>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 2, textAlign: 'center' }}>
                  <Typography variant="h4" color="primary.main">
                    {accountData.accounts[0].resources.ec2Instances}
                  </Typography>
                  <Typography variant="body1">EC2 Instances</Typography>
                  <Chip 
                    label={accountData.accounts[0].resources.ec2Instances > 0 ? 'Active' : 'None'} 
                    color={accountData.accounts[0].resources.ec2Instances > 0 ? 'success' : 'default'}
                    size="small"
                  />
                </Paper>
              </Grid>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 2, textAlign: 'center' }}>
                  <Typography variant="h4" color="secondary.main">
                    {accountData.accounts[0].resources.rdsInstances}
                  </Typography>
                  <Typography variant="body1">RDS Instances</Typography>
                  <Chip 
                    label={accountData.accounts[0].resources.rdsInstances > 0 ? 'Active' : 'None'} 
                    color={accountData.accounts[0].resources.rdsInstances > 0 ? 'success' : 'default'}
                    size="small"
                  />
                </Paper>
              </Grid>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 2, textAlign: 'center' }}>
                  <Typography variant="h4" color="info.main">
                    {accountData.accounts[0].resources.s3Buckets}
                  </Typography>
                  <Typography variant="body1">S3 Buckets</Typography>
                  <Chip 
                    label={accountData.accounts[0].resources.s3Buckets > 0 ? 'Active' : 'None'} 
                    color={accountData.accounts[0].resources.s3Buckets > 0 ? 'success' : 'default'}
                    size="small"
                  />
                </Paper>
              </Grid>
            </Grid>
          </CardContent>
        </Card>
      )}

      {/* Service Status */}
      {agentStatus && (
        <Card sx={{ mb: 4 }}>
          <CardContent>
            <Typography variant="h5" gutterBottom>
              🔧 Service Health Status
            </Typography>
            <Grid container spacing={2} sx={{ mt: 1 }}>
              {Object.entries(agentStatus.services).map(([service, status]) => (
                <Grid item xs={12} sm={6} md={2.4} key={service}>
                  <Paper sx={{ p: 2, textAlign: 'center' }}>
                    <CheckCircleIcon 
                      color={status === 'healthy' ? 'success' : status === 'degraded' ? 'warning' : 'error'}
                      sx={{ fontSize: 32, mb: 1 }}
                    />
                    <Typography variant="body1" sx={{ textTransform: 'capitalize' }}>
                      {service.replace('_', ' ')}
                    </Typography>
                    <Chip 
                      label={status} 
                      color={status === 'healthy' ? 'success' : status === 'degraded' ? 'warning' : 'error'}
                      size="small"
                    />
                  </Paper>
                </Grid>
              ))}
            </Grid>
          </CardContent>
        </Card>
      )}

      {/* Recommendations Status */}
      {recommendations && (
        <Card>
          <CardContent>
            <Typography variant="h5" gutterBottom>
              💡 AI Recommendations Status
            </Typography>
            <Grid container spacing={2} sx={{ mt: 1 }}>
              <Grid item xs={12} md={3}>
                <Paper sx={{ p: 2, textAlign: 'center' }}>
                  <Typography variant="h4" color="primary.main">
                    {recommendations.summary.total}
                  </Typography>
                  <Typography variant="body1">Total Recommendations</Typography>
                </Paper>
              </Grid>
              <Grid item xs={12} md={3}>
                <Paper sx={{ p: 2, textAlign: 'center' }}>
                  <Typography variant="h4" color="warning.main">
                    {recommendations.summary.pending}
                  </Typography>
                  <Typography variant="body1">Pending Review</Typography>
                </Paper>
              </Grid>
              <Grid item xs={12} md={3}>
                <Paper sx={{ p: 2, textAlign: 'center' }}>
                  <Typography variant="h4" color="success.main">
                    {recommendations.summary.implemented}
                  </Typography>
                  <Typography variant="body1">Implemented</Typography>
                </Paper>
              </Grid>
              <Grid item xs={12} md={3}>
                <Paper sx={{ p: 2, textAlign: 'center' }}>
                  <Typography variant="h4" color="info.main">
                    ${recommendations.summary.totalSavings}
                  </Typography>
                  <Typography variant="body1">Potential Savings</Typography>
                </Paper>
              </Grid>
            </Grid>
            
            <Box sx={{ mt: 2, textAlign: 'center' }}>
              <Chip 
                label={recommendations.aiEnhanced ? 'AI Enhanced' : 'Basic Analysis'} 
                color={recommendations.aiEnhanced ? 'success' : 'default'}
                icon={<SmartToyIcon />}
              />
            </Box>
          </CardContent>
        </Card>
      )}

      {/* Real-time Info */}
      <Box sx={{ mt: 4, textAlign: 'center' }}>
        <Typography variant="body2" color="text.secondary">
          🔄 Last updated: {new Date().toLocaleTimeString()} • 
          🌐 API: https://j4mxjtyax5.execute-api.us-east-1.amazonaws.com/prod • 
          ✅ Real AWS Data
        </Typography>
      </Box>
    </Container>
  );
};

export default SimpleAIAgent;