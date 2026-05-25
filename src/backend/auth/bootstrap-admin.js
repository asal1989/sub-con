'use strict';

const { createId } = require('../common/id');
const { hashPassword } = require('./password');

async function bootstrapAdmin(store, options = {}) {
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
  const fullName = process.env.BOOTSTRAP_ADMIN_NAME || 'Administrator';
  const roleCode = process.env.BOOTSTRAP_ADMIN_ROLE || 'ADMIN';

  if (!email || !password) {
    return { skipped: true, reason: 'BOOTSTRAP_ADMIN_EMAIL or BOOTSTRAP_ADMIN_PASSWORD not set' };
  }

  const log = options.log || ((...args) => console.log('[bootstrap-admin]', ...args));

  const roles = await store.all('roles');
  if (!roles.length) {
    log('No roles in database. Run database/02_seed_roles.sql first.');
    return { skipped: true, reason: 'no roles' };
  }
  const role = roles.find((item) => item.code === roleCode);
  if (!role) {
    log(`Role ${roleCode} not found. Available: ${roles.map((r) => r.code).join(', ')}`);
    return { skipped: true, reason: 'role not found' };
  }

  const existing = await store.findByEmail('users', email);
  const passwordHash = hashPassword(password);
  if (existing) {
    if (process.env.BOOTSTRAP_ADMIN_RESET_PASSWORD === 'true') {
      await store.update('users', existing.id, { passwordHash });
      log(`Reset password for existing user ${email}`);
      return { reset: true, userId: existing.id };
    }
    return { existing: true, userId: existing.id };
  }

  const now = new Date().toISOString();
  const created = await store.insert('users', {
    id: createId(),
    roleId: role.id,
    roleCode: role.code,
    roleName: role.name,
    fullName,
    email,
    mobileNumber: null,
    passwordHash,
    mfaEnabled: false,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  log(`Created admin user ${email} (role ${role.code})`);
  return { created: true, userId: created.id };
}

module.exports = {
  bootstrapAdmin,
};
