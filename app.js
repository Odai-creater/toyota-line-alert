const express = require('express');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const {
  DynamoDBDocumentClient,
  PutCommand,
  ScanCommand,
  GetCommand,
  UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');
const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(express.json());

const REGION = process.env.AWS_REGION || 'ap-northeast-1';
const TABLE_NAME = process.env.ALERTS_TABLE || 'toyota-line-alert-prod-alerts';
const LINE_SECRET_NAME = process.env.LINE_SECRET_NAME || 'toyota-line-alert/prod/line-credentials';

const SEVERITY_LEVELS = ['info', 'warning', 'critical', 'emergency'];

const dynamoClient = new DynamoDBClient({ region: REGION });
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const secretsClient = new SecretsManagerClient({ region: REGION });

let cachedLineCredentials = null;

async function getLineCredentials() {
  if (cachedLineCredentials) {
    return cachedLineCredentials;
  }
  try {
    const result = await secretsClient.send(
      new GetSecretValueCommand({ SecretId: LINE_SECRET_NAME })
    );
    cachedLineCredentials = result.SecretString ? JSON.parse(result.SecretString) : {};
    return cachedLineCredentials;
  } catch (err) {
    console.error('[SECRETS MANAGER ERROR]', err);
    throw err;
  }
}

// Health check
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Toyota Line Alert Service is running on AWS Lambda',
    version: '2.0.0',
  });
});

// Send a line alert
// Expected body: { lineId, factoryId, alertType, severity, message }
app.post('/alert', async (req, res) => {
  const { lineId, factoryId, alertType, severity, message } = req.body || {};

  if (!lineId || !factoryId || !message) {
    return res.status(400).json({
      error: 'lineId, factoryId, and message are required',
    });
  }

  const resolvedSeverity = SEVERITY_LEVELS.includes(severity) ? severity : 'info';

  const alert = {
    id: uuidv4(),
    lineId,
    factoryId,
    alertType: alertType || 'general',
    severity: resolvedSeverity,
    message,
    isResolved: false,
    createdAt: new Date().toISOString(),
  };

  try {
    await docClient.send(new PutCommand({
      TableName: TABLE_NAME,
      Item: alert,
    }));

    // Load LINE credentials from Secrets Manager for downstream notification.
    // Failures here must not block alert persistence.
    try {
      await getLineCredentials();
    } catch (credErr) {
      console.error('[LINE CREDENTIALS UNAVAILABLE]', credErr);
    }

    console.log(
      `[ALERT] Factory: ${factoryId} | Line: ${lineId} | Severity: ${resolvedSeverity} | ${message}`
    );
    res.json({ success: true, alert });
  } catch (err) {
    console.error('[DYNAMODB ERROR]', err);
    res.status(500).json({ error: 'Failed to store alert' });
  }
});

// Get all alerts (optionally filter by factoryId, severity, or resolved status)
app.get('/alerts', async (req, res) => {
  const { factoryId, severity, resolved } = req.query;

  const filterExpressions = [];
  const expressionAttributeNames = {};
  const expressionAttributeValues = {};

  if (factoryId) {
    filterExpressions.push('#factoryId = :factoryId');
    expressionAttributeNames['#factoryId'] = 'factoryId';
    expressionAttributeValues[':factoryId'] = factoryId;
  }
  if (severity) {
    filterExpressions.push('#severity = :severity');
    expressionAttributeNames['#severity'] = 'severity';
    expressionAttributeValues[':severity'] = severity;
  }
  if (resolved !== undefined) {
    filterExpressions.push('#isResolved = :isResolved');
    expressionAttributeNames['#isResolved'] = 'isResolved';
    expressionAttributeValues[':isResolved'] = resolved === 'true';
  }

  const scanParams = { TableName: TABLE_NAME };
  if (filterExpressions.length > 0) {
    scanParams.FilterExpression = filterExpressions.join(' AND ');
    scanParams.ExpressionAttributeNames = expressionAttributeNames;
    scanParams.ExpressionAttributeValues = expressionAttributeValues;
  }

  try {
    const result = await docClient.send(new ScanCommand(scanParams));
    const alerts = result.Items || [];
    res.json({ total: alerts.length, alerts });
  } catch (err) {
    console.error('[DYNAMODB ERROR]', err);
    res.status(500).json({ error: 'Failed to retrieve alerts' });
  }
});

// Resolve an alert by ID
app.patch('/alert/:id/resolve', async (req, res) => {
  const { id } = req.params;

  try {
    const existing = await docClient.send(new GetCommand({
      TableName: TABLE_NAME,
      Key: { id },
    }));

    if (!existing.Item) {
      return res.status(404).json({ error: `Alert ID ${id} not found` });
    }

    const result = await docClient.send(new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { id },
      UpdateExpression: 'SET #isResolved = :isResolved, #resolvedAt = :resolvedAt',
      ExpressionAttributeNames: {
        '#isResolved': 'isResolved',
        '#resolvedAt': 'resolvedAt',
      },
      ExpressionAttributeValues: {
        ':isResolved': true,
        ':resolvedAt': new Date().toISOString(),
      },
      ReturnValues: 'ALL_NEW',
    }));

    res.json({ success: true, alert: result.Attributes });
  } catch (err) {
    console.error('[DYNAMODB ERROR]', err);
    res.status(500).json({ error: 'Failed to resolve alert' });
  }
});

module.exports = app;
