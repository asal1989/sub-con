'use strict';

/**
 * SunContractor ERP — Nightly backup script
 *
 * What it does:
 *   1. Runs pg_dump → timestamped SQL file in BACKUP_DIR/<stamp>/
 *   2. Copies storage/documents → BACKUP_DIR/<stamp>/documents/
 *   3. Writes a manifest.json alongside the backup
 *   4. Rotates (deletes) backup folders older than BACKUP_KEEP_DAYS (default 30)
 *
 * Usage:
 *   node scripts/backup.js         (or: npm run backup)
 *
 * pg_dump discovery order:
 *   1. pg_dump already on PATH (preferred — add PostgreSQL bin dir to system PATH)
 *   2. Common Windows PostgreSQL install locations (v14–v17)
 */

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { loadEnv, getDatabaseConfig } = require('../src/backend/config/env');

loadEnv();

const KEEP_DAYS = Number(process.env.BACKUP_KEEP_DAYS || 30);

// ---------- helpers ----------------------------------------------------------

function log(msg) {
  const ts = new Date().toISOString();
  console.log(`[backup] ${ts}  ${msg}`);
}

function stamp() {
  // e.g. 2026-05-24T02-00-00
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/**
 * Locate pg_dump on this machine.
 * Returns the executable path, or throws if none found.
 */
function findPgDump() {
  const candidates = [
    'pg_dump', // first: on PATH
    'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe',
    'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe',
    'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',
    'C:\\Program Files\\PostgreSQL\\15\\bin\\pg_dump.exe',
    'C:\\Program Files\\PostgreSQL\\14\\bin\\pg_dump.exe',
  ];

  for (const exe of candidates) {
    const result = spawnSync(exe, ['--version'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    });
    if (result.status === 0) {
      return exe;
    }
  }

  throw new Error(
    'pg_dump not found.\n' +
    '  Fix: add the PostgreSQL bin directory to your system PATH, e.g.\n' +
    '    C:\\Program Files\\PostgreSQL\\16\\bin\n' +
    '  Then restart Node or open a new terminal.'
  );
}

/**
 * Run pg_dump, writing plain-text SQL to outputFile.
 */
async function runPgDump(pgDump, config, outputFile) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      pgDump,
      ['-h', config.host, '-p', String(config.port), '-U', config.user, '-d', config.database, '-f', outputFile],
      {
        env: { ...process.env, PGPASSWORD: config.password },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      }
    );

    const errChunks = [];
    child.stderr.on('data', (chunk) => errChunks.push(chunk));

    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`pg_dump exited with code ${code}: ${Buffer.concat(errChunks).toString().trim()}`));
      }
    });

    child.on('error', reject);
  });
}

/**
 * Recursively copy src → dest (skips if src does not exist).
 */
async function copyDirectory(src, dest) {
  try {
    await fs.cp(src, dest, { recursive: true });
  } catch (error) {
    if (error.code === 'ENOENT') {
      log(`  (skipped: ${src} not found)`);
      await fs.mkdir(dest, { recursive: true });
      return;
    }
    throw error;
  }
}

/**
 * Delete backup folders older than KEEP_DAYS.
 */
async function rotateOldBackups(backupRoot) {
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  let entries;
  try {
    entries = await fs.readdir(backupRoot, { withFileTypes: true });
  } catch {
    return; // backup root didn't exist yet
  }

  let deleted = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(backupRoot, entry.name);
    const stat = await fs.stat(full);
    if (stat.mtimeMs < cutoff) {
      await fs.rm(full, { recursive: true, force: true });
      log(`  Rotated old backup: ${entry.name}`);
      deleted++;
    }
  }
  if (deleted === 0) {
    log(`  No backups older than ${KEEP_DAYS} days to rotate.`);
  }
}

// ---------- main -------------------------------------------------------------

async function main() {
  log('=== SunContractor ERP backup started ===');

  const backupRoot = path.resolve(process.cwd(), process.env.BACKUP_DIR || 'storage/backups');
  const backupDir = path.join(backupRoot, stamp());
  await fs.mkdir(backupDir, { recursive: true });
  log(`Backup directory: ${backupDir}`);

  // 1 — Find pg_dump
  log('Locating pg_dump...');
  const pgDump = findPgDump();
  log(`  Found: ${pgDump}`);

  // 2 — Database dump
  const config = getDatabaseConfig();
  const dbFile = path.join(backupDir, 'database.sql');
  log(`Dumping database "${config.database}"...`);
  await runPgDump(pgDump, config, dbFile);
  const dbStat = fsSync.statSync(dbFile);
  log(`  Done — ${(dbStat.size / 1024 / 1024).toFixed(2)} MB`);

  // 3 — Storage directory
  const storageDir = path.resolve(process.cwd(), process.env.STORAGE_DIR || 'storage/documents');
  const storageTarget = path.join(backupDir, 'documents');
  log(`Copying storage directory...`);
  await copyDirectory(storageDir, storageTarget);
  log(`  Done → ${storageTarget}`);

  // 4 — Manifest
  const manifest = {
    createdAt: new Date().toISOString(),
    database: dbFile,
    documents: storageTarget,
    keepDays: KEEP_DAYS,
    host: config.host,
    dbName: config.database,
  };
  await fs.writeFile(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // 5 — Rotate old backups
  log(`Rotating backups older than ${KEEP_DAYS} days...`);
  await rotateOldBackups(backupRoot);

  log('=== Backup complete ===');
  log(`  Location: ${backupDir}`);
}

main().catch((error) => {
  console.error('[backup] FAILED:', error.message);
  process.exitCode = 1;
});
