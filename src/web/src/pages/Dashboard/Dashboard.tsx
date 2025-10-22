import React, { useState, useEffect } from 'react';
import {
  Grid,
  Card,
  CardContent,
  Typography,
  Box,
  CircularProgress,
  Alert,
  Chip,
  IconButton,
  Tooltip,
  Button,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  LinearProgress,
} from '@mui/material';
import {
  Refresh as RefreshIcon,
  TrendingUp,
  TrendingDown,
  Warning,
  CheckCircle,
  Error,
  Cloud as CloudIcon,
  Storage as StorageIcon,
  Memory as MemoryIcon,
  Speed as SpeedIcon,
} from '@mui/icons-material';
import { useApi } from '../../contexts/ApiContext';

interface DashboardMetrics {
  totalResources: number;
  activeRecommendations: number;
  pendingApprovals: number;
  monthlySavings: number;
  systemHealth: 'healthy' | 'warning' | 'critical';
  lastUpdated: string;
}

interface ResourceMetrics {
  resourceType: string;
  count: number;
  healthyCount: number;
  warningCount: number;
  criticalCount: number;
}

const Dashboard: React.FC = () => {
  const { apiCall } = useApi();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [resourceBreakdown, setResourceBreakdown] = useState<ResourceMetrics[]>([]);
  const [recentRecommendations, setRecentRecommendations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Load metrics
      const metricsData = await apiCall('/dashboard/metrics');
      setMetrics(metricsData);

      // Load resource breakdown
      const resourcesData = await apiCall('/dashboard/resources');
      setResourceBreakdown(resourcesData || []);

      // Load recommendations
      const recommendationsData = await apiCall('/recommendations');
      setRecentRecommendations(recommendationsData?.recommendations?.slice(0, 5) || []);

    } catch (err) {
      console.error('Failed to load dashboard data:', err);
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
    
    // Set up auto-refresh every 30 seconds
    const interval = setInterval(loadDashboardData, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleRefresh = () => {
    loadDashboardData();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const getHealthColor = (health: string) => {
    switch (health) {
      case 'healthy':
        return 'success';
      case 'warning':
        return 'warning';
      case 'critical':
        return 'error';
      default:
        return 'default';
    }
  };

  const getHealthIcon = (health: string) => {
    switch (health) {
      case 'healthy':
        return <CheckCircle color="success" />;
      case 'warning':
        return <Warning color="warning" />;
      case 'critical':
        return <Error color="error" />;
      default:
        return <CheckCircle />;
    }
  };

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert 
          severity="warning" 
          sx={{ mb: 3 }}
          action={
            <Button color="inherit" size="small" onClick={handleRefresh}>
              Retry
            </Button>
          }
        >
          <Typography variant="h6" gutterBottom>
            Dashboard Data Unavailable
          </Typography>
          The dashboard is currently unable to connect to AWS services. This could be due to:
          <ul style={{ marginTop: 8, marginBottom: 0 }}>
            <li>API Gateway configuration issues</li>
            <li>AWS service connectivity problems</li>
            <li>Authentication or permission issues</li>
          </ul>
          The system will continue attempting to connect and will display data when available.
        </Alert>
        
        {/* Show basic layout with placeholder data */}
        <Typography variant="h4" component="h1" sx={{ mb: 3, color: '#666' }}>
          AI CloudOps Dashboard (Offline Mode)
        </Typography>
        
        <Grid container spacing={3}>
          {[1, 2, 3, 4].map((i) => (
            <Grid item xs={12} sm={6} md={3} key={i}>
              <Card sx={{ opacity: 0.5 }}>
                <CardContent>
                  <Typography color="textSecondary" gutterBottom variant="body2">
                    Service Unavailable
                  </Typography>
                  <Typography variant="h4">--</Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 4, minHeight: '100vh', backgroundColor: 'transparent' }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={4}>
        <Box>
          <Typography variant="h4" component="h1" sx={{ 
            fontWeight: 800,
            background: 'linear-gradient(135deg, #6366f1 0%, #ec4899 100%)',
            backgroundClip: 'text',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            mb: 1
          }}>
            AI CloudOps Dashboard
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ fontSize: '1.1rem' }}>
            Real-time AWS infrastructure monitoring and optimization powered by AI
          </Typography>
        </Box>
        <Box display="flex" gap={2} alignItems="center">
          <Chip 
            label={`Last updated: ${metrics?.lastUpdated ? new Date(metrics.lastUpdated).toLocaleTimeString() : 'Never'}`}
            size="medium"
            sx={{
              backgroundColor: 'rgba(99, 102, 241, 0.1)',
              color: '#6366f1',
              border: '1px solid rgba(99, 102, 241, 0.2)',
              fontWeight: 500
            }}
          />
          <Tooltip title="Refresh Dashboard">
            <IconButton 
              onClick={handleRefresh} 
              disabled={loading}
              sx={{ 
                backgroundColor: '#6366f1',
                color: 'white',
                width: 48,
                height: 48,
                boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                '&:hover': { 
                  backgroundColor: '#4f46e5',
                  transform: 'translateY(-1px)',
                  boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)'
                },
                '&:disabled': {
                  backgroundColor: '#94a3b8',
                  color: 'white'
                }
              }}
            >
              <RefreshIcon />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Key Metrics Cards */}
      <Grid container spacing={3} mb={4}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ 
            background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
            color: 'white',
            boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
            border: 'none',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(10px)',
              zIndex: 0
            }
          }}>
            <CardContent sx={{ position: 'relative', zIndex: 1 }}>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="body2" sx={{ opacity: 0.9, mb: 1, fontWeight: 500 }}>
                    Total Resources
                  </Typography>
                  <Typography variant="h3" sx={{ fontWeight: 800, mb: 0.5 }}>
                    {loading ? (
                      <CircularProgress size={32} sx={{ color: 'white' }} />
                    ) : (
                      metrics?.totalResources || 0
                    )}
                  </Typography>
                  <Typography variant="caption" sx={{ opacity: 0.8, fontWeight: 400 }}>
                    AWS Resources Monitored
                  </Typography>
                </Box>
                <Box sx={{ 
                  backgroundColor: 'rgba(255, 255, 255, 0.2)',
                  borderRadius: '50%',
                  p: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <TrendingUp sx={{ fontSize: 32 }} />
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ 
            background: 'linear-gradient(135deg, #ec4899 0%, #f97316 100%)',
            color: 'white',
            boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
            border: 'none',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(10px)',
              zIndex: 0
            }
          }}>
            <CardContent sx={{ position: 'relative', zIndex: 1 }}>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="body2" sx={{ opacity: 0.9, mb: 1, fontWeight: 500 }}>
                    Active Recommendations
                  </Typography>
                  <Typography variant="h3" sx={{ fontWeight: 800, mb: 0.5 }}>
                    {loading ? (
                      <CircularProgress size={32} sx={{ color: 'white' }} />
                    ) : (
                      metrics?.activeRecommendations || 0
                    )}
                  </Typography>
                  <Typography variant="caption" sx={{ opacity: 0.8, fontWeight: 400 }}>
                    AI-Generated Insights
                  </Typography>
                </Box>
                <Box sx={{ 
                  backgroundColor: 'rgba(255, 255, 255, 0.2)',
                  borderRadius: '50%',
                  p: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <Warning sx={{ fontSize: 32 }} />
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ 
            background: 'linear-gradient(135deg, #3b82f6 0%, #06b6d4 100%)',
            color: 'white',
            boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
            border: 'none',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(10px)',
              zIndex: 0
            }
          }}>
            <CardContent sx={{ position: 'relative', zIndex: 1 }}>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="body2" sx={{ opacity: 0.9, mb: 1, fontWeight: 500 }}>
                    Pending Approvals
                  </Typography>
                  <Typography variant="h3" sx={{ fontWeight: 800, mb: 0.5 }}>
                    {loading ? (
                      <CircularProgress size={32} sx={{ color: 'white' }} />
                    ) : (
                      metrics?.pendingApprovals || 0
                    )}
                  </Typography>
                  <Typography variant="caption" sx={{ opacity: 0.8, fontWeight: 400 }}>
                    Awaiting Review
                  </Typography>
                </Box>
                <Box sx={{ 
                  backgroundColor: 'rgba(255, 255, 255, 0.2)',
                  borderRadius: '50%',
                  p: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <CheckCircle sx={{ fontSize: 32 }} />
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ 
            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
            color: 'white',
            boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
            border: 'none',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(10px)',
              zIndex: 0
            }
          }}>
            <CardContent sx={{ position: 'relative', zIndex: 1 }}>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="body2" sx={{ opacity: 0.9, mb: 1, fontWeight: 500 }}>
                    Monthly Savings
                  </Typography>
                  <Typography variant="h3" sx={{ fontWeight: 800, mb: 0.5 }}>
                    {loading ? (
                      <CircularProgress size={32} sx={{ color: 'white' }} />
                    ) : (
                      formatCurrency(metrics?.monthlySavings || 0)
                    )}
                  </Typography>
                  <Typography variant="caption" sx={{ opacity: 0.8, fontWeight: 400 }}>
                    Cost Optimization
                  </Typography>
                </Box>
                <Box sx={{ 
                  backgroundColor: 'rgba(255, 255, 255, 0.2)',
                  borderRadius: '50%',
                  p: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <TrendingDown sx={{ fontSize: 32 }} />
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* System Health and Charts */}
      <Grid container spacing={3} mb={4}>
        <Grid item xs={12} md={4}>
          <Card sx={{ 
            height: '100%', 
            background: 'rgba(255, 255, 255, 0.7)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.1)'
          }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 700, mb: 3, color: '#1e293b' }}>
                System Health Status
              </Typography>
              <Box display="flex" alignItems="center" mb={3}>
                {getHealthIcon(metrics?.systemHealth || 'healthy')}
                <Box ml={2}>
                  <Chip
                    label={metrics?.systemHealth?.toUpperCase() || 'HEALTHY'}
                    color={getHealthColor(metrics?.systemHealth || 'healthy') as any}
                    size="medium"
                    sx={{ fontWeight: 600 }}
                  />
                </Box>
              </Box>
              <Box sx={{ mt: 2 }}>
                <LinearProgress
                  variant="determinate"
                  value={metrics?.systemHealth === 'healthy' ? 100 : metrics?.systemHealth === 'warning' ? 60 : 30}
                  sx={{ 
                    height: 8, 
                    borderRadius: 4,
                    backgroundColor: '#f0f0f0',
                    '& .MuiLinearProgress-bar': {
                      backgroundColor: metrics?.systemHealth === 'healthy' ? '#4caf50' : 
                                     metrics?.systemHealth === 'warning' ? '#ff9800' : '#f44336'
                    }
                  }}
                />
                <Typography variant="body2" sx={{ mt: 1, textAlign: 'center' }}>
                  System operating at {metrics?.systemHealth === 'healthy' ? '100%' : 
                                      metrics?.systemHealth === 'warning' ? '60%' : '30%'} capacity
                </Typography>
              </Box>
              <Box mt={3} p={2} sx={{ backgroundColor: '#f8f9fa', borderRadius: 2 }}>
                <Typography variant="body2" color="textSecondary">
                  <strong>Last Health Check:</strong><br />
                  {metrics?.lastUpdated ? new Date(metrics.lastUpdated).toLocaleString() : 'Never'}
                </Typography>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={8}>
          <Card sx={{ 
            height: '100%', 
            background: 'rgba(255, 255, 255, 0.7)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.1)'
          }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 700, mb: 3, color: '#1e293b' }}>
                Resource Distribution
              </Typography>
              {loading ? (
                <Box display="flex" justifyContent="center" alignItems="center" height={300}>
                  <CircularProgress size={40} />
                </Box>
              ) : (
                <Box sx={{ height: 300 }}>
                  <List>
                    {resourceBreakdown.map((resource, index) => (
                      <ListItem key={index}>
                        <ListItemIcon>
                          {resource.resourceType.includes('EC2') ? <CloudIcon /> :
                           resource.resourceType.includes('S3') ? <StorageIcon /> :
                           resource.resourceType.includes('RDS') ? <MemoryIcon /> : <SpeedIcon />}
                        </ListItemIcon>
                        <ListItemText
                          primary={resource.resourceType}
                          secondary={`${resource.count} total • ${resource.healthyCount} healthy • ${resource.warningCount} warnings`}
                        />
                        <Box sx={{ minWidth: 100 }}>
                          <LinearProgress
                            variant="determinate"
                            value={(resource.healthyCount / resource.count) * 100}
                            sx={{ mb: 1 }}
                          />
                          <Typography variant="caption" color="text.secondary">
                            {Math.round((resource.healthyCount / resource.count) * 100)}% healthy
                          </Typography>
                        </Box>
                      </ListItem>
                    ))}
                  </List>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Cost Savings and Recommendations */}
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card sx={{ 
            background: 'rgba(255, 255, 255, 0.7)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.1)'
          }}>
            <CardContent>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 700, color: '#1e293b' }}>
                Cost Savings Trend
              </Typography>
              <Box sx={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Box sx={{ textAlign: 'center' }}>
                  <Typography variant="h4" color="success.main" sx={{ fontWeight: 'bold', mb: 1 }}>
                    ${metrics?.monthlySavings || 0}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Estimated monthly savings from AI recommendations
                  </Typography>
                  <LinearProgress
                    variant="determinate"
                    value={75}
                    sx={{ mt: 2, height: 8, borderRadius: 4 }}
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
                    75% of recommendations implemented
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card sx={{ 
            background: 'rgba(255, 255, 255, 0.7)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.1)'
          }}>
            <CardContent>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 700, color: '#1e293b' }}>
                Recent Recommendations
              </Typography>
              {loading ? (
                <Box display="flex" justifyContent="center" alignItems="center" height={200}>
                  <CircularProgress />
                </Box>
              ) : (
                <List>
                  {recentRecommendations.length > 0 ? (
                    recentRecommendations.map((rec, index) => (
                      <ListItem key={index} divider={index < recentRecommendations.length - 1}>
                        <ListItemIcon>
                          <Warning color={rec.priority === 'high' ? 'error' : 'warning'} />
                        </ListItemIcon>
                        <ListItemText
                          primary={rec.title || `Recommendation ${index + 1}`}
                          secondary={`Priority: ${rec.priority || 'medium'} • Savings: $${rec.estimatedSavings || 0}/mo`}
                        />
                      </ListItem>
                    ))
                  ) : (
                    <Box sx={{ textAlign: 'center', py: 4 }}>
                      <CheckCircle color="success" sx={{ fontSize: 48, mb: 2 }} />
                      <Typography variant="body1" color="text.secondary">
                        No pending recommendations
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Your infrastructure is optimally configured
                      </Typography>
                    </Box>
                  )}
                </List>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default Dashboard;