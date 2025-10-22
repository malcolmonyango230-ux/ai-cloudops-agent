import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  Typography,
  Card,
  CardContent,
  Grid,
  Switch,
  FormControlLabel,
  Slider,
  TextField,
  Button,
  Tabs,
  Tab,
  Alert,
  Chip,
  Avatar,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  ListItemSecondaryAction,
  Divider,
  Paper,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  LinearProgress,
  Badge
} from '@mui/material';
import {
  Settings as SettingsIcon,
  Security as SecurityIcon,
  Notifications as NotificationsIcon,
  Schedule as ScheduleIcon,
  AutoAwesome as AIIcon,
  CloudQueue as CloudIcon,
  Storage as StorageIcon,
  Memory as MemoryIcon,
  NetworkCheck as NetworkIcon,
  Shield as ShieldIcon,
  Speed as SpeedIcon,
  AttachMoney as MoneyIcon,
  Edit as EditIcon,
  Save as SaveIcon,
  Refresh as RefreshIcon,
  ExpandMore as ExpandMoreIcon,
  CheckCircle as CheckIcon,
  Warning as WarningIcon,
  Info as InfoIcon,
  Tune as TuneIcon,
  Psychology as PsychologyIcon,
  Timeline as TimelineIcon,
  Dashboard as DashboardIcon
} from '@mui/icons-material';
import { useTheme } from '@mui/material/styles';
import { useApi } from '../../contexts/ApiContext';

interface ConfigSection {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  settings: ConfigSetting[];
}

interface ConfigSetting {
  id: string;
  name: string;
  description: string;
  type: 'boolean' | 'number' | 'string' | 'select' | 'slider';
  value: any;
  options?: string[];
  min?: number;
  max?: number;
  unit?: string;
  category: 'critical' | 'important' | 'optional';
}

