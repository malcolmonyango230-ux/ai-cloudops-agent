import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  Typography,
  Card,
  CardContent,
  Grid,
  Chip,
  Button,
  Avatar,
  LinearProgress,
  Tabs,
  Tab,
  Alert,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Divider,
  Paper,
  Switch,
  FormControlLabel,
  Slider,
  TextField,
  InputAdornment,
  Badge,
  Fade,
  Grow
} from '@mui/material';
import {
  TrendingUp as TrendingUpIcon,
  Security as SecurityIcon,
  Speed as SpeedIcon,
  AttachMoney as MoneyIcon,
  CheckCircle as CheckIcon,
  Warning as WarningIcon,
  Error as ErrorIcon,
  Visibility as ViewIcon,
  PlayArrow as ExecuteIcon,
  Schedule as ScheduleIcon,
  FilterList as FilterIcon,
  Search as SearchIcon,
  AutoAwesome as AIIcon,
  Lightbulb as InsightIcon,
  TrendingDown as SavingsIcon,
  Shield as ComplianceIcon,
  Analytics as AnalyticsIcon,
  CloudQueue as CloudIcon,
  Storage as StorageIcon,
  Memory as MemoryIcon,
  NetworkCheck as NetworkIcon
} from '@mui/icons-material';
import { useTheme } from '@mui/material/styles';
import { useApi } from '../../contexts/ApiContext';

interface Recommendation {
  id: string;
  title: string;
  description: string;
  category: 'cost' | 'security' | 'performance' | 'compliance' | 'reliability';
  priority: 'critical' | 'high' | 'medium' | 'low';
  estimatedSavings: number;
  confidence: number;
  impact: string;
  effort: 'low' | 'medium' | 'high';
  status: 'pending' | 'approved' | 'rejected' | 'implemented';
  aiReasoning: string;
  resourceType: string;
  resourceId: string;
  implementationSteps: string[];
  riskLevel: 'low' | 'medium' | 'high';
  createdAt: string;
  estimatedTime: string;
  tags: string[];
}

