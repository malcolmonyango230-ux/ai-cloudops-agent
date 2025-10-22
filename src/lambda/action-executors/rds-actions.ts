import { Handler, Context } from 'aws-lambda';
import { 
  RDSClient, 
  StartDBInstanceCommand,
  StopDBInstanceCommand,
  RebootDBInstanceCommand,
  ModifyDBInstanceCommand,
  DeleteDBInstanceCommand,
  CreateDBSnapshotCommand,
  DescribeDBInstancesCommand,
  DescribeDBClustersCommand,
  DescribeDBParameterGroupsCommand,
  CreateDBParameterGroupCommand,
  ModifyDBParameterGroupCommand,
  ModifyDBClusterCommand,
  StartDBClusterCommand,
  StopDBClusterCommand,
  DescribeDBSubnetGroupsCommand,
  ModifyDBSubnetGroupCommand,
  AddTagsToResourceCommand,
  RemoveTagsFromResourceCommand,
  ListTagsForResourceCommand
} from '@aws-sdk/client-rds';
import { CloudOpsError } from '../../types';

// RDS Action event interface
interface RDSActionEvent {
  action: RDSActionDefinition;
  resourceId: string;
  parameters: Record<string, any>;
  executionId: string;
  emergencyMode?: boolean;
}

interface RDSActionDefinition {
  type: 'RDS';
  operation: string;
  parameters: Record<string, any>;
}

interface RDSActionResult {
  success: boolean;
  result?: any;
  error?: string;
  executionDetails: ExecutionDetails;
}

interface ExecutionDetails {
  executionId: string;
  operation: string;
  resourceId: string;
  startTime: string;
  endTime?: string;
  duration?: number;
  resourcesModified: string[];
  rollbackData?: RollbackData;
}

interface RollbackData {
  originalState: Record<string, any>;
  rollbackActions: RollbackAction[];
}

interface RollbackAction {
  action: string;
  parameters: Record<string, any>;
  order: number;
}

// AWS client
const rdsClient = new RDSClient({ region: process.env.AWS_REGION });

export const handler: Handler<RDSActionEvent, RDSActionResult> = async (event, context: Context) => {
  console.log('RDS action executor invoked:', JSON.stringify(event, null, 2));
  
  const startTime = new Date().toISOString();
  const executionDetails: ExecutionDetails = {
    executionId: event.executionId,
    operation: event.action.operation,
    resourceId: event.resourceId,
    startTime,
    resourcesModified: []
  };
  
  try {
    let result: any;
    
    switch (event.action.operation) {
      case 'START':
        result = await startDBInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'STOP':
        result = await stopDBInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'REBOOT':
        result = await rebootDBInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'MODIFY_DB_INSTANCE':
        result = await modifyDBInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'DELETE_DB_INSTANCE':
        result = await deleteDBInstance(event.resourceId, event.parameters, executionDetails);
        break;
      case 'CREATE_SNAPSHOT':
        result = await createDBSnapshot(event.resourceId, event.parameters, executionDetails);
        break;
      case 'MODIFY_PARAMETER_GROUP':
        result = await modifyParameterGroup(event.resourceId, event.parameters, executionDetails);
        break;
      case 'UPDATE_MAINTENANCE_WINDOW':
        result = await updateMaintenanceWindow(event.resourceId, event.parameters, executionDetails);
        break;
      case 'UPDATE_BACKUP_SETTINGS':
        result = await updateBackupSettings(event.resourceId, event.parameters, executionDetails);
        break;
      case 'MODIFY_SECURITY_GROUPS':
        result = await modifySecurityGroups(event.resourceId, event.parameters, executionDetails);
        break;
      case 'UPDATE_TAGS':
        result = await updateDBInstanceTags(event.resourceId, event.parameters, executionDetails);
        break;
      case 'SCALE_CLUSTER':
        result = await scaleDBCluster(event.resourceId, event.parameters, executionDetails);
        break;
      default:
        throw new CloudOpsError(`Unsupported RDS operation: ${event.action.operation}`, 'UNSUPPORTED_OPERATION');
    }
    
    const endTime = new Date().toISOString();
    executionDetails.endTime = endTime;
    executionDetails.duration = new Date(endTime).getTime() - new Date(startTime).getTime();
    
    return {
      success: true,
      result,
      executionDetails
    };
    
  } catch (error) {
    console.error('RDS action execution error:', error);
    
    const endTime = new Date().toISOString();
    executionDetails.endTime = endTime;
    executionDetails.duration = new Date(endTime).getTime() - new Date(startTime).getTime();
    
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
      executionDetails
    };
  }
};

