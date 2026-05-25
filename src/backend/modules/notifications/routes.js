'use strict';

const { requireAuth } = require('../../auth/rbac');
const { requestMeta, writeAudit } = require('../../audit/audit-service');
const { generateNotifications } = require('./notification-service');

function registerNotificationRoutes(router, context) {
  const { store, createId, now } = context;

  router.get('/api/v1/notifications', async ({ user }) => {
    requireAuth(user);
    return { body: await generateNotifications(store, user) };
  });

  router.post('/api/v1/notifications/:id/read', async (request) => {
    const { params, user } = request;
    requireAuth(user);

    const existing = (await store.where('notificationReads', (item) => item.notificationId === params.id && item.userId === user.id))[0];
    const record = existing || await store.insert('notificationReads', {
      id: createId(),
      notificationId: params.id,
      userId: user.id,
      readAt: now(),
    });

    await writeAudit(context, {
      user,
      action: 'NOTIFICATION_READ',
      entityType: 'NOTIFICATION',
      entityId: null,
      afterData: {
        ...record,
        notificationId: params.id,
      },
      ...requestMeta(request),
    });

    return { body: record };
  });
}

module.exports = {
  registerNotificationRoutes,
};
