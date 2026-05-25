-- Run this after database/schema.sql while connected to the "suncontracter_erp" database.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'suncontracter_app') THEN
        CREATE ROLE suncontracter_app LOGIN PASSWORD 'ChangeMe_StrongPassword_123';
    END IF;
END
$$;

INSERT INTO roles (code, name)
VALUES
    ('ADMIN', 'Admin'),
    ('PROJECT_MANAGER', 'Project Manager'),
    ('SITE_ENGINEER', 'Site Engineer'),
    ('BILLING_ENGINEER', 'Billing Engineer'),
    ('ACCOUNTS_EXECUTIVE', 'Accounts Executive'),
    ('FINANCE_MANAGER', 'Finance Manager'),
    ('SUBCONTRACTOR_PORTAL_USER', 'Subcontractor Portal User')
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name;

GRANT USAGE ON SCHEMA public TO suncontracter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO suncontracter_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO suncontracter_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO suncontracter_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO suncontracter_app;