async function startDBInstance(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Starting RDS instance: ${dbInstanceIdentifier}`);
  
  // Capture current state for rollback
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ action: 'STOP', parameters: {}, order: 1 }]
  };
  
  const command = new StartDBInstanceCommand({
    DBInstanceIdentifier: dbInstanceIdentifier
  });
  
  const response = await rdsClient.send(command);
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  // Wait for instance to be available if requested
  if (parameters.waitForAvailable) {
    await waitForDBInstanceState(dbInstanceIdentifier, 'available', 1800); // 30 minutes timeout
  }
  
  return {
    dbInstanceIdentifier,
    previousState: currentState.dbInstanceStatus,
    currentState: 'starting',
    dbInstance: response.DBInstance
  };
}

async function stopDBInstance(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Stopping RDS instance: ${dbInstanceIdentifier}`);
  
  // Capture current state for rollback
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ action: 'START', parameters: {}, order: 1 }]
  };
  
  const command = new StopDBInstanceCommand({
    DBInstanceIdentifier: dbInstanceIdentifier,
    DBSnapshotIdentifier: parameters.snapshotIdentifier
  });
  
  const response = await rdsClient.send(command);
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  // Wait for instance to be stopped if requested
  if (parameters.waitForStopped) {
    await waitForDBInstanceState(dbInstanceIdentifier, 'stopped', 1800); // 30 minutes timeout
  }
  
  return {
    dbInstanceIdentifier,
    previousState: currentState.dbInstanceStatus,
    currentState: 'stopping',
    snapshotCreated: parameters.snapshotIdentifier,
    dbInstance: response.DBInstance
  };
}

