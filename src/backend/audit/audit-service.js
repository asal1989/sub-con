'use strict';

async function writeAudit(context, event) {
  const { store, createId, now } = context;
  const record = {
    id: createId(),
    actorUserId: event.actorUserId || event.user?.id || null,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId || null,
    beforeData: event.beforeData || null,
    afterData: event.afterData || null,
    ipAddress: event.ipAddress || null,
    userAgent: event.userAgent || null,
    createdAt: now(),
  };
  await store.insert('auditLogs', record);
  return record;
}

function requestMeta(request) {
  return {
    ipAddress: clientIp(request),
    userAgent: request.headers['user-agent'] || null,
  };
}

function clientIp(request) {
  const headers = request.headers || {};
  if (process.env.TRUST_PROXY === 'true') {
    const forwarded = headers['x-forwarded-for'];
    if (forwarded) {
      const first = String(forwarded).split(',')[0].trim();
      if (first) {
        return first;
      }
    }
  }
  const socket = request.socket || request.connection;
  return (socket && socket.remoteAddress) || null;
}

module.exports = {
  requestMeta,
  writeAudit,
};

