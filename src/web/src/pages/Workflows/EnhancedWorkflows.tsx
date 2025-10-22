import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  Typography,
  Card,
  CardContent,
  Grid,
  Button,
  Avatar,
  Chip,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  ListItemSecondaryAction,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Tabs,
  Tab,
  Alert,
  LinearProgress,
  Paper,
  Tooltip,
  Badge,
  Divider,
  Stepper,
  Step,
  StepLabel,
  StepContent,

  Switch,
  FormControlLabel,
  Accordion,
  AccordionSummary,
  AccordionDetails
} from '@mui/material';

import { SimpleTimeline } from '../../components/Timeline/SimpleTimeline';
import {
  AccountTree as WorkflowIcon,
  PlayArrow as ExecuteIcon,
  Pause as PauseIcon,
  Stop as StopIcon,
  Schedule as ScheduleIcon,
  CheckCircle as ApproveIcon,
  Cancel as RejectIcon,
  Visibility as ViewIcon,
  Edit as EditIcon,
  Add as AddIcon,
  Delete as DeleteIcon,
  Refresh as RefreshIcon,
  Person as PersonIcon,
  Group as GroupIcon,
  Notifications as NotificationIcon,
  Security as SecurityIcon,
  Speed as SpeedIcon,
  AttachMoney as MoneyIcon,
  Warning as WarningIcon,
  Info as InfoIcon,
  CheckCircle as CheckIcon,
  Error as ErrorIcon,
  Timeline as TimelineIcon,
  AutoAwesome as AIIcon,
  Settings as SettingsIcon,
  Send as SendIcon,
  History as HistoryIcon,
  Analytics as AnalyticsIcon,
  ExpandMore as ExpandMoreIcon,
  Approval as ApprovalIcon,
  Assignment as AssignmentIcon
} from '@mui/icons-material';
import { useTheme } from '@mui/material/styles';
import { useApi } from '../../contexts/ApiContext';

interface WorkflowStep {
  id: string;
  name: string;
  type: 'approval' | 'execution' | 'notification' | 'condition' | 'delay';
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'skipped';
  assignee?: string;
  approvers?: string[];
  conditions?: string[];
  duration?: number;
  startTime?: string;
  endTime?: string;
  notes?: string;
}

interface Workflow {
  id: string;
  name: string;
  description: string;
  category: 'cost-optimization' | 'security' | 'compliance' | 'performance' | 'maintenance';
  status: 'draft' | 'active' | 'paused' | 'completed' | 'failed';
  priority: 'low' | 'medium' | 'high' | 'critical';
  trigger: 'manual' | 'scheduled' | 'event' | 'ai-recommendation';
  createdBy: string;
  createdAt: string;
  lastRun?: string;
  nextRun?: string;
  totalRuns: number;
  successRate: number;
  estimatedDuration: string;
  steps: WorkflowStep[];
  approvalRequired: boolean;
  autoApprove: boolean;
  tags: string[];
  resourceTargets: string[];
  conditions: {
    costThreshold?: number;
    riskLevel?: string;
    environment?: string[];
  };
}