async function rebootDBInstance(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Rebooting RDS instance: ${dbInstanceIdentifier}`);
  
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  
  const command = new RebootDBInstanceCommand({
    DBInstanceIdentifier: dbInstanceIdentifier,
    ForceFailover: parameters.forceFailover || false
  });
  
  const response = await rdsClient.send(command);
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  // Wait for instance to be available again if requested
  if (parameters.waitForAvailable) {
    await waitForDBInstanceState(dbInstanceIdentifier, 'available', 1800); // 30 minutes timeout
  }
  
  return {
    dbInstanceIdentifier,
    previousState: currentState.dbInstanceStatus,
    forceFailover: parameters.forceFailover || false,
    dbInstance: response.DBInstance
  };
}

async function modifyDBInstance(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Modifying RDS instance: ${dbInstanceIdentifier}`);
  
  // Capture current state for rollback
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ 
      action: 'MODIFY_DB_INSTANCE', 
      parameters: {
        dbInstanceClass: currentState.dbInstanceClass,
        allocatedStorage: currentState.allocatedStorage,
        multiAZ: currentState.multiAZ,
        storageType: currentState.storageType,
        iops: currentState.iops
      }, 
      order: 1 
    }]
  };
  
  const modifyParams: any = {
    DBInstanceIdentifier: dbInstanceIdentifier,
    ApplyImmediately: parameters.applyImmediately || false
  };
  
  // Instance class modification
  if (parameters.dbInstanceClass) {
    modifyParams.DBInstanceClass = parameters.dbInstanceClass;
  }
  
  // Storage modifications
  if (parameters.allocatedStorage) {
    modifyParams.AllocatedStorage = parameters.allocatedStorage;
  }
  
  if (parameters.storageType) {
    modifyParams.StorageType = parameters.storageType;
  }
  
  if (parameters.iops) {
    modifyParams.Iops = parameters.iops;
  }
  
  // Multi-AZ configuration
  if (parameters.multiAZ !== undefined) {
    modifyParams.MultiAZ = parameters.multiAZ;
  }
  
  // Backup retention
  if (parameters.backupRetentionPeriod !== undefined) {
    modifyParams.BackupRetentionPeriod = parameters.backupRetentionPeriod;
  }
  
  // Performance Insights
  if (parameters.enablePerformanceInsights !== undefined) {
    modifyParams.EnablePerformanceInsights = parameters.enablePerformanceInsights;
  }
  
  // Connection limits (for supported engines)
  if (parameters.maxConnections) {
    // This would typically be done through parameter groups
    console.log(`Note: Connection limit changes require parameter group modification`);
  }
  
  const command = new ModifyDBInstanceCommand(modifyParams);
  const response = await rdsClient.send(command);
  
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  // Wait for modification to complete if requested
  if (parameters.waitForModification) {
    await waitForDBInstanceState(dbInstanceIdentifier, 'available', 3600); // 1 hour timeout
  }
  
  return {
    dbInstanceIdentifier,
    previousConfig: {
      dbInstanceClass: currentState.dbInstanceClass,
      allocatedStorage: currentState.allocatedStorage,
      multiAZ: currentState.multiAZ
    },
    modificationParameters: modifyParams,
    applyImmediately: parameters.applyImmediately || false,
    dbInstance: response.DBInstance
  };
}

async function deleteDBInstance(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Deleting RDS instance: ${dbInstanceIdentifier}`);
  
  // Capture current state (note: deletion is not reversible)
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [] // Deletion cannot be rolled back
  };
  
  const command = new DeleteDBInstanceCommand({
    DBInstanceIdentifier: dbInstanceIdentifier,
    SkipFinalSnapshot: parameters.skipFinalSnapshot || false,
    FinalDBSnapshotIdentifier: parameters.finalSnapshotIdentifier,
    DeleteAutomatedBackups: parameters.deleteAutomatedBackups || false
  });
  
  const response = await rdsClient.send(command);
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  return {
    dbInstanceIdentifier,
    previousState: currentState.dbInstanceStatus,
    skipFinalSnapshot: parameters.skipFinalSnapshot || false,
    finalSnapshotIdentifier: parameters.finalSnapshotIdentifier,
    deleteAutomatedBackups: parameters.deleteAutomatedBackups || false,
    dbInstance: response.DBInstance,
    warning: 'Database instance deletion is irreversible'
  };
}

async function createDBSnapshot(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Creating snapshot for RDS instance: ${dbInstanceIdentifier}`);
  
  const snapshotIdentifier = parameters.snapshotIdentifier || 
    `${dbInstanceIdentifier}-snapshot-${Date.now()}`;
  
  const command = new CreateDBSnapshotCommand({
    DBInstanceIdentifier: dbInstanceIdentifier,
    DBSnapshotIdentifier: snapshotIdentifier,
    Tags: parameters.tags
  });
  
  const response = await rdsClient.send(command);
  executionDetails.resourcesModified.push(snapshotIdentifier);
  
  return {
    dbInstanceIdentifier,
    snapshotIdentifier,
    snapshotStatus: 'creating',
    dbSnapshot: response.DBSnapshot
  };
}