const EnhancedConfiguration: React.FC = () => {
  const theme = useTheme();
  const { apiCall } = useApi();
  const [selectedTab, setSelectedTab] = useState(0);
  const [configurations, setConfigurations] = useState<ConfigSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [unsavedChanges, setUnsavedChanges] = useState(false);

  useEffect(() => {
    loadConfigurations();
  }, []);

  const loadConfigurations = async () => {
    try {
      setLoading(true);
      // Load from API or use default configurations
      const defaultConfigs: ConfigSection[] = [
        {
          id: 'ai-engine',
          title: 'AI Engine Settings',
          description: 'Configure AI analysis parameters and behavior',
          icon: <PsychologyIcon />,
          settings: [
            {
              id: 'ai-enabled',
              name: 'Enable AI Analysis',
              description: 'Allow AI to analyze your infrastructure and generate recommendations',
              type: 'boolean',
              value: true,
              category: 'critical'
            },
            {
              id: 'ai-confidence-threshold',
              name: 'Confidence Threshold',
              description: 'Minimum confidence level for AI recommendations',
              type: 'slider',
              value: 80,
              min: 50,
              max: 100,
              unit: '%',
              category: 'important'
            },
            {
              id: 'ai-model',
              name: 'AI Model',
              description: 'Select the AI model for analysis',
              type: 'select',
              value: 'claude-3-sonnet',
              options: ['claude-3-sonnet', 'claude-3-haiku', 'gpt-4-turbo'],
              category: 'important'
            },
            {
              id: 'auto-analysis-frequency',
              name: 'Analysis Frequency',
              description: 'How often to run automated analysis',
              type: 'select',
              value: 'daily',
              options: ['hourly', 'daily', 'weekly', 'monthly'],
              category: 'optional'
            }
          ]
        },
        {
          id: 'cost-optimization',
          title: 'Cost Optimization',
          description: 'Configure cost monitoring and optimization settings',
          icon: <MoneyIcon />,
          settings: [
            {
              id: 'cost-monitoring',
              name: 'Enable Cost Monitoring',
              description: 'Monitor AWS costs and spending patterns',
              type: 'boolean',
              value: true,
              category: 'critical'
            },
            {
              id: 'cost-threshold',
              name: 'Monthly Budget Alert',
              description: 'Alert when monthly costs exceed this amount',
              type: 'number',
              value: 1000,
              unit: '$',
              category: 'important'
            },
            {
              id: 'savings-threshold',
              name: 'Minimum Savings Threshold',
              description: 'Only show recommendations with savings above this amount',
              type: 'number',
              value: 10,
              unit: '$',
              category: 'optional'
            },
            {
              id: 'auto-rightsizing',
              name: 'Auto-Rightsizing',
              description: 'Automatically suggest instance rightsizing',
              type: 'boolean',
              value: false,
              category: 'important'
            }
          ]
        },
        {
          id: 'security-compliance',
          title: 'Security & Compliance',
          description: 'Configure security monitoring and compliance checks',
          icon: <ShieldIcon />,
          settings: [
            {
              id: 'security-scanning',
              name: 'Enable Security Scanning',
              description: 'Continuously scan for security vulnerabilities',
              type: 'boolean',
              value: true,
              category: 'critical'
            },
            {
              id: 'compliance-framework',
              name: 'Compliance Framework',
              description: 'Select compliance framework to monitor',
              type: 'select',
              value: 'aws-foundational',
              options: ['aws-foundational', 'pci-dss', 'hipaa', 'sox', 'gdpr'],
              category: 'important'
            },
            {
              id: 'security-notifications',
              name: 'Security Notifications',
              description: 'Receive immediate alerts for security issues',
              type: 'boolean',
              value: true,
              category: 'critical'
            },
            {
              id: 'encryption-enforcement',
              name: 'Enforce Encryption',
              description: 'Require encryption for all storage resources',
              type: 'boolean',
              value: true,
              category: 'important'
            }
          ]
        },
        {
          id: 'performance',
          title: 'Performance Monitoring',
          description: 'Configure performance monitoring and optimization',
          icon: <SpeedIcon />,
          settings: [
            {
              id: 'performance-monitoring',
              name: 'Enable Performance Monitoring',
              description: 'Monitor resource performance metrics',
              type: 'boolean',
              value: true,
              category: 'important'
            },
            {
              id: 'cpu-threshold',
              name: 'CPU Utilization Threshold',
              description: 'Alert when CPU usage exceeds this percentage',
              type: 'slider',
              value: 80,
              min: 50,
              max: 100,
              unit: '%',
              category: 'important'
            },
            {
              id: 'memory-threshold',
              name: 'Memory Utilization Threshold',
              description: 'Alert when memory usage exceeds this percentage',
              type: 'slider',
              value: 85,
              min: 50,
              max: 100,
              unit: '%',
              category: 'important'
            },
            {
              id: 'auto-scaling',
              name: 'Auto-Scaling Recommendations',
              description: 'Suggest auto-scaling configurations',
              type: 'boolean',
              value: true,
              category: 'optional'
            }
          ]
        },
        {
          id: 'notifications',
          title: 'Notifications & Alerts',
          description: 'Configure notification preferences and alert channels',
          icon: <NotificationsIcon />,
          settings: [
            {
              id: 'email-notifications',
              name: 'Email Notifications',
              description: 'Receive notifications via email',
              type: 'boolean',
              value: true,
              category: 'important'
            },
            {
              id: 'slack-notifications',
              name: 'Slack Integration',
              description: 'Send notifications to Slack channels',
              type: 'boolean',
              value: false,
              category: 'optional'
            },
            {
              id: 'notification-frequency',
              name: 'Notification Frequency',
              description: 'How often to send digest notifications',
              type: 'select',
              value: 'daily',
              options: ['immediate', 'hourly', 'daily', 'weekly'],
              category: 'optional'
            },
            {
              id: 'critical-alerts',
              name: 'Critical Alert Threshold',
              description: 'Minutes to wait before escalating critical alerts',
              type: 'number',
              value: 15,
              unit: 'min',
              category: 'important'
            }
          ]
        }
      ];

      setConfigurations(defaultConfigs);
    } catch (error) {
      console.error('Failed to load configurations:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSettingChange = (sectionId: string, settingId: string, value: any) => {
    setConfigurations(prev => 
      prev.map(section => 
        section.id === sectionId 
          ? {
              ...section,
              settings: section.settings.map(setting =>
                setting.id === settingId ? { ...setting, value } : setting
              )
            }
          : section
      )
    );
    setUnsavedChanges(true);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      // Save configurations to API
      await apiCall('/configurations', {
        method: 'POST',
        data: configurations
      });
      setUnsavedChanges(false);
      setEditMode(false);
    } catch (error) {
      console.error('Failed to save configurations:', error);
    } finally {
      setSaving(false);
    }
  };

  const renderSetting = (sectionId: string, setting: ConfigSetting) => {
    const handleChange = (value: any) => {
      handleSettingChange(sectionId, setting.id, value);
    };

    const getCategoryColor = (category: string) => {
      switch (category) {
        case 'critical': return 'error';
        case 'important': return 'warning';
        case 'optional': return 'info';
        default: return 'default';
      }
    };

    return (
      <ListItem key={setting.id} sx={{ py: 2 }}>
        <ListItemIcon>
          <Badge
            badgeContent={setting.category === 'critical' ? '!' : setting.category === 'important' ? 'i' : ''}
            color={getCategoryColor(setting.category) as any}
          >
            <Avatar sx={{ 
              bgcolor: theme.palette.grey[100],
              color: theme.palette.text.primary,
              width: 32,
              height: 32
            }}>
              {setting.type === 'boolean' ? <SettingsIcon fontSize="small" /> :
               setting.type === 'number' || setting.type === 'slider' ? <TuneIcon fontSize="small" /> :
               <InfoIcon fontSize="small" />}
            </Avatar>
          </Badge>
        </ListItemIcon>
        <ListItemText
          primary={
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 'medium' }}>
                {setting.name}
              </Typography>
              <Chip
                label={setting.category}
                size="small"
                color={getCategoryColor(setting.category) as any}
                variant="outlined"
              />
            </Box>
          }
          secondary={setting.description}
        />
        <ListItemSecondaryAction sx={{ minWidth: 200 }}>
          {setting.type === 'boolean' && (
            <FormControlLabel
              control={
                <Switch
                  checked={setting.value}
                  onChange={(e) => handleChange(e.target.checked)}
                  disabled={!editMode}
                />
              }
              label=""
            />
          )}
          {setting.type === 'number' && (
            <TextField
              type="number"
              value={setting.value}
              onChange={(e) => handleChange(Number(e.target.value))}
              disabled={!editMode}
              size="small"
              sx={{ width: 120 }}
              InputProps={{
                endAdornment: setting.unit
              }}
            />
          )}
          {setting.type === 'string' && (
            <TextField
              value={setting.value}
              onChange={(e) => handleChange(e.target.value)}
              disabled={!editMode}
              size="small"
              sx={{ width: 200 }}
            />
          )}
          {setting.type === 'select' && (
            <FormControl size="small" sx={{ width: 150 }}>
              <Select
                value={setting.value}
                onChange={(e) => handleChange(e.target.value)}
                disabled={!editMode}
              >
                {setting.options?.map((option) => (
                  <MenuItem key={option} value={option}>
                    {option}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          {setting.type === 'slider' && (
            <Box sx={{ width: 150, px: 2 }}>
              <Slider
                value={setting.value}
                onChange={(_, value) => handleChange(value)}
                disabled={!editMode}
                min={setting.min}
                max={setting.max}
                valueLabelDisplay="auto"
                valueLabelFormat={(value) => `${value}${setting.unit || ''}`}
              />
            </Box>
          )}
        </ListItemSecondaryAction>
      </ListItem>
    );
  };

  const tabLabels = ['AI Engine', 'Cost Optimization', 'Security', 'Performance', 'Notifications'];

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
              <SettingsIcon sx={{ fontSize: 40, color: theme.palette.primary.main }} />
              Advanced Configuration
            </Typography>
            <Typography variant="h6" color="text.secondary">
              Fine-tune your AI CloudOps Agent for optimal performance and compliance
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={loadConfigurations}
            >
              Reset
            </Button>
            <Button
              variant={editMode ? 'outlined' : 'contained'}
              startIcon={editMode ? <SaveIcon /> : <EditIcon />}
              onClick={editMode ? handleSave : () => setEditMode(true)}
              disabled={saving}
            >
              {editMode ? 'Save Changes' : 'Edit Settings'}
            </Button>
          </Box>
        </Box>

        {unsavedChanges && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            You have unsaved changes. Don't forget to save your configuration.
          </Alert>
        )}
      </Box>

      {/* Configuration Status Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={3}>
          <Card sx={{ background: `linear-gradient(135deg, ${theme.palette.success.main}, ${theme.palette.success.dark})`, color: 'white' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                    {configurations.reduce((sum, section) => sum + section.settings.filter(s => s.type === 'boolean' && s.value).length, 0)}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Active Features
                  </Typography>
                </Box>
                <CheckIcon sx={{ fontSize: 40, opacity: 0.8 }} />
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
                    {configurations.reduce((sum, section) => sum + section.settings.filter(s => s.category === 'critical').length, 0)}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Critical Settings
                  </Typography>
                </Box>
                <WarningIcon sx={{ fontSize: 40, opacity: 0.8 }} />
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
                    {editMode ? 'ON' : 'OFF'}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Edit Mode
                  </Typography>
                </Box>
                <EditIcon sx={{ fontSize: 40, opacity: 0.8 }} />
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
                    {unsavedChanges ? 'YES' : 'NO'}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Unsaved Changes
                  </Typography>
                </Box>
                <SaveIcon sx={{ fontSize: 40, opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Configuration Tabs */}
      <Card>
        <Tabs
          value={selectedTab}
          onChange={(_, newValue) => setSelectedTab(newValue)}
          variant="scrollable"
          scrollButtons="auto"
        >
          {tabLabels.map((label, index) => (
            <Tab key={index} label={label} />
          ))}
        </Tabs>

        <CardContent sx={{ p: 0 }}>
          {configurations.map((section, index) => (
            <Box key={section.id} hidden={selectedTab !== index}>
              {selectedTab === index && (
                <Box sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 3 }}>
                    <Avatar sx={{ bgcolor: theme.palette.primary.main, width: 48, height: 48 }}>
                      {section.icon}
                    </Avatar>
                    <Box>
                      <Typography variant="h5" sx={{ fontWeight: 'bold' }}>
                        {section.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {section.description}
                      </Typography>
                    </Box>
                  </Box>

                  <List>
                    {section.settings.map((setting, settingIndex) => (
                      <React.Fragment key={setting.id}>
                        {renderSetting(section.id, setting)}
                        {settingIndex < section.settings.length - 1 && <Divider />}
                      </React.Fragment>
                    ))}
                  </List>
                </Box>
              )}
            </Box>
          ))}
        </CardContent>
      </Card>

      {/* Save Progress */}
      {saving && (
        <Box sx={{ position: 'fixed', bottom: 20, right: 20, zIndex: 1000 }}>
          <Paper sx={{ p: 2, display: 'flex', alignItems: 'center', gap: 2 }}>
            <LinearProgress sx={{ width: 100 }} />
            <Typography variant="body2">Saving configuration...</Typography>
          </Paper>
        </Box>
      )}
    </Container>
  );
};

export default EnhancedConfiguration;