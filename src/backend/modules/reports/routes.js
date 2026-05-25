'use strict';

const { generateNotifications } = require('../notifications/notification-service');
const { requireAnyRole } = require('../../auth/rbac');
const { notFound } = require('../../common/http-error');
const { requestMeta, writeAudit } = require('../../audit/audit-service');
const { csvResponse, htmlResponse } = require('./export-utils');
const { pdfResponse } = require('./pdf-utils');

function registerReportRoutes(router, context) {
  const { store } = context;

  router.get('/api/v1/reports/bill-register', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const bills = (await store.all('bills')).filter((bill) => {
      const projectOk = !query.projectId || bill.projectId === query.projectId;
      const subcontractorOk = !query.subcontractorId || bill.subcontractorId === query.subcontractorId;
      return projectOk && subcontractorOk;
    });

    return {
      body: bills.map((bill) => ({
        billId: bill.id,
        billNumber: bill.billNumber,
        billType: bill.billType,
        projectId: bill.projectId,
        subcontractorId: bill.subcontractorId,
        grossAmount: bill.summary.grossAmount,
        gstAmount: bill.summary.gstAmount,
        totalDeductions: bill.summary.totalDeductions,
        netPayable: bill.summary.netPayable,
        status: bill.status,
        createdAt: bill.createdAt,
      })),
    };
  });

  router.get('/api/v1/reports/bill-register.csv', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const rows = await billRegisterRows(store, request.query);
    await auditExport(context, request, 'BILL_REGISTER_EXPORTED', { rows: rows.length });
    return csvResponse('bill-register.csv', rows);
  });

  router.get('/api/v1/reports/subcontractor-ledger', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const effectiveSubcontractorId = user.roleCode === 'SUBCONTRACTOR_PORTAL_USER'
      ? user.portalSubcontractorId
      : query.subcontractorId;
    const bills = await store.where('bills', (bill) => !effectiveSubcontractorId || bill.subcontractorId === effectiveSubcontractorId);
    const payments = await store.where('payments', (payment) => !effectiveSubcontractorId || payment.subcontractorId === effectiveSubcontractorId);

    const billEntries = bills.map((bill) => ({
      date: bill.approvedAt || bill.createdAt,
      reference: bill.billNumber,
      type: 'BILL',
      debitAmount: 0,
      creditAmount: bill.summary.netPayable,
      status: bill.status,
    }));

    const paymentEntries = payments.map((payment) => ({
      date: payment.paymentDate,
      reference: payment.voucherNumber,
      type: 'PAYMENT',
      debitAmount: payment.paidAmount,
      creditAmount: 0,
      status: payment.status,
    }));

    const entries = [...billEntries, ...paymentEntries].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    let balance = 0;
    const ledger = entries.map((entry) => {
      balance += entry.creditAmount - entry.debitAmount;
      return {
        ...entry,
        balance,
      };
    });

    return { body: ledger };
  });

  router.get('/api/v1/reports/subcontractor-ledger.csv', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'PROJECT_MANAGER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const rows = await ledgerRows(store, request.query);
    await auditExport(context, request, 'SUBCONTRACTOR_LEDGER_EXPORTED', { rows: rows.length });
    return csvResponse('subcontractor-ledger.csv', rows);
  });

  router.get('/api/v1/reports/deductions.csv', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const bills = await store.all('bills');
    const rows = bills.map((bill) => ({
      billNumber: bill.billNumber,
      retentionAmount: bill.summary.retentionAmount,
      advanceRecovery: bill.summary.mobilizationAdvanceRecovery,
      materialRecovery: bill.summary.materialRecovery,
      penaltyDeduction: bill.summary.penaltyDeduction,
      tdsAmount: bill.summary.tdsAmount,
      totalDeductions: bill.summary.totalDeductions,
      status: bill.status,
    }));
    await auditExport(context, request, 'DEDUCTION_SUMMARY_EXPORTED', { rows: rows.length });
    return csvResponse('deduction-summary.csv', rows);
  });

  router.get('/api/v1/reports/gst.csv', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const rows = (await store.all('bills')).map((bill) => ({
      billNumber: bill.billNumber,
      billType: bill.billType,
      grossAmount: bill.summary.grossAmount,
      gstAmount: bill.summary.gstAmount,
      status: bill.status,
      approvedAt: bill.approvedAt || '',
    }));
    await auditExport(context, request, 'GST_REPORT_EXPORTED', { rows: rows.length });
    return csvResponse('gst-report.csv', rows);
  });

  router.get('/api/v1/reports/tds.csv', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const rows = (await store.all('bills')).map((bill) => ({
      billNumber: bill.billNumber,
      billType: bill.billType,
      grossAmount: bill.summary.grossAmount,
      tdsPercent: bill.summary.tdsPercent,
      tdsAmount: bill.summary.tdsAmount,
      status: bill.status,
      approvedAt: bill.approvedAt || '',
    }));
    await auditExport(context, request, 'TDS_REPORT_EXPORTED', { rows: rows.length });
    return csvResponse('tds-report.csv', rows);
  });

  router.get('/api/v1/reports/work-order-utilization.csv', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'FINANCE_MANAGER']);
    const [workOrders, bills] = await Promise.all([store.all('workOrders'), store.all('bills')]);
    const rows = workOrders.map((workOrder) => {
      const billed = bills
        .filter((bill) => bill.workOrderId === workOrder.id)
        .reduce((total, bill) => total + bill.summary.grossAmount, 0);
      return {
        workOrderCode: workOrder.workOrderCode,
        projectId: workOrder.projectId,
        subcontractorId: workOrder.subcontractorId,
        revisedValue: workOrder.revisedValue,
        billedAmount: billed,
        balanceAmount: workOrder.revisedValue - billed,
        utilizationPercent: workOrder.revisedValue ? Math.round((billed / workOrder.revisedValue) * 10000) / 100 : 0,
      };
    });
    await auditExport(context, request, 'WORK_ORDER_UTILIZATION_EXPORTED', { rows: rows.length });
    return csvResponse('work-order-utilization.csv', rows);
  });

  router.get('/api/v1/reports/payment-aging.csv', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const [bills, payments] = await Promise.all([store.all('bills'), store.all('payments')]);
    const rows = bills.filter((bill) => bill.status === 'APPROVED').map((bill) => {
      const paid = payments.filter((payment) => payment.billId === bill.id).reduce((total, payment) => total + payment.paidAmount, 0);
      const outstanding = bill.summary.netPayable - paid;
      const ageDays = bill.approvedAt ? Math.max(0, Math.floor((Date.now() - new Date(bill.approvedAt).getTime()) / (1000 * 60 * 60 * 24))) : '';
      return {
        billNumber: bill.billNumber,
        subcontractorId: bill.subcontractorId,
        approvedAt: bill.approvedAt || '',
        netPayable: bill.summary.netPayable,
        paidAmount: paid,
        outstanding,
        ageDays,
      };
    });
    await auditExport(context, request, 'PAYMENT_AGING_EXPORTED', { rows: rows.length });
    return csvResponse('payment-aging.csv', rows);
  });

  router.get('/api/v1/bills/:id/print', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const bill = await store.find('bills', request.params.id);
    if (!bill) {
      throw notFound('Bill not found');
    }
    const [project, subcontractor, workOrder] = await Promise.all([
      store.find('projects', bill.projectId),
      store.find('subcontractors', bill.subcontractorId),
      store.find('workOrders', bill.workOrderId),
    ]);
    await auditExport(context, request, 'BILL_PRINT_VIEWED', { billNumber: bill.billNumber });
    return htmlResponse(renderBillHtml({ bill, project, subcontractor, workOrder }));
  });

  router.get('/api/v1/bills/:id/pdf', async (request) => {
    requireAnyRole(request.user, ['ADMIN', 'PROJECT_MANAGER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const bill = await store.find('bills', request.params.id);
    if (!bill || (request.user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' && bill.subcontractorId !== request.user.portalSubcontractorId)) {
      throw notFound('Bill not found');
    }
    const [project, subcontractor] = await Promise.all([
      store.find('projects', bill.projectId),
      store.find('subcontractors', bill.subcontractorId),
    ]);
    return pdfResponse(`${bill.billNumber}.pdf`, `Bill ${bill.billNumber}`, [
      `Project: ${project?.name || bill.projectId}`,
      `Subcontractor: ${subcontractor?.companyName || bill.subcontractorId}`,
      `Type: ${bill.billType}`,
      `Status: ${bill.status}`,
      `Gross: ${bill.summary.grossAmount}`,
      `GST: ${bill.summary.gstAmount}`,
      `Deductions: ${bill.summary.totalDeductions}`,
      `Net Payable: ${bill.summary.netPayable}`,
      ...bill.items.map((item) => `${item.itemCode} ${item.description}: ${item.currentBilledQuantity} @ ${item.rate}`),
    ]);
  });

  router.get('/api/v1/dashboard/summary', async ({ user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'SITE_ENGINEER', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const bills = await store.all('bills');
    const payments = await store.all('payments');
    const totalLiabilities = bills
      .filter((bill) => bill.status === 'APPROVED')
      .reduce((total, bill) => total + bill.summary.netPayable, 0);
    const totalPaid = payments.reduce((total, payment) => total + payment.paidAmount, 0);

    return {
      body: {
        subcontractors: await store.count('subcontractors'),
        projects: await store.count('projects'),
        workOrders: await store.count('workOrders'),
        pendingBills: bills.filter((bill) => bill.status === 'SUBMITTED').length,
        approvedBills: bills.filter((bill) => bill.status === 'APPROVED').length,
        totalLiabilities,
        totalPaid,
        outstandingPayable: totalLiabilities - totalPaid,
        unreadNotifications: user ? (await generateNotifications(store, user)).filter((item) => item.status === 'UNREAD').length : 0,
      },
    };
  });
}

async function billRegisterRows(store, query = {}) {
  const bills = (await store.all('bills')).filter((bill) => {
    const projectOk = !query.projectId || bill.projectId === query.projectId;
    const subcontractorOk = !query.subcontractorId || bill.subcontractorId === query.subcontractorId;
    return projectOk && subcontractorOk;
  });
  return bills.map((bill) => ({
    billNumber: bill.billNumber,
    billType: bill.billType,
    projectId: bill.projectId,
    subcontractorId: bill.subcontractorId,
    grossAmount: bill.summary.grossAmount,
    gstAmount: bill.summary.gstAmount,
    totalDeductions: bill.summary.totalDeductions,
    netPayable: bill.summary.netPayable,
    status: bill.status,
    createdAt: bill.createdAt,
  }));
}

async function ledgerRows(store, query = {}) {
  const bills = await store.where('bills', (bill) => !query.subcontractorId || bill.subcontractorId === query.subcontractorId);
  const payments = await store.where('payments', (payment) => !query.subcontractorId || payment.subcontractorId === query.subcontractorId);
  const entries = [
    ...bills.map((bill) => ({
      date: bill.approvedAt || bill.createdAt,
      reference: bill.billNumber,
      type: 'BILL',
      debitAmount: 0,
      creditAmount: bill.summary.netPayable,
      status: bill.status,
    })),
    ...payments.map((payment) => ({
      date: payment.paymentDate,
      reference: payment.voucherNumber,
      type: 'PAYMENT',
      debitAmount: payment.paidAmount,
      creditAmount: 0,
      status: payment.status,
    })),
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  let balance = 0;
  return entries.map((entry) => {
    balance += entry.creditAmount - entry.debitAmount;
    return { ...entry, balance };
  });
}

async function auditExport(context, request, action, afterData) {
  await writeAudit(context, {
    user: request.user,
    action,
    entityType: 'REPORT_EXPORT',
    entityId: null,
    afterData,
    ...requestMeta(request),
  });
}

function renderBillHtml({ bill, project, subcontractor, workOrder }) {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(bill.billNumber)}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 32px; color: #17202a; }
    h1 { margin: 0 0 4px; }
    .muted { color: #64748b; }
    .header { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #0f766e; padding-bottom: 16px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
    .box { border: 1px solid #d9e1ea; border-radius: 8px; padding: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { border: 1px solid #d9e1ea; padding: 8px; text-align: left; font-size: 13px; }
    th { background: #eef3f8; }
    .totals { width: 360px; margin-left: auto; margin-top: 18px; }
    .print { margin-bottom: 18px; }
    @media print { .print { display: none; } body { margin: 16px; } }
  </style>
</head>
<body>
  <p class="print muted">Use your browser's print menu (Ctrl/Cmd+P) to print or save as PDF.</p>
  <div class="header">
    <div>
      <h1>${escapeHtml(bill.billNumber)}</h1>
      <div class="muted">${escapeHtml(bill.billType)} Bill</div>
    </div>
    <div>
      <strong>Status:</strong> ${escapeHtml(bill.status)}<br>
      <strong>Created:</strong> ${escapeHtml(String(bill.createdAt || '').slice(0, 10))}
    </div>
  </div>
  <section class="grid">
    <div class="box"><strong>Project</strong><br>${escapeHtml(project?.name || bill.projectId)}</div>
    <div class="box"><strong>Subcontractor</strong><br>${escapeHtml(subcontractor?.companyName || bill.subcontractorId)}</div>
    <div class="box"><strong>Work Order</strong><br>${escapeHtml(workOrder?.workOrderCode || bill.workOrderId)}</div>
  </section>
  <table>
    <thead>
      <tr><th>Item</th><th>Description</th><th>Previous</th><th>Current</th><th>Cumulative</th><th>Balance</th><th>Rate</th><th>Taxable</th><th>GST</th><th>Total</th></tr>
    </thead>
    <tbody>
      ${bill.items.map((item) => `<tr><td>${escapeHtml(item.itemCode)}</td><td>${escapeHtml(item.description)}</td><td>${item.previousBilledQuantity}</td><td>${item.currentBilledQuantity}</td><td>${item.cumulativeBilledQuantity}</td><td>${item.balanceQuantity}</td><td>${item.rate}</td><td>${item.taxableAmount}</td><td>${item.gstAmount}</td><td>${item.totalAmount}</td></tr>`).join('')}
    </tbody>
  </table>
  <table class="totals">
    <tbody>
      <tr><th>Gross</th><td>${bill.summary.grossAmount}</td></tr>
      <tr><th>GST</th><td>${bill.summary.gstAmount}</td></tr>
      <tr><th>Retention</th><td>${bill.summary.retentionAmount}</td></tr>
      <tr><th>TDS</th><td>${bill.summary.tdsAmount}</td></tr>
      <tr><th>Total Deductions</th><td>${bill.summary.totalDeductions}</td></tr>
      <tr><th>Net Payable</th><td>${bill.summary.netPayable}</td></tr>
    </tbody>
  </table>
</body>
</html>`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

module.exports = {
  registerReportRoutes,
};
