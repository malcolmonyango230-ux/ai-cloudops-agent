import React from 'react';
import {
  Card,
  CardContent,
  Typography,
  Box,
  Chip,
  Button,
  IconButton,
  Tooltip,
} from '@mui/material';
import {
  CheckCircle,
  Cancel,
  Visibility,
  TrendingDown,
  Security,
  Speed,
  Warning,
} from '@mui/icons-material';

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

interface RecommendationCardProps {
  recommendation: Recommendation;
  onApprove?: () => void;
  onReject?: () => void;
  onViewDetails: () => void;
}

const RecommendationCard: React.FC<RecommendationCardProps> = ({
  recommendation,
  onApprove,
  onReject,
  onViewDetails,
}) => {
  const getRecommendationIcon = (type: string) => {
    switch (type.toLowerCase()) {
      case 'cost_optimization':
        return <TrendingDown color="success" />;
      case 'security_improvement':
        return <Security color="error" />;
      case 'performance_optimization':
        return <Speed color="primary" />;
      default:
        return <Warning color="warning" />;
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

  const formatRecommendationType = (type: string) => {
    return type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const canApprove = onApprove && recommendation.requiresApproval && !recommendation.approvedBy;
  const canReject = onReject && recommendation.requiresApproval && !recommendation.approvedBy;

  return (
    <Card className={`recommendation-card ${recommendation.riskLevel.toLowerCase()}-risk`}>
      <CardContent>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={2}>
          <Box display="flex" alignItems="center" gap={1}>
            {getRecommendationIcon(recommendation.recommendationType)}
            <Typography variant="h6">
              {formatRecommendationType(recommendation.recommendationType)}
            </Typography>
          </Box>
          <Box display="flex" gap={1}>
            <Chip
              label={recommendation.riskLevel}
              size="small"
              color={getRiskColor(recommendation.riskLevel) as any}
            />
            {recommendation.status && (
              <Chip
                label={recommendation.status}
                size="small"
                color={getStatusColor(recommendation.status) as any}
              />
            )}
          </Box>
        </Box>

        <Typography variant="body2" color="textSecondary" gutterBottom>
          Resource: {recommendation.resourceId}
        </Typography>

        <Typography variant="body2" gutterBottom>
          {recommendation.estimatedImpact}
        </Typography>

        <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
          <Box>
            {recommendation.estimatedSavings && (
              <Typography variant="body2" className="savings-positive">
                Estimated Savings: {formatCurrency(recommendation.estimatedSavings)}
              </Typography>
            )}
            <Typography variant="caption" color="textSecondary">
              Confidence: {Math.round(recommendation.confidenceScore * 100)}%
            </Typography>
          </Box>
          <Typography variant="caption" color="textSecondary">
            Created: {formatDate(recommendation.createdAt)}
          </Typography>
        </Box>

        {recommendation.approvedBy && (
          <Typography variant="caption" color="textSecondary" display="block" mb={1}>
            Approved by: {recommendation.approvedBy}
          </Typography>
        )}

        <Box display="flex" justifyContent="space-between" alignItems="center">
          <Box display="flex" gap={1}>
            {canApprove && (
              <Button
                variant="contained"
                color="success"
                size="small"
                startIcon={<CheckCircle />}
                onClick={onApprove}
                className="approval-button"
              >
                Approve
              </Button>
            )}
            {canReject && (
              <Button
                variant="outlined"
                color="error"
                size="small"
                startIcon={<Cancel />}
                onClick={onReject}
                className="approval-button"
              >
                Reject
              </Button>
            )}
          </Box>
          <Tooltip title="View Details">
            <IconButton size="small" onClick={onViewDetails}>
              <Visibility />
            </IconButton>
          </Tooltip>
        </Box>
      </CardContent>
    </Card>
  );
};

export default RecommendationCard;