'use strict';

const { nextCode } = require('../../common/id');
const { notFound } = require('../../common/http-error');
const { requireFields } = require('../../common/validation');
const { requireAnyRole } = require('../../auth/rbac');
const { requestMeta, writeAudit } = require('../../audit/audit-service');

function registerProjectRoutes(router, context) {
  const { store, now, createId } = context;

  router.get('/api/v1/projects', async ({ user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'SITE_ENGINEER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    return { body: await store.all('projects') };
  });

  router.post('/api/v1/projects', async (request) => {
    const { body, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER']);
    requireFields(body, ['name']);
    const count = await store.count('projects');

    const record = {
      id: createId(),
      projectCode: body.projectCode || nextCode('PRJ', count),
      name: body.name,
      clientName: body.clientName || null,
      startDate: body.startDate || null,
      endDate: body.endDate || null,
      budgetAmount: Number(body.budgetAmount || 0),
      status: body.status || 'ACTIVE',
      siteLocations: body.siteLocations || [],
      workPackages: body.workPackages || [],
      assignedSubcontractors: [],
      createdAt: now(),
      updatedAt: now(),
    };

    const created = await store.insert('projects', record);
    await writeAudit(context, {
      user,
      action: 'PROJECT_CREATED',
      entityType: 'PROJECT',
      entityId: created.id,
      afterData: created,
      ...requestMeta(request),
    });
    return { status: 201, body: created };
  });

  router.post('/api/v1/projects/:projectId/assign-subcontractor', async (request) => {
    const { params, body, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER']);
    requireFields(body, ['subcontractorId']);

    const project = await store.find('projects', params.projectId);
    if (!project) {
      throw notFound('Project not found');
    }

    const subcontractor = await store.find('subcontractors', body.subcontractorId);
    if (!subcontractor) {
      throw notFound('Subcontractor not found');
    }

    const assignment = {
      id: createId(),
      subcontractorId: body.subcontractorId,
      workPackageId: body.workPackageId || null,
      scopeOfWork: body.scopeOfWork || '',
      assignedAt: now(),
    };

    project.assignedSubcontractors = project.assignedSubcontractors || [];
    project.assignedSubcontractors.push(assignment);
    await store.update('projects', project.id, project);
    await writeAudit(context, {
      user,
      action: 'SUBCONTRACTOR_ASSIGNED',
      entityType: 'PROJECT',
      entityId: project.id,
      afterData: assignment,
      ...requestMeta(request),
    });
    return { body: assignment };
  });
}

module.exports = {
  registerProjectRoutes,
};
