import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Box, ThemeProvider, CssBaseline } from '@mui/material';
import { modernTheme } from './theme/modernTheme';
import Layout from './components/Layout/Layout';
import Dashboard from './pages/Dashboard/Dashboard';
import SimpleAIAgent from './pages/AIAgent/SimpleAIAgent';
import Diagnostics from './pages/Diagnostics/Diagnostics';
import EnhancedRecommendations from './pages/Recommendations/EnhancedRecommendations';
import EnhancedConfiguration from './pages/Configuration/EnhancedConfiguration';
import EnhancedAccounts from './pages/Accounts/EnhancedAccounts';
import EnhancedWorkflows from './pages/Workflows/EnhancedWorkflows';
import { AuthProvider } from './contexts/AuthContext';
import { ApiProvider } from './contexts/ApiContext';
import './styles/animations.css';

function App() {
  return (
    <ThemeProvider theme={modernTheme}>
      <CssBaseline />
      <AuthProvider>
        <ApiProvider>
          <Box sx={{ display: 'flex', minHeight: '100vh', backgroundColor: '#f8fafc' }}>
            <Layout>
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/ai-agent" element={<SimpleAIAgent />} />
                <Route path="/diagnostics" element={<Diagnostics />} />
                <Route path="/recommendations" element={<EnhancedRecommendations />} />
                <Route path="/configuration" element={<EnhancedConfiguration />} />
                <Route path="/accounts" element={<EnhancedAccounts />} />
                <Route path="/workflows" element={<EnhancedWorkflows />} />
              </Routes>
            </Layout>
          </Box>
        </ApiProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;