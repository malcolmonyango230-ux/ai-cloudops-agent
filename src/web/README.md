# 🤖 AI CloudOps Agent - React Application

A beautiful, modern React application for testing and interacting with your AI-powered CloudOps Agent. Built with Material-UI and featuring real-time AI analysis, intelligent recommendations, and autonomous decision-making capabilities.

## ✨ Features

### 🎯 AI Agent Dashboard
- **Real-time Status Monitoring** - Live agent health and performance metrics
- **Interactive Controls** - Trigger AI analysis with beautiful animations
- **Agent Capabilities Display** - Visual representation of AI features

### 🧠 Intelligent Analysis
- **Amazon Bedrock Integration** - Powered by advanced AI models
- **Infrastructure Scanning** - Comprehensive AWS resource analysis
- **Smart Recommendations** - AI-generated optimization suggestions
- **Confidence Scoring** - Transparent AI decision confidence levels

### 💡 Recommendation Engine
- **Categorized Suggestions** - Cost, Security, Performance, Compliance
- **Priority-based Sorting** - Critical, High, Medium, Low priorities
- **Detailed Reasoning** - Full AI explanation for each recommendation
- **Execution Workflows** - Step-by-step implementation guides

### 🎨 Beautiful UI/UX
- **Material-UI Design** - Modern, responsive interface
- **Smooth Animations** - Engaging user interactions
- **Dark/Light Themes** - Customizable appearance
- **Mobile Responsive** - Works on all devices

## 🚀 Quick Start

### Prerequisites
- Node.js 14.0.0 or higher
- npm 6.0.0 or higher
- Modern web browser

### Installation & Setup

1. **Clone and Navigate**
   ```bash
   cd src/web
   npm install
   ```

2. **Configure Environment**
   ```bash
   # Create .env file
   cp .env.example .env
   
   # Edit configuration
   nano .env
   ```

3. **Start Development Server**
   ```bash
   npm start
   # or use the deployment script
   ../../scripts/deploy-react-app.sh
   ```

4. **Open Application**
   ```
   http://localhost:3000
   ```

## 🎮 Demo Mode

The application includes a comprehensive demo mode with:

- **Mock AI Service** - Simulates Amazon Bedrock responses
- **Realistic Data** - Sample AWS infrastructure analysis
- **Interactive Features** - Full functionality without real AWS connection
- **Educational Content** - Learn AI CloudOps concepts

### Demo Scenarios

1. **Cost Optimization**
   - EC2 instance right-sizing recommendations
   - Reserved instance opportunities
   - Unused resource identification

2. **Security Analysis**
   - S3 bucket encryption recommendations
   - Security group rule optimization
   - Compliance gap identification

3. **Performance Tuning**
   - RDS read replica suggestions
   - Auto-scaling recommendations
   - Load balancer optimization

## 🏗️ Architecture

### Component Structure
```
src/
├── components/
│   ├── AIAgent/
│   │   ├── AIAgent.tsx          # Main AI agent page
│   │   ├── BedrockAgent.tsx     # Bedrock integration component
│   │   └── AgentDashboard.tsx   # Dashboard widgets
│   ├── Layout/
│   │   └── Layout.tsx           # Main application layout
│   └── [Other Components]/
├── contexts/
│   ├── ApiContext.tsx           # API and mock service integration
│   └── AuthContext.tsx          # Authentication management
├── services/
│   └── mockAIService.ts         # Mock AI service for demo
└── pages/
    └── AIAgent/
        └── AIAgent.tsx          # AI agent main page
```

### Key Technologies
- **React 18** - Modern React with hooks and concurrent features
- **Material-UI v5** - Comprehensive component library
- **TypeScript** - Type-safe development
- **Axios** - HTTP client for API calls
- **React Router** - Client-side routing
- **Emotion** - CSS-in-JS styling

## 🔧 Configuration

