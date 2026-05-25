'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { loadEnv, getDatabaseConfig } = require('../src/backend/config/env');

loadEnv();

async function main() {
  const { Client } = require('pg');
  const client = new Client(getDatabaseConfig());
  await client.connect();

  const databaseDir = path.resolve(process.cwd(), 'database');
  const allFiles = fs.readdirSync(databaseDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  const files = [
    ...allFiles.filter((file) => file === 'schema.sql'),
    ...allFiles.filter((file) => file !== 'schema.sql' && !file.startsWith('00_')),
  ];

  try {
    for (const file of files) {
      const fullPath = path.join(databaseDir, file);
      const sql = fs.readFileSync(fullPath, 'utf8');
      console.log(`Applying ${file}`);
      await client.query(sql);
    }
    console.log('Migrations applied successfully');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
