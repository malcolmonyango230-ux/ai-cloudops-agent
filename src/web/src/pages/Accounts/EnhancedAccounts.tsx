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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Switch,
  FormControlLabel
} from '@mui/material';
import {
  AccountTree as AccountIcon,
  CloudQueue as CloudIcon,
  Security as SecurityIcon,
  AttachMoney as CostIcon,
  Speed as PerformanceIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Refresh as RefreshIcon,
  Visibility as ViewIcon,
  VisibilityOff as HideIcon,
  CheckCircle as CheckIcon,
  Warning as WarningIcon,
  Error as ErrorIcon,
  Info as InfoIcon,
  Settings as SettingsIcon,
  Timeline as TimelineIcon,
  Storage as StorageIcon,
  Memory as MemoryIcon,
  NetworkCheck as NetworkIcon,
  Shield as ShieldIcon,
  MonitorHeart as MonitorIcon,
  Analytics as AnalyticsIcon,
  Sync as SyncIcon,
  Key as KeyIcon,
  Lock as LockIcon
} from '@mui/icons-material';
import { useTheme } from '@mui/material/styles';
import { useApi } from '../../contexts/ApiContext';

interface AWSAccount {
  id: string;
  accountId: string;
  accountName: string;
  alias?: string;
  environment: 'production' | 'staging' | 'development' | 'test';
  region: string;
  status: 'active' | 'inactive' | 'suspended' | 'monitoring';
  lastScan: string;
  resourceCount: number;
  monthlyCost: number;
  recommendations: number;
  complianceScore: number;
  securityScore: number;
  performanceScore: number;
  resources: {
    ec2Instances: number;
    rdsInstances: number;
    s3Buckets: number;
    lambdaFunctions: number;
    vpcs: number;
    loadBalancers: number;
  };
  tags: { [key: string]: string };
  crossAccountRole?: string;
  assumeRoleArn?: string;
  externalId?: string;
  permissions: string[];
  lastActivity: string;
  billingAlerts: boolean;
  autoScanning: boolean;
}

