import React from 'react';
import {
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Chip,
  Typography,
  Box,
  CircularProgress,
  Button,
} from '@mui/material';
import {
  TrendingDown,
  Security,
  Speed,
  Warning,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';

interface Recommendation {
  decisionId: string;
  resourceId: string;
  recommendationType: string;
  confidenceScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  estimatedSavings?: number;
  estimatedImpact: string;
  createdAt: string;
}

interface RecommendationsSummaryProps {
  recommendations: Recommendation[];
  loading: boolean;
}

const RecommendationsSummary: React.FC<RecommendationsSummaryProps> = ({
  recommendations,
  loading,
}) => {
  const navigate = useNavigate();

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

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const formatRecommendationType = (type: string) => {
    return type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" height={200}>
        <CircularProgress />
      </Box>
    );
  }

  if (recommendations.length === 0) {
    return (
      <Box textAlign="center" py={4}>
        <Typography variant="body2" color="textSecondary">
          No recent recommendations
        </Typography>
      </Box>
    );
  }

  return (
    <Box>
      <List dense>
        {recommendations.slice(0, 5).map((recommendation) => (
          <ListItem key={recommendation.decisionId} divider>
            <ListItemIcon>
              {getRecommendationIcon(recommendation.recommendationType)}
            </ListItemIcon>
            <ListItemText
              primary={
                <Box display="flex" alignItems="center" gap={1}>
                  <Typography variant="body2" noWrap>
                    {formatRecommendationType(recommendation.recommendationType)}
                  </Typography>
                  <Chip
                    label={recommendation.riskLevel}
                    size="small"
                    color={getRiskColor(recommendation.riskLevel) as any}
                  />
                </Box>
              }
              secondary={
                <Box>
                  <Typography variant="caption" color="textSecondary">
                    Resource: {recommendation.resourceId}
                  </Typography>
                  {recommendation.estimatedSavings && (
                    <Typography variant="caption" color="success.main" display="block">
                      Potential savings: {formatCurrency(recommendation.estimatedSavings)}
                    </Typography>
                  )}
                  <Typography variant="caption" color="textSecondary">
                    Confidence: {Math.round(recommendation.confidenceScore * 100)}%
                  </Typography>
                </Box>
              }
            />
          </ListItem>
        ))}
      </List>
      
      <Box mt={2} textAlign="center">
        <Button
          variant="outlined"
          size="small"
          onClick={() => navigate('/recommendations')}
        >
          View All Recommendations
        </Button>
      </Box>
    </Box>
  );
};

export default RecommendationsSummary;