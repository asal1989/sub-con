'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/backend/app');
const { loadEnv } = require('../src/backend/config/env');

async function main() {
  loadEnv();
  const server = http.createServer(createApp({ usePostgres: true }));
  await listen(server);

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const suffix = Date.now();
    const login = await request(baseUrl, 'POST', '/api/v1/auth/login', {
      email: 'admin@suncontracter.local',
      password: 'admin123',
    });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    const token = login.body.token;

    const subcontractor = await request(baseUrl, 'POST', '/api/v1/subcontractors', {
      subcontractorCode: `SC-DB-${suffix}`,
      companyName: `DB Electrical Works ${suffix}`,
      contactPerson: 'Ravi Kumar',
      mobileNumber: '9999999999',
      tradeCategory: 'Electrical',
      status: 'ACTIVE',
    }, token);
    assert.equal(subcontractor.status, 201, JSON.stringify(subcontractor.body));

    const project = await request(baseUrl, 'POST', '/api/v1/projects', {
      projectCode: `PRJ-DB-${suffix}`,
      name: `DB Tower ${suffix}`,
      budgetAmount: 50000000,
    }, token);
    assert.equal(project.status, 201, JSON.stringify(project.body));

    const workOrder = await request(baseUrl, 'POST', '/api/v1/work-orders', {
      workOrderCode: `WO-DB-${suffix}`,
      subcontractorId: subcontractor.body.id,
      projectId: project.body.id,
      scopeOfWork: 'Electrical first fix',
      retentionPercent: 5,
      gstPercent: 18,
      tdsPercent: 1,
      boqItems: [
        {
          itemCode: `ELEC-DB-${suffix}`,
          description: 'Conduit installation',
          unit: 'm',
          quantity: 1000,
          rate: 50,
        },
      ],
    }, token);
    assert.equal(workOrder.status, 201, JSON.stringify(workOrder.body));

    const mb = await request(baseUrl, 'POST', '/api/v1/measurement-books', {
      mbNumber: `MB-DB-${suffix}`,
      projectId: project.body.id,
      workOrderId: workOrder.body.id,
      subcontractorId: subcontractor.body.id,
      measurementDate: '2026-05-24',
      items: [
        {
          itemCode: `ELEC-DB-${suffix}`,
          completedQuantity: 200,
          unit: 'm',
          progressPercent: 20,
        },
      ],
    }, token);
    assert.equal(mb.status, 201, JSON.stringify(mb.body));

    await request(baseUrl, 'POST', `/api/v1/measurement-books/${mb.body.id}/submit`, {}, token);
    const approvedMb = await request(baseUrl, 'POST', `/api/v1/measurement-books/${mb.body.id}/approve`, {
      roleCode: 'PROJECT_MANAGER',
      comments: 'Verified in DB smoke test',
    }, token);
    assert.equal(approvedMb.body.status, 'APPROVED');

    const bill = await request(baseUrl, 'POST', '/api/v1/bills/generate', {
      billNumber: `BILL-DB-${suffix}`,
      billType: 'RA',
      workOrderId: workOrder.body.id,
      measurementBookIds: [mb.body.id],
      deductions: {
        retentionPercent: 5,
        tdsPercent: 1,
      },
    }, token);
    assert.equal(bill.status, 201, JSON.stringify(bill.body));
    assert.equal(bill.body.summary.netPayable, 11200);

    await request(baseUrl, 'POST', `/api/v1/bills/${bill.body.id}/submit`, {}, token);
    const approvedBill = await request(baseUrl, 'POST', `/api/v1/bills/${bill.body.id}/approve`, {
      roleCode: 'FINANCE_MANAGER',
      comments: 'Approved in DB smoke test',
    }, token);
    assert.equal(approvedBill.body.status, 'APPROVED');

    const payment = await request(baseUrl, 'POST', '/api/v1/payment-vouchers', {
      voucherNumber: `PV-DB-${suffix}`,
      billId: bill.body.id,
      subcontractorId: subcontractor.body.id,
      paymentMode: 'BANK_TRANSFER',
      paymentDate: '2026-05-25',
      paidAmount: 5000,
    }, token);
    assert.equal(payment.status, 201, JSON.stringify(payment.body));

    const document = await request(baseUrl, 'POST', '/api/v1/documents', {
      entityType: 'SUBCONTRACTOR',
      entityId: subcontractor.body.id,
      documentType: 'AGREEMENT',
      fileName: `agreement-${suffix}.txt`,
      expiryDate: '2026-05-25',
      contentBase64: Buffer.from('Agreement document').toString('base64'),
    }, token);
    assert.equal(document.status, 201, JSON.stringify(document.body));

    const downloaded = await request(baseUrl, 'GET', `/api/v1/documents/${document.body.id}/download`, undefined, token);
    assert.equal(downloaded.status, 200, JSON.stringify(downloaded.body));
    assert.equal(Buffer.from(downloaded.body.contentBase64, 'base64').toString('utf8'), 'Agreement document');

    const notifications = await request(baseUrl, 'GET', '/api/v1/notifications', undefined, token);
    assert.equal(notifications.status, 200, JSON.stringify(notifications.body));
    assert.ok(notifications.body.some((item) => item.id === 'outstanding-payable'));
    assert.ok(notifications.body.some((item) => item.entityType === 'DOCUMENT'));
    const firstUnread = notifications.body.find((item) => item.status === 'UNREAD');
    const readNotification = await request(baseUrl, 'POST', `/api/v1/notifications/${firstUnread.id}/read`, {}, token);
    assert.equal(readNotification.status, 200, JSON.stringify(readNotification.body));

    const billCsv = await rawRequest(baseUrl, 'GET', '/api/v1/reports/bill-register.csv', undefined, token);
    assert.equal(billCsv.status, 200, billCsv.text);
    assert.match(billCsv.text, /billNumber/);
    assert.match(billCsv.text, /BILL-/);

    const printView = await rawRequest(baseUrl, 'GET', `/api/v1/bills/${bill.body.id}/print`, undefined, token);
    assert.equal(printView.status, 200, printView.text);
    assert.match(printView.text, /print menu/);

    const auditLogs = await request(baseUrl, 'GET', '/api/v1/audit-logs', undefined, token);
    assert.equal(auditLogs.status, 200, JSON.stringify(auditLogs.body));
    assert.ok(auditLogs.body.some((log) => log.action === 'BILL_APPROVED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'PAYMENT_VOUCHER_CREATED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'DOCUMENT_UPLOADED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'DOCUMENT_DOWNLOADED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'NOTIFICATION_READ'));
    assert.ok(auditLogs.body.some((log) => log.action === 'BILL_REGISTER_EXPORTED'));
    assert.ok(auditLogs.body.some((log) => log.action === 'BILL_PRINT_VIEWED'));

    console.log('PASS PostgreSQL vertical slice');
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

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
