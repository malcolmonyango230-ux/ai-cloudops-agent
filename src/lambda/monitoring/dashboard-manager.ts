import { Handler, Context } from 'aws-lambda';
import { 
  CloudWatchClient,
  PutDashboardCommand,
  DeleteDashboardsCommand,
  ListDashboardsCommand
} from '@aws-sdk/client-cloudwatch';
import { CloudOpsError } from '../../types';

// Dashboard management event interface
interface DashboardEvent {
  operation: 'CREATE_DASHBOARD' | 'UPDATE_DASHBOARD' | 'DELETE_DASHBOARD' | 'LIST_DASHBOARDS';
  dashboardName?: string;
  configuration?: DashboardConfiguration;
}

interface DashboardConfiguration {
  environment: string;
  region: string;
  includeLogInsights?: boolean;
  customWidgets?: any[];
}

interface DashboardResult {
  success: boolean;
  dashboardsProcessed: string[];
  dashboards?: string[];
  error?: string;
}

// AWS client
const cloudWatchClient = new CloudWatchClient({ region: process.env.AWS_REGION });

// Environment variables
const CLOUDWATCH_NAMESPACE = process.env.CLOUDWATCH_NAMESPACE || 'CloudOps/Agent';

export const handler: Handler<DashboardEvent, DashboardResult> = async (event, context: Context) => {
  console.log('Dashboard manager invoked:', JSON.stringify(event, null, 2));
  
  try {
    const dashboardsProcessed: string[] = [];
    let dashboards: string[] = [];
    
    switch (event.operation) {
      case 'CREATE_DASHBOARD':
        const createdDashboard = await createOperationalDashboard(event.configuration);
        dashboardsProcessed.push(createdDashboard);
        break;
      case 'UPDATE_DASHBOARD':
        const updatedDashboard = await updateOperationalDashboard(event.configuration);
        dashboardsProcessed.push(updatedDashboard);
        break;
      case 'DELETE_DASHBOARD':
        if (event.dashboardName) {
          await deleteDashboard(event.dashboardName);
          dashboardsProcessed.push(event.dashboardName);
        }
        break;
      case 'LIST_DASHBOARDS':
        dashboards = await listDashboards();
        break;
      default:
        throw new CloudOpsError(`Unsupported dashboard operation: ${event.operation}`, 'UNSUPPORTED_OPERATION');
    }
    
    return {
      success: true,
      dashboardsProcessed,
      dashboards: dashboards.length > 0 ? dashboards : undefined
    };
    
  } catch (error) {
    console.error('Dashboard management error:', error);
    return {
      success: false,
      dashboardsProcessed: [],
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
};

async function createOperationalDashboard(config?: DashboardConfiguration): Promise<string> {
  const environment = config?.environment || 'production';
  const region = config?.region || process.env.AWS_REGION || 'us-east-1';
  const includeLogInsights = config?.includeLogInsights !== false;
  
  const dashboardName = `CloudOps-Agent-Operations-${environment}`;
  
  const dashboardBody = {
    widgets: [
      // System Health Overview
      {
        type: "metric",
        x: 0,
        y: 0,
        width: 12,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "SystemHealth", "Environment", environment, "Type", "Health"],
            [".", "DecisionAccuracy", ".", ".", ".", "Performance"],
            [".", "ErrorRate", ".", ".", ".", "Reliability"]
          ],
          period: 300,
          stat: "Average",
          region: region,
          title: "System Health Overview",
          yAxis: {
            left: {
              min: 0,
              max: 100
            }
          },
          annotations: {
            horizontal: [
              {
                label: "Critical Threshold",
                value: 70
              },
              {
                label: "Warning Threshold", 
                value: 85
              }
            ]
          }
        }
      },
      // Performance Metrics
      {
        type: "metric",
        x: 12,
        y: 0,
        width: 12,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "ResponseTime", "Environment", environment, "Type", "Performance"],
            [".", "DecisionExecutionTime", ".", ".", ".", "."],
            [".", "ComponentLatency", ".", ".", ".", "."]
          ],
          period: 300,
          stat: "Average",
          region: region,
          title: "Performance Metrics",
          yAxis: {
            left: {
              min: 0
            }
          }
        }
      },
      // Operations Metrics
      {
        type: "metric",
        x: 0,
        y: 6,
        width: 8,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "ActionsExecuted", "Environment", environment, "Type", "Operations"],
            [".", "RollbacksRequired", ".", ".", ".", "Reliability"],
            [".", "ApprovalsPending", ".", ".", ".", "Operations"]
          ],
          period: 300,
          stat: "Sum",
          region: region,
          title: "Operations Metrics"
        }
      },
      // Cost Impact
      {
        type: "metric",
        x: 8,
        y: 6,
        width: 8,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "CostSavings", "Environment", environment, "Type", "Cost"],
            [".", "DecisionCostImpact", ".", ".", ".", "."]
          ],
          period: 300,
          stat: "Sum",
          region: region,
          title: "Cost Impact"
        }
      },
      // Decision Confidence
      {
        type: "metric",
        x: 16,
        y: 6,
        width: 8,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "DecisionConfidence", "Type", "Decision"],
            [".", "DecisionSuccess", ".", "."]
          ],
          period: 300,
          stat: "Average",
          region: region,
          title: "Decision Quality"
        }
      },
      // Component Health Heatmap
      {
        type: "metric",
        x: 0,
        y: 12,
        width: 12,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "ComponentHealth", "Component", "DataCollector", "Type", "Health"],
            [".", ".", ".", "DecisionEngine", ".", "."],
            [".", ".", ".", "ActionExecutor", ".", "."],
            [".", ".", ".", "ApprovalSystem", ".", "."],
            [".", ".", ".", "LearningModule", ".", "."]
          ],
          period: 300,
          stat: "Average",
          region: region,
          title: "Component Health Status",
          view: "timeSeries",
          stacked: false
        }
      },
      // Error Distribution
      {
        type: "metric",
        x: 12,
        y: 12,
        width: 12,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "ComponentErrors", "Component", "DataCollector", "Type", "Errors"],
            [".", ".", ".", "DecisionEngine", ".", "."],
            [".", ".", ".", "ActionExecutor", ".", "."],
            [".", ".", ".", "ApprovalSystem", ".", "."],
            [".", ".", ".", "LearningModule", ".", "."]
          ],
          period: 300,
          stat: "Sum",
          region: region,
          title: "Error Distribution by Component"
        }
      }
    ]
  };

  // Add log insights widgets if enabled
  if (includeLogInsights) {
    dashboardBody.widgets.push(
      // Recent Errors Log Widget
      {
        type: "log",
        x: 0,
        y: 18,
        width: 12,
        height: 6,
        properties: {
          query: `SOURCE '/aws/lambda/cloudops-agent'\n| fields @timestamp, @message, @requestId\n| filter @message like /ERROR/\n| sort @timestamp desc\n| limit 50`,
          region: region,
          title: "Recent Errors",
          view: "table"
        }
      },
      // Decision Analysis Log Widget
      {
        type: "log",
        x: 12,
        y: 18,
        width: 12,
        height: 6,
        properties: {
          query: `SOURCE '/aws/lambda/cloudops-agent'\n| fields @timestamp, @message\n| filter @message like /Decision made/\n| stats count() by bin(5m)\n| sort @timestamp desc`,
          region: region,
          title: "Decision Activity",
          view: "table"
        }
      },
      // Performance Analysis
      {
        type: "log",
        x: 0,
        y: 24,
        width: 24,
        height: 6,
        properties: {
          query: `SOURCE '/aws/lambda/cloudops-agent'\n| fields @timestamp, @duration, @message\n| filter @type = "REPORT"\n| stats avg(@duration), max(@duration), min(@duration) by bin(5m)\n| sort @timestamp desc`,
          region: region,
          title: "Lambda Performance Analysis",
          view: "table"
        }
      }
    );
  }

  // Add custom widgets if provided
  if (config?.customWidgets) {
    dashboardBody.widgets.push(...config.customWidgets);
  }

  const command = new PutDashboardCommand({
    DashboardName: dashboardName,
    DashboardBody: JSON.stringify(dashboardBody)
  });

  try {
    await cloudWatchClient.send(command);
    console.log(`Created dashboard: ${dashboardName}`);
    return dashboardName;
  } catch (error) {
    console.error(`Failed to create dashboard ${dashboardName}:`, error);
    throw error;
  }
}

