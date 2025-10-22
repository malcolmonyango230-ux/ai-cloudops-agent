exports.handler = async (event) => {
  console.log('Event:', JSON.stringify(event, null, 2));
  
  const path = event.path || '/';
  
  let responseBody = {};
  
  try {
    if (path.includes('/health')) {
      responseBody = {
        status: 'healthy',
        environment: process.env.ENVIRONMENT || 'dev',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        message: 'Basic health check working'
      };
    } else {
      responseBody = {
        message: 'CloudOps Agent API is running',
        environment: process.env.ENVIRONMENT || 'dev',
        timestamp: new Date().toISOString(),
        path: path
      };
    }
  } catch (error) {
    console.error('Error:', error);
    responseBody = {
      error: 'Internal server error',
      message: error.message,
      timestamp: new Date().toISOString()
    };
  }
  
  const response = {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    },
    body: JSON.stringify(responseBody)
  };
  
  return response;
};