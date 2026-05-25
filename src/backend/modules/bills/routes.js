'use strict';

const { notFound } = require('../../common/http-error');
const { requireFields } = require('../../common/validation');
const { createBillFromApprovedMeasurements } = require('./bill-service');
const { requireAnyRole } = require('../../auth/rbac');
const { requestMeta, writeAudit } = require('../../audit/audit-service');

function registerBillRoutes(router, context) {
  const { store, now, createId } = context;

  router.get('/api/v1/bills', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const records = (await store.all('bills')).filter((bill) => {
      const portalOk = user.roleCode !== 'SUBCONTRACTOR_PORTAL_USER' || bill.subcontractorId === user.portalSubcontractorId;
      const projectOk = !query.projectId || bill.projectId === query.projectId;
      const subcontractorOk = !query.subcontractorId || bill.subcontractorId === query.subcontractorId;
      const statusOk = !query.status || bill.status === query.status;
      return portalOk && projectOk && subcontractorOk && statusOk;
    });
    return { body: records };
  });

  router.post('/api/v1/bills/generate', async (request) => {
    const { body, user } = request;
    requireAnyRole(user, ['ADMIN', 'BILLING_ENGINEER']);
    requireFields(body, ['workOrderId']);
    const bill = await createBillFromApprovedMeasurements({ store, createId, now }, body);
    await writeAudit(context, {
      user,
      action: 'BILL_GENERATED',
      entityType: 'BILL',
      entityId: bill.id,
      afterData: bill,
      ...requestMeta(request),
    });
    return { status: 201, body: bill };
  });

  router.get('/api/v1/bills/:id', async ({ params, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const bill = await store.find('bills', params.id);
    if (!bill) {
      throw notFound('Bill not found');
    }
    if (user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' && bill.subcontractorId !== user.portalSubcontractorId) {
      throw notFound('Bill not found');
    }
    return { body: bill };
  });

  router.post('/api/v1/bills/:id/submit', async (request) => {
    const { params, user } = request;
    requireAnyRole(user, ['ADMIN', 'BILLING_ENGINEER']);
    const before = await store.find('bills', params.id);
    const bill = await store.update('bills', params.id, {
      status: 'SUBMITTED',
      submittedAt: now(),
      updatedAt: now(),
    });
    if (!bill) {
      throw notFound('Bill not found');
    }
    await writeAudit(context, {
      user,
      action: 'BILL_SUBMITTED',
      entityType: 'BILL',
      entityId: bill.id,
      beforeData: before,
      afterData: bill,
      ...requestMeta(request),
    });
    return { body: bill };
  });

  router.post('/api/v1/bills/:id/approve', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const before = await store.find('bills', params.id);
    const bill = await store.update('bills', params.id, {
      status: 'APPROVED',
      approvedAt: now(),
      updatedAt: now(),
    });
    if (!bill) {
      throw notFound('Bill not found');
    }

    await store.insert('approvals', {
      id: createId(),
      entityType: 'BILL',
      entityId: bill.id,
      fromStatus: 'SUBMITTED',
      toStatus: 'APPROVED',
      approverId: body.approverId || null,
      roleCode: body.roleCode || 'FINANCE_MANAGER',
      comments: body.comments || '',
      actedAt: now(),
    });
    await writeAudit(context, {
      user,
      action: 'BILL_APPROVED',
      entityType: 'BILL',
      entityId: bill.id,
      beforeData: before,
      afterData: bill,
      ...requestMeta(request),
    });

    return { body: bill };
  });

  router.post('/api/v1/bills/:id/reject', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    requireFields(body, ['reason']);
    const before = await store.find('bills', params.id);
    const bill = await store.update('bills', params.id, {
      status: 'REJECTED',
      updatedAt: now(),
    });
    if (!bill) {
      throw notFound('Bill not found');
    }

    await store.insert('approvals', {
      id: createId(),
      entityType: 'BILL',
      entityId: bill.id,
      fromStatus: 'SUBMITTED',
      toStatus: 'REJECTED',
      approverId: body.approverId || null,
      roleCode: body.roleCode || 'FINANCE_MANAGER',
      comments: body.comments || '',
      rejectionReason: body.reason,
      actedAt: now(),
    });
    await writeAudit(context, {
      user,
      action: 'BILL_REJECTED',
      entityType: 'BILL',
      entityId: bill.id,
      beforeData: before,
      afterData: { ...bill, rejectionReason: body.reason },
      ...requestMeta(request),
    });

    return { body: bill };
  });
}

module.exports = {
  registerBillRoutes,
};
