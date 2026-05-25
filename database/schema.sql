-- PostgreSQL schema for Subcontractor Billing Management.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

DO $$ BEGIN
    CREATE TYPE subcontractor_status AS ENUM ('ACTIVE', 'INACTIVE', 'BLACKLISTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE bill_type AS ENUM ('RA', 'FINAL', 'ADVANCE', 'EXTRA_ITEM');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE workflow_status AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE payment_mode AS ENUM ('BANK_TRANSFER', 'CHEQUE', 'UPI', 'CASH');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE document_type AS ENUM ('AGREEMENT', 'INSURANCE', 'INVOICE', 'WORK_COMPLETION_CERTIFICATE', 'COMPLIANCE', 'SAFETY_CERTIFICATION', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE notification_channel AS ENUM ('EMAIL', 'SMS', 'PUSH', 'ERP_CENTER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role_id UUID NOT NULL REFERENCES roles(id),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    mobile_number VARCHAR(20),
    password_hash TEXT NOT NULL,
    mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subcontractors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    subcontractor_code VARCHAR(40) NOT NULL UNIQUE,
    company_name VARCHAR(255) NOT NULL,
    contact_person VARCHAR(150) NOT NULL,
    mobile_number VARCHAR(20) NOT NULL,
    email VARCHAR(255),
    gst_number VARCHAR(30),
    pan_number VARCHAR(20),
    address_line1 VARCHAR(255),
    address_line2 VARCHAR(255),
    city VARCHAR(100),
    state VARCHAR(100),
    postal_code VARCHAR(20),
    bank_account_name VARCHAR(255),
    bank_account_number_encrypted TEXT,
    bank_ifsc VARCHAR(20),
    bank_name VARCHAR(150),
    trade_category VARCHAR(80) NOT NULL,
    contract_start_date DATE,
    contract_end_date DATE,
    status subcontractor_status NOT NULL DEFAULT 'ACTIVE',
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_code VARCHAR(40) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    client_name VARCHAR(255),
    start_date DATE,
    end_date DATE,
    budget_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_users (
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS site_locations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(255) NOT NULL,
    parent_id UUID REFERENCES site_locations(id),
    UNIQUE (project_id, code)
);

CREATE TABLE IF NOT EXISTS work_packages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    budget_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    UNIQUE (project_id, code)
);

CREATE TABLE IF NOT EXISTS work_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    work_order_code VARCHAR(40) NOT NULL UNIQUE,
    subcontractor_id UUID NOT NULL REFERENCES subcontractors(id),
    project_id UUID NOT NULL REFERENCES projects(id),
    work_package_id UUID REFERENCES work_packages(id),
    scope_of_work TEXT NOT NULL,
    original_value NUMERIC(18, 2) NOT NULL DEFAULT 0,
    revised_value NUMERIC(18, 2) NOT NULL DEFAULT 0,
    retention_percent NUMERIC(8, 4) NOT NULL DEFAULT 0,
    gst_percent NUMERIC(8, 4) NOT NULL DEFAULT 18,
    tds_percent NUMERIC(8, 4) NOT NULL DEFAULT 1,
    mobilization_advance NUMERIC(18, 2) NOT NULL DEFAULT 0,
    start_date DATE,
    end_date DATE,
    status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS work_order_revisions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
    revision_number INTEGER NOT NULL,
    revised_value NUMERIC(18, 2) NOT NULL,
    reason TEXT NOT NULL,
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (work_order_id, revision_number)
);

CREATE TABLE IF NOT EXISTS boq_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
    item_code VARCHAR(40) NOT NULL,
    description TEXT NOT NULL,
    unit VARCHAR(30) NOT NULL,
    quantity NUMERIC(18, 4) NOT NULL,
    rate NUMERIC(18, 4) NOT NULL,
    gst_percent NUMERIC(8, 4),
    sequence_no INTEGER NOT NULL DEFAULT 1,
    UNIQUE (work_order_id, item_code)
);

CREATE TABLE IF NOT EXISTS measurement_books (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mb_number VARCHAR(40) NOT NULL UNIQUE,
    project_id UUID NOT NULL REFERENCES projects(id),
    work_order_id UUID NOT NULL REFERENCES work_orders(id),
    subcontractor_id UUID NOT NULL REFERENCES subcontractors(id),
    site_location_id UUID REFERENCES site_locations(id),
    measurement_date DATE NOT NULL,
    period_start DATE,
    period_end DATE,
    submitted_by UUID NOT NULL REFERENCES users(id),
    verified_by UUID REFERENCES users(id),
    status workflow_status NOT NULL DEFAULT 'DRAFT',
    remarks TEXT,
    submitted_at TIMESTAMPTZ,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS measurement_book_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    measurement_book_id UUID NOT NULL REFERENCES measurement_books(id) ON DELETE CASCADE,
    boq_item_id UUID NOT NULL REFERENCES boq_items(id),
    completed_quantity NUMERIC(18, 4) NOT NULL,
    unit VARCHAR(30) NOT NULL,
    progress_percent NUMERIC(8, 4) NOT NULL DEFAULT 0,
    latitude NUMERIC(10, 7),
    longitude NUMERIC(10, 7),
    engineer_verified BOOLEAN NOT NULL DEFAULT FALSE,
    remarks TEXT
);