const EnhancedWorkflows: React.FC = () => {
  const theme = useTheme();
  const { apiCall } = useApi();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedWorkflow, setSelectedWorkflow] = useState<Workflow | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [executionDialogOpen, setExecutionDialogOpen] = useState(false);

  useEffect(() => {
    loadWorkflows();
  }, []);

  const loadWorkflows = async () => {
    try {
      setLoading(true);
      
      // Mock workflows data
      const mockWorkflows: Workflow[] = [
        {
          id: '1',
          name: 'Auto-Scale EC2 Optimization',
          description: 'Automatically optimize EC2 instances based on CPU utilization patterns',
          category: 'cost-optimization',
          status: 'active',
          priority: 'high',
          trigger: 'ai-recommendation',
          createdBy: 'AI Agent',
          createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
          lastRun: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          nextRun: new Date(Date.now() + 22 * 60 * 60 * 1000).toISOString(),
          totalRuns: 15,
          successRate: 93.3,
          estimatedDuration: '15-30 minutes',
          approvalRequired: true,
          autoApprove: false,
          tags: ['cost-optimization', 'ec2', 'auto-scaling'],
          resourceTargets: ['EC2 Instances'],
          conditions: {
            costThreshold: 100,
            riskLevel: 'low',
            environment: ['production', 'staging']
          },
          steps: [
            {
              id: 'step1',
              name: 'Analyze CPU Utilization',
              type: 'execution',
              status: 'completed',
              duration: 5,
              startTime: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
              endTime: new Date(Date.now() - 2 * 60 * 60 * 1000 + 5 * 60 * 1000).toISOString()
            },
            {
              id: 'step2',
              name: 'Generate Recommendations',
              type: 'execution',
              status: 'completed',
              duration: 3,
              startTime: new Date(Date.now() - 2 * 60 * 60 * 1000 + 5 * 60 * 1000).toISOString(),
              endTime: new Date(Date.now() - 2 * 60 * 60 * 1000 + 8 * 60 * 1000).toISOString()
            },
            {
              id: 'step3',
              name: 'Approval Required',
              type: 'approval',
              status: 'pending',
              assignee: 'Platform Team',
              approvers: ['john.doe@company.com', 'jane.smith@company.com']
            },
            {
              id: 'step4',
              name: 'Execute Changes',
              type: 'execution',
              status: 'pending'
            },
            {
              id: 'step5',
              name: 'Send Notification',
              type: 'notification',
              status: 'pending'
            }
          ]
        },
        {
          id: '2',
          name: 'Security Compliance Scan',
          description: 'Weekly security compliance check across all AWS resources',
          category: 'security',
          status: 'active',
          priority: 'critical',
          trigger: 'scheduled',
          createdBy: 'Security Team',
          createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
          lastRun: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
          nextRun: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
          totalRuns: 8,
          successRate: 100,
          estimatedDuration: '45-60 minutes',
          approvalRequired: false,
          autoApprove: true,
          tags: ['security', 'compliance', 'weekly'],
          resourceTargets: ['All Resources'],
          conditions: {
            environment: ['production']
          },
          steps: [
            {
              id: 'step1',
              name: 'Scan S3 Buckets',
              type: 'execution',
              status: 'completed'
            },
            {
              id: 'step2',
              name: 'Check IAM Policies',
              type: 'execution',
              status: 'completed'
            },
            {
              id: 'step3',
              name: 'Validate Encryption',
              type: 'execution',
              status: 'completed'
            },
            {
              id: 'step4',
              name: 'Generate Report',
              type: 'execution',
              status: 'completed'
            },
            {
              id: 'step5',
              name: 'Notify Security Team',
              type: 'notification',
              status: 'completed'
            }
          ]
        },
        {
          id: '3',
          name: 'Database Performance Optimization',
          description: 'Optimize RDS instances based on performance metrics and usage patterns',
          category: 'performance',
          status: 'draft',
          priority: 'medium',
          trigger: 'manual',
          createdBy: 'DBA Team',
          createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
          totalRuns: 0,
          successRate: 0,
          estimatedDuration: '30-45 minutes',
          approvalRequired: true,
          autoApprove: false,
          tags: ['performance', 'rds', 'database'],
          resourceTargets: ['RDS Instances'],
          conditions: {
            riskLevel: 'medium',
            environment: ['production']
          },
          steps: [
            {
              id: 'step1',
              name: 'Collect Performance Metrics',
              type: 'execution',
              status: 'pending'
            },
            {
              id: 'step2',
              name: 'Analyze Query Performance',
              type: 'execution',
              status: 'pending'
            },
            {
              id: 'step3',
              name: 'DBA Approval',
              type: 'approval',
              status: 'pending',
              assignee: 'DBA Team'
            },
            {
              id: 'step4',
              name: 'Apply Optimizations',
              type: 'execution',
              status: 'pending'
            }
          ]
        }
      ];

      setWorkflows(mockWorkflows);
    } catch (error) {
      console.error('Failed to load workflows:', error);
    } finally {
      setLoading(false);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'cost-optimization': return <MoneyIcon />;
      case 'security': return <SecurityIcon />;
      case 'compliance': return <CheckIcon />;
      case 'performance': return <SpeedIcon />;
      case 'maintenance': return <SettingsIcon />;
      default: return <WorkflowIcon />;
    }
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'cost-optimization': return theme.palette.success.main;
      case 'security': return theme.palette.error.main;
      case 'compliance': return theme.palette.warning.main;
      case 'performance': return theme.palette.info.main;
      case 'maintenance': return theme.palette.grey[600];
      default: return theme.palette.primary.main;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'success';
      case 'completed': return 'info';
      case 'failed': return 'error';
      case 'paused': return 'warning';
      case 'draft': return 'default';
      default: return 'default';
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

  const getStepIcon = (type: string, status: string) => {
    if (status === 'completed') return <CheckIcon color="success" />;
    if (status === 'failed') return <ErrorIcon color="error" />;
    if (status === 'in_progress') return <RefreshIcon color="primary" />;
    
    switch (type) {
      case 'approval': return <ApprovalIcon />;
      case 'execution': return <ExecuteIcon />;
      case 'notification': return <NotificationIcon />;
      case 'condition': return <WarningIcon />;
      case 'delay': return <ScheduleIcon />;
      default: return <InfoIcon />;
    }
  };

  const handleExecuteWorkflow = async (workflowId: string) => {
    try {
      await apiCall(`/workflows/${workflowId}/execute`, { method: 'POST' });
      loadWorkflows();
    } catch (error) {
      console.error('Failed to execute workflow:', error);
    }
  };

  const handleApproveStep = async (workflowId: string, stepId: string) => {
    try {
      await apiCall(`/workflows/${workflowId}/steps/${stepId}/approve`, { method: 'POST' });
      loadWorkflows();
    } catch (error) {
      console.error('Failed to approve step:', error);
    }
  };

  const filteredWorkflows = workflows.filter(workflow => {
    switch (selectedTab) {
      case 0: return true; // All
      case 1: return workflow.status === 'active';
      case 2: return workflow.steps.some(step => step.type === 'approval' && step.status === 'pending');
      case 3: return workflow.status === 'completed';
      case 4: return workflow.status === 'draft';
      default: return true;
    }
  });

  const activeWorkflows = workflows.filter(w => w.status === 'active').length;
  const pendingApprovals = workflows.reduce((sum, w) => 
    sum + w.steps.filter(s => s.type === 'approval' && s.status === 'pending').length, 0
  );
  const totalRuns = workflows.reduce((sum, w) => sum + w.totalRuns, 0);
  const avgSuccessRate = workflows.length > 0 ? 
    workflows.reduce((sum, w) => sum + w.successRate, 0) / workflows.length : 0;

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
          <Box>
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
              <WorkflowIcon sx={{ fontSize: 40, color: theme.palette.primary.main }} />
              Intelligent Workflows
            </Typography>
            <Typography variant="h6" color="text.secondary">
              Automated approval workflows with AI-powered decision making and multi-stage execution
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={loadWorkflows}
            >
              Refresh
            </Button>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => {
                setSelectedWorkflow(null);
                setEditMode(true);
                setDialogOpen(true);
              }}
            >
              Create Workflow
            </Button>
          </Box>
        </Box>
      </Box>

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={3}>
          <Card sx={{ background: `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.primary.dark})`, color: 'white' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {activeWorkflows}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Active Workflows
                  </Typography>
                </Box>
                <ExecuteIcon sx={{ fontSize: 40, opacity: 0.8 }} />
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
                    {pendingApprovals}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Pending Approvals
                  </Typography>
                </Box>
                <ApprovalIcon sx={{ fontSize: 40, opacity: 0.8 }} />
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
                    {totalRuns}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Total Executions
                  </Typography>
                </Box>
                <AnalyticsIcon sx={{ fontSize: 40, opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={3}>
          <Card sx={{ background: `linear-gradient(135deg, ${theme.palette.success.main}, ${theme.palette.success.dark})`, color: 'white' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {avgSuccessRate.toFixed(0)}%
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Success Rate
                  </Typography>
                </Box>
                <CheckIcon sx={{ fontSize: 40, opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Tabs */}
      <Card sx={{ mb: 3 }}>
        <Tabs
          value={selectedTab}
          onChange={(_, newValue) => setSelectedTab(newValue)}
          variant="fullWidth"
        >
          <Tab label={`All (${workflows.length})`} />
          <Tab label={`Active (${activeWorkflows})`} />
          <Tab label={`Pending Approval (${pendingApprovals})`} />
          <Tab label={`Completed (${workflows.filter(w => w.status === 'completed').length})`} />
          <Tab label={`Drafts (${workflows.filter(w => w.status === 'draft').length})`} />
        </Tabs>
      </Card>

      {/* Workflows List */}
      <Grid container spacing={3}>
        {filteredWorkflows.map((workflow) => (
          <Grid item xs={12} key={workflow.id}>
            <Card sx={{ 
              transition: 'all 0.3s ease',
              '&:hover': {
                transform: 'translateY(-2px)',
                boxShadow: theme.shadows[4]
              }
            }}>
              <CardContent>
                <Grid container spacing={3}>
                  <Grid item xs={12} md={8}>
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, mb: 2 }}>
                      <Avatar sx={{ 
                        bgcolor: getCategoryColor(workflow.category),
                        width: 48,
                        height: 48
                      }}>
                        {getCategoryIcon(workflow.category)}
                      </Avatar>
                      <Box sx={{ flex: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                          <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                            {workflow.name}
                          </Typography>
                          <Chip
                            label={workflow.status}
                            color={getStatusColor(workflow.status) as any}
                            size="small"
                          />
                          <Chip
                            label={workflow.priority}
                            color={getPriorityColor(workflow.priority) as any}
                            size="small"
                            variant="outlined"
                          />
                        </Box>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                          {workflow.description}
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
                          {workflow.tags.map((tag) => (
                            <Chip key={tag} label={tag} size="small" variant="outlined" />
                          ))}
                        </Box>
                        
                        {/* Workflow Steps Preview */}
                        <Accordion>
                          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                            <Typography variant="subtitle2">
                              Workflow Steps ({workflow.steps.length})
                            </Typography>
                          </AccordionSummary>
                          <AccordionDetails>
                            <Stepper orientation="vertical">
                              {workflow.steps.map((step, index) => (
                                <Step key={step.id} active={step.status === 'in_progress'} completed={step.status === 'completed'}>
                                  <StepLabel
                                    icon={getStepIcon(step.type, step.status)}
                                    error={step.status === 'failed'}
                                  >
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                      <Typography variant="body2">{step.name}</Typography>
                                      <Chip label={step.type} size="small" variant="outlined" />
                                      {step.type === 'approval' && step.status === 'pending' && (
                                        <Button
                                          size="small"
                                          variant="contained"
                                          color="success"
                                          onClick={() => handleApproveStep(workflow.id, step.id)}
                                        >
                                          Approve
                                        </Button>
                                      )}
                                    </Box>
                                  </StepLabel>
                                  {step.assignee && (
                                    <StepContent>
                                      <Typography variant="caption" color="text.secondary">
                                        Assigned to: {step.assignee}
                                      </Typography>
                                    </StepContent>
                                  )}
                                </Step>
                              ))}
                            </Stepper>
                          </AccordionDetails>
                        </Accordion>
                      </Box>
                    </Box>
                  </Grid>
                  
                  <Grid item xs={12} md={4}>
                    <Box sx={{ textAlign: 'right' }}>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                        Success Rate: {workflow.successRate.toFixed(1)}%
                      </Typography>
                      <LinearProgress
                        variant="determinate"
                        value={workflow.successRate}
                        sx={{ mb: 2, height: 8, borderRadius: 4 }}
                      />
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                        Total Runs: {workflow.totalRuns}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        Duration: {workflow.estimatedDuration}
                      </Typography>
                      {workflow.nextRun && (
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                          Next Run: {new Date(workflow.nextRun).toLocaleString()}
                        </Typography>
                      )}
                      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <Tooltip title="View Details">
                          <IconButton
                            onClick={() => {
                              setSelectedWorkflow(workflow);
                              setEditMode(false);
                              setDialogOpen(true);
                            }}
                          >
                            <ViewIcon />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Edit Workflow">
                          <IconButton
                            onClick={() => {
                              setSelectedWorkflow(workflow);
                              setEditMode(true);
                              setDialogOpen(true);
                            }}
                          >
                            <EditIcon />
                          </IconButton>
                        </Tooltip>
                        {workflow.status === 'active' && (
                          <Tooltip title="Execute Now">
                            <IconButton
                              color="primary"
                              onClick={() => handleExecuteWorkflow(workflow.id)}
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
          </Grid>
        ))}
      </Grid>

      {/* Workflow Detail/Edit Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle>
          {editMode ? (selectedWorkflow ? 'Edit Workflow' : 'Create New Workflow') : 'Workflow Details'}
        </DialogTitle>
        <DialogContent>
          {selectedWorkflow && !editMode ? (
            <Grid container spacing={3}>
              <Grid item xs={12} md={6}>
                <Paper sx={{ p: 2, mb: 2 }}>
                  <Typography variant="h6" gutterBottom>Workflow Information</Typography>
                  <List dense>
                    <ListItem>
                      <ListItemText primary="Name" secondary={selectedWorkflow.name} />
                    </ListItem>
                    <ListItem>
                      <ListItemText primary="Category" secondary={selectedWorkflow.category} />
                    </ListItem>
                    <ListItem>
                      <ListItemText primary="Status" secondary={selectedWorkflow.status} />
                    </ListItem>
                    <ListItem>
                      <ListItemText primary="Priority" secondary={selectedWorkflow.priority} />
                    </ListItem>
                    <ListItem>
                      <ListItemText primary="Trigger" secondary={selectedWorkflow.trigger} />
                    </ListItem>
                    <ListItem>
                      <ListItemText primary="Created By" secondary={selectedWorkflow.createdBy} />
                    </ListItem>
                  </List>
                </Paper>
              </Grid>
              <Grid item xs={12} md={6}>
                <Paper sx={{ p: 2, mb: 2 }}>
                  <Typography variant="h6" gutterBottom>Execution Statistics</Typography>
                  <List dense>
                    <ListItem>
                      <ListItemText primary="Total Runs" secondary={selectedWorkflow.totalRuns} />
                    </ListItem>
                    <ListItem>
                      <ListItemText primary="Success Rate" secondary={`${selectedWorkflow.successRate}%`} />
                    </ListItem>
                    <ListItem>
                      <ListItemText primary="Estimated Duration" secondary={selectedWorkflow.estimatedDuration} />
                    </ListItem>
                    {selectedWorkflow.lastRun && (
                      <ListItem>
                        <ListItemText 
                          primary="Last Run" 
                          secondary={new Date(selectedWorkflow.lastRun).toLocaleString()} 
                        />
                      </ListItem>
                    )}
                    {selectedWorkflow.nextRun && (
                      <ListItem>
                        <ListItemText 
                          primary="Next Run" 
                          secondary={new Date(selectedWorkflow.nextRun).toLocaleString()} 
                        />
                      </ListItem>
                    )}
                  </List>
                </Paper>
              </Grid>
              <Grid item xs={12}>
                <Paper sx={{ p: 2 }}>
                  <Typography variant="h6" gutterBottom>Execution Timeline</Typography>
                  <SimpleTimeline steps={selectedWorkflow.steps} />
                </Paper>
              </Grid>
            </Grid>
          ) : (
            <Box sx={{ mt: 2 }}>
              <Typography variant="body1">
                Workflow creation and editing interface would be implemented here with form fields for:
              </Typography>
              <List>
                <ListItem>
                  <ListItemText primary="• Workflow name and description" />
                </ListItem>
                <ListItem>
                  <ListItemText primary="• Category and priority selection" />
                </ListItem>
                <ListItem>
                  <ListItemText primary="• Trigger configuration (manual, scheduled, event-based)" />
                </ListItem>
                <ListItem>
                  <ListItemText primary="• Step definition with drag-and-drop interface" />
                </ListItem>
                <ListItem>
                  <ListItemText primary="• Approval settings and assignees" />
                </ListItem>
                <ListItem>
                  <ListItemText primary="• Conditions and thresholds" />
                </ListItem>
              </List>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Close</Button>
          {editMode && (
            <Button variant="contained">
              Save Workflow
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default EnhancedWorkflows;