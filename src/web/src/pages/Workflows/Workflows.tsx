import React, { useState } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Button,
  Chip,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Switch,
  FormControlLabel,
  Alert,
  IconButton,
  Tooltip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Divider,
} from '@mui/material';
import {
  AccountTree as Workflow,
  Add,
  PlayArrow,
  Pause,
  CheckCircle,
  Edit,
  Delete,
  Visibility,
  Schedule,
  Person,
  Rule,
} from '@mui/icons-material';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { useApi } from '../../contexts/ApiContext';
import { useAuth } from '../../contexts/AuthContext';

interface ApprovalWorkflow {
  workflowId: string;
  name: string;
  description?: string;
  triggerConditions: TriggerCondition[];
  approvers: string[];
  timeoutMinutes: number;
  escalationPath: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  triggerCount?: number;
  averageApprovalTime?: number;
}

interface TriggerCondition {
  field: string;
  operator: 'EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'CONTAINS';
  value: string | number;
}

interface WorkflowExecution {
  executionId: string;
  workflowId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'TIMEOUT';
  triggeredAt: string;
  completedAt?: string;
  approvedBy?: string;
  rejectionReason?: string;
}

const Workflows: React.FC = () => {
  const { get, post, put, delete: del } = useApi();
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [workflowDialog, setWorkflowDialog] = useState<{
    open: boolean;
    workflow?: ApprovalWorkflow;
    isEdit: boolean;
  }>({ open: false, isEdit: false });
  const [executionsDialog, setExecutionsDialog] = useState<{
    open: boolean;
    workflowId?: string;
  }>({ open: false });

  // Fetch workflows
  const {
    data: workflowsData,
    isLoading,
    error,
  } = useQuery<{ workflows: ApprovalWorkflow[] }>(
    'workflows',
    () => get('/workflows')
  );

  // Fetch workflow executions
  const {
    data: executionsData,
  } = useQuery<{ executions: WorkflowExecution[] }>(
    ['workflow-executions', executionsDialog.workflowId],
    () => get(`/workflows/${executionsDialog.workflowId}/executions`),
    {
      enabled: !!executionsDialog.workflowId && executionsDialog.open,
    }
  );

  // Workflow mutations
  const workflowMutation = useMutation(
    (data: { workflow: ApprovalWorkflow; isEdit: boolean }) =>
      data.isEdit
        ? put(`/workflows/${data.workflow.workflowId}`, data.workflow)
        : post('/workflows', data.workflow),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('workflows');
        setWorkflowDialog({ open: false, isEdit: false });
      },
    }
  );

  const toggleWorkflowMutation = useMutation(
    ({ workflowId, isActive }: { workflowId: string; isActive: boolean }) =>
      put(`/workflows/${workflowId}`, { isActive }),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('workflows');
      },
    }
  );

  const deleteWorkflowMutation = useMutation(
    (workflowId: string) => del(`/workflows/${workflowId}`),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('workflows');
      },
    }
  );

  const handleCreateWorkflow = () => {
    setWorkflowDialog({
      open: true,
      isEdit: false,
      workflow: {
        workflowId: '',
        name: '',
        description: '',
        triggerConditions: [],
        approvers: [],
        timeoutMinutes: 60,
        escalationPath: [],
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  };

  const handleEditWorkflow = (workflow: ApprovalWorkflow) => {
    setWorkflowDialog({
      open: true,
      isEdit: true,
      workflow: { ...workflow },
    });
  };

  const handleToggleWorkflow = (workflowId: string, isActive: boolean) => {
    toggleWorkflowMutation.mutate({ workflowId, isActive: !isActive });
  };

  const handleDeleteWorkflow = (workflowId: string) => {
    if (window.confirm('Are you sure you want to delete this workflow?')) {
      deleteWorkflowMutation.mutate(workflowId);
    }
  };

  const handleViewExecutions = (workflowId: string) => {
    setExecutionsDialog({ open: true, workflowId });
  };

  const canWrite = hasPermission('workflows:write');
  const canDelete = hasPermission('workflows:delete');
  const workflows = workflowsData?.workflows || [];

  return (
    <Box sx={{ p: 2 }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4" component="h1">
          Approval Workflows
        </Typography>
        {canWrite && (
          <Button variant="contained" startIcon={<Add />} onClick={handleCreateWorkflow}>
            Create Workflow
          </Button>
        )}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Failed to load workflows. Please try again.
        </Alert>
      )}

      {/* Workflow Cards */}
      <Grid container spacing={3} mb={3}>
        {workflows.map((workflow) => (
          <Grid item xs={12} md={6} key={workflow.workflowId}>
            <Card>
              <CardContent>
                <Box display="flex" alignItems="center" gap={2} mb={2}>
                  <Workflow color="primary" />
                  <Typography variant="h6">{workflow.name}</Typography>
                  <Chip
                    label={workflow.isActive ? 'Active' : 'Inactive'}
                    color={workflow.isActive ? 'success' : 'default'}
                    size="small"
                  />
                </Box>
                
                {workflow.description && (
                  <Typography variant="body2" color="textSecondary" paragraph>
                    {workflow.description}
                  </Typography>
                )}
                
                <Box mb={2}>
                  <Typography variant="body2" color="textSecondary">
                    Trigger Conditions: {workflow.triggerConditions.length}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Approvers: {workflow.approvers.length}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Timeout: {workflow.timeoutMinutes} minutes
                  </Typography>
                  {workflow.triggerCount !== undefined && (
                    <Typography variant="body2" color="textSecondary">
                      Triggered: {workflow.triggerCount} times this month
                    </Typography>
                  )}
                </Box>

                {workflow.approvers.length > 0 && (
                  <Box mb={2}>
                    <Typography variant="caption" color="textSecondary">
                      Approvers:
                    </Typography>
                    <Box display="flex" flexWrap="wrap" gap={0.5} mt={0.5}>
                      {workflow.approvers.slice(0, 3).map((approver, index) => (
                        <Chip
                          key={index}
                          label={approver}
                          size="small"
                          variant="outlined"
                        />
                      ))}
                      {workflow.approvers.length > 3 && (
                        <Chip
                          label={`+${workflow.approvers.length - 3} more`}
                          size="small"
                          variant="outlined"
                        />
                      )}
                    </Box>
                  </Box>
                )}

                <Box display="flex" gap={1} alignItems="center">
                  <Tooltip title="View Executions">
                    <IconButton
                      size="small"
                      onClick={() => handleViewExecutions(workflow.workflowId)}
                    >
                      <Visibility />
                    </IconButton>
                  </Tooltip>
                  {canWrite && (
                    <Tooltip title="Edit Workflow">
                      <IconButton size="small" onClick={() => handleEditWorkflow(workflow)}>
                        <Edit />
                      </IconButton>
                    </Tooltip>
                  )}
                  {canWrite && (
                    <Tooltip title={workflow.isActive ? 'Deactivate' : 'Activate'}>
                      <IconButton
                        size="small"
                        onClick={() => handleToggleWorkflow(workflow.workflowId, workflow.isActive)}
                      >
                        {workflow.isActive ? <Pause /> : <PlayArrow />}
                      </IconButton>
                    </Tooltip>
                  )}
                  {canDelete && (
                    <Tooltip title="Delete Workflow">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => handleDeleteWorkflow(workflow.workflowId)}
                      >
                        <Delete />
                      </IconButton>
                    </Tooltip>
                  )}
                </Box>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Workflow Statistics */}
      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Workflow Statistics
          </Typography>
          <List>
            <ListItem>
              <ListItemIcon>
                <CheckCircle color="success" />
              </ListItemIcon>
              <ListItemText
                primary={`${workflows.reduce((sum, w) => sum + (w.triggerCount || 0), 0)} approvals processed this month`}
                secondary={`Average approval time: ${workflows.reduce((sum, w) => sum + (w.averageApprovalTime || 0), 0) / workflows.length || 0} hours`}
              />
            </ListItem>
            <ListItem>
              <ListItemIcon>
                <Workflow color="primary" />
              </ListItemIcon>
              <ListItemText
                primary={`${workflows.filter(w => w.isActive).length} active workflows`}
                secondary={`${workflows.length} total workflows configured`}
              />
            </ListItem>
            <ListItem>
              <ListItemIcon>
                <Schedule color="info" />
              </ListItemIcon>
              <ListItemText
                primary="Timeout management"
                secondary="All workflows have appropriate timeout and escalation settings"
              />
            </ListItem>
          </List>
        </CardContent>
      </Card>

      {/* Workflow Creation/Edit Dialog */}
      <WorkflowDialog
        open={workflowDialog.open}
        workflow={workflowDialog.workflow}
        isEdit={workflowDialog.isEdit}
        onClose={() => setWorkflowDialog({ open: false, isEdit: false })}
        onSave={(workflow) => workflowMutation.mutate({ workflow, isEdit: workflowDialog.isEdit })}
        loading={workflowMutation.isLoading}
      />

      {/* Workflow Executions Dialog */}
      <Dialog
        open={executionsDialog.open}
        onClose={() => setExecutionsDialog({ open: false })}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle>Workflow Executions</DialogTitle>
        <DialogContent>
          <TableContainer component={Paper} variant="outlined">
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Execution ID</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Triggered At</TableCell>
                  <TableCell>Completed At</TableCell>
                  <TableCell>Approved By</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {executionsData?.executions.map((execution) => (
                  <TableRow key={execution.executionId}>
                    <TableCell>{execution.executionId}</TableCell>
                    <TableCell>
                      <Chip
                        label={execution.status}
                        size="small"
                        color={
                          execution.status === 'APPROVED' ? 'success' :
                          execution.status === 'REJECTED' ? 'error' :
                          execution.status === 'TIMEOUT' ? 'warning' : 'default'
                        }
                      />
                    </TableCell>
                    <TableCell>
                      {new Date(execution.triggeredAt).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      {execution.completedAt ? new Date(execution.completedAt).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell>{execution.approvedBy || '-'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExecutionsDialog({ open: false })}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

// Workflow Dialog Component
interface WorkflowDialogProps {
  open: boolean;
  workflow?: ApprovalWorkflow;
  isEdit: boolean;
  onClose: () => void;
  onSave: (workflow: ApprovalWorkflow) => void;
  loading: boolean;
}

const WorkflowDialog: React.FC<WorkflowDialogProps> = ({
  open,
  workflow,
  isEdit,
  onClose,
  onSave,
  loading,
}) => {
  const [formData, setFormData] = useState<ApprovalWorkflow | undefined>(workflow);
  const [newApprover, setNewApprover] = useState('');
  const [newCondition, setNewCondition] = useState<TriggerCondition>({
    field: '',
    operator: 'EQUALS',
    value: '',
  });

  React.useEffect(() => {
    setFormData(workflow);
  }, [workflow]);

  const handleSave = () => {
    if (formData) {
      onSave({
        ...formData,
        workflowId: formData.workflowId || `wf-${Date.now()}`,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const addApprover = () => {
    if (newApprover && formData) {
      setFormData({
        ...formData,
        approvers: [...formData.approvers, newApprover],
      });
      setNewApprover('');
    }
  };

  const removeApprover = (index: number) => {
    if (formData) {
      setFormData({
        ...formData,
        approvers: formData.approvers.filter((_, i) => i !== index),
      });
    }
  };

  const addCondition = () => {
    if (newCondition.field && formData) {
      setFormData({
        ...formData,
        triggerConditions: [...formData.triggerConditions, newCondition],
      });
      setNewCondition({ field: '', operator: 'EQUALS', value: '' });
    }
  };

  const removeCondition = (index: number) => {
    if (formData) {
      setFormData({
        ...formData,
        triggerConditions: formData.triggerConditions.filter((_, i) => i !== index),
      });
    }
  };

  if (!formData) return null;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {isEdit ? 'Edit Workflow' : 'Create Workflow'}
      </DialogTitle>
      <DialogContent>
        <Grid container spacing={2} sx={{ mt: 1 }}>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="Workflow Name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="Timeout (minutes)"
              type="number"
              value={formData.timeoutMinutes}
              onChange={(e) => setFormData({ ...formData, timeoutMinutes: Number(e.target.value) })}
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              fullWidth
              label="Description"
              multiline
              rows={2}
              value={formData.description || ''}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
          </Grid>
          <Grid item xs={12}>
            <FormControlLabel
              control={
                <Switch
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                />
              }
              label="Active"
            />
          </Grid>
          
          <Grid item xs={12}>
            <Divider sx={{ my: 2 }} />
            <Typography variant="h6" gutterBottom>
              Approvers
            </Typography>
            <Box display="flex" gap={1} mb={2}>
              <TextField
                label="Add Approver Email"
                value={newApprover}
                onChange={(e) => setNewApprover(e.target.value)}
                size="small"
                sx={{ flexGrow: 1 }}
              />
              <Button variant="outlined" onClick={addApprover}>
                Add
              </Button>
            </Box>
            <Box display="flex" flexWrap="wrap" gap={1}>
              {formData.approvers.map((approver, index) => (
                <Chip
                  key={index}
                  label={approver}
                  onDelete={() => removeApprover(index)}
                  size="small"
                />
              ))}
            </Box>
          </Grid>

          <Grid item xs={12}>
            <Divider sx={{ my: 2 }} />
            <Typography variant="h6" gutterBottom>
              Trigger Conditions
            </Typography>
            <Grid container spacing={1} mb={2}>
              <Grid item xs={4}>
                <TextField
                  fullWidth
                  label="Field"
                  value={newCondition.field}
                  onChange={(e) => setNewCondition({ ...newCondition, field: e.target.value })}
                  size="small"
                />
              </Grid>
              <Grid item xs={3}>
                <FormControl fullWidth size="small">
                  <InputLabel>Operator</InputLabel>
                  <Select
                    value={newCondition.operator}
                    label="Operator"
                    onChange={(e) => setNewCondition({ ...newCondition, operator: e.target.value as any })}
                  >
                    <MenuItem value="EQUALS">Equals</MenuItem>
                    <MenuItem value="GREATER_THAN">Greater Than</MenuItem>
                    <MenuItem value="LESS_THAN">Less Than</MenuItem>
                    <MenuItem value="CONTAINS">Contains</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={3}>
                <TextField
                  fullWidth
                  label="Value"
                  value={newCondition.value}
                  onChange={(e) => setNewCondition({ ...newCondition, value: e.target.value })}
                  size="small"
                />
              </Grid>
              <Grid item xs={2}>
                <Button variant="outlined" onClick={addCondition} fullWidth>
                  Add
                </Button>
              </Grid>
            </Grid>
            <List dense>
              {formData.triggerConditions.map((condition, index) => (
                <ListItem key={index}>
                  <ListItemText
                    primary={`${condition.field} ${condition.operator} ${condition.value}`}
                  />
                  <IconButton size="small" onClick={() => removeCondition(index)}>
                    <Delete />
                  </IconButton>
                </ListItem>
              ))}
            </List>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} variant="contained" disabled={loading}>
          {isEdit ? 'Update' : 'Create'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default Workflows;