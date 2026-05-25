'use strict';

const { HttpError } = require('../../common/http-error');
const { requireFields } = require('../../common/validation');
const { hashPassword, verifyPassword } = require('../../auth/password');
const { signToken } = require('../../auth/token');
const { requestMeta, writeAudit } = require('../../audit/audit-service');
const { requireAuth } = require('../../auth/rbac');

const LOGIN_WINDOW_MS = Number(process.env.LOGIN_RATE_WINDOW_MS || 15 * 60 * 1000);
const LOGIN_MAX_ATTEMPTS = Number(process.env.LOGIN_RATE_MAX_ATTEMPTS || 10);
const loginAttempts = new Map();

function loginRateKey(request, email) {
  const ip = (request.socket && request.socket.remoteAddress) || 'unknown';
  return `${ip}|${String(email || '').toLowerCase()}`;
}

function consumeLoginAttempt(key) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now - entry.firstAt > LOGIN_WINDOW_MS) {
    loginAttempts.set(key, { count: 1, firstAt: now });
    return true;
  }
  entry.count += 1;
  return entry.count <= LOGIN_MAX_ATTEMPTS;
}

function resetLoginAttempts(key) {
  loginAttempts.delete(key);
}

function registerAuthRoutes(router, context) {
  const { store } = context;

  router.post('/api/v1/auth/login', async (request) => {
    const { body } = request;
    requireFields(body, ['email', 'password']);
    const rateKey = loginRateKey(request, body.email);
    if (!consumeLoginAttempt(rateKey)) {
      await writeAudit(context, {
        action: 'LOGIN_RATE_LIMITED',
        entityType: 'AUTH',
        afterData: { email: body.email },
        ...requestMeta(request),
      });
      throw new HttpError(429, 'Too many login attempts. Please try again later.');
    }
    const user = await store.findByEmail('users', body.email);
    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      await writeAudit(context, {
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        afterData: { email: body.email },
        ...requestMeta(request),
      });
      throw new HttpError(401, 'Invalid email or password');
    }
    if (!user.isActive) {
      throw new HttpError(403, 'User account is inactive');
    }

    resetLoginAttempts(rateKey);
    const safeUser = await toSafeUser(user, store);
    await writeAudit(context, {
      actorUserId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTH',
      entityId: user.id,
      afterData: safeUser,
      ...requestMeta(request),
    });
    return {
      body: {
        token: signToken(safeUser),
        user: safeUser,
      },
    };
  });

  router.get('/api/v1/auth/me', ({ user }) => ({
    body: {
      user,
    },
  }));

  router.post('/api/v1/auth/change-password', async (request) => {
    const { body, user } = request;
    requireAuth(user);
    requireFields(body, ['currentPassword', 'newPassword']);
    if (String(body.newPassword).length < 8) {
      throw new HttpError(400, 'New password must be at least 8 characters');
    }

    const currentUser = await store.find('users', user.id);
    if (!currentUser || !verifyPassword(body.currentPassword, currentUser.passwordHash)) {
      await writeAudit(context, {
        user,
        action: 'PASSWORD_CHANGE_FAILED',
        entityType: 'AUTH',
        entityId: user.id,
        afterData: { reason: 'invalid_current_password' },
        ...requestMeta(request),
      });
      throw new HttpError(401, 'Current password is incorrect');
    }

    await store.update('users', user.id, {
      passwordHash: hashPassword(body.newPassword),
    });
    await writeAudit(context, {
      user,
      action: 'PASSWORD_CHANGED',
      entityType: 'AUTH',
      entityId: user.id,
      afterData: { email: user.email },
      ...requestMeta(request),
    });
    return { body: { status: 'ok' } };
  });
}

async function toSafeUser(user, store) {
  const safe = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    roleCode: user.roleCode,
    roleName: user.roleName,
  };
  if (user.roleCode === 'SUBCONTRACTOR_PORTAL_USER') {
    const subcontractors = await store.all('subcontractors');
    const match = subcontractors.find((item) => String(item.email || '').toLowerCase() === String(user.email).toLowerCase());
    safe.portalSubcontractorId = match ? match.id : null;
  }
  return safe;
}

module.exports = {
  registerAuthRoutes,
};