const EnhancedRecommendations: React.FC = () => {
  const theme = useTheme();
  const { apiCall } = useApi();
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState(0);
  const [selectedRecommendation, setSelectedRecommendation] = useState<Recommendation | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [autoApprove, setAutoApprove] = useState(false);
  const [savingsThreshold, setSavingsThreshold] = useState(50);

  useEffect(() => {
    loadRecommendations();
  }, []);

  const loadRecommendations = async () => {
    try {
      setLoading(true);
      const response = await apiCall('/recommendations');
      
      // Transform API response to match our interface
      const transformedRecs = response.recommendations?.map((rec: any) => ({
        id: rec.id,
        title: rec.title || `Optimize ${rec.resourceType}`,
        description: rec.description,
        category: getCategoryFromType(rec.type),
        priority: rec.priority,
        estimatedSavings: rec.estimatedSavings || 0,
        confidence: rec.confidence || 0.8,
        impact: rec.impact || 'medium',
        effort: getEffortFromPriority(rec.priority),
        status: rec.status || 'pending',
        aiReasoning: rec.aiReasoning || rec.description,
        resourceType: rec.resourceType || 'AWS Resource',
        resourceId: rec.resourceId,
        implementationSteps: rec.implementationSteps || ['Review recommendation', 'Plan implementation', 'Execute changes'],
        riskLevel: rec.riskLevel || 'low',
        createdAt: rec.createdAt || new Date().toISOString(),
        estimatedTime: getEstimatedTime(rec.priority),
        tags: rec.tags || []
      })) || [];

      setRecommendations(transformedRecs);
    } catch (error) {
      console.error('Failed to load recommendations:', error);
    } finally {
      setLoading(false);
    }
  };

  const getCategoryFromType = (type: string): 'cost' | 'security' | 'performance' | 'compliance' | 'reliability' => {
    if (type?.includes('cost') || type?.includes('optimization')) return 'cost';
    if (type?.includes('security') || type?.includes('compliance')) return 'security';
    if (type?.includes('performance')) return 'performance';
    if (type?.includes('reliability')) return 'reliability';
    return 'cost';
  };

  const getEffortFromPriority = (priority: string): 'low' | 'medium' | 'high' => {
    if (priority === 'critical') return 'high';
    if (priority === 'high') return 'medium';
    return 'low';
  };

  const getEstimatedTime = (priority: string): string => {
    if (priority === 'critical') return '2-4 hours';
    if (priority === 'high') return '1-2 hours';
    if (priority === 'medium') return '30-60 min';
    return '15-30 min';
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'cost': return <MoneyIcon />;
      case 'security': return <SecurityIcon />;
      case 'performance': return <SpeedIcon />;
      case 'compliance': return <ComplianceIcon />;
      case 'reliability': return <CloudIcon />;
      default: return <InsightIcon />;
    }
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'cost': return theme.palette.success.main;
      case 'security': return theme.palette.error.main;
      case 'performance': return theme.palette.info.main;
      case 'compliance': return theme.palette.warning.main;
      case 'reliability': return theme.palette.primary.main;
      default: return theme.palette.grey[500];
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'critical': return 'error';
      case 'high': return 'warning';
      case 'medium': return 'info';
      case 'low': return 'success';
      default: return 'default';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'implemented': return 'success';
      case 'approved': return 'info';
      case 'rejected': return 'error';
      default: return 'default';
    }
  };

  const filteredRecommendations = recommendations.filter(rec => {
    const matchesCategory = filterCategory === 'all' || rec.category === filterCategory;
    const matchesSearch = rec.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         rec.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesTab = selectedTab === 0 || 
                      (selectedTab === 1 && rec.status === 'pending') ||
                      (selectedTab === 2 && rec.status === 'approved') ||
                      (selectedTab === 3 && rec.status === 'implemented');
    return matchesCategory && matchesSearch && matchesTab;
  });

  const totalSavings = recommendations.reduce((sum, rec) => sum + rec.estimatedSavings, 0);
  const implementedSavings = recommendations
    .filter(rec => rec.status === 'implemented')
    .reduce((sum, rec) => sum + rec.estimatedSavings, 0);

  const handleApprove = async (recommendation: Recommendation) => {
    try {
      await apiCall(`/recommendations/${recommendation.id}/approve`, { method: 'POST' });
      setRecommendations(prev => 
        prev.map(rec => rec.id === recommendation.id ? { ...rec, status: 'approved' } : rec)
      );
    } catch (error) {
      console.error('Failed to approve recommendation:', error);
    }
  };

  const handleExecute = async (recommendation: Recommendation) => {
    try {
      await apiCall(`/recommendations/${recommendation.id}/execute`, { method: 'POST' });
      setRecommendations(prev => 
        prev.map(rec => rec.id === recommendation.id ? { ...rec, status: 'implemented' } : rec)
      );
    } catch (error) {
      console.error('Failed to execute recommendation:', error);
    }
  };

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom sx={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: 2,
          background: `linear-gradient(45deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`,
          backgroundClip: 'text',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          fontWeight: 'bold'
        }}>
          <AIIcon sx={{ fontSize: 40, color: theme.palette.primary.main }} />
          AI-Powered Recommendations
        </Typography>
        <Typography variant="h6" color="text.secondary">
          Intelligent optimization suggestions powered by machine learning and AWS best practices
        </Typography>
      </Box>

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={3}>
          <Card sx={{ background: `linear-gradient(135deg, ${theme.palette.success.main}, ${theme.palette.success.dark})`, color: 'white' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    ${totalSavings.toFixed(0)}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Potential Monthly Savings
                  </Typography>
                </Box>
                <SavingsIcon sx={{ fontSize: 40, opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        
        <Grid item xs={12} md={3}>
          <Card sx={{ background: `linear-gradient(135deg, ${theme.palette.info.main}, ${theme.palette.info.dark})`, color: 'white' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {recommendations.length}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Active Recommendations
                  </Typography>
                </Box>
                <InsightIcon sx={{ fontSize: 40, opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={3}>
          <Card sx={{ background: `linear-gradient(135deg, ${theme.palette.warning.main}, ${theme.palette.warning.dark})`, color: 'white' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {recommendations.filter(r => r.priority === 'critical' || r.priority === 'high').length}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    High Priority Items
                  </Typography>
                </Box>
                <WarningIcon sx={{ fontSize: 40, opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={3}>
          <Card sx={{ background: `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.primary.dark})`, color: 'white' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    ${implementedSavings.toFixed(0)}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Realized Savings
                  </Typography>
                </Box>
                <CheckIcon sx={{ fontSize: 40, opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Controls */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Grid container spacing={3} alignItems="center">
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                placeholder="Search recommendations..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon />
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                select
                fullWidth
                label="Category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                SelectProps={{ native: true }}
              >
                <option value="all">All Categories</option>
                <option value="cost">Cost Optimization</option>
                <option value="security">Security</option>
                <option value="performance">Performance</option>
                <option value="compliance">Compliance</option>
                <option value="reliability">Reliability</option>
              </TextField>
            </Grid>
            <Grid item xs={12} md={3}>
              <FormControlLabel
                control={
                  <Switch
                    checked={autoApprove}
                    onChange={(e) => setAutoApprove(e.target.checked)}
                  />
                }
                label="Auto-approve low risk"
              />
            </Grid>
            <Grid item xs={12} md={2}>
              <Button
                variant="contained"
                startIcon={<FilterIcon />}
                onClick={loadRecommendations}
                fullWidth
              >
                Refresh
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Tabs */}
      <Card sx={{ mb: 3 }}>
        <Tabs
          value={selectedTab}
          onChange={(_, newValue) => setSelectedTab(newValue)}
          variant="fullWidth"
        >
          <Tab label={`All (${recommendations.length})`} />
          <Tab label={`Pending (${recommendations.filter(r => r.status === 'pending').length})`} />
          <Tab label={`Approved (${recommendations.filter(r => r.status === 'approved').length})`} />
          <Tab label={`Implemented (${recommendations.filter(r => r.status === 'implemented').length})`} />
        </Tabs>
      </Card>

      {/* Recommendations List */}
      <Grid container spacing={3}>
        {filteredRecommendations.map((recommendation, index) => (
          <Grid item xs={12} key={recommendation.id}>
            <Grow in timeout={500 + index * 100}>
              <Card sx={{ 
                transition: 'all 0.3s ease',
                '&:hover': {
                  transform: 'translateY(-4px)',
                  boxShadow: theme.shadows[8]
                }
              }}>
                <CardContent>
                  <Grid container spacing={3}>
                    <Grid item xs={12} md={8}>
                      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, mb: 2 }}>
                        <Avatar sx={{ 
                          bgcolor: getCategoryColor(recommendation.category),
                          width: 48,
                          height: 48
                        }}>
                          {getCategoryIcon(recommendation.category)}
                        </Avatar>
                        <Box sx={{ flex: 1 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                            <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                              {recommendation.title}
                            </Typography>
                            <Chip
                              label={recommendation.priority}
                              color={getPriorityColor(recommendation.priority) as any}
                              size="small"
                            />
                            <Chip
                              label={recommendation.status}
                              color={getStatusColor(recommendation.status) as any}
                              size="small"
                              variant="outlined"
                            />
                          </Box>
                          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            {recommendation.description}
                          </Typography>
                          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                            {recommendation.tags.map((tag) => (
                              <Chip key={tag} label={tag} size="small" variant="outlined" />
                            ))}
                          </Box>
                        </Box>
                      </Box>
                    </Grid>
                    
                    <Grid item xs={12} md={4}>
                      <Box sx={{ textAlign: 'right' }}>
                        <Typography variant="h5" color="success.main" sx={{ fontWeight: 'bold', mb: 1 }}>
                          ${recommendation.estimatedSavings}/mo
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                          {Math.round(recommendation.confidence * 100)}% confidence • {recommendation.estimatedTime}
                        </Typography>
                        <LinearProgress
                          variant="determinate"
                          value={recommendation.confidence * 100}
                          sx={{ mb: 2, height: 8, borderRadius: 4 }}
                        />
                        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
                          <Tooltip title="View Details">
                            <IconButton
                              onClick={() => {
                                setSelectedRecommendation(recommendation);
                                setDialogOpen(true);
                              }}
                            >
                              <ViewIcon />
                            </IconButton>
                          </Tooltip>
                          {recommendation.status === 'pending' && (
                            <Tooltip title="Approve">
                              <IconButton
                                color="primary"
                                onClick={() => handleApprove(recommendation)}
                              >
                                <CheckIcon />
                              </IconButton>
                            </Tooltip>
                          )}
                          {recommendation.status === 'approved' && (
                            <Tooltip title="Execute">
                              <IconButton
                                color="success"
                                onClick={() => handleExecute(recommendation)}
                              >
                                <ExecuteIcon />
                              </IconButton>
                            </Tooltip>
                          )}
                        </Box>
                      </Box>
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>
            </Grow>
          </Grid>
        ))}
      </Grid>

      {/* Recommendation Detail Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        {selectedRecommendation && (
          <>
            <DialogTitle>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Avatar sx={{ bgcolor: getCategoryColor(selectedRecommendation.category) }}>
                  {getCategoryIcon(selectedRecommendation.category)}
                </Avatar>
                <Box>
                  <Typography variant="h6">{selectedRecommendation.title}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {selectedRecommendation.resourceType} • {selectedRecommendation.resourceId}
                  </Typography>
                </Box>
              </Box>
            </DialogTitle>
            <DialogContent>
              <Grid container spacing={3}>
                <Grid item xs={12} md={6}>
                  <Typography variant="subtitle1" gutterBottom sx={{ fontWeight: 'bold' }}>
                    AI Reasoning
                  </Typography>
                  <Typography variant="body2" paragraph>
                    {selectedRecommendation.aiReasoning}
                  </Typography>
                  
                  <Typography variant="subtitle1" gutterBottom sx={{ fontWeight: 'bold' }}>
                    Implementation Steps
                  </Typography>
                  <List dense>
                    {selectedRecommendation.implementationSteps.map((step, index) => (
                      <ListItem key={index}>
                        <ListItemIcon>
                          <Typography variant="body2" sx={{ 
                            bgcolor: theme.palette.primary.main,
                            color: 'white',
                            borderRadius: '50%',
                            width: 24,
                            height: 24,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.75rem'
                          }}>
                            {index + 1}
                          </Typography>
                        </ListItemIcon>
                        <ListItemText primary={step} />
                      </ListItem>
                    ))}
                  </List>
                </Grid>
                
                <Grid item xs={12} md={6}>
                  <Paper sx={{ p: 2, bgcolor: theme.palette.grey[50] }}>
                    <Typography variant="subtitle1" gutterBottom sx={{ fontWeight: 'bold' }}>
                      Impact Analysis
                    </Typography>
                    <Box sx={{ mb: 2 }}>
                      <Typography variant="body2" color="text.secondary">Monthly Savings</Typography>
                      <Typography variant="h4" color="success.main" sx={{ fontWeight: 'bold' }}>
                        ${selectedRecommendation.estimatedSavings}
                      </Typography>
                    </Box>
                    <Box sx={{ mb: 2 }}>
                      <Typography variant="body2" color="text.secondary">Implementation Effort</Typography>
                      <Chip 
                        label={selectedRecommendation.effort} 
                        color={selectedRecommendation.effort === 'low' ? 'success' : selectedRecommendation.effort === 'medium' ? 'warning' : 'error'}
                        size="small"
                      />
                    </Box>
                    <Box sx={{ mb: 2 }}>
                      <Typography variant="body2" color="text.secondary">Risk Level</Typography>
                      <Chip 
                        label={selectedRecommendation.riskLevel} 
                        color={selectedRecommendation.riskLevel === 'low' ? 'success' : selectedRecommendation.riskLevel === 'medium' ? 'warning' : 'error'}
                        size="small"
                      />
                    </Box>
                    <Box>
                      <Typography variant="body2" color="text.secondary">Estimated Time</Typography>
                      <Typography variant="body1">{selectedRecommendation.estimatedTime}</Typography>
                    </Box>
                  </Paper>
                </Grid>
              </Grid>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setDialogOpen(false)}>Close</Button>
              {selectedRecommendation.status === 'pending' && (
                <Button
                  variant="contained"
                  color="primary"
                  onClick={() => {
                    handleApprove(selectedRecommendation);
                    setDialogOpen(false);
                  }}
                >
                  Approve
                </Button>
              )}
              {selectedRecommendation.status === 'approved' && (
                <Button
                  variant="contained"
                  color="success"
                  onClick={() => {
                    handleExecute(selectedRecommendation);
                    setDialogOpen(false);
                  }}
                >
                  Execute
                </Button>
              )}
            </DialogActions>
          </>
        )}
      </Dialog>
    </Container>
  );
};

export default EnhancedRecommendations;