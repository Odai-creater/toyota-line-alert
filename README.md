# Toyota Line Alert Service (On-Premise)

A production line anomaly alert notification service currently running on-premise.
This service will be migrated to AWS Lambda as part of the Devin demo.

## Overview

This service provides a REST API for sending, retrieving, and resolving factory production line alerts.
It is used by Toyota's manufacturing facilities to notify operators of line anomalies in real time.

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Health check |
| POST | `/alert` | Send a new line alert |
| GET | `/alerts` | Get all alerts (with optional filters) |
| PATCH | `/alert/:id/resolve` | Mark an alert as resolved |

## Request Examples

### Send a line alert
```bash
curl -X POST http://localhost:3000/alert \
  -H "Content-Type: application/json" \
  -d '{
    "lineId": "LINE-A3",
    "factoryId": "FACTORY-TAKAOKA",
    "alertType": "equipment_failure",
    "severity": "critical",
    "message": "Welding robot arm malfunction detected. Line stopped."
  }'
```

### Get all unresolved critical alerts
```bash
curl "http://localhost:3000/alerts?severity=critical&resolved=false"
```

### Resolve an alert
```bash
curl -X PATCH http://localhost:3000/alert/1/resolve
```

## Alert Severity Levels

| Severity | Description |
|----------|-------------|
| `info` | Informational — no immediate action required |
| `warning` | Potential issue — monitor closely |
| `critical` | Line affected — immediate action required |
| `emergency` | Full line stoppage — escalate immediately |

## Current Issues (On-Premise)

- Server must run 24/7 even during off-shift hours, wasting energy and cost
- Cannot auto-scale during peak alert periods (e.g. shift changeover, line start)
- Single point of failure — server outage means alerts are lost
- Manual deployment and patching required by on-site IT team
- Alert data is lost on server restart (in-memory storage)

## Migration Goal

Migrate to AWS Lambda + DynamoDB to achieve:

- **Pay-per-use**: Zero cost during idle off-shift hours
- **Auto-scaling**: Instantly handles burst alert traffic during incidents
- **Durability**: Alerts persisted in DynamoDB — never lost on restart
- **High availability**: Built-in redundancy with 99.95% SLA
- **Zero ops burden**: No on-site server management required
