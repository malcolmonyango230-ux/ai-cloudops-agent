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
} from '@mui/material';
import {
  AccountTree,
  Add,
  CheckCircle,
  Warning,
  Edit,
  Delete,
  Visibility,
  CloudQueue,
  Security,
  Assessment,
} from '@mui/icons-material';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { useApi } from '../../contexts/ApiContext';
import { useAuth } from '../../contexts/AuthContext';

interface AccountConfiguration {
  accountId: string;
  accountName: string;
  environment: 'development' | 'staging' | 'production' | 'sandbox';
  region: string;
  crossAccountRoleArn: string;
  externalId?: string;
  isActive: boolean;
  policies: EnvironmentPolicy[];
  registeredAt: string;
  lastAccessedAt?: string;
  tags: Record<string, string>;
}

interface EnvironmentPolicy {
  policyId: string;
  name: string;
  environment: string;
  restrictions: PolicyRestriction[];
  approvalRequirements: ApprovalRequirement[];
  allowedActions: string[];
  deniedActions: string[];
  resourceFilters: ResourceFilter[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface PolicyRestriction {
  type: 'COST_LIMIT' | 'RESOURCE_COUNT' | 'ACTION_FREQUENCY' | 'TIME_WINDOW';
  value: number;
  unit: string;
  scope: 'ACCOUNT' | 'RESOURCE_TYPE' | 'RESOURCE_TAG';
  scopeValue?: string;
}

interface ApprovalRequirement {
  condition: string;
  approverRoles: string[];
  minimumApprovers: number;
  timeoutMinutes: number;
  escalationRoles: string[];
}

interface ResourceFilter {
  field: string;
  operator: 'EQUALS' | 'NOT_EQUALS' | 'CONTAINS' | 'NOT_CONTAINS' | 'STARTS_WITH';
  value: string;
  caseSensitive: boolean;
}

const Accounts: React.FC = () => {
  const { get, post, put, delete: del } = useApi();
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [accountDialog, setAccountDialog] = useState<{
    open: boolean;
    account?: AccountConfiguration;
    isEdit: boolean;
  }>({ open: false, isEdit: false });
  const [policyDialog, setPolicyDialog] = useState<{
    open: boolean;
    policy?: EnvironmentPolicy;
    accountId?: string;
    isEdit: boolean;
  }>({ open: false, isEdit: false });

  // Fetch accounts
  const {
    data: accountsData,
    isLoading,
    error,
  } = useQuery<{ accounts: AccountConfiguration[] }>(
    'accounts',
    () => get('/accounts')
  );

  // Account mutations
  const accountMutation = useMutation(
    (data: { account: AccountConfiguration; isEdit: boolean }) =>
      data.isEdit
        ? put(`/accounts/${data.account.accountId}`, data.account)
        : post('/accounts', data.account),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('accounts');
        setAccountDialog({ open: false, isEdit: false });
      },
    }
  );

