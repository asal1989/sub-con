# Deployment Runbook

## Local Docker

```bash
docker compose up --build
```

The app runs at:

```text
http://localhost:4000
```

The Docker PostgreSQL port is exposed as `5433` to avoid colliding with a local PostgreSQL install.

## Apply Migrations

For local `.env`:

```bash
npm run migrate
```

For Docker:

```bash
docker compose exec app npm run migrate
```

The migration runner applies all `database/*.sql` files except `00_pgadmin_create_database.sql`.

## Health Checks

```bash
npm run doctor
```

Checks:
- PostgreSQL connection
- Document storage write access

## Backup

```bash
npm run backup
```

Backup output includes:
- `database.sql`
- `documents/`
- `manifest.json`

## Restore Notes

1. Restore PostgreSQL with `psql -d suncontracter_erp -f database.sql`.
2. Copy the `documents/` folder back to the configured `STORAGE_DIR`.
3. Run `npm run doctor`.

## Production Checklist

- Use `.env.production.example` as the starting point.
- Replace `JWT_SECRET` with a long random secret.
- Use `suncontracter_app` instead of `postgres` for application runtime.
- Store real secrets in a secret manager, not in source control.
- Put document storage and backups on persistent volumes.
- Schedule `npm run backup` or provider-native managed database backups.

## Production Gate

Before opening the ERP to real users:

```bash
npm run migrate
npm run doctor
npm run production:check
npm test
npm run test:db
```

`production:check` fails when required production values are unsafe, including default secrets, PostgreSQL superuser runtime, missing database credentials, or unsupported storage provider.

## Required External Services

Configure these before live finance use:

- HTTPS domain and reverse proxy/load balancer.
- Managed PostgreSQL backups and restore test.
- S3 or Azure Blob document storage.
- SMTP provider for email alerts.
- SMS provider for approval/payment alerts.
- OCR provider for invoice scanning.
- Monitoring/log aggregation for app and database errors.

## Go-Live Controls

1. Change the default admin password.
2. Create named admin/finance/project users.
3. Set `MFA_REQUIRED=true`.
4. Verify vendor portal users only see their linked subcontractor data.
5. Run one full UAT cycle: MB entry, approval, RA bill, deduction, payment voucher, ledger, PDF, reports.
6. Export audit logs and confirm retention policy with management.
7. Get GST/TDS output checked by your accountant before the first statutory filing.
