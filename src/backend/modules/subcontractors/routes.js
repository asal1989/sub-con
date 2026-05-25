'use strict';

const { nextCode } = require('../../common/id');
const { notFound } = require('../../common/http-error');
const { requireFields } = require('../../common/validation');
const { requireAnyRole } = require('../../auth/rbac');
const { requestMeta, writeAudit } = require('../../audit/audit-service');

function registerSubcontractorRoutes(router, context) {
  const { store, now, createId } = context;

  router.get('/api/v1/subcontractors', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const search = (query.search || '').toLowerCase();
    const records = (await store.all('subcontractors')).filter((subcontractor) => {
      const matchesSearch = !search ||
        subcontractor.companyName.toLowerCase().includes(search) ||
        subcontractor.subcontractorCode.toLowerCase().includes(search);
      const matchesStatus = !query.status || subcontractor.status === query.status;
      const matchesTrade = !query.tradeCategory || subcontractor.tradeCategory === query.tradeCategory;
      return matchesSearch && matchesStatus && matchesTrade;
    });

    return { body: records };
  });

  router.post('/api/v1/subcontractors', async (request) => {
    const { body, user } = request;
    requireAnyRole(user, ['ADMIN']);
    requireFields(body, ['companyName', 'contactPerson', 'mobileNumber', 'tradeCategory']);
    const count = await store.count('subcontractors');

    const record = {
      id: createId(),
      subcontractorCode: body.subcontractorCode || nextCode('SC', count),
      companyName: body.companyName,
      contactPerson: body.contactPerson,
      mobileNumber: body.mobileNumber,
      email: body.email || null,
      gstNumber: body.gstNumber || null,
      panNumber: body.panNumber || null,
      address: body.address || {},
      bankDetails: body.bankDetails || {},
      tradeCategory: body.tradeCategory,
      contractStartDate: body.contractStartDate || null,
      contractEndDate: body.contractEndDate || null,
      status: body.status || 'ACTIVE',
      createdAt: now(),
      updatedAt: now(),
    };

    const created = await store.insert('subcontractors', record);
    await writeAudit(context, {
      user,
      action: 'SUBCONTRACTOR_CREATED',
      entityType: 'SUBCONTRACTOR',
      entityId: created.id,
      afterData: created,
      ...requestMeta(request),
    });
    return { status: 201, body: created };
  });

  router.get('/api/v1/subcontractors/:id', async ({ params, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    if (user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' && params.id !== user.portalSubcontractorId) {
      throw notFound('Subcontractor not found');
    }
    const record = await store.find('subcontractors', params.id);
    if (!record) {
      throw notFound('Subcontractor not found');
    }
    return { body: record };
  });

  router.patch('/api/v1/subcontractors/:id', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN']);
    const before = await store.find('subcontractors', params.id);
    const record = await store.update('subcontractors', params.id, {
      ...body,
      updatedAt: now(),
    });
    if (!record) {
      throw notFound('Subcontractor not found');
    }
    await writeAudit(context, {
      user,
      action: 'SUBCONTRACTOR_UPDATED',
      entityType: 'SUBCONTRACTOR',
      entityId: record.id,
      beforeData: before,
      afterData: record,
      ...requestMeta(request),
    });
    return { body: record };
  });
}

module.exports = {
  registerSubcontractorRoutes,
};
