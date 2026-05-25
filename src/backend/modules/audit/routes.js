'use strict';

const { requireAnyRole } = require('../../auth/rbac');

function registerAuditRoutes(router, context) {
  const { store } = context;

  router.get('/api/v1/audit-logs', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'FINANCE_MANAGER']);
    const records = (await store.all('auditLogs')).filter((record) => {
      const entityOk = !query.entityType || record.entityType === query.entityType;
      const actionOk = !query.action || record.action === query.action;
      const actorOk = !query.actorUserId || record.actorUserId === query.actorUserId;
      return entityOk && actionOk && actorOk;
    });

    return { body: records };
  });
}

module.exports = {
  registerAuditRoutes,
};

