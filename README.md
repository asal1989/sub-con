# Subcontractor Billing Management Module

This repository contains a complete starter blueprint for a Construction ERP subcontractor billing module. It covers subcontractor masters, project/work order linkage, measurement books, RA/final/advance/extra item billing, approvals, deductions, accounting integration, document control, alerts, reports, and deployment planning.

## Deliverables

- Database schema: [database/schema.sql](database/schema.sql)
- pgAdmin setup: [docs/pgadmin-setup.md](docs/pgadmin-setup.md)
- REST API contract: [api/openapi.yaml](api/openapi.yaml)
- Workflow diagrams: [docs/workflows.md](docs/workflows.md)
- UI wireframes: [docs/ui-wireframes.md](docs/ui-wireframes.md)
- Role permission matrix: [docs/role-permission-matrix.md](docs/role-permission-matrix.md)
- Billing calculation engine: [src/backend/domain/billing-engine.js](src/backend/domain/billing-engine.js)
- Source code structure: [docs/source-code-structure.md](docs/source-code-structure.md)
- Deployment architecture: [docs/deployment-architecture.md](docs/deployment-architecture.md)
- Deployment runbook: [docs/deployment-runbook.md](docs/deployment-runbook.md)
- Test cases: [tests/billing-engine.test.js](tests/billing-engine.test.js)
- Functional documentation: [docs/module-documentation.md](docs/module-documentation.md)

## Suggested Stack

- Frontend: Next.js or React.js with responsive dashboards, role-aware navigation, advanced filters, Excel/PDF export, and light/dark theme support.
- Backend: NestJS or Node.js REST API with JWT authentication, RBAC authorization, audit logs, notification jobs, and accounting integrations.
- Database: PostgreSQL, using row-level access patterns where project-level segregation is required.
- Infrastructure: Docker, Kubernetes, CI/CD, managed PostgreSQL, object storage, secret manager, and backup automation on AWS or Azure.

## Core Workflow

1. Admin creates subcontractor master records and uploads compliance documents.
2. Project manager assigns subcontractor to a project and work order with BOQ scope and rate contract.
3. Site engineer submits daily or weekly measurement book entries with photos and geo-location.
4. Project manager verifies and approves measurements.
5. Billing team generates RA, final, advance, or extra item bills from approved measurements.
6. Accounts validates taxes, recoveries, TDS, GST posting, and vendor ledger entries.
7. Finance head approves payment and creates payment vouchers.
8. Payment status, aging, outstanding payable, and project cost dashboards update in real time.

## Local Verification

The billing engine uses only Node.js built-ins.

```bash
npm test
```

## Run The API

```bash
npm start
```

The API starts on `http://localhost:4000`.

Useful starter endpoints:

- `GET /health`
- `POST /api/v1/subcontractors`
- `POST /api/v1/projects`
- `POST /api/v1/work-orders`
- `POST /api/v1/measurement-books`
- `POST /api/v1/measurement-books/{id}/submit`
- `POST /api/v1/measurement-books/{id}/approve`
- `POST /api/v1/bills/generate`
- `POST /api/v1/bills/{id}/submit`
- `POST /api/v1/bills/{id}/approve`
- `POST /api/v1/payment-vouchers`
- `GET /api/v1/dashboard/summary`

## Database Setup With pgAdmin

Create the PostgreSQL database in pgAdmin using:

- [database/00_pgadmin_create_database.sql](database/00_pgadmin_create_database.sql)
- [database/schema.sql](database/schema.sql)
- [database/02_seed_roles.sql](database/02_seed_roles.sql)
- [database/03_dev_api_compatibility.sql](database/03_dev_api_compatibility.sql)
- [database/04_seed_auth_users.sql](database/04_seed_auth_users.sql)
- [database/05_notification_reads.sql](database/05_notification_reads.sql)
- [database/06_role_permissions.sql](database/06_role_permissions.sql)

Default development login:

```text
admin@suncontracter.local
admin123
```

Passwords are stored with PBKDF2 hashes. Users can change passwords from the Account screen after login.

Full instructions are in [docs/pgadmin-setup.md](docs/pgadmin-setup.md).

## Operations

```bash
npm run migrate
npm run doctor
npm run backup
```

Docker:

```bash
docker compose up --build
```