async function updateOperationalDashboard(config?: DashboardConfiguration): Promise<string> {
  // For updates, we recreate the dashboard with new configuration
  return await createOperationalDashboard(config);
}

async function deleteDashboard(dashboardName: string): Promise<void> {
  const command = new DeleteDashboardsCommand({
    DashboardNames: [dashboardName]
  });

  try {
    await cloudWatchClient.send(command);
    console.log(`Deleted dashboard: ${dashboardName}`);
  } catch (error) {
    console.error(`Failed to delete dashboard ${dashboardName}:`, error);
    throw error;
  }
}

async function listDashboards(): Promise<string[]> {
  const command = new ListDashboardsCommand({
    DashboardNamePrefix: 'CloudOps-Agent-'
  });

  try {
    const response = await cloudWatchClient.send(command);
    return response.DashboardEntries?.map(entry => entry.DashboardName!).filter(Boolean) || [];
  } catch (error) {
    console.error('Failed to list dashboards:', error);
    return [];
  }
}

// Create specialized dashboards for different use cases
export async function createExecutiveDashboard(environment: string, region: string): Promise<string> {
  const dashboardName = `CloudOps-Agent-Executive-${environment}`;
  
  const dashboardBody = {
    widgets: [
      // High-level KPIs
      {
        type: "metric",
        x: 0,
        y: 0,
        width: 6,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "CostSavings", "Environment", environment, "Type", "Cost"]
          ],
          period: 86400, // Daily
          stat: "Sum",
          region: region,
          title: "Daily Cost Savings",
          view: "singleValue"
        }
      },
      {
        type: "metric",
        x: 6,
        y: 0,
        width: 6,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "SystemHealth", "Environment", environment, "Type", "Health"]
          ],
          period: 3600, // Hourly
          stat: "Average",
          region: region,
          title: "System Health",
          view: "singleValue"
        }
      },
      {
        type: "metric",
        x: 12,
        y: 0,
        width: 6,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "ActionsExecuted", "Environment", environment, "Type", "Operations"]
          ],
          period: 86400, // Daily
          stat: "Sum",
          region: region,
          title: "Daily Actions",
          view: "singleValue"
        }
      },
      {
        type: "metric",
        x: 18,
        y: 0,
        width: 6,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "DecisionAccuracy", "Environment", environment, "Type", "Performance"]
          ],
          period: 3600, // Hourly
          stat: "Average",
          region: region,
          title: "Decision Accuracy",
          view: "singleValue"
        }
      },
      // Trends over time
      {
        type: "metric",
        x: 0,
        y: 6,
        width: 24,
        height: 6,
        properties: {
          metrics: [
            [CLOUDWATCH_NAMESPACE, "CostSavings", "Environment", environment, "Type", "Cost"],
            [".", "ActionsExecuted", ".", ".", ".", "Operations"],
            [".", "SystemHealth", ".", ".", ".", "Health"]
          ],
          period: 86400, // Daily
          stat: "Sum",
          region: region,
          title: "30-Day Trends"
        }
      }
    ]
  };

  const command = new PutDashboardCommand({
    DashboardName: dashboardName,
    DashboardBody: JSON.stringify(dashboardBody)
  });

  await cloudWatchClient.send(command);
  return dashboardName;
}

