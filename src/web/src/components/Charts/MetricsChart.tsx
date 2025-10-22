import React from 'react';
import { Box, Typography, LinearProgress } from '@mui/material';

interface MetricsChartProps {
  data: Array<{
    resourceType: string;
    count: number;
    healthyCount: number;
    warningCount: number;
    criticalCount: number;
  }>;
  loading?: boolean;
}

const MetricsChart: React.FC<MetricsChartProps> = ({ data, loading }) => {
  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" height={200}>
        <Typography>Loading chart...</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 2 }}>
      {data.map((item, index) => (
        <Box key={index} sx={{ mb: 3 }}>
          <Typography variant="subtitle1" gutterBottom>
            {item.resourceType}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <LinearProgress
              variant="determinate"
              value={(item.healthyCount / item.count) * 100}
              sx={{ flex: 1, height: 8, borderRadius: 4 }}
            />
            <Typography variant="body2" color="text.secondary">
              {item.count} total
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary">
            {item.healthyCount} healthy • {item.warningCount} warnings • {item.criticalCount} critical
          </Typography>
        </Box>
      ))}
    </Box>
  );
};

export default MetricsChart;