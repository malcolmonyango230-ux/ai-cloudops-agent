import React, { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Chip,
  LinearProgress,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Divider,
  Grid,
  Paper,
  CircularProgress,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Stepper,
  Step,
  StepLabel,
  StepContent,
  Tooltip,
  IconButton
} from '@mui/material';
import {
  Psychology as AIIcon,
  AutoAwesome as AutoIcon,
  TrendingUp as TrendingIcon,
  Security as SecurityIcon,
  Speed as PerformanceIcon,
  AttachMoney as CostIcon,
  CheckCircle as CheckIcon,
  Warning as WarningIcon,
  Error as ErrorIcon,
  ExpandMore as ExpandMoreIcon,
  PlayArrow as PlayIcon,
  Pause as PauseIcon,
  Refresh as RefreshIcon,
  Visibility as ViewIcon,
  ThumbUp as ApproveIcon,
  Build as ExecuteIcon,
  Info as InfoIcon
} from '@mui/icons-material';
import { useApi } from '../../contexts/ApiContext';

interface AIDecision {
  id: string;
  type: 'cost-optimization' | 'performance' | 'security' | 'compliance';
  title: string;
  description: string;
  reasoning: string;
  confidence: number;
  priority: 'low' | 'medium' | 'high' | 'critical';
  estimatedSavings?: number;
  riskLevel: 'low' | 'medium' | 'high';
  autonomousAction: boolean;
  humanApprovalRequired: boolean;
  status: 'analyzing' | 'ready' | 'approved' | 'executing' | 'completed' | 'failed';
  createdAt: string;
  resourceId: string;
  resourceType: string;
  bedrockModelUsed: string;
  executionSteps: string[];
}

interface AIAgentState {
  isActive: boolean;
  currentTask: string | null;
  decisionsToday: number;
  actionsExecuted: number;
  confidenceScore: number;
  learningProgress: number;
}

