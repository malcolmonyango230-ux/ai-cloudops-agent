import React from 'react';
import {
  Box,
  LinearProgress,
  Typography,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
} from '@mui/material';
import {
  CheckCircle,
  Warning,
  Error,
  Circle,
} from '@mui/icons-material';

interface SystemHealthIndicatorProps {
  health: 'healthy' | 'warning' | 'critical';
}

const SystemHealthIndicator: React.FC<SystemHealthIndicatorProps> = ({ health }) => {
  const getHealthScore = () => {
    switch (health) {
      case 'healthy':
        return 95;
      case 'warning':
        return 70;
      case 'critical':
        return 30;
      default:
        return 0;
    }
  };

  const getHealthColor = () => {
    switch (health) {
      case 'healthy':
        return 'success';
      case 'warning':
        return 'warning';
      case 'critical':
        return 'error';
      default:
        return 'primary';
    }
  };

  const getSystemComponents = () => {
    const baseComponents = [
      { name: 'Data Collectors', status: 'healthy' },
      { name: 'Bedrock Agent', status: 'healthy' },
      { name: 'Decision Engine', status: 'healthy' },
      { name: 'Action Executors', status: 'healthy' },
      { name: 'Monitoring', status: 'healthy' },
    ];

    if (health === 'warning') {
      baseComponents[2].status = 'warning'; // Decision Engine
    } else if (health === 'critical') {
      baseComponents[1].status = 'critical'; // Bedrock Agent
      baseComponents[2].status = 'warning'; // Decision Engine
    }

    return baseComponents;
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'healthy':
        return <CheckCircle color="success" fontSize="small" />;
      case 'warning':
        return <Warning color="warning" fontSize="small" />;
      case 'critical':
        return <Error color="error" fontSize="small" />;
      default:
        return <Circle color="disabled" fontSize="small" />;
    }
  };

  const healthScore = getHealthScore();
  const components = getSystemComponents();

  return (
    <Box>
      <Box mb={2}>
        <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
          <Typography variant="body2">System Health Score</Typography>
          <Typography variant="body2" fontWeight="bold">
            {healthScore}%
          </Typography>
        </Box>
        <LinearProgress
          variant="determinate"
          value={healthScore}
          color={getHealthColor() as any}
          sx={{ height: 8, borderRadius: 4 }}
        />
      </Box>

      <Typography variant="body2" gutterBottom fontWeight="medium">
        Component Status
      </Typography>
      <List dense>
        {components.map((component) => (
          <ListItem key={component.name} sx={{ px: 0, py: 0.5 }}>
            <ListItemIcon sx={{ minWidth: 32 }}>
              {getStatusIcon(component.status)}
            </ListItemIcon>
            <ListItemText
              primary={
                <Typography variant="caption">
                  {component.name}
                </Typography>
              }
            />
          </ListItem>
        ))}
      </List>
    </Box>
  );
};

export default SystemHealthIndicator;