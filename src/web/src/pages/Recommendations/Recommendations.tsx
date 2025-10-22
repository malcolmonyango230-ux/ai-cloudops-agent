import React, { useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Chip,
  Grid,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Alert,
  IconButton,
  Tooltip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Pagination,
} from '@mui/material';
import {
  CheckCircle,
  Cancel,
  Visibility,
  FilterList,
  Refresh,
} from '@mui/icons-material';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { useApi } from '../../contexts/ApiContext';
import { useAuth } from '../../contexts/AuthContext';
import RecommendationCard from '../../components/Recommendations/RecommendationCard';
import RecommendationDetails from '../../components/Recommendations/RecommendationDetails';

interface Recommendation {
  decisionId: string;
  resourceId: string;
  recommendationType: string;
  confidenceScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  estimatedSavings?: number;
  estimatedImpact: string;
  requiresApproval: boolean;
  createdAt: string;
  approvedBy?: string;
  status?: 'PENDING' | 'APPROVED' | 'EXECUTED' | 'REJECTED';
}

interface ApprovalDialogData {
  recommendation: Recommendation;
  action: 'approve' | 'reject';
}

const Recommendations: React.FC = () => {
  const { get, post, apiCall } = useApi();
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [riskFilter, setRiskFilter] = useState<string>('all');
  const [approvalDialog, setApprovalDialog] = useState<ApprovalDialogData | null>(null);
  const [detailsDialog, setDetailsDialog] = useState<Recommendation | null>(null);
  const [comments, setComments] = useState('');

  const limit = 10;

  // Fetch recommendations
  const {
    data: recommendationsData,
    isLoading,
    error,
    refetch,
  } = useQuery(
    ['recommendations', page, statusFilter, riskFilter],
    () => {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString(),
      });
      
      if (statusFilter !== 'all') {
        params.append('status', statusFilter);
      }
      
      if (riskFilter !== 'all') {
        params.append('riskLevel', riskFilter);
      }
      
      return apiCall(`/recommendations?${params.toString()}`);
    },
    {
      keepPreviousData: true,
      retry: 2,
      retryDelay: 1000,
    }
  );

  // Approve recommendation mutation
  const approveMutation = useMutation(
    ({ decisionId, comments }: { decisionId: string; comments: string }) =>
      post(`/recommendations/${decisionId}/approve`, { comments }),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['recommendations']);
        setApprovalDialog(null);
        setComments('');
      },
    }
  );

  // Reject recommendation mutation
  const rejectMutation = useMutation(
    ({ decisionId, reason, comments }: { decisionId: string; reason: string; comments: string }) =>
      post(`/recommendations/${decisionId}/reject`, { reason, comments }),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['recommendations']);
        setApprovalDialog(null);
        setComments('');
      },
    }
  );

  const handleApprove = (recommendation: Recommendation) => {
    setApprovalDialog({ recommendation, action: 'approve' });
  };

  const handleReject = (recommendation: Recommendation) => {
    setApprovalDialog({ recommendation, action: 'reject' });
  };

  const handleViewDetails = (recommendation: Recommendation) => {
    setDetailsDialog(recommendation);
  };

  const handleConfirmApproval = () => {
    if (!approvalDialog) return;

    if (approvalDialog.action === 'approve') {
      approveMutation.mutate({
        decisionId: approvalDialog.recommendation.decisionId,
        comments,
      });
    } else {
      rejectMutation.mutate({
        decisionId: approvalDialog.recommendation.decisionId,
        reason: comments || 'No reason provided',
        comments,
      });
    }
  };

  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'LOW':
        return 'success';
      case 'MEDIUM':
        return 'warning';
      case 'HIGH':
        return 'error';
      case 'CRITICAL':
        return 'error';
      default:
        return 'default';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PENDING':
        return 'warning';
      case 'APPROVED':
        return 'info';
      case 'EXECUTED':
        return 'success';
      case 'REJECTED':
        return 'error';
      default:
        return 'default';
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const canApprove = hasPermission('recommendations:approve');
  const recommendations = recommendationsData?.recommendations || [];
  const totalPages = Math.ceil((recommendationsData?.total || 0) / limit);

  return (
    <Box sx={{ p: 2 }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4" component="h1">
          Recommendations
        </Typography>
        <Box display="flex" gap={2}>
          <Tooltip title="Refresh">
            <IconButton onClick={() => refetch()}>
              <Refresh />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Filters */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Box display="flex" alignItems="center" gap={2} flexWrap="wrap">
            <FilterList />
            <FormControl size="small" sx={{ minWidth: 120 }}>
              <InputLabel>Status</InputLabel>
              <Select
                value={statusFilter}
                label="Status"
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <MenuItem value="all">All</MenuItem>
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="approved">Approved</MenuItem>
                <MenuItem value="executed">Executed</MenuItem>
                <MenuItem value="rejected">Rejected</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 120 }}>
              <InputLabel>Risk Level</InputLabel>
              <Select
                value={riskFilter}
                label="Risk Level"
                onChange={(e) => setRiskFilter(e.target.value)}
              >
                <MenuItem value="all">All</MenuItem>
                <MenuItem value="LOW">Low</MenuItem>
                <MenuItem value="MEDIUM">Medium</MenuItem>
                <MenuItem value="HIGH">High</MenuItem>
                <MenuItem value="CRITICAL">Critical</MenuItem>
              </Select>
            </FormControl>
          </Box>
        </CardContent>
      </Card>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Failed to load recommendations. Please try again.
        </Alert>
      )}

      {/* Recommendations List */}
      <Grid container spacing={2}>
        {recommendations.map((recommendation: Recommendation) => (
          <Grid item xs={12} key={recommendation.decisionId}>
            <RecommendationCard
              recommendation={recommendation}
              onApprove={canApprove ? () => handleApprove(recommendation) : undefined}
              onReject={canApprove ? () => handleReject(recommendation) : undefined}
              onViewDetails={() => handleViewDetails(recommendation)}
            />
          </Grid>
        ))}
      </Grid>

      {recommendations.length === 0 && !isLoading && (
        <Card>
          <CardContent>
            <Typography variant="body1" color="textSecondary" textAlign="center">
              No recommendations found matching your criteria.
            </Typography>
          </CardContent>
        </Card>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <Box display="flex" justifyContent="center" mt={3}>
          <Pagination
            count={totalPages}
            page={page}
            onChange={(_, newPage) => setPage(newPage)}
            color="primary"
          />
        </Box>
      )}

      {/* Approval/Rejection Dialog */}
      <Dialog
        open={!!approvalDialog}
        onClose={() => setApprovalDialog(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {approvalDialog?.action === 'approve' ? 'Approve' : 'Reject'} Recommendation
        </DialogTitle>
        <DialogContent>
          {approvalDialog && (
            <Box>
              <Typography variant="body2" color="textSecondary" gutterBottom>
                Resource: {approvalDialog.recommendation.resourceId}
              </Typography>
              <Typography variant="body2" color="textSecondary" gutterBottom>
                Type: {approvalDialog.recommendation.recommendationType}
              </Typography>
              <Typography variant="body2" color="textSecondary" gutterBottom>
                Estimated Impact: {approvalDialog.recommendation.estimatedImpact}
              </Typography>
              {approvalDialog.recommendation.estimatedSavings && (
                <Typography variant="body2" color="textSecondary" gutterBottom>
                  Estimated Savings: {formatCurrency(approvalDialog.recommendation.estimatedSavings)}
                </Typography>
              )}
              
              <TextField
                fullWidth
                multiline
                rows={3}
                label={approvalDialog.action === 'approve' ? 'Comments (optional)' : 'Reason for rejection'}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                margin="normal"
                required={approvalDialog.action === 'reject'}
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setApprovalDialog(null)}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirmApproval}
            variant="contained"
            color={approvalDialog?.action === 'approve' ? 'success' : 'error'}
            disabled={
              approveMutation.isLoading ||
              rejectMutation.isLoading ||
              (approvalDialog?.action === 'reject' && !comments.trim())
            }
            startIcon={approvalDialog?.action === 'approve' ? <CheckCircle /> : <Cancel />}
          >
            {approvalDialog?.action === 'approve' ? 'Approve' : 'Reject'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Details Dialog */}
      <Dialog
        open={!!detailsDialog}
        onClose={() => setDetailsDialog(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Recommendation Details</DialogTitle>
        <DialogContent>
          {detailsDialog && <RecommendationDetails recommendation={detailsDialog} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailsDialog(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Recommendations;