async function modifyParameterGroup(parameterGroupName: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Modifying parameter group: ${parameterGroupName}`);
  
  // Capture current parameter group state
  const currentState = await captureParameterGroupState(parameterGroupName);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ 
      action: 'MODIFY_PARAMETER_GROUP', 
      parameters: { parameters: currentState.parameters }, 
      order: 1 
    }]
  };
  
  const modifyParams = parameters.parameters.map((param: any) => ({
    ParameterName: param.name,
    ParameterValue: param.value,
    ApplyMethod: param.applyMethod || 'immediate'
  }));
  
  const command = new ModifyDBParameterGroupCommand({
    DBParameterGroupName: parameterGroupName,
    Parameters: modifyParams
  });
  
  const response = await rdsClient.send(command);
  executionDetails.resourcesModified.push(parameterGroupName);
  
  return {
    parameterGroupName,
    modifiedParameters: modifyParams,
    response: response.DBParameterGroupName
  };
}

async function updateMaintenanceWindow(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Updating maintenance window for: ${dbInstanceIdentifier}`);
  
  // Capture current state for rollback
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ 
      action: 'UPDATE_MAINTENANCE_WINDOW', 
      parameters: { 
        preferredMaintenanceWindow: currentState.preferredMaintenanceWindow 
      }, 
      order: 1 
    }]
  };
  
  const command = new ModifyDBInstanceCommand({
    DBInstanceIdentifier: dbInstanceIdentifier,
    PreferredMaintenanceWindow: parameters.preferredMaintenanceWindow,
    ApplyImmediately: parameters.applyImmediately || false
  });
  
  const response = await rdsClient.send(command);
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  return {
    dbInstanceIdentifier,
    previousMaintenanceWindow: currentState.preferredMaintenanceWindow,
    newMaintenanceWindow: parameters.preferredMaintenanceWindow,
    applyImmediately: parameters.applyImmediately || false,
    dbInstance: response.DBInstance
  };
}

async function updateBackupSettings(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Updating backup settings for: ${dbInstanceIdentifier}`);
  
  // Capture current state for rollback
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ 
      action: 'UPDATE_BACKUP_SETTINGS', 
      parameters: { 
        backupRetentionPeriod: currentState.backupRetentionPeriod,
        preferredBackupWindow: currentState.preferredBackupWindow
      }, 
      order: 1 
    }]
  };
  
  const modifyParams: any = {
    DBInstanceIdentifier: dbInstanceIdentifier,
    ApplyImmediately: parameters.applyImmediately || false
  };
  
  if (parameters.backupRetentionPeriod !== undefined) {
    modifyParams.BackupRetentionPeriod = parameters.backupRetentionPeriod;
  }
  
  if (parameters.preferredBackupWindow) {
    modifyParams.PreferredBackupWindow = parameters.preferredBackupWindow;
  }
  
  if (parameters.deleteAutomatedBackups !== undefined) {
    modifyParams.DeleteAutomatedBackups = parameters.deleteAutomatedBackups;
  }
  
  const command = new ModifyDBInstanceCommand(modifyParams);
  const response = await rdsClient.send(command);
  
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  return {
    dbInstanceIdentifier,
    previousBackupSettings: {
      backupRetentionPeriod: currentState.backupRetentionPeriod,
      preferredBackupWindow: currentState.preferredBackupWindow
    },
    newBackupSettings: {
      backupRetentionPeriod: parameters.backupRetentionPeriod,
      preferredBackupWindow: parameters.preferredBackupWindow
    },
    dbInstance: response.DBInstance
  };
}

async function modifySecurityGroups(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Modifying security groups for: ${dbInstanceIdentifier}`);
  
  // Capture current state for rollback
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ 
      action: 'MODIFY_SECURITY_GROUPS', 
      parameters: { 
        vpcSecurityGroupIds: currentState.vpcSecurityGroups?.map((sg: any) => sg.VpcSecurityGroupId) 
      }, 
      order: 1 
    }]
  };
  
  const command = new ModifyDBInstanceCommand({
    DBInstanceIdentifier: dbInstanceIdentifier,
    VpcSecurityGroupIds: parameters.vpcSecurityGroupIds,
    ApplyImmediately: parameters.applyImmediately || false
  });
  
  const response = await rdsClient.send(command);
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  return {
    dbInstanceIdentifier,
    previousSecurityGroups: currentState.vpcSecurityGroups?.map((sg: any) => sg.VpcSecurityGroupId) || [],
    newSecurityGroups: parameters.vpcSecurityGroupIds,
    applyImmediately: parameters.applyImmediately || false,
    dbInstance: response.DBInstance
  };
}

