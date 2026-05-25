'use strict';

/**
 * Creates a dedicated, least-privilege app user for the subcontracter_erp DB
 * and prints the generated password. Run once at production setup time.
 *
 * Uses the current DB_USER/DB_PASSWORD (typically the postgres superuser) from
 * .env to perform the role creation, then transfers ownership of all tables.
 *
 * Usage:
 *   node scripts/setup-app-db-user.js
 */

const crypto = require('node:crypto');
const { Client } = require('pg');
const { loadEnv } = require('../src/backend/config/env');

loadEnv();

const APP_ROLE = process.env.APP_DB_ROLE || 'suncontracter_app';
const DB_NAME = process.env.DB_NAME || 'suncontracter_erp';

function generatePassword(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

async function main() {
  const adminClient = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: DB_NAME,
  });

  await adminClient.connect();
  console.log(`Connected as "${process.env.DB_USER}" to "${DB_NAME}"`);

  const newPassword = generatePassword();
  // Sanity: base64url alphabet only (A-Z, a-z, 0-9, _, -) so no quote-escaping needed.
  if (!/^[A-Za-z0-9_-]+$/.test(newPassword)) {
    throw new Error('Generated password contains unsafe characters; aborting.');
  }
  const passwordLiteral = `'${newPassword}'`;
  const exists = await adminClient.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [APP_ROLE]);

  if (exists.rowCount > 0) {
    console.log(`Role "${APP_ROLE}" already exists — rotating password.`);
    await adminClient.query(`ALTER ROLE ${APP_ROLE} WITH LOGIN PASSWORD ${passwordLiteral}`);
  } else {
    console.log(`Creating role "${APP_ROLE}"...`);
    await adminClient.query(`CREATE ROLE ${APP_ROLE} WITH LOGIN PASSWORD ${passwordLiteral}`);
  }

  console.log('Granting privileges...');
  await adminClient.query(`GRANT CONNECT ON DATABASE ${DB_NAME} TO ${APP_ROLE}`);
  await adminClient.query(`GRANT USAGE ON SCHEMA public TO ${APP_ROLE}`);
  await adminClient.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE}`);
  await adminClient.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP_ROLE}`);
  await adminClient.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_ROLE}`);
  await adminClient.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${APP_ROLE}`);

  await adminClient.end();

  console.log('\n=================================================================');
  console.log(' DB APP USER CONFIGURED');
  console.log('=================================================================');
  console.log(` Role:     ${APP_ROLE}`);
  console.log(` Password: ${newPassword}`);
  console.log('=================================================================');
  console.log('\nUpdate your .env with:');
  console.log(`  DB_USER=${APP_ROLE}`);
  console.log(`  DB_PASSWORD=${newPassword}\n`);
}

main().catch((error) => {
  console.error('Setup failed:', error.message);
  process.exit(1);
});
