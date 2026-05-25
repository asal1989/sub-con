# Module Documentation

## Objective

The Subcontractor Billing Management Module streamlines work order control, measurement capture, bill generation, approval routing, statutory deductions, vendor accounting, payment tracking, and project cost visibility for construction projects.

## Functional Scope

### Subcontractor Master

The subcontractor master stores identity, statutory, contact, trade, banking, contract, and status details.

Key fields:
- Subcontractor ID
- Company name
- Contact person
- Mobile number
- Email
- GST number
- PAN number
- Address
- Bank details
- Trade category
- Contract start and end date
- Status: Active, Inactive, Blacklisted

### Project And Work Order Integration

Subcontractors can be linked to multiple projects and work orders. Each work order supports BOQ items, work packages, site locations, agreement documents, original value, revised value, rate contracts, scope details, and utilization tracking.

### Measurement Book

Site engineers enter measurements daily or weekly. Entries capture BOQ item, completed quantity, unit, period, remarks, photos, optional geo-location, verification status, progress percentage, and approval trail.

Workflow:

Site Engineer submits MB entry -> Project Manager approves -> Billing Team can include it in a bill.

### Bill Types

Supported bill types:
- RA Bill
- Final Bill
- Advance Bill
- Extra Item Bill

Bill components:
- Previous billed quantity
- Current billed quantity
- Cumulative billed quantity
- Work order balance quantity
- Item-wise amount
- GST
- Retention
- Mobilization advance recovery
- Material recovery
- Penalty
- Other adjustments
- TDS
- Net payable

### Approval Workflow

Bills move through Site Engineer, Project Manager, Accounts Team, and Finance Head approvals. Every action stores actor, role, status, comments, timestamp, and rejection reason when applicable.

### Accounts Integration

Accounting outputs include vendor ledger entries, GST payable/input records, TDS deductions, payment vouchers, journal entries, outstanding payable, and payment aging.

### Documents

Document management supports agreements, insurance, invoices, work completion certificates, compliance files, and safety certifications. Every document has versioning, expiry dates, secure access, and reminder eligibility.

### Notifications

Events can trigger notifications through email, SMS, push, and ERP notification center:
- Pending approvals
- Contract expiry
- Insurance expiry
- Payment due date
- Budget overrun
- Delayed measurement or bill submissions

## Non-Functional Requirements

- JWT authentication and RBAC authorization
- Audit trail for all sensitive actions
- Encrypted bank and statutory data
- MFA for finance and admin roles
- Backup and disaster recovery
- GST and TDS compliance support
- Exportable Excel/PDF reports
- Responsive UI for office and site users

## Reporting

Reports included:
- Subcontractor ledger
- Bill register
- Deduction summary
- Project-wise billing
- GST report
- TDS report
- Work order utilization report
- Payment aging report
- Cost vs budget report
- Vendor performance report