export async function createTechnicalDashboard(environment: string, region: string): Promise<string> {
  const dashboardName = `CloudOps-Agent-Technical-${environment}`;
  
  const dashboardBody = {
    widgets: [
      // Lambda function metrics
      {
        type: "metric",
        x: 0,
        y: 0,
        width: 12,
        height: 6,
        properties: {
          metrics: [
            ["AWS/Lambda", "Duration", "FunctionName", "cloudops-agent-data-collector"],
            [".", ".", ".", "cloudops-agent-decision-engine"],
            [".", ".", ".", "cloudops-agent-action-executor"],
            [".", ".", ".", "cloudops-agent-approval-workflow"]
          ],
          period: 300,
          stat: "Average",
          region: region,
          title: "Lambda Function Duration"
        }
      },
      {
        type: "metric",
        x: 12,
        y: 0,
        width: 12,
        height: 6,
        properties: {
          metrics: [
            ["AWS/Lambda", "Errors", "FunctionName", "cloudops-agent-data-collector"],
            [".", ".", ".", "cloudops-agent-decision-engine"],
            [".", ".", ".", "cloudops-agent-action-executor"],
            [".", ".", ".", "cloudops-agent-approval-workflow"]
          ],
          period: 300,
          stat: "Sum",
          region: region,
          title: "Lambda Function Errors"
        }
      },
      // DynamoDB metrics
      {
        type: "metric",
        x: 0,
        y: 6,
        width: 12,
        height: 6,
        properties: {
          metrics: [
            ["AWS/DynamoDB", "ConsumedReadCapacityUnits", "TableName", "cloudops-metrics"],
            [".", "ConsumedWriteCapacityUnits", ".", "."],
            [".", "ThrottledRequests", ".", "."]
          ],
          period: 300,
          stat: "Sum",
          region: region,
          title: "DynamoDB Performance"
        }
      },
      // Step Functions metrics
      {
        type: "metric",
        x: 12,
        y: 6,
        width: 12,
        height: 6,
        properties: {
          metrics: [
            ["AWS/States", "ExecutionsFailed", "StateMachineArn", `arn:aws:states:${region}:*:stateMachine:cloudops-*`],
            [".", "ExecutionsSucceeded", ".", "."],
            [".", "ExecutionTime", ".", "."]
          ],
          period: 300,
          stat: "Sum",
          region: region,
          title: "Step Functions Execution"
        }
      }
    ]
  };

  const command = new PutDashboardCommand({
    DashboardName: dashboardName,
    DashboardBody: JSON.stringify(dashboardBody)
  });

  await cloudWatchClient.send(command);
  return dashboardName;
}