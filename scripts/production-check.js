'use strict';

const { loadEnv } = require('../src/backend/config/env');

loadEnv(process.env.ENV_FILE);
loadEnv();

const checks = [
  // --- TIER 0 (must be set before any use) ----------------------------------
  required('NODE_ENV', (value) => value === 'production', 'must be production'),
  required('STORE_DRIVER', (value) => value === 'postgres', 'must be postgres'),
  required('DB_HOST'),
  required('DB_NAME'),
  required('DB_USER', (value) => value !== 'postgres', 'must not use postgres superuser'),
  required('DB_PASSWORD', strongSecret, 'must be set and strong'),
  required('JWT_SECRET', (value) => strongSecret(value) && value !== 'dev-secret-change-me', 'must be a long random secret'),
  required('FIELD_ENCRYPTION_KEY', (value) => value.length >= 32, 'must be a 32-byte (64 hex char) key'),
  required('STORAGE_PROVIDER', (value) => ['local', 's3', 'azure'].includes(value), 'must be local, s3, or azure'),
  required('BOOTSTRAP_ADMIN_PASSWORD', (value) => !value, 'should be cleared from .env after first login'),

  // --- TIER 1 (production hardening) ----------------------------------------
  recommended('PUBLIC_BASE_URL', (value) => /^https:\/\//.test(value), 'set to your HTTPS domain after Caddy is running'),
  recommended('TRUST_PROXY', (value) => value === 'true', 'set to true after Caddy/nginx is in front'),
  recommended('BACKUP_DIR', Boolean, 'configure and test: npm run backup'),

  // --- TIER 2 (next 30 days) ------------------------------------------------
  recommended('SMTP_HOST', Boolean, 'configure for password-reset emails'),
  recommended('SMS_PROVIDER', Boolean, 'configure for SMS alerts'),
  recommended('MFA_REQUIRED', (value) => value === 'true', 'enable TOTP 2FA for all users'),
  recommended('OCR_PROVIDER', Boolean, 'configure for real OCR'),
];

let failed = false;
for (const check of checks) {
  const value = process.env[check.name] || '';
  const ok = check.validate(value);
  const level = check.required ? 'FAIL' : 'WARN';
  console.log(`${ok ? 'PASS' : level} ${check.name}${ok ? '' : ` - ${check.message}`}`);
  if (!ok && check.required) {
    failed = true;
  }
}

if (failed) {
  process.exitCode = 1;
}

function required(name, validate = Boolean, message = 'is required') {
  return { name, validate, message, required: true };
}

function recommended(name, validate = Boolean, message = 'is recommended') {
  return { name, validate, message, required: false };
}

function strongSecret(value) {
  return typeof value === 'string' && value.length >= 24 && !/replace|password|secret|admin123/i.test(value);
}