CREATE TABLE IF NOT EXISTS bills (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bill_number VARCHAR(40) NOT NULL UNIQUE,
    bill_type bill_type NOT NULL,
    project_id UUID NOT NULL REFERENCES projects(id),
    work_order_id UUID NOT NULL REFERENCES work_orders(id),
    subcontractor_id UUID NOT NULL REFERENCES subcontractors(id),
    billing_period_start DATE,
    billing_period_end DATE,
    gross_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    gst_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    retention_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    mobilization_advance_recovery NUMERIC(18, 2) NOT NULL DEFAULT 0,
    material_recovery NUMERIC(18, 2) NOT NULL DEFAULT 0,
    penalty_deduction NUMERIC(18, 2) NOT NULL DEFAULT 0,
    other_adjustments NUMERIC(18, 2) NOT NULL DEFAULT 0,
    tds_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    net_payable NUMERIC(18, 2) NOT NULL DEFAULT 0,
    status workflow_status NOT NULL DEFAULT 'DRAFT',
    created_by UUID REFERENCES users(id),
    submitted_at TIMESTAMPTZ,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bill_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bill_id UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
    boq_item_id UUID NOT NULL REFERENCES boq_items(id),
    previous_billed_quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,
    current_billed_quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,
    cumulative_billed_quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,
    balance_quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,
    rate NUMERIC(18, 4) NOT NULL,
    taxable_amount NUMERIC(18, 2) NOT NULL,
    gst_percent NUMERIC(8, 4) NOT NULL DEFAULT 0,
    gst_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(18, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS bill_measurement_books (
    bill_id UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
    measurement_book_id UUID NOT NULL REFERENCES measurement_books(id),
    PRIMARY KEY (bill_id, measurement_book_id)
);

CREATE TABLE IF NOT EXISTS approval_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    approver_id UUID NOT NULL REFERENCES users(id),
    role_code VARCHAR(50) NOT NULL,
    from_status workflow_status,
    to_status workflow_status NOT NULL,
    comments TEXT,
    rejection_reason TEXT,
    acted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vendor_ledgers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    subcontractor_id UUID NOT NULL REFERENCES subcontractors(id),
    project_id UUID REFERENCES projects(id),
    bill_id UUID REFERENCES bills(id),
    entry_date DATE NOT NULL,
    debit_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    credit_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    narration TEXT NOT NULL,
    reference_number VARCHAR(80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payment_vouchers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    voucher_number VARCHAR(40) NOT NULL UNIQUE,
    bill_id UUID NOT NULL REFERENCES bills(id),
    subcontractor_id UUID NOT NULL REFERENCES subcontractors(id),
    payment_mode payment_mode NOT NULL,
    payment_date DATE NOT NULL,
    paid_amount NUMERIC(18, 2) NOT NULL,
    bank_reference VARCHAR(100),
    cheque_number VARCHAR(60),
    status VARCHAR(40) NOT NULL DEFAULT 'CREATED',
    created_by UUID REFERENCES users(id),
    approved_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS journal_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entry_number VARCHAR(40) NOT NULL UNIQUE,
    bill_id UUID REFERENCES bills(id),
    entry_date DATE NOT NULL,
    account_code VARCHAR(60) NOT NULL,
    debit_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    credit_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    narration TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    document_type document_type NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    storage_key TEXT NOT NULL,
    version_number INTEGER NOT NULL DEFAULT 1,
    expiry_date DATE,
    uploaded_by UUID REFERENCES users(id),
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_current BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    recipient_user_id UUID REFERENCES users(id),
    subcontractor_id UUID REFERENCES subcontractors(id),
    channel notification_channel NOT NULL,
    subject VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    entity_type VARCHAR(50),
    entity_id UUID,
    scheduled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ,
    read_at TIMESTAMPTZ,
    status VARCHAR(40) NOT NULL DEFAULT 'PENDING'
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_user_id UUID REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID,
    before_data JSONB,
    after_data JSONB,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subcontractors_status ON subcontractors(status);
CREATE INDEX IF NOT EXISTS idx_work_orders_project ON work_orders(project_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_subcontractor ON work_orders(subcontractor_id);
CREATE INDEX IF NOT EXISTS idx_mb_work_order_status ON measurement_books(work_order_id, status);
CREATE INDEX IF NOT EXISTS idx_bills_work_order_status ON bills(work_order_id, status);
CREATE INDEX IF NOT EXISTS idx_bills_subcontractor ON bills(subcontractor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_ledgers_subcontractor ON vendor_ledgers(subcontractor_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_documents_entity ON documents(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
