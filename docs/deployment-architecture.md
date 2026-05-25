# Deployment Architecture

## Target Architecture

```mermaid
flowchart TB
    U["Users: office, site, subcontractor portal"] --> CDN["CDN / WAF"]
    CDN --> FE["Next.js frontend"]
    FE --> API["Backend API: NestJS / Node.js"]
    API --> AUTH["Auth service: JWT, MFA, RBAC"]
    API --> DB["Managed PostgreSQL"]
    API --> OBJ["Object storage for documents and photos"]
    API --> QUEUE["Message queue"]
    QUEUE --> NOTIF["Notification workers: email, SMS, push"]
    API --> ERP["Accounting / ERP integrations"]
    DB --> BACKUP["Automated backups and PITR"]
    API --> OBS["Logs, metrics, traces"]
```

## Docker Services

- `frontend`: Next.js web application.
- `api`: Node.js or NestJS API.
- `worker`: Notification, expiry reminder, and report export jobs.
- `postgres`: Local development database.
- `redis`: Queue and cache for development.
- `minio`: Local object storage compatible with S3 APIs.

## Kubernetes Components

- Deployments: frontend, api, worker.
- Services: internal API service, frontend service.
- Ingress: TLS, WAF integration, route rules.
- ConfigMaps: non-secret runtime configuration.
- Secrets: database credentials, JWT keys, SMS/email provider keys.
- Persistent volumes: only for local/minio style environments; production should use managed services.
- CronJobs: expiry reminders, payment aging refresh, scheduled report generation, backup verification.

## CI/CD Pipeline

1. Install dependencies.
2. Run linting and type checks.
3. Run unit and integration tests.
4. Build frontend and backend artifacts.
5. Build and scan Docker images.
6. Push images to container registry.
7. Apply database migrations.
8. Deploy to staging.
9. Run smoke tests.
10. Promote to production with approval.

## Security Controls

- TLS everywhere.
- JWT access tokens with short expiry and refresh rotation.
- MFA for Admin, Accounts Executive, and Finance Manager.
- Field-level encryption for bank details and sensitive statutory IDs.
- Project-scoped authorization policies.
- Immutable audit trail for approvals, payments, master changes, and document access.
- Daily backups, point-in-time recovery, and quarterly disaster recovery drills.

