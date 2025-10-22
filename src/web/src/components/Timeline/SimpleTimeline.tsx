import React from 'react';
import { Box, Typography, Chip, Avatar } from '@mui/material';
import { CheckCircle, RadioButtonUnchecked, Error } from '@mui/icons-material';

interface TimelineStep {
  id: string;
  name: string;
  status: 'completed' | 'in_progress' | 'pending' | 'failed' | 'skipped';
  startTime?: string;
  endTime?: string;
  description?: string;
}

interface SimpleTimelineProps {
  steps: TimelineStep[];
}

const getStatusIcon = (status: string) => {
  switch (status) {
    case 'completed':
      return <CheckCircle sx={{ color: '#10b981' }} />;
    case 'in_progress':
      return <RadioButtonUnchecked sx={{ color: '#f59e0b' }} />;
    case 'failed':
      return <Error sx={{ color: '#ef4444' }} />;
    case 'skipped':
      return <RadioButtonUnchecked sx={{ color: '#94a3b8' }} />;
    default:
      return <RadioButtonUnchecked sx={{ color: '#64748b' }} />;
  }
};

const getStatusColor = (status: string) => {
  switch (status) {
    case 'completed':
      return '#10b981';
    case 'in_progress':
      return '#f59e0b';
    case 'failed':
      return '#ef4444';
    case 'skipped':
      return '#94a3b8';
    default:
      return '#64748b';
  }
};

export const SimpleTimeline: React.FC<SimpleTimelineProps> = ({ steps }) => {
  return (
    <Box sx={{ position: 'relative', pl: 2 }}>
      {steps.map((step, index) => (
        <Box key={step.id} sx={{ position: 'relative', pb: 3 }}>
          {/* Vertical line */}
          {index < steps.length - 1 && (
            <Box
              sx={{
                position: 'absolute',
                left: 11,
                top: 24,
                bottom: -12,
                width: 2,
                bgcolor: '#e2e8f0',
                zIndex: 0,
              }}
            />
          )}
          
          {/* Timeline item */}
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
            {/* Icon */}
            <Box sx={{ position: 'relative', zIndex: 1 }}>
              {getStatusIcon(step.status)}
            </Box>
            
            {/* Content */}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                  {step.name}
                </Typography>
                <Chip
                  label={step.status.replace('_', ' ')}
                  size="small"
                  sx={{
                    bgcolor: getStatusColor(step.status) + '20',
                    color: getStatusColor(step.status),
                    fontWeight: 500,
                    textTransform: 'capitalize',
                  }}
                />
              </Box>
              
              {step.description && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {step.description}
                </Typography>
              )}
              
              {step.startTime && (
                <Typography variant="caption" color="text.secondary">
                  {new Date(step.startTime).toLocaleString()}
                </Typography>
              )}
            </Box>
          </Box>
        </Box>
      ))}
    </Box>
  );
};