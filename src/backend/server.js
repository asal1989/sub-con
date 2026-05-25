'use strict';

const http = require('node:http');
const { createApp } = require('./app');
const { loadEnv } = require('./config/env');
const { createInMemoryStore } = require('./data/in-memory-store');
const { createPostgresStore } = require('./data/postgres-store');
const { bootstrapAdmin } = require('./auth/bootstrap-admin');

async function start() {
  loadEnv();
  const port = Number(process.env.PORT || 4000);

  const usePostgres = process.env.STORE_DRIVER === 'postgres';
  const store = usePostgres ? createPostgresStore() : createInMemoryStore();

  try {
    const result = await bootstrapAdmin(store);
    if (result.created) {
      console.log(`[bootstrap-admin] Seeded ${process.env.BOOTSTRAP_ADMIN_EMAIL}`);
    } else if (result.reset) {
      console.log(`[bootstrap-admin] Reset password for ${process.env.BOOTSTRAP_ADMIN_EMAIL}`);
    } else if (result.existing) {
      console.log(`[bootstrap-admin] User ${process.env.BOOTSTRAP_ADMIN_EMAIL} already exists`);
    } else if (result.skipped) {
      console.log(`[bootstrap-admin] Skipped (${result.reason})`);
    }
  } catch (error) {
    console.error('[bootstrap-admin] Failed:', error.message);
  }

  const server = http.createServer(createApp({ store }));

  server.listen(port, () => {
    console.log(`Subcontractor billing API listening on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error('Server failed to start:', error);
  process.exit(1);
});
