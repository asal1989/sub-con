-- Development login users. Change these passwords before production.
-- Password for every seeded user below: admin123
-- Hash format: pbkdf2:digest:iterations:salt:hash

INSERT INTO users (role_id, full_name, email, mobile_number, password_hash, mfa_enabled, is_active)
SELECT roles.id, seed.full_name, seed.email, seed.mobile_number, 'pbkdf2:sha256:210000:HLH3OiCsQqxzaAu1LlKlUw:ZeUK-Ul0Dq3MesREkSVZwOg6xvQ-5OwtLVwVFF5paJQ', seed.mfa_enabled, TRUE
FROM (
    VALUES
        ('ADMIN', 'ERP Admin', 'admin@suncontracter.local', '9000000001', TRUE),
        ('PROJECT_MANAGER', 'Project Manager', 'pm@suncontracter.local', '9000000002', FALSE),
        ('SITE_ENGINEER', 'Site Engineer', 'site@suncontracter.local', '9000000003', FALSE),
        ('BILLING_ENGINEER', 'Billing Engineer', 'billing@suncontracter.local', '9000000004', FALSE),
        ('ACCOUNTS_EXECUTIVE', 'Accounts Executive', 'accounts@suncontracter.local', '9000000005', TRUE),
        ('FINANCE_MANAGER', 'Finance Manager', 'finance@suncontracter.local', '9000000006', TRUE),
        ('SUBCONTRACTOR_PORTAL_USER', 'Subcontractor Portal User', 'vendor@suncontracter.local', '9000000007', FALSE)
) AS seed(role_code, full_name, email, mobile_number, mfa_enabled)
JOIN roles ON roles.code = seed.role_code
ON CONFLICT (email) DO UPDATE
SET full_name = EXCLUDED.full_name,
    mobile_number = EXCLUDED.mobile_number,
    password_hash = EXCLUDED.password_hash,
    mfa_enabled = EXCLUDED.mfa_enabled,
    is_active = TRUE,
    updated_at = now();
