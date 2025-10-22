import React, { useState } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Button,
  Chip,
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
  Divider,
  Alert,
  Tabs,
  Tab,
  List,
  ListItem,
  ListItemText,
  ListItemSecondaryAction,
  IconButton,
  Tooltip,
} from '@mui/material';
import {
  Settings,
  Add,
  Edit,
  Delete,
  Notifications,
  Security,
  Speed,
  AttachMoney,
} from '@mui/icons-material';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { useApi } from '../../contexts/ApiContext';
import { useAuth } from '../../contexts/AuthContext';

interface AgentConfiguration {
  accountId: string;
  environment: string;
  automationLevel: 'FULL' | 'APPROVAL_REQUIRED' | 'MONITORING_ONLY';
  costThreshold: number;
  performanceThreshold: Record<string, number>;
  securityPolicies: string[];
  notificationSettings: NotificationConfig;
  approvalWorkflows: ApprovalWorkflow[];
}

interface NotificationConfig {
  snsTopicArn: string;
  emailEndpoints: string[];
  slackWebhook?: string;
  alertLevels: ('INFO' | 'WARNING' | 'ERROR' | 'CRITICAL')[];
}

interface ApprovalWorkflow {
  workflowId: string;
  name: string;
  triggerConditions: TriggerCondition[];
  approvers: string[];
  timeoutMinutes: number;
  escalationPath: string[];
}

interface TriggerCondition {
  field: string;
  operator: 'EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'CONTAINS';
  value: string | number;
}

