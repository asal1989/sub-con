'use strict';

const { requireAnyRole } = require('../../auth/rbac');
const { badRequest, notFound } = require('../../common/http-error');
const { requireFields } = require('../../common/validation');
const { hashPassword } = require('../../auth/password');
const { requestMeta, writeAudit } = require('../../audit/audit-service');

function registerAdminRoutes(router, context) {
  const { store, createId, now } = context;

  router.get('/api/v1/admin/roles', async ({ user }) => {
    requireAnyRole(user, ['ADMIN', 'FINANCE_MANAGER']);
    return { body: await store.all('roles') };
  });

  router.get('/api/v1/admin/permissions', async ({ user }) => {
    requireAnyRole(user, ['ADMIN', 'FINANCE_MANAGER']);
    return { body: await mergedPermissionMatrix(store) };
  });

  router.patch('/api/v1/admin/permissions/:roleCode', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN']);
    const permissions = Array.isArray(body.permissions)
      ? body.permissions
      : String(body.permissions || '').split('\n').map((item) => item.trim()).filter(Boolean);
    const existing = await store.find('rolePermissions', params.roleCode);
    const record = existing
      ? await store.update('rolePermissions', params.roleCode, { permissions })
      : await store.insert('rolePermissions', { id: createId(), roleCode: params.roleCode, permissions });
    await writeAudit(context, {
      user,
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'ROLE_PERMISSION',
      entityId: params.roleCode,
      afterData: record,
      ...requestMeta(request),
    });
    return { body: record };
  });

  router.get('/api/v1/admin/users', async ({ user }) => {
    requireAnyRole(user, ['ADMIN']);
    const users = await store.all('users');
    return { body: users.map(safeUser) };
  });

  router.post('/api/v1/admin/users', async (request) => {
    const { body, user } = request;
    requireAnyRole(user, ['ADMIN']);
    requireFields(body, ['fullName', 'email', 'roleCode', 'password']);

    const roles = await store.all('roles');
    const role = roles.find((item) => item.code === body.roleCode);
    if (!role) {
      throw badRequest('Role not found');
    }

    const record = {
      id: createId(),
      roleId: role.id,
      roleCode: role.code,
      roleName: role.name,
      fullName: body.fullName,
      email: body.email,
      mobileNumber: body.mobileNumber || null,
      passwordHash: hashPassword(body.password),
      mfaEnabled: Boolean(body.mfaEnabled),
      isActive: body.isActive !== false,
      createdAt: now(),
      updatedAt: now(),
    };
    const created = await store.insert('users', record);
    await writeAudit(context, {
      user,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: created.id,
      afterData: safeUser(created),
      ...requestMeta(request),
    });
    return { status: 201, body: safeUser(created) };
  });

  router.patch('/api/v1/admin/users/:id', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN']);
    const before = await store.find('users', params.id);
    if (!before) {
      throw notFound('User not found');
    }
    const patch = {
      fullName: body.fullName,
      mobileNumber: body.mobileNumber,
      isActive: body.isActive,
      mfaEnabled: body.mfaEnabled,
      updatedAt: now(),
    };
    if (body.roleCode) {
      const role = (await store.all('roles')).find((item) => item.code === body.roleCode);
      if (!role) {
        throw badRequest('Role not found');
      }
      patch.roleId = role.id;
      patch.roleCode = role.code;
      patch.roleName = role.name;
    }
    if (body.password) {
      patch.passwordHash = hashPassword(body.password);
    }
    const updated = await store.update('users', params.id, patch);
    await writeAudit(context, {
      user,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: params.id,
      beforeData: safeUser(before),
      afterData: safeUser(updated),
      ...requestMeta(request),
    });
    return { body: safeUser(updated) };
  });
}

function safeUser(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}

function permissionMatrix() {
  return [
    { role: 'ADMIN', permissions: ['All module access', 'User management', 'Role permissions', 'Audit logs'] },
    { role: 'PROJECT_MANAGER', permissions: ['Projects', 'Work orders', 'MB approval', 'Reports'] },
    { role: 'SITE_ENGINEER', permissions: ['Mobile MB entry', 'Photo/geo capture', 'MB submission'] },
    { role: 'BILLING_ENGINEER', permissions: ['Bill generation', 'Documents', 'Bill reports'] },
    { role: 'ACCOUNTS_EXECUTIVE', permissions: ['Bill approval', 'Payments', 'GST/TDS reports'] },
    { role: 'FINANCE_MANAGER', permissions: ['Finance approval', 'Payment aging', 'Ledgers', 'Audit view'] },
    { role: 'SUBCONTRACTOR_PORTAL_USER', permissions: ['Own bills', 'Own payments', 'Own documents'] },
  ];
}

async function mergedPermissionMatrix(store) {
  const overrides = await store.all('rolePermissions');
  return permissionMatrix().map((item) => {
    const override = overrides.find((record) => record.roleCode === item.role);
    return override ? { role: item.role, permissions: override.permissions } : item;
  });
}

module.exports = {
  registerAdminRoutes,
};
