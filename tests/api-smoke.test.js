'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/backend/app');
const { createInMemoryStore } = require('../src/backend/data/in-memory-store');

async function testApiVerticalSlice() {
  const server = http.createServer(createApp({ forceMemory: true, store: createInMemoryStore({
    roles: [
      { id: 'role-admin', code: 'ADMIN', name: 'Admin' },
      { id: 'role-portal', code: 'SUBCONTRACTOR_PORTAL_USER', name: 'Subcontractor Portal User' },
    ],
    users: [{
      id: 'user-admin',
      roleId: 'role-admin',
      fullName: 'ERP Admin',
      email: 'admin@suncontracter.local',
      passwordHash: 'pbkdf2:sha256:210000:HLH3OiCsQqxzaAu1LlKlUw:ZeUK-Ul0Dq3MesREkSVZwOg6xvQ-5OwtLVwVFF5paJQ',
      roleCode: 'ADMIN',
      roleName: 'Admin',
      isActive: true,
    }],
    rolePermissions: [],
  }) }));
  await listen(server);

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const login = await request(baseUrl, 'POST', '/api/v1/auth/login', {
      email: 'admin@suncontracter.local',
      password: 'admin123',
    });
    const token = login.body.token;

    const health = await request(baseUrl, 'GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');

    const subcontractor = await request(baseUrl, 'POST', '/api/v1/subcontractors', {
      companyName: 'Apex Electrical Works',
      contactPerson: 'Ravi Kumar',
      mobileNumber: '9999999999',
      email: 'ravi@example.com',
      gstNumber: '29ABCDE1234F1Z5',
      panNumber: 'ABCDE1234F',
      tradeCategory: 'Electrical',
      contractStartDate: '2026-04-01',
      contractEndDate: '2027-03-31',
    }, token);
    assert.equal(subcontractor.status, 201);

    const project = await request(baseUrl, 'POST', '/api/v1/projects', {
      name: 'Tower A Construction',
      clientName: 'Sun Realty',
      budgetAmount: 50000000,
    }, token);
    assert.equal(project.status, 201);

    const assignment = await request(
      baseUrl,
      'POST',
      `/api/v1/projects/${project.body.id}/assign-subcontractor`,
      {
        subcontractorId: subcontractor.body.id,
        scopeOfWork: 'Electrical conduit and cable work',
      },
      token
    );
    assert.equal(assignment.status, 200);

    const workOrder = await request(baseUrl, 'POST', '/api/v1/work-orders', {
      subcontractorId: subcontractor.body.id,
      projectId: project.body.id,
      scopeOfWork: 'Electrical first fix',
      retentionPercent: 5,
      gstPercent: 18,
      tdsPercent: 1,
      boqItems: [
        {
          itemCode: 'ELEC-001',
          description: 'Conduit installation',
          unit: 'm',
          quantity: 1000,
          rate: 50,
        },
      ],
    }, token);
    assert.equal(workOrder.status, 201);

    const mb = await request(baseUrl, 'POST', '/api/v1/measurement-books', {
      projectId: project.body.id,
      workOrderId: workOrder.body.id,
      subcontractorId: subcontractor.body.id,
      measurementDate: '2026-05-24',
      items: [
        {
          itemCode: 'ELEC-001',
          completedQuantity: 200,
          unit: 'm',
          progressPercent: 20,
          latitude: 28.6139,
          longitude: 77.209,
          photoIds: ['photo-1'],
        },
      ],
    }, token);
    assert.equal(mb.status, 201);

    const submittedMb = await request(baseUrl, 'POST', `/api/v1/measurement-books/${mb.body.id}/submit`, {}, token);
    assert.equal(submittedMb.body.status, 'SUBMITTED');

    const approvedMb = await request(baseUrl, 'POST', `/api/v1/measurement-books/${mb.body.id}/approve`, {
      roleCode: 'PROJECT_MANAGER',
      comments: 'Verified on site',
    }, token);
    assert.equal(approvedMb.body.status, 'APPROVED');

    const bill = await request(baseUrl, 'POST', '/api/v1/bills/generate', {
      billType: 'RA',
      workOrderId: workOrder.body.id,
      measurementBookIds: [mb.body.id],
      deductions: {
        retentionPercent: 5,
        tdsPercent: 1,
      },
    }, token);
    assert.equal(bill.status, 201);
    assert.equal(bill.body.summary.grossAmount, 10000);
    assert.equal(bill.body.summary.netPayable, 11200);

    const submittedBill = await request(baseUrl, 'POST', `/api/v1/bills/${bill.body.id}/submit`, {}, token);
    assert.equal(submittedBill.body.status, 'SUBMITTED');

    const approvedBill = await request(baseUrl, 'POST', `/api/v1/bills/${bill.body.id}/approve`, {
      roleCode: 'FINANCE_MANAGER',
      comments: 'Approved for payment',
    }, token);
    assert.equal(approvedBill.body.status, 'APPROVED');

    const payment = await request(baseUrl, 'POST', '/api/v1/payment-vouchers', {
      billId: bill.body.id,
      subcontractorId: subcontractor.body.id,
      paymentMode: 'BANK_TRANSFER',
      paymentDate: '2026-05-25',
      paidAmount: 5000,
      bankReference: 'UTR123',
    }, token);
    assert.equal(payment.status, 201);

    const document = await request(baseUrl, 'POST', '/api/v1/documents', {
      entityType: 'SUBCONTRACTOR',
      entityId: subcontractor.body.id,
      documentType: 'AGREEMENT',
      fileName: 'agreement.txt',
      expiryDate: '2026-05-25',
      contentBase64: Buffer.from('Agreement document').toString('base64'),
    }, token);
    assert.equal(document.status, 201);
    assert.equal(document.body.versionNumber, 1);

    const downloaded = await request(baseUrl, 'GET', `/api/v1/documents/${document.body.id}/download`, undefined, token);
    assert.equal(Buffer.from(downloaded.body.contentBase64, 'base64').toString('utf8'), 'Agreement document');

    const notifications = await request(baseUrl, 'GET', '/api/v1/notifications', undefined, token);
    assert.ok(notifications.body.some((item) => item.id === 'outstanding-payable'));
    assert.ok(notifications.body.some((item) => item.entityType === 'DOCUMENT'));
    const firstUnread = notifications.body.find((item) => item.status === 'UNREAD');
    const readNotification = await request(baseUrl, 'POST', `/api/v1/notifications/${firstUnread.id}/read`, {}, token);
    assert.equal(readNotification.status, 200);

    const billCsv = await rawRequest(baseUrl, 'GET', '/api/v1/reports/bill-register.csv', undefined, token);
    assert.equal(billCsv.status, 200);
    assert.match(billCsv.text, /billNumber/);
    assert.match(billCsv.text, /BILL-/);

    const printView = await rawRequest(baseUrl, 'GET', `/api/v1/bills/${bill.body.id}/print`, undefined, token);
    assert.equal(printView.status, 200);
    assert.match(printView.text, /print menu/);

    const billPdf = await rawRequest(baseUrl, 'GET', `/api/v1/bills/${bill.body.id}/pdf`, undefined, token);
    assert.equal(billPdf.status, 200);
    assert.match(billPdf.text, /%PDF/);

    const voucherPdf = await rawRequest(baseUrl, 'GET', `/api/v1/payment-vouchers/${payment.body.id}/pdf`, undefined, token);
    assert.equal(voucherPdf.status, 200);
    assert.match(voucherPdf.text, /%PDF/);

    const aging = await request(baseUrl, 'GET', '/api/v1/finance/payment-aging', undefined, token);
    assert.equal(aging.status, 200);
    assert.equal(aging.body.buckets['0-30'], 6200);

    const vendorProfile = await request(baseUrl, 'GET', `/api/v1/finance/subcontractors/${subcontractor.body.id}/profile`, undefined, token);
    assert.equal(vendorProfile.status, 200);
    assert.equal(vendorProfile.body.summary.balance, 6200);

    const ledgerPdf = await rawRequest(baseUrl, 'GET', `/api/v1/finance/subcontractors/${subcontractor.body.id}/ledger/pdf`, undefined, token);
    assert.equal(ledgerPdf.status, 200);
    assert.match(ledgerPdf.text, /%PDF/);

    const preview = await rawRequest(baseUrl, 'GET', `/api/v1/documents/${document.body.id}/preview`, undefined, token);
    assert.equal(preview.status, 200);
    assert.match(preview.text, /Agreement document/);

    const permissions = await request(baseUrl, 'GET', '/api/v1/admin/permissions', undefined, token);
    assert.equal(permissions.status, 200);
    assert.ok(permissions.body.some((item) => item.role === 'ADMIN'));

    const permissionUpdate = await request(baseUrl, 'PATCH', '/api/v1/admin/permissions/ADMIN', {
      permissions: ['Everything', 'Audit'],
    }, token);
    assert.equal(permissionUpdate.status, 200);
    assert.deepEqual(permissionUpdate.body.permissions, ['Everything', 'Audit']);

    const createdUser = await request(baseUrl, 'POST', '/api/v1/admin/users', {
      fullName: 'Vendor Portal',
      email: 'ravi@example.com',
      roleCode: 'SUBCONTRACTOR_PORTAL_USER',
      password: 'vendor123',
    }, token);
    assert.equal(createdUser.status, 201);
    assert.equal(createdUser.body.roleCode, 'SUBCONTRACTOR_PORTAL_USER');

    const ocr = await request(baseUrl, 'POST', '/api/v1/ai/invoice-ocr', {
      fileName: 'INV-001.pdf',
      text: 'Invoice No INV-001 Vendor Apex Electrical Works Date 2026-05-24 Taxable 100 GST 18 Net 118',
    }, token);
    assert.equal(ocr.status, 200);
    assert.equal(ocr.body.extractedFields.invoiceNumber, 'INV-001');

    const risk = await request(baseUrl, 'GET', '/api/v1/ai/risk-summary', undefined, token);
    assert.equal(risk.status, 200);

    const passwordChange = await request(baseUrl, 'POST', '/api/v1/auth/change-password', {
      currentPassword: 'admin123',
      newPassword: 'admin4567',
    }, token);
    assert.equal(passwordChange.status, 200);

    const relogin = await request(baseUrl, 'POST', '/api/v1/auth/login', {
      email: 'admin@suncontracter.local',
      password: 'admin4567',
    });
    assert.equal(relogin.status, 200);

    const dashboard = await request(baseUrl, 'GET', '/api/v1/dashboard/summary', undefined, token);
    assert.equal(dashboard.body.subcontractors, 1);
    assert.equal(dashboard.body.pendingBills, 0);
    assert.equal(dashboard.body.approvedBills, 1);
    assert.equal(dashboard.body.outstandingPayable, 6200);

    const auditLogs = await request(baseUrl, 'GET', '/api/v1/audit-logs', undefined, token);
    assert.ok(auditLogs.body.some((log) => log.action === 'BILL_APPROVED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'PAYMENT_VOUCHER_CREATED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'DOCUMENT_UPLOADED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'DOCUMENT_DOWNLOADED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'NOTIFICATION_READ'));
    assert.ok(auditLogs.body.some((log) => log.action === 'BILL_REGISTER_EXPORTED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'BILL_PRINT_VIEWED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'PASSWORD_CHANGED'));
  } finally {
    await close(server);
  }
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

async function request(baseUrl, method, path, body, token) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const responseBody = await response.json();
  return {
    status: response.status,
    body: responseBody,
  };
}

async function rawRequest(baseUrl, method, path, body, token) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: response.status,
    text: await response.text(),
  };
}

module.exports = {
  testApiVerticalSlice,
};