const Configuration: React.FC = () => {
  const { get, post, put } = useApi();
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState(0);
  const [configDialog, setConfigDialog] = useState<{
    open: boolean;
    config?: AgentConfiguration;
    isEdit: boolean;
  }>({ open: false, isEdit: false });
  const [workflowDialog, setWorkflowDialog] = useState<{
    open: boolean;
    workflow?: ApprovalWorkflow;
    isEdit: boolean;
  }>({ open: false, isEdit: false });

  // Fetch configurations
  const {
    data: configurations,
    isLoading,
    error,
  } = useQuery<{ configurations: AgentConfiguration[] }>(
    'configurations',
    () => get('/configurations')
  );

  // Create/Update configuration mutation
  const configMutation = useMutation(
    (data: { config: AgentConfiguration; isEdit: boolean }) =>
      data.isEdit
        ? put(`/configurations/${data.config.accountId}`, data.config)
        : post('/configurations', data.config),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('configurations');
        setConfigDialog({ open: false, isEdit: false });
      },
    }
  );

  const handleCreateConfig = () => {
    setConfigDialog({
      open: true,
      isEdit: false,
      config: {
        accountId: '',
        environment: 'development',
        automationLevel: 'APPROVAL_REQUIRED',
        costThreshold: 1000,
        performanceThreshold: {
          cpuUtilization: 80,
          memoryUtilization: 85,
          diskUtilization: 90,
        },
        securityPolicies: [],
        notificationSettings: {
          snsTopicArn: '',
          emailEndpoints: [],
          alertLevels: ['ERROR', 'CRITICAL'],
        },
        approvalWorkflows: [],
      },
    });
  };

  const handleEditConfig = (config: AgentConfiguration) => {
    setConfigDialog({
      open: true,
      isEdit: true,
      config: { ...config },
    });
  };

  const canWrite = hasPermission('configurations:write');

  const TabPanel = ({ children, value, index }: any) => (
    <div hidden={value !== index}>
      {value === index && <Box sx={{ p: 3 }}>{children}</Box>}
    </div>
  );

  return (
    <Box sx={{ p: 2 }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4" component="h1">
          Configuration Management
        </Typography>
        {canWrite && (
          <Button variant="contained" startIcon={<Add />} onClick={handleCreateConfig}>
            Add Configuration
          </Button>
        )}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Failed to load configurations. Please try again.
        </Alert>
      )}

      <Card>
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs value={activeTab} onChange={(_, newValue) => setActiveTab(newValue)}>
            <Tab label="Agent Configurations" />
            <Tab label="Notification Settings" />
            <Tab label="Security Policies" />
            <Tab label="Performance Thresholds" />
          </Tabs>
        </Box>

        <TabPanel value={activeTab} index={0}>
          <Grid container spacing={3}>
            {configurations?.configurations.map((config) => (
              <Grid item xs={12} md={6} key={config.accountId}>
                <Card variant="outlined">
                  <CardContent>
                    <Box display="flex" alignItems="center" gap={2} mb={2}>
                      <Settings color="primary" />
                      <Typography variant="h6">
                        {config.accountId}
                      </Typography>
                      <Chip
                        label={config.environment}
                        size="small"
                        color={
                          config.environment === 'production' ? 'error' :
                          config.environment === 'staging' ? 'warning' : 'info'
                        }
                      />
                    </Box>
                    
                    <Box mb={2}>
                      <Typography variant="body2" color="textSecondary">
                        Automation Level
                      </Typography>
                      <Chip
                        label={config.automationLevel}
                        size="small"
                        color={
                          config.automationLevel === 'FULL' ? 'success' :
                          config.automationLevel === 'APPROVAL_REQUIRED' ? 'warning' : 'default'
                        }
                      />
                    </Box>

                    <Box mb={2}>
                      <Typography variant="body2" color="textSecondary">
                        Cost Threshold
                      </Typography>
                      <Typography variant="body1">
                        ${config.costThreshold.toLocaleString()}
                      </Typography>
                    </Box>

                    <Box mb={2}>
                      <Typography variant="body2" color="textSecondary">
                        Approval Workflows
                      </Typography>
                      <Typography variant="body1">
                        {config.approvalWorkflows.length} configured
                      </Typography>
                    </Box>

                    {canWrite && (
                      <Box>
                        <Button
                          variant="outlined"
                          size="small"
                          startIcon={<Edit />}
                          onClick={() => handleEditConfig(config)}
                          sx={{ mr: 1 }}
                        >
                          Edit
                        </Button>
                      </Box>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </TabPanel>

        <TabPanel value={activeTab} index={1}>
          <Grid container spacing={3}>
            {configurations?.configurations.map((config) => (
              <Grid item xs={12} md={6} key={`notif-${config.accountId}`}>
                <Card variant="outlined">
                  <CardContent>
                    <Box display="flex" alignItems="center" gap={2} mb={2}>
                      <Notifications color="primary" />
                      <Typography variant="h6">
                        {config.accountId}
                      </Typography>
                    </Box>
                    
                    <Box mb={2}>
                      <Typography variant="body2" color="textSecondary">
                        Email Endpoints
                      </Typography>
                      <Typography variant="body1">
                        {config.notificationSettings.emailEndpoints.length} configured
                      </Typography>
                    </Box>

                    <Box mb={2}>
                      <Typography variant="body2" color="textSecondary">
                        Alert Levels
                      </Typography>
                      <Box display="flex" gap={0.5} flexWrap="wrap">
                        {config.notificationSettings.alertLevels.map((level) => (
                          <Chip
                            key={level}
                            label={level}
                            size="small"
                            color={
                              level === 'CRITICAL' ? 'error' :
                              level === 'ERROR' ? 'warning' :
                              level === 'WARNING' ? 'info' : 'default'
                            }
                          />
                        ))}
                      </Box>
                    </Box>

                    <Box mb={2}>
                      <Typography variant="body2" color="textSecondary">
                        Slack Integration
                      </Typography>
                      <Chip
                        label={config.notificationSettings.slackWebhook ? 'Enabled' : 'Disabled'}
                        size="small"
                        color={config.notificationSettings.slackWebhook ? 'success' : 'default'}
                      />
                    </Box>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </TabPanel>

        <TabPanel value={activeTab} index={2}>
          <Grid container spacing={3}>
            {configurations?.configurations.map((config) => (
              <Grid item xs={12} md={6} key={`security-${config.accountId}`}>
                <Card variant="outlined">
                  <CardContent>
                    <Box display="flex" alignItems="center" gap={2} mb={2}>
                      <Security color="primary" />
                      <Typography variant="h6">
                        {config.accountId}
                      </Typography>
                    </Box>
                    
                    <Box mb={2}>
                      <Typography variant="body2" color="textSecondary">
                        Security Policies
                      </Typography>
                      {config.securityPolicies.length > 0 ? (
                        <List dense>
                          {config.securityPolicies.map((policy, index) => (
                            <ListItem key={index}>
                              <ListItemText primary={policy} />
                            </ListItem>
                          ))}
                        </List>
                      ) : (
                        <Typography variant="body2" color="textSecondary">
                          No policies configured
                        </Typography>
                      )}
                    </Box>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </TabPanel>

        <TabPanel value={activeTab} index={3}>
          <Grid container spacing={3}>
            {configurations?.configurations.map((config) => (
              <Grid item xs={12} md={6} key={`perf-${config.accountId}`}>
                <Card variant="outlined">
                  <CardContent>
                    <Box display="flex" alignItems="center" gap={2} mb={2}>
                      <Speed color="primary" />
                      <Typography variant="h6">
                        {config.accountId}
                      </Typography>
                    </Box>
                    
                    <Box mb={2}>
                      <Typography variant="body2" color="textSecondary">
                        Performance Thresholds
                      </Typography>
                      <List dense>
                        {Object.entries(config.performanceThreshold).map(([key, value]) => (
                          <ListItem key={key}>
                            <ListItemText
                              primary={key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                              secondary={`${value}%`}
                            />
                          </ListItem>
                        ))}
                      </List>
                    </Box>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </TabPanel>
      </Card>

      {/* Configuration Dialog */}
      <ConfigurationDialog
        open={configDialog.open}
        config={configDialog.config}
        isEdit={configDialog.isEdit}
        onClose={() => setConfigDialog({ open: false, isEdit: false })}
        onSave={(config) => configMutation.mutate({ config, isEdit: configDialog.isEdit })}
        loading={configMutation.isLoading}
      />
    </Box>
  );
};

// Configuration Dialog Component
interface ConfigurationDialogProps {
  open: boolean;
  config?: AgentConfiguration;
  isEdit: boolean;
  onClose: () => void;
  onSave: (config: AgentConfiguration) => void;
  loading: boolean;
}

const ConfigurationDialog: React.FC<ConfigurationDialogProps> = ({
  open,
  config,
  isEdit,
  onClose,
  onSave,
  loading,
}) => {
  const [formData, setFormData] = useState<AgentConfiguration | undefined>(config);

  React.useEffect(() => {
    setFormData(config);
  }, [config]);

  const handleSave = () => {
    if (formData) {
      onSave(formData);
    }
  };

  if (!formData) return null;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {isEdit ? 'Edit Configuration' : 'Create Configuration'}
      </DialogTitle>
      <DialogContent>
        <Grid container spacing={2} sx={{ mt: 1 }}>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="Account ID"
              value={formData.accountId}
              onChange={(e) => setFormData({ ...formData, accountId: e.target.value })}
              disabled={isEdit}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControl fullWidth>
              <InputLabel>Environment</InputLabel>
              <Select
                value={formData.environment}
                label="Environment"
                onChange={(e) => setFormData({ ...formData, environment: e.target.value })}
              >
                <MenuItem value="development">Development</MenuItem>
                <MenuItem value="staging">Staging</MenuItem>
                <MenuItem value="production">Production</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControl fullWidth>
              <InputLabel>Automation Level</InputLabel>
              <Select
                value={formData.automationLevel}
                label="Automation Level"
                onChange={(e) => setFormData({ ...formData, automationLevel: e.target.value as any })}
              >
                <MenuItem value="FULL">Full Automation</MenuItem>
                <MenuItem value="APPROVAL_REQUIRED">Approval Required</MenuItem>
                <MenuItem value="MONITORING_ONLY">Monitoring Only</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="Cost Threshold ($)"
              type="number"
              value={formData.costThreshold}
              onChange={(e) => setFormData({ ...formData, costThreshold: Number(e.target.value) })}
            />
          </Grid>
          <Grid item xs={12}>
            <Typography variant="h6" gutterBottom>
              Performance Thresholds (%)
            </Typography>
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              label="CPU Utilization"
              type="number"
              value={formData.performanceThreshold.cpuUtilization || 80}
              onChange={(e) => setFormData({
                ...formData,
                performanceThreshold: {
                  ...formData.performanceThreshold,
                  cpuUtilization: Number(e.target.value)
                }
              })}
            />
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              label="Memory Utilization"
              type="number"
              value={formData.performanceThreshold.memoryUtilization || 85}
              onChange={(e) => setFormData({
                ...formData,
                performanceThreshold: {
                  ...formData.performanceThreshold,
                  memoryUtilization: Number(e.target.value)
                }
              })}
            />
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              label="Disk Utilization"
              type="number"
              value={formData.performanceThreshold.diskUtilization || 90}
              onChange={(e) => setFormData({
                ...formData,
                performanceThreshold: {
                  ...formData.performanceThreshold,
                  diskUtilization: Number(e.target.value)
                }
              })}
            />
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

export default Configuration;