-- Run this in pgAdmin Query Tool while connected to the default "postgres" database.
-- If the database already exists, skip the CREATE DATABASE line.

CREATE DATABASE suncontracter_erp
    WITH
    OWNER = postgres
    ENCODING = 'UTF8'
    TABLESPACE = pg_default
    CONNECTION LIMIT = -1;

-- Optional application user. Change the password before using in production.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'suncontracter_app') THEN
        CREATE ROLE suncontracter_app LOGIN PASSWORD 'ChangeMe_StrongPassword_123';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE suncontracter_erp TO suncontracter_app;
