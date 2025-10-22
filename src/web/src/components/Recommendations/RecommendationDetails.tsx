import React from 'react';
import {
  Box,
  Typography,
  Chip,
  Divider,
  Grid,
  Paper,
} from '@mui/material';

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

interface RecommendationDetailsProps {
  recommendation: Recommendation;
}

const RecommendationDetails: React.FC<RecommendationDetailsProps> = ({ recommendation }) => {
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const formatRecommendationType = (type: string) => {
    return type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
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

  return (
    <Box>
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Paper elevation={1} sx={{ p: 2, mb: 2 }}>
            <Typography variant="h6" gutterBottom>
              Basic Information
            </Typography>
            <Box mb={2}>
              <Typography variant="body2" color="textSecondary">
                Decision ID
              </Typography>
              <Typography variant="body1" fontFamily="monospace">
                {recommendation.decisionId}
              </Typography>
            </Box>
            <Box mb={2}>
              <Typography variant="body2" color="textSecondary">
                Resource ID
              </Typography>
              <Typography variant="body1" fontFamily="monospace">
                {recommendation.resourceId}
              </Typography>
            </Box>
            <Box mb={2}>
              <Typography variant="body2" color="textSecondary">
                Recommendation Type
              </Typography>
              <Typography variant="body1">
                {formatRecommendationType(recommendation.recommendationType)}
              </Typography>
            </Box>
            <Box mb={2}>
              <Typography variant="body2" color="textSecondary">
                Created At
              </Typography>
              <Typography variant="body1">
                {formatDate(recommendation.createdAt)}
              </Typography>
            </Box>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper elevation={1} sx={{ p: 2, mb: 2 }}>
            <Typography variant="h6" gutterBottom>
              Risk Assessment
            </Typography>
            <Box mb={2}>
              <Typography variant="body2" color="textSecondary">
                Risk Level
              </Typography>
              <Chip
                label={recommendation.riskLevel}
                color={getRiskColor(recommendation.riskLevel) as any}
                sx={{ mt: 0.5 }}
              />
            </Box>
            <Box mb={2}>
              <Typography variant="body2" color="textSecondary">
                Confidence Score
              </Typography>
              <Typography variant="h6" className={
                recommendation.confidenceScore > 0.8 ? 'confidence-high' :
                recommendation.confidenceScore > 0.6 ? 'confidence-medium' : 'confidence-low'
              }>
                {Math.round(recommendation.confidenceScore * 100)}%
              </Typography>
            </Box>
            <Box mb={2}>
              <Typography variant="body2" color="textSecondary">
                Requires Approval
              </Typography>
              <Chip
                label={recommendation.requiresApproval ? 'Yes' : 'No'}
                color={recommendation.requiresApproval ? 'warning' : 'success'}
                size="small"
                sx={{ mt: 0.5 }}
              />
            </Box>
            {recommendation.status && (
              <Box mb={2}>
                <Typography variant="body2" color="textSecondary">
                  Status
                </Typography>
                <Chip
                  label={recommendation.status}
                  color={getStatusColor(recommendation.status) as any}
                  sx={{ mt: 0.5 }}
                />
              </Box>
            )}
          </Paper>
        </Grid>

        <Grid item xs={12}>
          <Paper elevation={1} sx={{ p: 2, mb: 2 }}>
            <Typography variant="h6" gutterBottom>
              Impact Analysis
            </Typography>
            <Typography variant="body1" paragraph>
              {recommendation.estimatedImpact}
            </Typography>
            {recommendation.estimatedSavings && (
              <Box>
                <Typography variant="body2" color="textSecondary">
                  Estimated Cost Savings
                </Typography>
                <Typography variant="h5" className="savings-positive">
                  {formatCurrency(recommendation.estimatedSavings)}
                </Typography>
              </Box>
            )}
          </Paper>
        </Grid>

        {recommendation.approvedBy && (
          <Grid item xs={12}>
            <Paper elevation={1} sx={{ p: 2 }}>
              <Typography variant="h6" gutterBottom>
                Approval Information
              </Typography>
              <Typography variant="body2" color="textSecondary">
                Approved By
              </Typography>
              <Typography variant="body1">
                {recommendation.approvedBy}
              </Typography>
            </Paper>
          </Grid>
        )}
      </Grid>
    </Box>
  );
};

export default RecommendationDetails;