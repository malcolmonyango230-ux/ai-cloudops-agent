import React, { useState, useEffect } from 'react';
import {
    Box,
    Container,
    Grid,
    Card,
    CardContent,
    Typography,
    Button,
    Chip,
    Alert,
    Fade,
    Grow,
    Paper,
    Avatar,
    Divider,
    CircularProgress,
    Badge,
} from '@mui/material';
import {
    Psychology as PsychologyIcon,
    AutoAwesome as AutoAwesomeIcon,
    Speed as SpeedIcon,
    Security as SecurityIcon,
    AttachMoney as AttachMoneyIcon,
    CloudQueue as CloudQueueIcon,
    Refresh as RefreshIcon,
    Visibility as VisibilityIcon,
    TrendingUp as TrendingUpIcon,
    CheckCircle as CheckCircleIcon,
    Info as InfoIcon,
    SmartToy as SmartToyIcon,
    Analytics as AnalyticsIcon,
    Lightbulb as LightbulbIcon,
    PlayArrow as PlayArrowIcon,
} from '@mui/icons-material';
import { useTheme } from '@mui/material/styles';
import { keyframes } from '@emotion/react';
import { styled } from '@mui/material/styles';
import { useApi } from '../../contexts/ApiContext';

// Animated components
const pulse = keyframes`
  0% { transform: scale(1); }
  50% { transform: scale(1.05); }
  100% { transform: scale(1); }
`;

const glow = keyframes`
  0% { box-shadow: 0 0 5px rgba(25, 118, 210, 0.5); }
  50% { box-shadow: 0 0 20px rgba(25, 118, 210, 0.8); }
  100% { box-shadow: 0 0 5px rgba(25, 118, 210, 0.5); }
`;

const AnimatedCard = styled(Card)(({ theme }) => ({
    transition: 'all 0.3s ease-in-out',
    '&:hover': {
        transform: 'translateY(-8px)',
        boxShadow: theme.shadows[8],
    },
}));

const PulsingAvatar = styled(Avatar)(({ theme }) => ({
    animation: `${pulse} 2s infinite`,
    background: `linear-gradient(45deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`,
}));

const GlowingButton = styled(Button)(({ theme }) => ({
    '&.analyzing': {
        animation: `${glow} 2s infinite`,
    },
}));

interface AgentStatus {
    status: string;
    environment: string;
    timestamp: string;
    version: string;
    services: {
        api: string;
        database: string;
        ai_engine: string;
        bedrock: string;
    };
    capabilities: {
        bedrockIntegration: boolean;
        autonomousDecisionMaking: boolean;
        realTimeAnalysis: boolean;
        multiServiceIntegration: boolean;
    };
}

interface AnalysisResult {
    analysis: {
        overallAssessment: string;
        riskLevel: string;
        costOptimizationScore: number;
        securityScore: number;
        performanceScore: number;
        analysisMethod: string;
        modelUsed: string;
        resourcesAnalyzed: {
            ec2Count: number;
            rdsCount: number;
            s3Count: number;
        };
        recommendations: Recommendation[];
    };
    resourceData: any;
    timestamp: string;
    agentStatus: string;
}

interface Recommendation {
    id: string;
    type: string;
    priority: string;
    title: string;
    description: string;
    reasoning: string;
    estimatedSavings: number;
    confidence: number;
    implementationEffort: string;
    riskLevel: string;
}