async function updateDBInstanceTags(dbInstanceIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Updating tags for RDS instance: ${dbInstanceIdentifier}`);
  
  // Get the ARN for the DB instance
  const currentState = await captureDBInstanceState(dbInstanceIdentifier);
  const dbInstanceArn = currentState.dbInstanceArn;
  
  // Capture current tags for rollback
  const currentTags = await captureDBInstanceTags(dbInstanceArn);
  executionDetails.rollbackData = {
    originalState: { tags: currentTags },
    rollbackActions: [{ 
      action: 'UPDATE_TAGS', 
      parameters: { tags: currentTags }, 
      order: 1 
    }]
  };
  
  const results = [];
  
  // Add tags
  if (parameters.addTags) {
    const tags = Object.entries(parameters.addTags).map(([key, value]) => ({
      Key: key,
      Value: value as string
    }));
    
    const command = new AddTagsToResourceCommand({
      ResourceName: dbInstanceArn,
      Tags: tags
    });
    
    await rdsClient.send(command);
    results.push({ action: 'added_tags', tags });
  }
  
  // Remove tags
  if (parameters.removeTags) {
    const command = new RemoveTagsFromResourceCommand({
      ResourceName: dbInstanceArn,
      TagKeys: parameters.removeTags
    });
    
    await rdsClient.send(command);
    results.push({ action: 'removed_tags', tagKeys: parameters.removeTags });
  }
  
  executionDetails.resourcesModified.push(dbInstanceIdentifier);
  
  return {
    dbInstanceIdentifier,
    dbInstanceArn,
    modificationsApplied: results,
    totalChanges: results.length
  };
}

async function scaleDBCluster(clusterIdentifier: string, parameters: Record<string, any>, executionDetails: ExecutionDetails): Promise<any> {
  console.log(`Scaling RDS cluster: ${clusterIdentifier}`);
  
  // Capture current cluster state for rollback
  const currentState = await captureDBClusterState(clusterIdentifier);
  executionDetails.rollbackData = {
    originalState: currentState,
    rollbackActions: [{ 
      action: 'SCALE_CLUSTER', 
      parameters: {
        serverlessV2ScalingConfiguration: currentState.serverlessV2ScalingConfiguration
      }, 
      order: 1 
    }]
  };
  
  const modifyParams: any = {
    DBClusterIdentifier: clusterIdentifier,
    ApplyImmediately: parameters.applyImmediately || false
  };
  
  // Serverless v2 scaling configuration
  if (parameters.serverlessV2ScalingConfiguration) {
    modifyParams.ServerlessV2ScalingConfiguration = parameters.serverlessV2ScalingConfiguration;
  }
  
  const command = new ModifyDBClusterCommand(modifyParams);
  const response = await rdsClient.send(command);
  
  executionDetails.resourcesModified.push(clusterIdentifier);
  
  return {
    clusterIdentifier,
    previousScalingConfig: currentState.serverlessV2ScalingConfiguration,
    newScalingConfig: parameters.serverlessV2ScalingConfiguration,
    applyImmediately: parameters.applyImmediately || false,
    dbCluster: response.DBCluster
  };
}

// Helper functions
async function captureDBInstanceState(dbInstanceIdentifier: string): Promise<any> {
  const command = new DescribeDBInstancesCommand({
    DBInstanceIdentifier: dbInstanceIdentifier
  });
  
  const response = await rdsClient.send(command);
  const dbInstance = response.DBInstances?.[0];
  
  if (!dbInstance) {
    throw new CloudOpsError(`RDS instance ${dbInstanceIdentifier} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  return {
    dbInstanceIdentifier: dbInstance.DBInstanceIdentifier,
    dbInstanceStatus: dbInstance.DBInstanceStatus,
    dbInstanceClass: dbInstance.DBInstanceClass,
    engine: dbInstance.Engine,
    engineVersion: dbInstance.EngineVersion,
    allocatedStorage: dbInstance.AllocatedStorage,
    storageType: dbInstance.StorageType,
    iops: dbInstance.Iops,
    multiAZ: dbInstance.MultiAZ,
    backupRetentionPeriod: dbInstance.BackupRetentionPeriod,
    preferredBackupWindow: dbInstance.PreferredBackupWindow,
    preferredMaintenanceWindow: dbInstance.PreferredMaintenanceWindow,
    vpcSecurityGroups: dbInstance.VpcSecurityGroups,
    dbInstanceArn: dbInstance.DBInstanceArn,
    performanceInsightsEnabled: dbInstance.PerformanceInsightsEnabled
  };
}

