'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { loadEnv, getDatabaseConfig } = require('../src/backend/config/env');
const { storageProviderStatus } = require('../src/backend/modules/documents/document-storage');

loadEnv();

async function main() {
  const checks = [];
  checks.push(await checkDatabase());
  checks.push(await checkStorage());
  checks.push(checkProviders());

  for (const check of checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'} ${check.name}${check.detail ? ` - ${check.detail}` : ''}`);
  }

  if (checks.some((check) => !check.ok)) {
    process.exitCode = 1;
  }
}

function checkProviders() {
  const storage = storageProviderStatus();
  const missing = [];
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.SMTP_HOST) missing.push('SMTP_HOST');
    if (!process.env.SMS_PROVIDER) missing.push('SMS_PROVIDER');
    if (!process.env.OCR_PROVIDER) missing.push('OCR_PROVIDER');
  }
  return {
    name: 'provider config',
    ok: storage.configured,
    detail: `${storage.provider}: ${storage.detail}${missing.length ? `; missing ${missing.join(', ')}` : ''}`,
  };
}

async function checkDatabase() {
  try {
    const { Client } = require('pg');
    const client = new Client(getDatabaseConfig());
    await client.connect();
    const result = await client.query('SELECT current_database() AS database_name');
    await client.end();
    return { name: 'database', ok: true, detail: result.rows[0].database_name };
  } catch (error) {
    return { name: 'database', ok: false, detail: error.message };
  }
}

async function checkStorage() {
  const storageDir = path.resolve(process.cwd(), process.env.STORAGE_DIR || 'storage/documents');
  const probe = path.join(storageDir, '.write-test');
  try {
    await fs.mkdir(storageDir, { recursive: true });
    await fs.writeFile(probe, 'ok');
    try {
      await fs.unlink(probe);
    } catch (error) {
      // Some synced folders briefly lock files after writes; write access is the important check.
    }
    return { name: 'document storage', ok: true, detail: storageDir };
  } catch (error) {
    return { name: 'document storage', ok: false, detail: error.message };
  }
}

main();
