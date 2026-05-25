'use strict';

const { nextCode } = require('../../common/id');
const { notFound } = require('../../common/http-error');
const { requireArray, requireFields } = require('../../common/validation');
const { requireAnyRole } = require('../../auth/rbac');
const { requestMeta, writeAudit } = require('../../audit/audit-service');

function registerWorkOrderRoutes(router, context) {
  const { store, now, createId } = context;

  router.get('/api/v1/work-orders', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'SITE_ENGINEER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const records = (await store.all('workOrders')).filter((workOrder) => {
      const portalOk = user.roleCode !== 'SUBCONTRACTOR_PORTAL_USER' || workOrder.subcontractorId === user.portalSubcontractorId;
      const projectOk = !query.projectId || workOrder.projectId === query.projectId;
      const subcontractorOk = !query.subcontractorId || workOrder.subcontractorId === query.subcontractorId;
      return portalOk && projectOk && subcontractorOk;
    });
    return { body: records };
  });

  router.post('/api/v1/work-orders', async (request) => {
    const { body, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER']);
    requireFields(body, ['subcontractorId', 'projectId', 'scopeOfWork']);
    requireArray(body, 'boqItems');

    if (!await store.find('subcontractors', body.subcontractorId)) {
      throw notFound('Subcontractor not found');
    }
    if (!await store.find('projects', body.projectId)) {
      throw notFound('Project not found');
    }

    const boqItems = body.boqItems.map((item, index) => ({
      id: createId(),
      itemCode: item.itemCode || nextCode('BOQ', index),
      description: item.description,
      unit: item.unit,
      quantity: Number(item.quantity || 0),
      rate: Number(item.rate || 0),
      gstPercent: item.gstPercent === undefined ? Number(body.gstPercent || 18) : Number(item.gstPercent),
      sequenceNo: index + 1,
    }));

    const originalValue = body.originalValue === undefined
      ? boqItems.reduce((total, item) => total + item.quantity * item.rate, 0)
      : Number(body.originalValue);

    const count = await store.count('workOrders');
    const record = {
      id: createId(),
      workOrderCode: body.workOrderCode || nextCode('WO', count),
      subcontractorId: body.subcontractorId,
      projectId: body.projectId,
      workPackageId: body.workPackageId || null,
      scopeOfWork: body.scopeOfWork,
      originalValue,
      revisedValue: Number(body.revisedValue === undefined ? originalValue : body.revisedValue),
      retentionPercent: Number(body.retentionPercent || 0),
      gstPercent: Number(body.gstPercent || 18),
      tdsPercent: Number(body.tdsPercent || 1),
      mobilizationAdvance: Number(body.mobilizationAdvance || 0),
      startDate: body.startDate || null,
      endDate: body.endDate || null,
      status: body.status || 'ACTIVE',
      boqItems,
      revisions: [],
      agreementDocuments: body.agreementDocuments || [],
      createdAt: now(),
      updatedAt: now(),
    };

    const created = await store.insert('workOrders', record);
    await writeAudit(context, {
      user,
      action: 'WORK_ORDER_CREATED',
      entityType: 'WORK_ORDER',
      entityId: created.id,
      afterData: created,
      ...requestMeta(request),
    });
    return { status: 201, body: created };
  });

  router.get('/api/v1/work-orders/:id', async ({ params, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'SITE_ENGINEER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const record = await store.find('workOrders', params.id);
    if (!record) {
      throw notFound('Work order not found');
    }
    if (user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' && record.subcontractorId !== user.portalSubcontractorId) {
      throw notFound('Work order not found');
    }
    return { body: record };
  });

  router.post('/api/v1/work-orders/:id/revisions', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'FINANCE_MANAGER']);
    requireFields(body, ['revisedValue', 'reason']);
    const workOrder = await store.find('workOrders', params.id);
    if (!workOrder) {
      throw notFound('Work order not found');
    }

    const revision = {
      id: createId(),
      revisionNumber: workOrder.revisions.length + 1,
      revisedValue: Number(body.revisedValue),
      reason: body.reason,
      approvedBy: body.approvedBy || null,
      approvedAt: body.approvedAt || null,
      createdAt: now(),
    };

    workOrder.revisions.push(revision);
    await store.update('workOrders', workOrder.id, { revisedValue: revision.revisedValue, revisions: workOrder.revisions });
    await writeAudit(context, {
      user,
      action: 'WORK_ORDER_REVISED',
      entityType: 'WORK_ORDER',
      entityId: workOrder.id,
      beforeData: { revisedValue: workOrder.revisedValue },
      afterData: revision,
      ...requestMeta(request),
    });
    return { status: 201, body: revision };
  });
}

module.exports = {
  registerWorkOrderRoutes,
};