async function captureDBClusterState(clusterIdentifier: string): Promise<any> {
  const command = new DescribeDBClustersCommand({
    DBClusterIdentifier: clusterIdentifier
  });
  
  const response = await rdsClient.send(command);
  const dbCluster = response.DBClusters?.[0];
  
  if (!dbCluster) {
    throw new CloudOpsError(`RDS cluster ${clusterIdentifier} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  return {
    dbClusterIdentifier: dbCluster.DBClusterIdentifier,
    status: dbCluster.Status,
    engine: dbCluster.Engine,
    engineVersion: dbCluster.EngineVersion,
    serverlessV2ScalingConfiguration: dbCluster.ServerlessV2ScalingConfiguration
  };
}

async function captureParameterGroupState(parameterGroupName: string): Promise<any> {
  const command = new DescribeDBParameterGroupsCommand({
    DBParameterGroupName: parameterGroupName
  });
  
  const response = await rdsClient.send(command);
  const parameterGroup = response.DBParameterGroups?.[0];
  
  if (!parameterGroup) {
    throw new CloudOpsError(`Parameter group ${parameterGroupName} not found`, 'RESOURCE_NOT_FOUND');
  }
  
  return {
    dbParameterGroupName: parameterGroup.DBParameterGroupName,
    dbParameterGroupFamily: parameterGroup.DBParameterGroupFamily,
    description: parameterGroup.Description,
    parameters: [] // Would need additional call to get actual parameters
  };
}

async function captureDBInstanceTags(dbInstanceArn: string): Promise<Record<string, string>> {
  const command = new ListTagsForResourceCommand({
    ResourceName: dbInstanceArn
  });
  
  const response = await rdsClient.send(command);
  const tags: Record<string, string> = {};
  
  response.TagList?.forEach(tag => {
    if (tag.Key && tag.Value) {
      tags[tag.Key] = tag.Value;
    }
  });
  
  return tags;
}

async function waitForDBInstanceState(dbInstanceIdentifier: string, targetState: string, timeoutSeconds: number): Promise<void> {
  const startTime = Date.now();
  const timeout = timeoutSeconds * 1000;
  
  while (Date.now() - startTime < timeout) {
    const currentState = await captureDBInstanceState(dbInstanceIdentifier);
    
    if (currentState.dbInstanceStatus === targetState) {
      return;
    }
    
    // Wait 30 seconds before checking again (RDS operations are slower)
    await new Promise(resolve => setTimeout(resolve, 30000));
  }
  
  throw new CloudOpsError(`Timeout waiting for RDS instance ${dbInstanceIdentifier} to reach state ${targetState}`, 'TIMEOUT');
}