import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { useQuery } from 'react-query';
import { useApi } from '../../contexts/ApiContext';
import { CircularProgress, Box } from '@mui/material';

interface CostSavingsData {
  date: string;
  savings: number;
  cumulativeSavings: number;
}

const CostSavingsChart: React.FC = () => {
  // Generate mock data for demonstration
  const generateMockData = (): CostSavingsData[] => {
    const data: CostSavingsData[] = [];
    const today = new Date();
    let cumulativeSavings = 0;
    
    for (let i = 29; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      const dailySavings = Math.floor(Math.random() * 100) + 20; // Random savings between 20-120
      cumulativeSavings += dailySavings;
      
      data.push({
        date: date.toISOString().split('T')[0],
        savings: dailySavings,
        cumulativeSavings: cumulativeSavings
      });
    }
    
    return data;
  };

  const data = generateMockData();
  const isLoading = false;

  if (isLoading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" height={300}>
        <CircularProgress />
      </Box>
    );
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data || []} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          dataKey="date"
          tickFormatter={formatDate}
        />
        <YAxis tickFormatter={formatCurrency} />
        <Tooltip
          formatter={(value: number, name: string) => [formatCurrency(value), name]}
          labelFormatter={(label) => `Date: ${formatDate(label)}`}
        />
        <Line
          type="monotone"
          dataKey="savings"
          stroke="#4caf50"
          strokeWidth={2}
          name="Daily Savings"
          dot={{ fill: '#4caf50', strokeWidth: 2, r: 4 }}
        />
        <Line
          type="monotone"
          dataKey="cumulativeSavings"
          stroke="#1976d2"
          strokeWidth={2}
          name="Cumulative Savings"
          dot={{ fill: '#1976d2', strokeWidth: 2, r: 4 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
};

export default CostSavingsChart;