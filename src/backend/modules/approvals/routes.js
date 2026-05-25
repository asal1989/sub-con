'use strict';

const { requireAnyRole } = require('../../auth/rbac');

function registerApprovalRoutes(router, context) {
  const { store } = context;

  router.get('/api/v1/approvals', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const records = (await store.all('approvals')).filter((approval) => {
      const entityOk = !query.entityType || approval.entityType === query.entityType;
      const entityIdOk = !query.entityId || approval.entityId === query.entityId;
      const roleOk = !query.roleCode || approval.roleCode === query.roleCode;
      return entityOk && entityIdOk && roleOk;
    });

    return { body: records };
  });
}

module.exports = {
  registerApprovalRoutes,
};