const BedrockAgent: React.FC = () => {
  const { apiCall } = useApi();
  const [agentState, setAgentState] = useState<AIAgentState>({
    isActive: true,
    currentTask: null,
    decisionsToday: 0,
    actionsExecuted: 0,
    confidenceScore: 0.85,
    learningProgress: 67
  });
  const [decisions, setDecisions] = useState<AIDecision[]>([]);
  const [selectedDecision, setSelectedDecision] = useState<AIDecision | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showReasoningDialog, setShowReasoningDialog] = useState(false);
  const [executingDecisions, setExecutingDecisions] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadAIDecisions();
    const interval = setInterval(loadAIDecisions, 30000); // Refresh every 30 seconds
    return () => clearInterval(interval);
  }, []);

  const loadAIDecisions = async () => {
    try {
      const response = await apiCall('/agent/recommendations');
      if (response.recommendations) {
        // Transform recommendations to decisions format
        const transformedDecisions = response.recommendations.map((rec: any) => ({
          id: rec.id,
          type: rec.type,
          title: rec.title,
          description: rec.description,
          reasoning: rec.reasoning,
          confidence: rec.confidence,
          priority: rec.priority,
          estimatedSavings: rec.estimatedSavings,
          riskLevel: rec.riskLevel,
          autonomousAction: rec.riskLevel === 'low',
          humanApprovalRequired: rec.priority === 'critical' || rec.riskLevel === 'high',
          status: rec.status || 'ready',
          createdAt: rec.createdAt || new Date().toISOString(),
          resourceId: rec.resourceId || 'unknown',
          resourceType: rec.resourceType || 'AWS Resource',
          bedrockModelUsed: 'amazon.titan-text-express-v1',
          executionSteps: [
            'Validate current resource configuration',
            'Calculate impact and risk assessment',
            'Execute configuration changes',
            'Monitor and verify results',
            'Update optimization recommendations'
          ]
        }));
        
        setDecisions(transformedDecisions);
        setAgentState(prev => ({
          ...prev,
          decisionsToday: transformedDecisions.length,
          actionsExecuted: response.summary?.implemented || 0,
          currentTask: transformedDecisions.find((d: any) => d.status === 'executing')?.title || null
        }));
      }
    } catch (error) {
      console.error('Failed to load AI decisions:', error);
    }
  };

  const triggerAIAnalysis = async () => {
    setIsAnalyzing(true);
    try {
      const response = await apiCall('/agent/analyze', { method: 'POST' });
      console.log('AI Analysis response:', response);
      
      // Show success message and reload decisions
      setTimeout(() => {
        loadAIDecisions();
        setIsAnalyzing(false);
      }, 2000);
    } catch (error) {
      console.error('Failed to trigger AI analysis:', error);
      setIsAnalyzing(false);
    }
  };

  const approveDecision = async (decisionId: string) => {
    try {
      await apiCall('/agent/execute', { 
        method: 'POST',
        data: {
          recommendationId: decisionId,
          action: 'approve',
          approvedBy: 'user'
        }
      });
      loadAIDecisions();
    } catch (error) {
      console.error('Failed to approve decision:', error);
    }
  };

  const executeAutonomousAction = async (decisionId: string) => {
    try {
      setExecutingDecisions(prev => new Set(prev).add(decisionId));
      await apiCall('/agent/execute', { 
        method: 'POST',
        data: {
          recommendationId: decisionId,
          action: 'execute',
          approvedBy: 'ai-agent'
        }
      });
      
      // Simulate execution progress
      setTimeout(() => {
        setExecutingDecisions(prev => {
          const newSet = new Set(prev);
          newSet.delete(decisionId);
          return newSet;
        });
        loadAIDecisions();
      }, 3000);
    } catch (error) {
      console.error('Failed to execute action:', error);
      setExecutingDecisions(prev => {
        const newSet = new Set(prev);
        newSet.delete(decisionId);
        return newSet;
      });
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

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'cost-optimization': return <CostIcon />;
      case 'performance': return <PerformanceIcon />;
      case 'security': return <SecurityIcon />;
      case 'compliance': return <SecurityIcon />;
      default: return <AutoIcon />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'success';
      case 'executing': return 'info';
      case 'failed': return 'error';
      case 'ready': return 'warning';
      case 'approved': return 'info';
      default: return 'default';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed': return <CheckIcon color="success" />;
      case 'executing': return <CircularProgress size={20} />;
      case 'failed': return <ErrorIcon color="error" />;
      case 'ready': return <WarningIcon color="warning" />;
      case 'approved': return <CheckIcon color="info" />;
      default: return <InfoIcon />;
    }
  };

  return (
    <Box>
      {/* AI Agent Status Header */}
      <Card sx={{ mb: 3, background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', color: 'white' }}>
        <CardContent>
          <Grid container spacing={3} alignItems="center">
            <Grid item xs={12} md={8}>
              <Box display="flex" alignItems="center" gap={2}>
                <AIIcon sx={{ fontSize: 40 }} />
                <Box>
                  <Typography variant="h4" fontWeight="bold">
                    🤖 AI CloudOps Agent
                  </Typography>
                  <Typography variant="subtitle1" sx={{ opacity: 0.9 }}>
                    Autonomous AWS Infrastructure Optimization with Mock Bedrock AI
                  </Typography>
                  <Box display="flex" alignItems="center" gap={1} mt={1}>
                    <Chip 
                      label={agentState.isActive ? "Active" : "Inactive"} 
                      color={agentState.isActive ? "success" : "error"}
                      size="small"
                    />
                    {agentState.currentTask && (
                      <Chip 
                        label={`Current: ${agentState.currentTask}`}
                        color="info"
                        size="small"
                      />
                    )}
                    <Chip 
                      label="Demo Mode"
                      color="warning"
                      size="small"
                    />
                  </Box>
                </Box>
              </Box>
            </Grid>
            <Grid item xs={12} md={4}>
              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <Typography variant="h6" align="center">{agentState.decisionsToday}</Typography>
                  <Typography variant="caption" align="center" display="block">Decisions Today</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="h6" align="center">{agentState.actionsExecuted}</Typography>
                  <Typography variant="caption" align="center" display="block">Actions Executed</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="h6" align="center">{(agentState.confidenceScore * 100).toFixed(0)}%</Typography>
                  <Typography variant="caption" align="center" display="block">Confidence</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="h6" align="center">{agentState.learningProgress}%</Typography>
                  <Typography variant="caption" align="center" display="block">Learning</Typography>
                </Grid>
              </Grid>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* AI Analysis Controls */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="h6" gutterBottom>
                🧠 AI Analysis Engine
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Powered by Mock Amazon Bedrock Claude 3 Sonnet for intelligent decision-making
              </Typography>
              <Alert severity="info" sx={{ mt: 1 }}>
                <Typography variant="body2">
                  <strong>Demo Mode:</strong> This is a simulation of Amazon Bedrock AI capabilities. 
                  Real AI analysis requires Bedrock model access configuration.
                </Typography>
              </Alert>
            </Box>
            <Box display="flex" gap={1}>
              <Tooltip title="Refresh decisions">
                <IconButton onClick={loadAIDecisions}>
                  <RefreshIcon />
                </IconButton>
              </Tooltip>
              <Button
                variant="contained"
                startIcon={isAnalyzing ? <CircularProgress size={20} /> : <AutoIcon />}
                onClick={triggerAIAnalysis}
                disabled={isAnalyzing}
                sx={{ minWidth: 200 }}
              >
                {isAnalyzing ? 'Analyzing...' : 'Trigger AI Analysis'}
              </Button>
            </Box>
          </Box>
          {isAnalyzing && (
            <Box mt={2}>
              <Typography variant="body2" gutterBottom>
                🤖 AI Agent is analyzing your AWS infrastructure...
              </Typography>
              <LinearProgress />
              <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
                Scanning EC2 instances, RDS databases, S3 buckets, and security configurations...
              </Typography>
            </Box>
          )}
        </CardContent>
      </Card>

      {/* AI Decisions List */}
      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            🎯 AI Agent Decisions & Recommendations
          </Typography>
          
          {decisions.length === 0 ? (
            <Alert severity="info" sx={{ mt: 2 }}>
              <Typography variant="body1" gutterBottom>
                <strong>🤖 Ready for AI Analysis</strong>
              </Typography>
              <Typography variant="body2">
                No AI decisions available yet. Click "Trigger AI Analysis" to start the autonomous analysis process.
                The AI will scan your AWS resources and generate intelligent recommendations for:
              </Typography>
              <List dense sx={{ mt: 1 }}>
                <ListItem>
                  <ListItemText primary="💰 Cost optimization opportunities" />
                </ListItem>
                <ListItem>
                  <ListItemText primary="🔒 Security compliance improvements" />
                </ListItem>
                <ListItem>
                  <ListItemText primary="⚡ Performance optimization suggestions" />
                </ListItem>
                <ListItem>
                  <ListItemText primary="🛡️ Reliability enhancements" />
                </ListItem>
              </List>
            </Alert>
          ) : (
            <Box>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Found {decisions.length} AI-generated recommendations. Each decision includes detailed reasoning and execution steps.
              </Typography>
              
              {decisions.map((decision, index) => (
                <Accordion key={decision.id} sx={{ mb: 1 }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Box display="flex" alignItems="center" gap={2} width="100%">
                      <Box display="flex" alignItems="center" gap={1}>
                        {getTypeIcon(decision.type)}
                        {getStatusIcon(decision.status)}
                      </Box>
                      <Box flexGrow={1}>
                        <Typography variant="subtitle1" fontWeight="medium">
                          {decision.title}
                        </Typography>
                        <Box display="flex" alignItems="center" gap={1} mt={0.5}>
                          <Chip
                            label={decision.priority}
                            color={getPriorityColor(decision.priority) as any}
                            size="small"
                          />
                          <Chip
                            label={decision.status}
                            color={getStatusColor(decision.status) as any}
                            size="small"
                          />
                          {decision.autonomousAction && (
                            <Chip
                              label="Autonomous"
                              color="success"
                              size="small"
                              icon={<AutoIcon />}
                            />
                          )}
                          <Chip
                            label={`${(decision.confidence * 100).toFixed(0)}% confidence`}
                            size="small"
                            variant="outlined"
                          />
                        </Box>
                      </Box>
                      <Box textAlign="right">
                        {decision.estimatedSavings && decision.estimatedSavings > 0 && (
                          <Typography variant="h6" color="success.main">
                            ${decision.estimatedSavings}/mo
                          </Typography>
                        )}
                        <Typography variant="caption" color="text.secondary">
                          {decision.resourceType}: {decision.resourceId}
                        </Typography>
                      </Box>
                    </Box>
                  </AccordionSummary>
                  
                  <AccordionDetails>
                    <Grid container spacing={3}>
                      <Grid item xs={12} md={8}>
                        <Typography variant="body2" paragraph>
                          {decision.description}
                        </Typography>
                        
                        <Paper sx={{ p: 2, mb: 2, bgcolor: 'background.default' }}>
                          <Typography variant="subtitle2" gutterBottom>
                            🧠 AI Reasoning:
                          </Typography>
                          <Typography variant="body2">
                            {decision.reasoning}
                          </Typography>
                        </Paper>

                        <Typography variant="subtitle2" gutterBottom>
                          📋 Execution Steps:
                        </Typography>
                        <Stepper orientation="vertical" sx={{ mt: 1 }}>
                          {decision.executionSteps.map((step, stepIndex) => (
                            <Step key={stepIndex} active={true}>
                              <StepLabel>{step}</StepLabel>
                            </Step>
                          ))}
                        </Stepper>
                      </Grid>
                      
                      <Grid item xs={12} md={4}>
                        <Paper sx={{ p: 2, mb: 2 }}>
                          <Typography variant="subtitle2" gutterBottom>
                            Decision Details
                          </Typography>
                          <List dense>
                            <ListItem>
                              <ListItemText 
                                primary="AI Model" 
                                secondary={decision.bedrockModelUsed} 
                              />
                            </ListItem>
                            <ListItem>
                              <ListItemText 
                                primary="Risk Level" 
                                secondary={
                                  <Chip 
                                    label={decision.riskLevel} 
                                    color={decision.riskLevel === 'high' ? 'error' : decision.riskLevel === 'medium' ? 'warning' : 'success'}
                                    size="small"
                                  />
                                } 
                              />
                            </ListItem>
                            <ListItem>
                              <ListItemText 
                                primary="Created" 
                                secondary={new Date(decision.createdAt).toLocaleString()} 
                              />
                            </ListItem>
                          </List>
                        </Paper>
                        
                        <Box display="flex" flexDirection="column" gap={1}>
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<ViewIcon />}
                            onClick={() => {
                              setSelectedDecision(decision);
                              setShowReasoningDialog(true);
                            }}
                          >
                            View Full Analysis
                          </Button>
                          
                          {decision.humanApprovalRequired && decision.status === 'ready' && (
                            <Button
                              size="small"
                              variant="contained"
                              color="primary"
                              startIcon={<ApproveIcon />}
                              onClick={() => approveDecision(decision.id)}
                            >
                              Approve Action
                            </Button>
                          )}
                          
                          {decision.autonomousAction && decision.status === 'ready' && (
                            <Button
                              size="small"
                              variant="contained"
                              color="success"
                              startIcon={executingDecisions.has(decision.id) ? <CircularProgress size={16} /> : <ExecuteIcon />}
                              onClick={() => executeAutonomousAction(decision.id)}
                              disabled={executingDecisions.has(decision.id)}
                            >
                              {executingDecisions.has(decision.id) ? 'Executing...' : 'Execute Now'}
                            </Button>
                          )}
                          
                          {decision.status === 'approved' && (
                            <Button
                              size="small"
                              variant="contained"
                              color="info"
                              startIcon={<ExecuteIcon />}
                              onClick={() => executeAutonomousAction(decision.id)}
                            >
                              Execute Approved Action
                            </Button>
                          )}
                        </Box>
                      </Grid>
                    </Grid>
                  </AccordionDetails>
                </Accordion>
              ))}
            </Box>
          )}
        </CardContent>
      </Card>

      {/* AI Reasoning Dialog */}
      <Dialog
        open={showReasoningDialog}
        onClose={() => setShowReasoningDialog(false)}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle>
          <Box display="flex" alignItems="center" gap={1}>
            <AIIcon />
            AI Decision Analysis & Reasoning
          </Box>
        </DialogTitle>
        <DialogContent>
          {selectedDecision && (
            <Box>
              <Typography variant="h6" gutterBottom>
                {selectedDecision.title}
              </Typography>
              
              <Grid container spacing={3}>
                <Grid item xs={12} md={8}>
                  <Paper sx={{ p: 2, mb: 2, bgcolor: 'background.default' }}>
                    <Typography variant="subtitle2" gutterBottom>
                      🧠 Detailed AI Reasoning:
                    </Typography>
                    <Typography variant="body2" paragraph>
                      {selectedDecision.reasoning}
                    </Typography>
                  </Paper>

                  <Typography variant="subtitle2" gutterBottom>
                    📋 Implementation Plan:
                  </Typography>
                  <Stepper orientation="vertical">
                    {selectedDecision.executionSteps.map((step, index) => (
                      <Step key={index} active={true}>
                        <StepLabel>
                          <Typography variant="body2">{step}</Typography>
                        </StepLabel>
                      </Step>
                    ))}
                  </Stepper>
                </Grid>
                
                <Grid item xs={12} md={4}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="subtitle2" gutterBottom>
                      Decision Metrics
                    </Typography>
                    <List dense>
                      <ListItem>
                        <ListItemText 
                          primary="Confidence Score" 
                          secondary={
                            <Box display="flex" alignItems="center" gap={1}>
                              <LinearProgress 
                                variant="determinate" 
                                value={selectedDecision.confidence * 100} 
                                sx={{ flexGrow: 1 }}
                              />
                              <Typography variant="body2">
                                {(selectedDecision.confidence * 100).toFixed(0)}%
                              </Typography>
                            </Box>
                          } 
                        />
                      </ListItem>
                      <ListItem>
                        <ListItemText 
                          primary="Risk Assessment" 
                          secondary={
                            <Chip 
                              label={selectedDecision.riskLevel} 
                              color={selectedDecision.riskLevel === 'high' ? 'error' : selectedDecision.riskLevel === 'medium' ? 'warning' : 'success'}
                              size="small"
                            />
                          } 
                        />
                      </ListItem>
                      <ListItem>
                        <ListItemText 
                          primary="AI Model Used" 
                          secondary={selectedDecision.bedrockModelUsed} 
                        />
                      </ListItem>
                      {selectedDecision.estimatedSavings && selectedDecision.estimatedSavings > 0 && (
                        <ListItem>
                          <ListItemText 
                            primary="Monthly Savings" 
                            secondary={
                              <Typography variant="h6" color="success.main">
                                ${selectedDecision.estimatedSavings}
                              </Typography>
                            } 
                          />
                        </ListItem>
                      )}
                    </List>
                  </Paper>
                </Grid>
              </Grid>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowReasoningDialog(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default BedrockAgent;