### Environment Variables
```bash
# API Configuration
REACT_APP_API_BASE_URL=https://your-api.amazonaws.com/dev
REACT_APP_ENVIRONMENT=demo

# Feature Flags
REACT_APP_ENABLE_AI_AGENT=true
REACT_APP_ENABLE_MOCK_DATA=true
REACT_APP_BEDROCK_ENABLED=true

# Demo Settings
REACT_APP_DEMO_MODE=true
REACT_APP_MOCK_DELAY=1000
```

### API Integration
The application supports both real API and mock service:

```typescript
// Real API call
const response = await apiCall('/v1/agent/analyze', { method: 'POST' });

// Mock service (automatic in demo mode)
const mockResponse = await mockAIService.triggerAIAnalysis();
```

## 🎨 Customization

### Theming
```typescript
// Custom theme configuration
const theme = createTheme({
  palette: {
    primary: {
      main: '#1976d2',
    },
    secondary: {
      main: '#dc004e',
    },
  },
});
```

### Component Styling
```typescript
// Styled components with animations
const AnimatedCard = styled(Card)(({ theme }) => ({
  transition: 'all 0.3s ease-in-out',
  '&:hover': {
    transform: 'translateY(-8px)',
    boxShadow: theme.shadows[8],
  },
}));
```

## 📊 Features Showcase

### 1. AI Agent Control Panel
- **Trigger Analysis** - Start AI infrastructure analysis
- **Health Monitoring** - Real-time agent status
- **Reasoning Viewer** - Transparent AI decision process

### 2. Interactive Dashboard
- **Status Cards** - Agent health, Bedrock engine, capabilities
- **Metrics Display** - Analysis scores and performance indicators
- **Progress Tracking** - Learning progress and confidence levels

### 3. Recommendation Management
- **Smart Cards** - Beautiful recommendation display
- **Priority Indicators** - Visual priority and risk levels
- **Action Buttons** - Approve, execute, or view details
- **Execution Tracking** - Real-time action progress

### 4. AI Reasoning Display
- **Analysis Methodology** - How AI makes decisions
- **Confidence Metrics** - Transparent confidence scoring
- **Capability Overview** - What the AI can do
- **Historical Analysis** - Past decision tracking

## 🚀 Deployment

### Development
```bash
npm start
# Runs on http://localhost:3000
```

### Production Build
```bash
npm run build
# Creates optimized build in build/
```

### Deployment Script
```bash
# Development mode
./scripts/deploy-react-app.sh

# Production mode
./scripts/deploy-react-app.sh 3000 production
```

## 🧪 Testing

### Unit Tests
```bash
npm test
```

### Integration Tests
```bash
npm run test:integration
```

### E2E Tests
```bash
npm run test:e2e
```

## 📱 Mobile Support

The application is fully responsive and supports:
- **Mobile Phones** - Optimized touch interface
- **Tablets** - Adaptive layout
- **Desktop** - Full feature set
- **Progressive Web App** - Installable on mobile devices

## 🔍 Troubleshooting

### Common Issues

1. **API Connection Errors**
   ```bash
   # Check API URL in .env
   REACT_APP_API_BASE_URL=https://correct-url.amazonaws.com
   ```

2. **Build Failures**
   ```bash
   # Clear cache and reinstall
   rm -rf node_modules package-lock.json
   npm install
   ```

3. **Performance Issues**
   ```bash
   # Enable production build
   npm run build
   npx serve -s build
   ```

### Debug Mode
```bash
# Enable debug logging
REACT_APP_DEBUG=true npm start
```

## 🤝 Contributing

1. **Fork the repository**
2. **Create feature branch** - `git checkout -b feature/amazing-feature`
3. **Commit changes** - `git commit -m 'Add amazing feature'`
4. **Push to branch** - `git push origin feature/amazing-feature`
5. **Open Pull Request**

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🆘 Support

- **Documentation** - Check the docs/ directory
- **Issues** - Report bugs via GitHub issues
- **Discussions** - Join community discussions
- **Email** - Contact the development team

---

**🎉 Enjoy exploring your AI CloudOps Agent with this beautiful React interface!**