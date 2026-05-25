'use strict';

const { nextCode } = require('../../common/id');
const { notFound } = require('../../common/http-error');
const { requireArray, requireFields } = require('../../common/validation');
const { requireAnyRole } = require('../../auth/rbac');
const { requestMeta, writeAudit } = require('../../audit/audit-service');

function registerMeasurementBookRoutes(router, context) {
  const { store, now, createId } = context;

  router.get('/api/v1/measurement-books', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'SITE_ENGINEER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const records = (await store.all('measurementBooks')).filter((mb) => {
      const portalOk = user.roleCode !== 'SUBCONTRACTOR_PORTAL_USER' || mb.subcontractorId === user.portalSubcontractorId;
      const projectOk = !query.projectId || mb.projectId === query.projectId;
      const workOrderOk = !query.workOrderId || mb.workOrderId === query.workOrderId;
      const statusOk = !query.status || mb.status === query.status;
      return portalOk && projectOk && workOrderOk && statusOk;
    });
    return { body: records };
  });

  router.post('/api/v1/measurement-books', async (request) => {
    const { body, user } = request;
    requireAnyRole(user, ['ADMIN', 'SITE_ENGINEER']);
    requireFields(body, ['projectId', 'workOrderId', 'subcontractorId', 'measurementDate']);
    requireArray(body, 'items');

    const workOrder = await store.find('workOrders', body.workOrderId);
    if (!workOrder) {
      throw notFound('Work order not found');
    }

    const items = body.items.map((item) => {
      const boqItem = workOrder.boqItems.find((boq) => boq.id === item.boqItemId || boq.itemCode === item.itemCode);
      if (!boqItem) {
        throw notFound(`BOQ item not found: ${item.boqItemId || item.itemCode}`);
      }

      return {
        id: createId(),
        boqItemId: boqItem.id,
        itemCode: boqItem.itemCode,
        description: boqItem.description,
        completedQuantity: Number(item.completedQuantity || 0),
        unit: item.unit || boqItem.unit,
        progressPercent: Number(item.progressPercent || 0),
        latitude: item.latitude || null,
        longitude: item.longitude || null,
        photoIds: item.photoIds || [],
        engineerVerified: Boolean(item.engineerVerified),
        remarks: item.remarks || '',
      };
    });

    const count = await store.count('measurementBooks');
    const record = {
      id: createId(),
      mbNumber: body.mbNumber || nextCode('MB', count),
      projectId: body.projectId,
      workOrderId: body.workOrderId,
      subcontractorId: body.subcontractorId,
      siteLocationId: body.siteLocationId || null,
      measurementDate: body.measurementDate,
      periodStart: body.periodStart || null,
      periodEnd: body.periodEnd || null,
      submittedBy: body.submittedBy || null,
      verifiedBy: null,
      status: 'DRAFT',
      remarks: body.remarks || '',
      items,
      submittedAt: null,
      verifiedAt: null,
      createdAt: now(),
      updatedAt: now(),
    };

    const created = await store.insert('measurementBooks', record);
    await writeAudit(context, {
      user,
      action: 'MEASUREMENT_BOOK_CREATED',
      entityType: 'MEASUREMENT_BOOK',
      entityId: created.id,
      afterData: created,
      ...requestMeta(request),
    });
    return { status: 201, body: created };
  });

  router.post('/api/v1/measurement-books/:id/submit', async (request) => {
    const { params, user } = request;
    requireAnyRole(user, ['ADMIN', 'SITE_ENGINEER']);
    const before = await store.find('measurementBooks', params.id);
    const record = await store.update('measurementBooks', params.id, {
      status: 'SUBMITTED',
      submittedAt: now(),
      updatedAt: now(),
    });
    if (!record) {
      throw notFound('Measurement book not found');
    }
    await writeAudit(context, {
      user,
      action: 'MEASUREMENT_BOOK_SUBMITTED',
      entityType: 'MEASUREMENT_BOOK',
      entityId: record.id,
      beforeData: before,
      afterData: record,
      ...requestMeta(request),
    });
    return { body: record };
  });

  router.post('/api/v1/measurement-books/:id/approve', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER']);
    const before = await store.find('measurementBooks', params.id);
    const record = await store.update('measurementBooks', params.id, {
      status: 'APPROVED',
      verifiedBy: body.approverId || null,
      verifiedAt: now(),
      updatedAt: now(),
    });
    if (!record) {
      throw notFound('Measurement book not found');
    }

    await store.insert('approvals', {
      id: createId(),
      entityType: 'MEASUREMENT_BOOK',
      entityId: record.id,
      fromStatus: 'SUBMITTED',
      toStatus: 'APPROVED',
      approverId: body.approverId || null,
      roleCode: body.roleCode || 'PROJECT_MANAGER',
      comments: body.comments || '',
      actedAt: now(),
    });
    await writeAudit(context, {
      user,
      action: 'MEASUREMENT_BOOK_APPROVED',
      entityType: 'MEASUREMENT_BOOK',
      entityId: record.id,
      beforeData: before,
      afterData: record,
      ...requestMeta(request),
    });

    return { body: record };
  });

  router.post('/api/v1/measurement-books/:id/reject', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER']);
    requireFields(body, ['reason']);
    const before = await store.find('measurementBooks', params.id);
    const record = await store.update('measurementBooks', params.id, {
      status: 'REJECTED',
      updatedAt: now(),
    });
    if (!record) {
      throw notFound('Measurement book not found');
    }

    await store.insert('approvals', {
      id: createId(),
      entityType: 'MEASUREMENT_BOOK',
      entityId: record.id,
      fromStatus: 'SUBMITTED',
      toStatus: 'REJECTED',
      approverId: body.approverId || null,
      roleCode: body.roleCode || 'PROJECT_MANAGER',
      comments: body.comments || '',
      rejectionReason: body.reason,
      actedAt: now(),
    });
    await writeAudit(context, {
      user,
      action: 'MEASUREMENT_BOOK_REJECTED',
      entityType: 'MEASUREMENT_BOOK',
      entityId: record.id,
      beforeData: before,
      afterData: { ...record, rejectionReason: body.reason },
      ...requestMeta(request),
    });

    return { body: record };
  });
}

module.exports = {
  registerMeasurementBookRoutes,
};
