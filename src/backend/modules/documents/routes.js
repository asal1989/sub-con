'use strict';

const path = require('node:path');
const { requireAnyRole } = require('../../auth/rbac');
const { badRequest, notFound } = require('../../common/http-error');
const { requireFields } = require('../../common/validation');
const { requestMeta, writeAudit } = require('../../audit/audit-service');
const { readDocumentFile, saveDocumentFile } = require('./document-storage');

function registerDocumentRoutes(router, context) {
  const { store, createId, now } = context;

  router.get('/api/v1/documents', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const records = (await store.all('documents')).filter((doc) => {
      const portalOk = user.roleCode !== 'SUBCONTRACTOR_PORTAL_USER' || (doc.entityType === 'SUBCONTRACTOR' && doc.entityId === user.portalSubcontractorId);
      const entityOk = !query.entityType || doc.entityType === query.entityType;
      const entityIdOk = !query.entityId || doc.entityId === query.entityId;
      const typeOk = !query.documentType || doc.documentType === query.documentType;
      return portalOk && entityOk && entityIdOk && typeOk;
    });
    return { body: records };
  });

  router.post('/api/v1/documents', async (request) => {
    const { body, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    requireFields(body, ['entityType', 'entityId', 'documentType', 'fileName', 'contentBase64']);

    const extension = path.extname(body.fileName || '').toLowerCase();
    const storageKey = `${createId()}${extension}`;
    const currentVersions = (await store.where('documents', (doc) =>
      doc.entityType === body.entityType &&
      doc.entityId === body.entityId &&
      doc.documentType === body.documentType &&
      doc.fileName === body.fileName
    ));

    const record = {
      id: createId(),
      entityType: body.entityType,
      entityId: body.entityId,
      documentType: body.documentType,
      fileName: body.fileName,
      storageKey,
      versionNumber: currentVersions.length + 1,
      expiryDate: body.expiryDate || null,
      uploadedBy: user.id,
      uploadedAt: now(),
      isCurrent: true,
    };

    await saveDocumentFile({ storageKey, contentBase64: body.contentBase64 });
    const created = await store.insert('documents', record);
    await writeAudit(context, {
      user,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'DOCUMENT',
      entityId: created.id,
      afterData: created,
      ...requestMeta(request),
    });

    return { status: 201, body: created };
  });

  router.get('/api/v1/documents/:id/download', async (request) => {
    const { params, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const document = await store.find('documents', params.id);
    if (!document) {
      throw notFound('Document not found');
    }
    if (user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' && (document.entityType !== 'SUBCONTRACTOR' || document.entityId !== user.portalSubcontractorId)) {
      throw notFound('Document not found');
    }

    let content;
    try {
      content = await readDocumentFile(document.storageKey);
    } catch (error) {
      throw badRequest('Document file is missing from local storage');
    }

    await writeAudit(context, {
      user,
      action: 'DOCUMENT_DOWNLOADED',
      entityType: 'DOCUMENT',
      entityId: document.id,
      afterData: { fileName: document.fileName, documentType: document.documentType },
      ...requestMeta(request),
    });

    return {
      body: {
        fileName: document.fileName,
        documentType: document.documentType,
        contentBase64: content.toString('base64'),
      },
    };
  });

  router.get('/api/v1/documents/:id/preview', async (request) => {
    const { params, user } = request;
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const document = await store.find('documents', params.id);
    if (!document) {
      throw notFound('Document not found');
    }
    if (user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' && (document.entityType !== 'SUBCONTRACTOR' || document.entityId !== user.portalSubcontractorId)) {
      throw notFound('Document not found');
    }

    let content;
    try {
      content = await readDocumentFile(document.storageKey);
    } catch (error) {
      throw badRequest('Document file is missing from local storage');
    }

    const extension = path.extname(document.fileName || '').toLowerCase();
    const base64 = content.toString('base64');
    const mime = extension === '.pdf' ? 'application/pdf' : ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extension) ? imageMime(extension) : '';
    const preview = mime
      ? `<${mime === 'application/pdf' ? 'iframe' : 'img'} src="data:${mime};base64,${base64}" ${mime === 'application/pdf' ? 'style="width:100%;height:90vh;border:0"' : 'style="max-width:100%;height:auto"'}></${mime === 'application/pdf' ? 'iframe' : 'img'}>`
      : ['.txt', '.csv', '.json', '.log'].includes(extension)
        ? `<pre style="white-space:pre-wrap;border:1px solid #d7dee8;padding:12px;border-radius:8px">${escapeHtml(content.toString('utf8').slice(0, 50000))}</pre>`
        : ['.doc', '.docx', '.xls', '.xlsx'].includes(extension)
          ? `<section style="border:1px solid #d7dee8;padding:12px;border-radius:8px"><strong>Office document preview</strong><p>This file type is registered for secure preview metadata. Download to open the full Word/Excel file.</p><ul><li>File: ${escapeHtml(document.fileName)}</li><li>Type: ${escapeHtml(document.documentType)}</li><li>Version: ${document.versionNumber}</li><li>Expiry: ${document.expiryDate || '-'}</li></ul></section>`
      : `<p>Preview is available for PDF and image files. Download this document to view it.</p>`;
    return {
      body: `<!doctype html><html><head><meta charset="utf-8"><title>${document.fileName}</title><style>body{font-family:Arial,sans-serif;margin:20px;color:#17202a}.toolbar{margin-bottom:14px}</style></head><body><div class="toolbar"><span>Use your browser's print menu (Ctrl/Cmd+P) to print or save as PDF.</span></div><h1>${document.fileName}</h1>${preview}</body></html>`,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    };
  });
}

function imageMime(extension) {
  return extension === '.jpg' || extension === '.jpeg' ? 'image/jpeg' : `image/${extension.slice(1)}`;
}

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

module.exports = {
  registerDocumentRoutes,
};
