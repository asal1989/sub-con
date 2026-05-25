'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { getDatabaseConfig } = require('../config/env');
const { storageProviderStatus } = require('../modules/documents/document-storage');

async function runReadinessChecks() {
  const checks = [await checkStorage()];
  if (process.env.STORE_DRIVER === 'postgres') {
    checks.unshift(await checkDatabase());
  }
  checks.push(checkProviderConfig());
  return checks;
}

async function checkDatabase() {
  try {
    const { Client } = require('pg');
    const client = new Client(getDatabaseConfig());
    await client.connect();
    await client.query('SELECT 1');
    await client.end();
    return { name: 'database', ok: true };
  } catch (error) {
    return { name: 'database', ok: false, detail: error.message };
  }
}

async function checkStorage() {
  const storageDir = path.resolve(process.cwd(), process.env.STORAGE_DIR || 'storage/documents');
  const probe = path.join(storageDir, '.health-check');
  try {
    await fs.mkdir(storageDir, { recursive: true });
    await fs.writeFile(probe, 'ok');
    try {
      await fs.unlink(probe);
    } catch (error) {
      // Write succeeded; a sync provider may briefly lock the probe file.
    }
    return { name: 'documentStorage', ok: true };
  } catch (error) {
    return { name: 'documentStorage', ok: false, detail: error.message };
  }
}

function checkProviderConfig() {
  const storage = storageProviderStatus();
  const warnings = [];
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.PUBLIC_BASE_URL || !process.env.PUBLIC_BASE_URL.startsWith('https://')) {
      warnings.push('PUBLIC_BASE_URL should be HTTPS');
    }
    if (!process.env.SMTP_HOST) {
      warnings.push('SMTP_HOST missing');
    }
    if (!process.env.SMS_PROVIDER) {
      warnings.push('SMS_PROVIDER missing');
    }
    if (!process.env.OCR_PROVIDER) {
      warnings.push('OCR_PROVIDER missing');
    }
  }
  return {
    name: 'providerConfig',
    ok: storage.configured,
    detail: { storage, warnings },
  };
}

module.exports = {
  runReadinessChecks,
};