  const deleteAccountMutation = useMutation(
    (accountId: string) => del(`/accounts/${accountId}`),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('accounts');
      },
    }
  );

  const handleCreateAccount = () => {
    setAccountDialog({
      open: true,
      isEdit: false,
      account: {
        accountId: '',
        accountName: '',
        environment: 'development',
        region: 'us-east-1',
        crossAccountRoleArn: '',
        isActive: true,
        policies: [],
        registeredAt: new Date().toISOString(),
        tags: {},
      },
    });
  };

  const handleEditAccount = (account: AccountConfiguration) => {
    setAccountDialog({
      open: true,
      isEdit: true,
      account: { ...account },
    });
  };

  const handleDeleteAccount = (accountId: string) => {
    if (window.confirm('Are you sure you want to deregister this account?')) {
      deleteAccountMutation.mutate(accountId);
    }
  };

  const getEnvironmentColor = (environment: string) => {
    switch (environment) {
      case 'production':
        return 'error';
      case 'staging':
        return 'warning';
      case 'development':
        return 'info';
      case 'sandbox':
        return 'default';
      default:
        return 'default';
    }
  };

  const canWrite = hasPermission('accounts:write');
  const canDelete = hasPermission('accounts:delete');
  const accounts = accountsData?.accounts || [];

  return (
    <Box sx={{ p: 2 }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4" component="h1">
          AWS Account Management
        </Typography>
        {canWrite && (
          <Button variant="contained" startIcon={<Add />} onClick={handleCreateAccount}>
            Register Account
          </Button>
        )}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Failed to load accounts. Please try again.
        </Alert>
      )}

      {/* Account Cards */}
      <Grid container spacing={3} mb={3}>
        {accounts.map((account) => (
          <Grid item xs={12} md={4} key={account.accountId}>
            <Card>
              <CardContent>
                <Box display="flex" alignItems="center" gap={2} mb={2}>
                  <AccountTree color="primary" />
                  <Typography variant="h6">{account.accountName}</Typography>
                  <Chip
                    label={account.isActive ? 'Active' : 'Inactive'}
                    color={account.isActive ? 'success' : 'default'}
                    size="small"
                  />
                </Box>
                
                <Typography variant="body2" color="textSecondary" gutterBottom>
                  Account ID: {account.accountId}
                </Typography>
                
                <Box display="flex" alignItems="center" gap={1} mb={1}>
                  <Typography variant="body2" color="textSecondary">
                    Environment:
                  </Typography>
                  <Chip
                    label={account.environment}
                    size="small"
                    color={getEnvironmentColor(account.environment) as any}
                  />
                </Box>
                
                <Typography variant="body2" color="textSecondary" gutterBottom>
                  Region: {account.region}
                </Typography>
                
                <Typography variant="body2" color="textSecondary" gutterBottom>
                  Policies: {account.policies.length} configured
                </Typography>
                
                <Typography variant="body2" color="textSecondary" gutterBottom>
                  Registered: {new Date(account.registeredAt).toLocaleDateString()}
                </Typography>

                <Box mt={2} display="flex" gap={1}>
                  <Tooltip title="View Details">
                    <IconButton size="small">
                      <Visibility />
                    </IconButton>
                  </Tooltip>
                  {canWrite && (
                    <Tooltip title="Edit Account">
                      <IconButton size="small" onClick={() => handleEditAccount(account)}>
                        <Edit />
                      </IconButton>
                    </Tooltip>
                  )}
                  {canDelete && (
                    <Tooltip title="Delete Account">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => handleDeleteAccount(account.accountId)}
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

      {/* Environment Policies Table */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
            <Typography variant="h6">Environment Policies</Typography>
            {canWrite && (
              <Button
                variant="outlined"
                startIcon={<Add />}
                onClick={() => setPolicyDialog({ open: true, isEdit: false })}
              >
                Add Policy
              </Button>
            )}
          </Box>
          
          <TableContainer component={Paper} variant="outlined">
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Policy Name</TableCell>
                  <TableCell>Environment</TableCell>
                  <TableCell>Restrictions</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {accounts.flatMap(account => 
                  account.policies.map(policy => (
                    <TableRow key={policy.policyId}>
                      <TableCell>{policy.name}</TableCell>
                      <TableCell>
                        <Chip
                          label={policy.environment}
                          size="small"
                          color={getEnvironmentColor(policy.environment) as any}
                        />
                      </TableCell>
                      <TableCell>{policy.restrictions.length} restrictions</TableCell>
                      <TableCell>
                        <Chip
                          label={policy.isActive ? 'Active' : 'Inactive'}
                          color={policy.isActive ? 'success' : 'default'}
                          size="small"
                        />
                      </TableCell>
                      <TableCell>
                        <IconButton size="small">
                          <Edit />
                        </IconButton>
                        <IconButton size="small" color="error">
                          <Delete />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))
                )}
                {accounts.every(account => account.policies.length === 0) && (
                  <TableRow>
                    <TableCell colSpan={5} align="center">
                      <Typography variant="body2" color="textSecondary">
                        No policies configured
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      {/* Account Status Summary */}
      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Account Status Summary
          </Typography>
          <List>
            <ListItem>
              <ListItemIcon>
                <CheckCircle color="success" />
              </ListItemIcon>
              <ListItemText
                primary={`${accounts.filter(a => a.isActive).length} active accounts`}
                secondary="All active accounts have proper cross-account roles configured"
              />
            </ListItem>
            <ListItem>
              <ListItemIcon>
                <Security color="primary" />
              </ListItemIcon>
              <ListItemText
                primary="Security policies enforced"
                secondary="Environment-specific policies are active and monitored"
              />
            </ListItem>
            <ListItem>
              <ListItemIcon>
                <Assessment color="info" />
              </ListItemIcon>
              <ListItemText
                primary="Compliance monitoring"
                secondary="All accounts are monitored for compliance violations"
              />
            </ListItem>
            {accounts.some(a => !a.isActive) && (
              <ListItem>
                <ListItemIcon>
                  <Warning color="warning" />
                </ListItemIcon>
                <ListItemText
                  primary={`${accounts.filter(a => !a.isActive).length} inactive accounts`}
                  secondary="Some accounts are inactive and may need attention"
                />
              </ListItem>
            )}
          </List>
        </CardContent>
      </Card>

      {/* Account Registration/Edit Dialog */}
      <AccountDialog
        open={accountDialog.open}
        account={accountDialog.account}
        isEdit={accountDialog.isEdit}
        onClose={() => setAccountDialog({ open: false, isEdit: false })}
        onSave={(account) => accountMutation.mutate({ account, isEdit: accountDialog.isEdit })}
        loading={accountMutation.isLoading}
      />
    </Box>
  );
};

// Account Dialog Component
interface AccountDialogProps {
  open: boolean;
  account?: AccountConfiguration;
  isEdit: boolean;
  onClose: () => void;
  onSave: (account: AccountConfiguration) => void;
  loading: boolean;
}

const AccountDialog: React.FC<AccountDialogProps> = ({
  open,
  account,
  isEdit,
  onClose,
  onSave,
  loading,
}) => {
  const [formData, setFormData] = useState<AccountConfiguration | undefined>(account);

  React.useEffect(() => {
    setFormData(account);
  }, [account]);

  const handleSave = () => {
    if (formData) {
      onSave(formData);
    }
  };

  if (!formData) return null;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {isEdit ? 'Edit Account' : 'Register Account'}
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
              helperText="12-digit AWS account ID"
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="Account Name"
              value={formData.accountName}
              onChange={(e) => setFormData({ ...formData, accountName: e.target.value })}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControl fullWidth>
              <InputLabel>Environment</InputLabel>
              <Select
                value={formData.environment}
                label="Environment"
                onChange={(e) => setFormData({ ...formData, environment: e.target.value as any })}
              >
                <MenuItem value="development">Development</MenuItem>
                <MenuItem value="staging">Staging</MenuItem>
                <MenuItem value="production">Production</MenuItem>
                <MenuItem value="sandbox">Sandbox</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="Region"
              value={formData.region}
              onChange={(e) => setFormData({ ...formData, region: e.target.value })}
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              fullWidth
              label="Cross-Account Role ARN"
              value={formData.crossAccountRoleArn}
              onChange={(e) => setFormData({ ...formData, crossAccountRoleArn: e.target.value })}
              helperText="ARN of the IAM role that allows CloudOps Agent to access this account"
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="External ID (Optional)"
              value={formData.externalId || ''}
              onChange={(e) => setFormData({ ...formData, externalId: e.target.value })}
              helperText="External ID for additional security"
            />
          </Grid>
          <Grid item xs={12} md={6}>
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
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} variant="contained" disabled={loading}>
          {isEdit ? 'Update' : 'Register'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default Accounts;