const AIAgent: React.FC = () => {
    const theme = useTheme();
    const { apiCall } = useApi();
    const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
    const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [showReasoning, setShowReasoning] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [recommendations, setRecommendations] = useState<Recommendation[]>([]);

    const checkHealth = async () => {
        try {
            const health = await apiCall('/health');
            setAgentStatus(health);
            setSuccess('✅ Agent health check completed successfully');
        } catch (err) {
            setError('❌ Health check failed: ' + (err as Error).message);
        }
    };

    const performAnalysis = async () => {
        try {
            setIsAnalyzing(true);
            setError(null);
            setSuccess('🤖 AI Agent is analyzing your AWS infrastructure...');

            const result = await apiCall('/recommendations', { method: 'GET' });
            setAnalysisResult(result);
            if (result.analysis?.recommendations) {
                setRecommendations(result.analysis.recommendations);
            }
            setSuccess('✅ AI analysis completed! Found ' + (result.analysis?.recommendations?.length || 0) + ' recommendations');
        } catch (err) {
            setError('❌ Analysis failed: ' + (err as Error).message);
        } finally {
            setIsAnalyzing(false);
        }
    };

    const getRecommendations = async () => {
        try {
            const result = await apiCall('/recommendations');
            if (result.recommendations) {
                setRecommendations(result.recommendations);
            }
        } catch (err) {
            setError('❌ Failed to load recommendations: ' + (err as Error).message);
        }
    };

    const executeRecommendation = async (recommendationId: string, approvedBy: string = 'user') => {
        try {
            const result = await apiCall('/recommendations/execute', { 
                method: 'POST',
                data: {
                    recommendationId,
                    action: 'execute',
                    approvedBy
                }
            });
            setSuccess('✅ Recommendation executed successfully!');
            // Refresh recommendations
            await getRecommendations();
            return result;
        } catch (err) {
            setError('❌ Failed to execute recommendation: ' + (err as Error).message);
            throw err;
        }
    };

    const getPriorityColor = (priority: string) => {
        switch (priority) {
            case 'critical': return 'error';
            case 'high': return 'warning';
            case 'medium': return 'info';
            case 'low': return 'success';
            default: return 'default';
        }
    };

    const getTypeIcon = (type: string) => {
        switch (type) {
            case 'cost-optimization': return <AttachMoneyIcon />;
            case 'security': return <SecurityIcon />;
            case 'performance': return <SpeedIcon />;
            case 'compliance': return <CheckCircleIcon />;
            default: return <InfoIcon />;
        }
    };

    useEffect(() => {
        checkHealth();
        getRecommendations();
    }, []);

    useEffect(() => {
        if (success) {
            const timer = setTimeout(() => setSuccess(null), 5000);
            return () => clearTimeout(timer);
        }
    }, [success]);

    useEffect(() => {
        if (error) {
            const timer = setTimeout(() => setError(null), 5000);
            return () => clearTimeout(timer);
        }
    }, [error]);

    return (
        <Container maxWidth="xl" sx={{ py: 4 }}>
            {/* Header */}
            <Box sx={{ mb: 4, textAlign: 'center' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', mb: 2 }}>
                    <PulsingAvatar sx={{ width: 64, height: 64, mr: 2 }}>
                        <SmartToyIcon sx={{ fontSize: 32 }} />
                    </PulsingAvatar>
                    <Box>
                        <Typography variant="h3" component="h1" sx={{
                            background: `linear-gradient(45deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`,
                            backgroundClip: 'text',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            fontWeight: 'bold'
                        }}>
                            AI CloudOps Agent
                        </Typography>
                        <Typography variant="h6" color="text.secondary">
                            Powered by Amazon Bedrock • Autonomous AWS Infrastructure Management
                        </Typography>
                    </Box>
                </Box>
            </Box>

            {/* Status Messages */}
            {error && (
                <Fade in={!!error}>
                    <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
                        {error}
                    </Alert>
                </Fade>
            )}

            {success && (
                <Fade in={!!success}>
                    <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
                        {success}
                    </Alert>
                </Fade>
            )}

            {/* Control Panel */}
            <AnimatedCard sx={{ mb: 4, background: `linear-gradient(135deg, ${theme.palette.background.paper}, ${theme.palette.action.hover})` }}>
                <CardContent>
                    <Typography variant="h5" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <AnalyticsIcon color="primary" />
                        AI Agent Control Panel
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mt: 2 }}>
                        <GlowingButton
                            variant="contained"
                            size="large"
                            startIcon={isAnalyzing ? <CircularProgress size={20} color="inherit" /> : <PsychologyIcon />}
                            onClick={performAnalysis}
                            disabled={isAnalyzing}
                            className={isAnalyzing ? 'analyzing' : ''}
                            sx={{ minWidth: 200 }}
                        >
                            {isAnalyzing ? 'Analyzing...' : 'Analyze Infrastructure'}
                        </GlowingButton>

                        <Button
                            variant="outlined"
                            size="large"
                            startIcon={<RefreshIcon />}
                            onClick={checkHealth}
                            sx={{ minWidth: 150 }}
                        >
                            Health Check
                        </Button>

                        <Button
                            variant="outlined"
                            size="large"
                            startIcon={<VisibilityIcon />}
                            onClick={() => setShowReasoning(!showReasoning)}
                            sx={{ minWidth: 150 }}
                        >
                            {showReasoning ? 'Hide' : 'Show'} Reasoning
                        </Button>
                    </Box>
                </CardContent>
            </AnimatedCard>

            {/* Agent Status Dashboard */}
            <Grid container spacing={3} sx={{ mb: 4 }}>
                <Grid item xs={12} md={3}>
                    <AnimatedCard>
                        <CardContent sx={{ textAlign: 'center' }}>
                            <Avatar sx={{
                                width: 56,
                                height: 56,
                                mx: 'auto',
                                mb: 2,
                                bgcolor: agentStatus?.services.ai_engine === 'healthy' ? 'success.main' : 'error.main'
                            }}>
                                <SmartToyIcon />
                            </Avatar>
                            <Typography variant="h6" gutterBottom>Agent Status</Typography>
                            <Chip
                                label={agentStatus?.status || 'Unknown'}
                                color={agentStatus?.status === 'healthy' ? 'success' : 'error'}
                                sx={{ mb: 1 }}
                            />
                            <Typography variant="body2" color="text.secondary">
                                Version {agentStatus?.version || 'Unknown'}
                            </Typography>
                        </CardContent>
                    </AnimatedCard>
                </Grid>

                <Grid item xs={12} md={3}>
                    <AnimatedCard>
                        <CardContent sx={{ textAlign: 'center' }}>
                            <Avatar sx={{ width: 56, height: 56, mx: 'auto', mb: 2, bgcolor: 'primary.main' }}>
                                <CloudQueueIcon />
                            </Avatar>
                            <Typography variant="h6" gutterBottom>Bedrock Engine</Typography>
                            <Chip
                                label={agentStatus?.services.bedrock || 'Unknown'}
                                color={agentStatus?.services.bedrock === 'healthy' ? 'success' : 'warning'}
                                sx={{ mb: 1 }}
                            />
                            <Typography variant="body2" color="text.secondary">
                                Titan Text Express
                            </Typography>
                        </CardContent>
                    </AnimatedCard>
                </Grid>

                <Grid item xs={12} md={3}>
                    <AnimatedCard>
                        <CardContent sx={{ textAlign: 'center' }}>
                            <Avatar sx={{ width: 56, height: 56, mx: 'auto', mb: 2, bgcolor: 'secondary.main' }}>
                                <AutoAwesomeIcon />
                            </Avatar>
                            <Typography variant="h6" gutterBottom>Capabilities</Typography>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                                <Chip size="small" label="AI Analysis" color="primary" />
                                <Chip size="small" label="Auto Decision" color="primary" />
                                <Chip size="small" label="Real-time" color="primary" />
                            </Box>
                        </CardContent>
                    </AnimatedCard>
                </Grid>

                <Grid item xs={12} md={3}>
                    <AnimatedCard>
                        <CardContent sx={{ textAlign: 'center' }}>
                            <Avatar sx={{ width: 56, height: 56, mx: 'auto', mb: 2, bgcolor: 'info.main' }}>
                                <TrendingUpIcon />
                            </Avatar>
                            <Typography variant="h6" gutterBottom>Last Analysis</Typography>
                            <Typography variant="body1" sx={{ fontWeight: 'bold' }}>
                                {analysisResult ? 'Just now' : 'Never'}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {analysisResult?.analysis.recommendations.length || 0} recommendations
                            </Typography>
                        </CardContent>
                    </AnimatedCard>
                </Grid>
            </Grid>

            {/* Analysis Results */}
            {analysisResult && (
                <Grow in={!!analysisResult}>
                    <Grid container spacing={3} sx={{ mb: 4 }}>
                        {/* Infrastructure Overview */}
                        <Grid item xs={12} md={4}>
                            <AnimatedCard>
                                <CardContent>
                                    <Typography variant="h6" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <CloudQueueIcon color="primary" />
                                        Infrastructure Overview
                                    </Typography>
                                    <Box sx={{ mt: 2 }}>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                            <Typography>EC2 Instances</Typography>
                                            <Chip label={analysisResult.analysis.resourcesAnalyzed.ec2Count} size="small" />
                                        </Box>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                            <Typography>RDS Instances</Typography>
                                            <Chip label={analysisResult.analysis.resourcesAnalyzed.rdsCount} size="small" />
                                        </Box>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                            <Typography>S3 Buckets</Typography>
                                            <Chip label={analysisResult.analysis.resourcesAnalyzed.s3Count} size="small" />
                                        </Box>
                                        <Divider sx={{ my: 2 }} />
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                            <Typography>Risk Level</Typography>
                                            <Chip
                                                label={analysisResult.analysis.riskLevel}
                                                color={analysisResult.analysis.riskLevel === 'LOW' ? 'success' :
                                                    analysisResult.analysis.riskLevel === 'MEDIUM' ? 'warning' : 'error'}
                                            />
                                        </Box>
                                    </Box>
                                </CardContent>
                            </AnimatedCard>
                        </Grid>

                        {/* AI Scores */}
                        <Grid item xs={12} md={8}>
                            <AnimatedCard>
                                <CardContent>
                                    <Typography variant="h6" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <AnalyticsIcon color="primary" />
                                        AI Analysis Scores
                                    </Typography>
                                    <Grid container spacing={2} sx={{ mt: 1 }}>
                                        <Grid item xs={4}>
                                            <Box sx={{ textAlign: 'center' }}>
                                                <Typography variant="body2" color="text.secondary">Cost Optimization</Typography>
                                                <Box sx={{ position: 'relative', display: 'inline-flex', mt: 1 }}>
                                                    <CircularProgress
                                                        variant="determinate"
                                                        value={analysisResult.analysis.costOptimizationScore}
                                                        size={80}
                                                        thickness={4}
                                                        sx={{ color: theme.palette.success.main }}
                                                    />
                                                    <Box sx={{
                                                        top: 0,
                                                        left: 0,
                                                        bottom: 0,
                                                        right: 0,
                                                        position: 'absolute',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                    }}>
                                                        <Typography variant="h6" component="div" color="text.secondary">
                                                            {analysisResult.analysis.costOptimizationScore}
                                                        </Typography>
                                                    </Box>
                                                </Box>
                                            </Box>
                                        </Grid>
                                        <Grid item xs={4}>
                                            <Box sx={{ textAlign: 'center' }}>
                                                <Typography variant="body2" color="text.secondary">Security Score</Typography>
                                                <Box sx={{ position: 'relative', display: 'inline-flex', mt: 1 }}>
                                                    <CircularProgress
                                                        variant="determinate"
                                                        value={analysisResult.analysis.securityScore}
                                                        size={80}
                                                        thickness={4}
                                                        sx={{ color: theme.palette.warning.main }}
                                                    />
                                                    <Box sx={{
                                                        top: 0,
                                                        left: 0,
                                                        bottom: 0,
                                                        right: 0,
                                                        position: 'absolute',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                    }}>
                                                        <Typography variant="h6" component="div" color="text.secondary">
                                                            {analysisResult.analysis.securityScore}
                                                        </Typography>
                                                    </Box>
                                                </Box>
                                            </Box>
                                        </Grid>
                                        <Grid item xs={4}>
                                            <Box sx={{ textAlign: 'center' }}>
                                                <Typography variant="body2" color="text.secondary">Performance Score</Typography>
                                                <Box sx={{ position: 'relative', display: 'inline-flex', mt: 1 }}>
                                                    <CircularProgress
                                                        variant="determinate"
                                                        value={analysisResult.analysis.performanceScore}
                                                        size={80}
                                                        thickness={4}
                                                        sx={{ color: theme.palette.info.main }}
                                                    />
                                                    <Box sx={{
                                                        top: 0,
                                                        left: 0,
                                                        bottom: 0,
                                                        right: 0,
                                                        position: 'absolute',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                    }}>
                                                        <Typography variant="h6" component="div" color="text.secondary">
                                                            {analysisResult.analysis.performanceScore}
                                                        </Typography>
                                                    </Box>
                                                </Box>
                                            </Box>
                                        </Grid>
                                    </Grid>
                                </CardContent>
                            </AnimatedCard>
                        </Grid>
                    </Grid>
                </Grow>
            )}

            {/* AI Recommendations */}
            {(recommendations.length > 0 || analysisResult?.analysis.recommendations) && (
                <Grow in={true}>
                    <AnimatedCard sx={{ mb: 4 }}>
                        <CardContent>
                            <Typography variant="h5" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <LightbulbIcon color="primary" />
                                AI-Generated Recommendations
                                <Badge badgeContent={recommendations.length || analysisResult?.analysis.recommendations?.length || 0} color="primary" />
                            </Typography>
                            <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
                                {analysisResult?.analysis.overallAssessment || 'AI-powered recommendations for your AWS infrastructure'}
                            </Typography>

                            <Grid container spacing={2}>
                                {(recommendations.length > 0 ? recommendations : analysisResult?.analysis.recommendations || []).map((rec, index) => (
                                    <Grid item xs={12} md={6} key={rec.id}>
                                        <Grow in timeout={500 + index * 200}>
                                            <Paper
                                                elevation={2}
                                                sx={{
                                                    p: 2,
                                                    borderLeft: `4px solid ${getPriorityColor(rec.priority) === 'error' ? theme.palette.error.main : getPriorityColor(rec.priority) === 'warning' ? theme.palette.warning.main : theme.palette.success.main}`,
                                                    transition: 'all 0.3s ease',
                                                    '&:hover': {
                                                        elevation: 4,
                                                        transform: 'translateY(-2px)'
                                                    }
                                                }}
                                            >
                                                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
                                                    <Avatar sx={{ bgcolor: `${getPriorityColor(rec.priority)}.main` }}>
                                                        {getTypeIcon(rec.type)}
                                                    </Avatar>
                                                    <Box sx={{ flex: 1 }}>
                                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                                            <Typography variant="h6" sx={{ flex: 1 }}>
                                                                {rec.title}
                                                            </Typography>
                                                            <Chip
                                                                label={rec.priority}
                                                                color={getPriorityColor(rec.priority) as any}
                                                                size="small"
                                                            />
                                                        </Box>
                                                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                                            {rec.description}
                                                        </Typography>
                                                        <Typography variant="body2" sx={{ mb: 2, fontStyle: 'italic' }}>
                                                            <strong>AI Reasoning:</strong> {rec.reasoning}
                                                        </Typography>

                                                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mb: 2 }}>
                                                            <Chip
                                                                label={`${Math.round(rec.confidence * 100)}% confidence`}
                                                                size="small"
                                                                variant="outlined"
                                                            />
                                                            <Chip
                                                                label={rec.estimatedSavings > 0 ? `$${rec.estimatedSavings}/mo savings` :
                                                                    rec.estimatedSavings < 0 ? `$${Math.abs(rec.estimatedSavings)}/mo cost` :
                                                                        'No cost impact'}
                                                                size="small"
                                                                color={rec.estimatedSavings > 0 ? 'success' : rec.estimatedSavings < 0 ? 'warning' : 'default'}
                                                            />
                                                            <Chip
                                                                label={`${rec.implementationEffort} effort`}
                                                                size="small"
                                                                variant="outlined"
                                                            />
                                                        </Box>

                                                        <Button
                                                            variant="contained"
                                                            size="small"
                                                            startIcon={<PlayArrowIcon />}
                                                            onClick={() => executeRecommendation(rec.id)}
                                                            sx={{ mt: 1 }}
                                                        >
                                                            Execute Recommendation
                                                        </Button>
                                                    </Box>
                                                </Box>
                                            </Paper>
                                        </Grow>
                                    </Grid>
                                ))}
                            </Grid>
                        </CardContent>
                    </AnimatedCard>
                </Grow>
            )}

            {/* AI Reasoning Section */}
            {showReasoning && analysisResult && (
                <Grow in={showReasoning}>
                    <AnimatedCard>
                        <CardContent>
                            <Typography variant="h5" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <PsychologyIcon color="primary" />
                                AI Agent Reasoning Process
                            </Typography>

                            <Paper elevation={1} sx={{ p: 3, bgcolor: 'background.default' }}>
                                <Typography variant="h6" gutterBottom>Analysis Methodology</Typography>
                                <Typography variant="body1" paragraph>
                                    <strong>Method:</strong> {analysisResult.analysis.analysisMethod}
                                </Typography>
                                <Typography variant="body1" paragraph>
                                    <strong>Model Used:</strong> {analysisResult.analysis.modelUsed}
                                </Typography>
                                <Typography variant="body1" paragraph>
                                    <strong>Assessment:</strong> {analysisResult.analysis.overallAssessment}
                                </Typography>

                                <Divider sx={{ my: 2 }} />

                                <Typography variant="h6" gutterBottom>AI Capabilities</Typography>
                                <Grid container spacing={1}>
                                    {[
                                        'Autonomous AWS resource discovery and analysis',
                                        'AI-powered pattern recognition using Amazon Bedrock',
                                        'Cost optimization through machine learning models',
                                        'Security compliance assessment and recommendations',
                                        'Performance optimization based on CloudWatch metrics',
                                        'Automated decision making with confidence scoring'
                                    ].map((capability, index) => (
                                        <Grid item xs={12} md={6} key={index}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <CheckCircleIcon color="success" fontSize="small" />
                                                <Typography variant="body2">{capability}</Typography>
                                            </Box>
                                        </Grid>
                                    ))}
                                </Grid>
                            </Paper>
                        </CardContent>
                    </AnimatedCard>
                </Grow>
            )}
        </Container>
    );
};

export default AIAgent;