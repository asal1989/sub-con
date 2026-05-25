# Source Code Structure

Recommended monorepo layout for full ERP integration:

```text
apps/
  web/
    app/
      dashboard/
      subcontractors/
      projects/
      work-orders/
      measurement-books/
      bills/
      approvals/
      payments/
      reports/
    components/
    lib/
    styles/
  api/
    src/
      auth/
      rbac/
      audit/
      subcontractors/
      projects/
      work-orders/
      measurement-books/
      bills/
      approvals/
      accounting/
      documents/
      notifications/
      reports/
      common/
    test/
packages/
  billing-engine/
  shared-types/
database/
  migrations/
  seeds/
infra/
  docker/
  kubernetes/
  terraform/
docs/
```

This starter repository keeps the executable billing engine in `src/backend/domain` and the high-level contracts in `api`, `database`, and `docs`.

## Backend Modules

- `subcontractors`: master data, bank details, trade categories, status.
- `projects`: project linkage, work packages, site locations.
- `work-orders`: BOQ, rate contracts, agreement documents, values, revisions.
- `measurement-books`: site measurement capture and engineer/project manager verification.
- `bills`: RA, final, advance, and extra item bill generation.
- `approvals`: workflow routing, comments, rejection reasons, history.
- `accounting`: ledgers, GST, TDS, vouchers, journal entries, aging.
- `documents`: secure upload, versioning, expiry reminders.
- `notifications`: email, SMS, push, and ERP notification center.
- `reports`: ledger, register, deduction, GST, TDS, utilization, aging.
- `audit`: immutable activity trail.

## Frontend Modules

- Role-based dashboard widgets.
- Subcontractor master list and edit drawer.
- Work order detail pages with BOQ utilization.
- Measurement book mobile-first entry flow.
- Bill generation workspace with item calculations.
- Approval queue and review panels.
- Payment tracking and vendor ledger screens.
- Report builder with filters and exports.

