import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { CssBaseline, Container, Typography, Box, Card, CardContent } from '@mui/material';
import { AuthProvider } from './contexts/AuthContext';
import { ApiProvider } from './contexts/ApiContext';
import Dashboard from './pages/Dashboard/Dashboard';
import SimpleAIAgent from './pages/AIAgent/SimpleAIAgent';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5 * 60 * 1000,
    },
  },
});

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#1976d2',
    },
  },
});

// Simple Layout Component
const SimpleLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <Container maxWidth="xl" sx={{ py: 2 }}>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" component="h1" sx={{ color: 'primary.main', fontWeight: 600 }}>
          🤖 AI CloudOps Agent
        </Typography>
        <Typography variant="subtitle1" color="textSecondary">
          Intelligent AWS Infrastructure Management
        </Typography>
      </Box>
      {children}
    </Container>
  );
};

// Simple Test Component
const TestComponent: React.FC = () => {
  return (
    <SimpleLayout>
      <Card>
        <CardContent>
          <Typography variant="h5" gutterBottom>
            ✅ App is Working!
          </Typography>
          <Typography variant="body1">
            The AI CloudOps Agent is successfully running. You can now navigate to different sections:
          </Typography>
          <Box sx={{ mt: 2 }}>
            <Typography variant="body2">
              • Dashboard: Real-time AWS metrics and monitoring
            </Typography>
            <Typography variant="body2">
              • AI Agent: Intelligent recommendations and insights
            </Typography>
            <Typography variant="body2">
              • Recommendations: Cost optimization and security suggestions
            </Typography>
          </Box>
        </CardContent>
      </Card>
    </SimpleLayout>
  );
};

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <AuthProvider>
          <ApiProvider>
            <Router>
              <Routes>
                <Route path="/" element={<Navigate to="/test" replace />} />
                <Route path="/test" element={<TestComponent />} />
                <Route path="/dashboard" element={
                  <SimpleLayout>
                    <Dashboard />
                  </SimpleLayout>
                } />
                <Route path="/ai-agent" element={
                  <SimpleLayout>
                    <SimpleAIAgent />
                  </SimpleLayout>
                } />
              </Routes>
            </Router>
          </ApiProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;