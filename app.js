const express = require('express');
const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// Alert severity levels
const SEVERITY_LEVELS = ['info', 'warning', 'critical', 'emergency'];

// In-memory alert log (on-premise style)
const alertLog = [];

// Health check
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Toyota Line Alert Service is running (on-premise)',
    version: '1.0.0'
  });
});

// Send a line alert
// Expected body: { lineId, factoryId, alertType, severity, message }
app.post('/alert', (req, res) => {
  const { lineId, factoryId, alertType, severity, message } = req.body;

  if (!lineId || !factoryId || !message) {
    return res.status(400).json({
      error: 'lineId, factoryId, and message are required'
    });
  }

  // Validate severity
  const resolvedSeverity = SEVERITY_LEVELS.includes(severity) ? severity : 'info';

  const alert = {
    id: alertLog.length + 1,
    lineId,
    factoryId,
    alertType: alertType || 'general',
    severity: resolvedSeverity,
    message,
    isResolved: false,
    createdAt: new Date().toISOString(),
  };

  alertLog.push(alert);
  console.log(`[ALERT] Factory: ${factoryId} | Line: ${lineId} | Severity: ${resolvedSeverity} | ${message}`);

  res.json({ success: true, alert });
});

// Get all alerts (optionally filter by factoryId or severity)
app.get('/alerts', (req, res) => {
  const { factoryId, severity, resolved } = req.query;

  let results = [...alertLog];

  if (factoryId) {
    results = results.filter(a => a.factoryId === factoryId);
  }
  if (severity) {
    results = results.filter(a => a.severity === severity);
  }
  if (resolved !== undefined) {
    results = results.filter(a => a.isResolved === (resolved === 'true'));
  }

  res.json({ total: results.length, alerts: results });
});

// Resolve an alert by ID
app.patch('/alert/:id/resolve', (req, res) => {
  const id = parseInt(req.params.id);
  const alert = alertLog.find(a => a.id === id);

  if (!alert) {
    return res.status(404).json({ error: `Alert ID ${id} not found` });
  }

  alert.isResolved = true;
  alert.resolvedAt = new Date().toISOString();

  res.json({ success: true, alert });
});

// Start server (on-premise style - always running)
app.listen(PORT, () => {
  console.log(`Toyota Line Alert Service running on port ${PORT}`);
});

module.exports = app;