const EnhancedAccounts: React.FC = () => {
  const theme = useTheme();
  const { apiCall } = useApi();
  const [accounts, setAccounts] = useState<AWSAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<AWSAccount | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [newAccount, setNewAccount] = useState<Partial<AWSAccount>>({});

  useEffect(() => {
    loadAccounts();
  }, []);

  const loadAccounts = async () => {
    try {
      setLoading(true);
      const response = await apiCall('/accounts');
      
      // Transform API response or use mock data
      const mockAccounts: AWSAccount[] = [
        {
          id: '1',
          accountId: '190028274180',
          accountName: 'Production Account',
          alias: 'prod-main',
          environment: 'production',
          region: 'us-east-1',
          status: 'active',
          lastScan: new Date().toISOString(),
          resourceCount: 47,
          monthlyCost: 2847.50,
          recommendations: 12,
          complianceScore: 92,
          securityScore: 88,
          performanceScore: 85,
          resources: {
            ec2Instances: 8,
            rdsInstances: 3,
            s3Buckets: 15,
            lambdaFunctions: 12,
            vpcs: 2,
            loadBalancers: 4
          },
          tags: {
            Environment: 'production',
            Team: 'platform',
            CostCenter: 'engineering'
          },
          crossAccountRole: 'CloudOpsAgentRole',
          assumeRoleArn: 'arn:aws:iam::190028274180:role/CloudOpsAgentRole',
          permissions: ['ec2:Describe*', 'rds:Describe*', 's3:List*', 'cloudwatch:Get*'],
          lastActivity: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          billingAlerts: true,
          autoScanning: true
        },
        {
          id: '2',
          accountId: '123456789012',
          accountName: 'Staging Environment',
          alias: 'staging',
          environment: 'staging',
          region: 'us-west-2',
          status: 'active',
          lastScan: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
          resourceCount: 23,
          monthlyCost: 1245.75,
          recommendations: 8,
          complianceScore: 85,
          securityScore: 90,
          performanceScore: 78,
          resources: {
            ec2Instances: 4,
            rdsInstances: 2,
            s3Buckets: 8,
            lambdaFunctions: 6,
            vpcs: 1,
            loadBalancers: 2
          },
          tags: {
            Environment: 'staging',
            Team: 'qa',
            CostCenter: 'engineering'
          },
          crossAccountRole: 'CloudOpsAgentRole',
          permissions: ['ec2:Describe*', 'rds:Describe*', 's3:List*'],
          lastActivity: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
          billingAlerts: true,
          autoScanning: true
        },
        {
          id: '3',
          accountId: '987654321098',
          accountName: 'Development Sandbox',
          alias: 'dev-sandbox',
          environment: 'development',
          region: 'us-east-1',
          status: 'monitoring',
          lastScan: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
          resourceCount: 12,
          monthlyCost: 456.25,
          recommendations: 15,
          complianceScore: 72,
          securityScore: 65,
          performanceScore: 82,
          resources: {
            ec2Instances: 2,
            rdsInstances: 1,
            s3Buckets: 5,
            lambdaFunctions: 3,
            vpcs: 1,
            loadBalancers: 0
          },
          tags: {
            Environment: 'development',
            Team: 'developers',
            CostCenter: 'r&d'
          },
          permissions: ['ec2:Describe*', 's3:List*'],
          lastActivity: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
          billingAlerts: false,
          autoScanning: false
        }
      ];

      setAccounts(mockAccounts);
    } catch (error) {
      console.error('Failed to load accounts:', error);
    } finally {
      setLoading(false);
    }
  };

  const getEnvironmentColor = (environment: string) => {
    switch (environment) {
      case 'production': return 'error';
      case 'staging': return 'warning';
      case 'development': return 'info';
      case 'test': return 'success';
      default: return 'default';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'success';
      case 'monitoring': return 'warning';
      case 'inactive': return 'default';
      case 'suspended': return 'error';
      default: return 'default';
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return theme.palette.success.main;
    if (score >= 75) return theme.palette.warning.main;
    return theme.palette.error.main;
  };

  const handleAddAccount = () => {
    setNewAccount({
      environment: 'development',
      region: 'us-east-1',
      status: 'active',
      billingAlerts: true,
      autoScanning: true
    });
    setEditMode(true);
    setDialogOpen(true);
  };

  const handleEditAccount = (account: AWSAccount) => {
    setSelectedAccount(account);
    setNewAccount(account);
    setEditMode(true);
    setDialogOpen(true);
  };

  const handleViewAccount = (account: AWSAccount) => {
    setSelectedAccount(account);
    setEditMode(false);
    setDialogOpen(true);
  };

  const handleSaveAccount = async () => {
    try {
      if (selectedAccount) {
        // Update existing account
        await apiCall(`/accounts/${selectedAccount.id}`, {
          method: 'PUT',
          data: newAccount
        });
      } else {
        // Create new account
        await apiCall('/accounts', {
          method: 'POST',
          data: newAccount
        });
      }
      setDialogOpen(false);
      loadAccounts();
    } catch (error) {
      console.error('Failed to save account:', error);
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    try {
      await apiCall(`/accounts/${accountId}`, { method: 'DELETE' });
      loadAccounts();
    } catch (error) {
      console.error('Failed to delete account:', error);
    }
  };

  const handleScanAccount = async (accountId: string) => {
    try {
      await apiCall(`/accounts/${accountId}/scan`, { method: 'POST' });
      loadAccounts();
    } catch (error) {
      console.error('Failed to scan account:', error);
    }
  };

  const totalCost = accounts.reduce((sum, acc) => sum + acc.monthlyCost, 0);
  const totalResources = accounts.reduce((sum, acc) => sum + acc.resourceCount, 0);
  const totalRecommendations = accounts.reduce((sum, acc) => sum + acc.recommendations, 0);
  const avgComplianceScore = accounts.length > 0 ? 
    accounts.reduce((sum, acc) => sum + acc.complianceScore, 0) / accounts.length : 0;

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
              <AccountIcon sx={{ fontSize: 40, color: theme.palette.primary.main }} />
              AWS Account Management
            </Typography>
            <Typography variant="h6" color="text.secondary">
              Manage and monitor your AWS accounts with centralized oversight and control
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={loadAccounts}
            >
              Refresh All
            </Button>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={handleAddAccount}
            >
              Add Account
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
                    {accounts.length}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Connected Accounts
                  </Typography>
                </Box>
                <AccountIcon sx={{ fontSize: 40, opacity: 0.8 }} />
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
                    ${totalCost.toFixed(0)}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Total Monthly Cost
                  </Typography>
                </Box>
                <CostIcon sx={{ fontSize: 40, opacity: 0.8 }} />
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
                    {totalResources}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Total Resources
                  </Typography>
                </Box>
                <CloudIcon sx={{ fontSize: 40, opacity: 0.8 }} />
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
                    {avgComplianceScore.toFixed(0)}%
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.9 }}>
                    Avg Compliance Score
                  </Typography>
                </Box>
                <ShieldIcon sx={{ fontSize: 40, opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Accounts Table */}
      <Card>
        <CardContent sx={{ p: 0 }}>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Account</TableCell>
                  <TableCell>Environment</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Resources</TableCell>
                  <TableCell>Monthly Cost</TableCell>
                  <TableCell>Scores</TableCell>
                  <TableCell>Last Scan</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {accounts.map((account) => (
                  <TableRow key={account.id} hover>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <Avatar sx={{ bgcolor: theme.palette.primary.main }}>
                          <AccountIcon />
                        </Avatar>
                        <Box>
                          <Typography variant="subtitle1" sx={{ fontWeight: 'medium' }}>
                            {account.accountName}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {account.accountId} • {account.region}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={account.environment}
                        color={getEnvironmentColor(account.environment) as any}
                        size="small"
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={account.status}
                        color={getStatusColor(account.status) as any}
                        size="small"
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell>
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                          {account.resourceCount} total
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          EC2: {account.resources.ec2Instances} • RDS: {account.resources.rdsInstances} • S3: {account.resources.s3Buckets}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body1" sx={{ fontWeight: 'medium' }}>
                        ${account.monthlyCost.toFixed(2)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {account.recommendations} recommendations
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', gap: 1, flexDirection: 'column' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Typography variant="caption">Security:</Typography>
                          <LinearProgress
                            variant="determinate"
                            value={account.securityScore}
                            sx={{ 
                              width: 60, 
                              height: 4,
                              '& .MuiLinearProgress-bar': {
                                backgroundColor: getScoreColor(account.securityScore)
                              }
                            }}
                          />
                          <Typography variant="caption">{account.securityScore}%</Typography>
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Typography variant="caption">Compliance:</Typography>
                          <LinearProgress
                            variant="determinate"
                            value={account.complianceScore}
                            sx={{ 
                              width: 60, 
                              height: 4,
                              '& .MuiLinearProgress-bar': {
                                backgroundColor: getScoreColor(account.complianceScore)
                              }
                            }}
                          />
                          <Typography variant="caption">{account.complianceScore}%</Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {new Date(account.lastScan).toLocaleDateString()}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {new Date(account.lastScan).toLocaleTimeString()}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Tooltip title="View Details">
                          <IconButton
                            size="small"
                            onClick={() => handleViewAccount(account)}
                          >
                            <ViewIcon />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Edit Account">
                          <IconButton
                            size="small"
                            onClick={() => handleEditAccount(account)}
                          >
                            <EditIcon />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Scan Now">
                          <IconButton
                            size="small"
                            onClick={() => handleScanAccount(account.id)}
                          >
                            <SyncIcon />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      {/* Account Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          {editMode ? (selectedAccount ? 'Edit Account' : 'Add New Account') : 'Account Details'}
        </DialogTitle>
        <DialogContent>
          {editMode ? (
            <Grid container spacing={3} sx={{ mt: 1 }}>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Account Name"
                  value={newAccount.accountName || ''}
                  onChange={(e) => setNewAccount({ ...newAccount, accountName: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Account ID"
                  value={newAccount.accountId || ''}
                  onChange={(e) => setNewAccount({ ...newAccount, accountId: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Environment</InputLabel>
                  <Select
                    value={newAccount.environment || 'development'}
                    onChange={(e) => setNewAccount({ ...newAccount, environment: e.target.value as any })}
                  >
                    <MenuItem value="production">Production</MenuItem>
                    <MenuItem value="staging">Staging</MenuItem>
                    <MenuItem value="development">Development</MenuItem>
                    <MenuItem value="test">Test</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Region"
                  value={newAccount.region || ''}
                  onChange={(e) => setNewAccount({ ...newAccount, region: e.target.value })}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Cross-Account Role ARN"
                  value={newAccount.assumeRoleArn || ''}
                  onChange={(e) => setNewAccount({ ...newAccount, assumeRoleArn: e.target.value })}
                  helperText="ARN of the role to assume for cross-account access"
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={newAccount.billingAlerts || false}
                      onChange={(e) => setNewAccount({ ...newAccount, billingAlerts: e.target.checked })}
                    />
                  }
                  label="Enable Billing Alerts"
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={newAccount.autoScanning || false}
                      onChange={(e) => setNewAccount({ ...newAccount, autoScanning: e.target.checked })}
                    />
                  }
                  label="Enable Auto Scanning"
                />
              </Grid>
            </Grid>
          ) : (
            selectedAccount && (
              <Grid container spacing={3}>
                <Grid item xs={12} md={6}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="h6" gutterBottom>Account Information</Typography>
                    <List dense>
                      <ListItem>
                        <ListItemText primary="Account ID" secondary={selectedAccount.accountId} />
                      </ListItem>
                      <ListItem>
                        <ListItemText primary="Environment" secondary={selectedAccount.environment} />
                      </ListItem>
                      <ListItem>
                        <ListItemText primary="Region" secondary={selectedAccount.region} />
                      </ListItem>
                      <ListItem>
                        <ListItemText primary="Status" secondary={selectedAccount.status} />
                      </ListItem>
                    </List>
                  </Paper>
                </Grid>
                <Grid item xs={12} md={6}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="h6" gutterBottom>Resource Summary</Typography>
                    <List dense>
                      <ListItem>
                        <ListItemText primary="EC2 Instances" secondary={selectedAccount.resources.ec2Instances} />
                      </ListItem>
                      <ListItem>
                        <ListItemText primary="RDS Instances" secondary={selectedAccount.resources.rdsInstances} />
                      </ListItem>
                      <ListItem>
                        <ListItemText primary="S3 Buckets" secondary={selectedAccount.resources.s3Buckets} />
                      </ListItem>
                      <ListItem>
                        <ListItemText primary="Lambda Functions" secondary={selectedAccount.resources.lambdaFunctions} />
                      </ListItem>
                    </List>
                  </Paper>
                </Grid>
              </Grid>
            )
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          {editMode && (
            <Button variant="contained" onClick={handleSaveAccount}>
              Save
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default EnhancedAccounts;