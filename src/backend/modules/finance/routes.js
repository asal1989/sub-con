'use strict';

const { requireAnyRole } = require('../../auth/rbac');
const { notFound } = require('../../common/http-error');
const { htmlResponse } = require('../reports/export-utils');
const { pdfResponse } = require('../reports/pdf-utils');

function registerFinanceRoutes(router, context) {
  const { store } = context;

  router.get('/api/v1/finance/payment-aging', async ({ user }) => {
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const rows = await paymentAgingRows(store);
    const buckets = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    for (const row of rows) {
      buckets[row.bucket] += row.outstanding;
    }
    return { body: { buckets, rows } };
  });

  router.get('/api/v1/finance/subcontractors/:id/profile', async ({ params, user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const subcontractorId = user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' ? user.portalSubcontractorId : params.id;
    const subcontractor = await store.find('subcontractors', subcontractorId);
    if (!subcontractor) {
      throw notFound('Subcontractor not found');
    }
    const [bills, payments, documents, workOrders] = await Promise.all([
      store.where('bills', (bill) => bill.subcontractorId === subcontractorId),
      store.where('payments', (payment) => payment.subcontractorId === subcontractorId),
      store.where('documents', (doc) => doc.entityType === 'SUBCONTRACTOR' && doc.entityId === subcontractorId),
      store.where('workOrders', (wo) => wo.subcontractorId === subcontractorId),
    ]);
    const billed = bills.reduce((total, bill) => total + Number(bill.summary?.netPayable || 0), 0);
    const paid = payments.reduce((total, payment) => total + Number(payment.paidAmount || 0), 0);
    return {
      body: {
        subcontractor,
        summary: { billed, paid, balance: billed - paid, workOrders: workOrders.length, bills: bills.length, documents: documents.length },
        bills,
        payments,
        documents,
        workOrders,
      },
    };
  });

  router.get('/api/v1/finance/subcontractors/:id/ledger/print', async ({ params, user }) => {
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const subcontractorId = user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' ? user.portalSubcontractorId : params.id;
    const subcontractor = await store.find('subcontractors', subcontractorId);
    if (!subcontractor) {
      throw notFound('Subcontractor not found');
    }
    const rows = await ledgerRows(store, subcontractorId);
    return htmlResponse(printHtml(`Ledger - ${subcontractor.companyName}`, ['Date', 'Reference', 'Type', 'Debit', 'Credit', 'Balance'], rows.map((row) => [
      row.date, row.reference, row.type, row.debitAmount, row.creditAmount, row.balance,
    ])));
  });

  router.get('/api/v1/finance/subcontractors/:id/ledger/pdf', async ({ params, user }) => {
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const subcontractorId = user.roleCode === 'SUBCONTRACTOR_PORTAL_USER' ? user.portalSubcontractorId : params.id;
    const subcontractor = await store.find('subcontractors', subcontractorId);
    if (!subcontractor) {
      throw notFound('Subcontractor not found');
    }
    const rows = await ledgerRows(store, subcontractorId);
    return pdfResponse(`ledger-${subcontractor.subcontractorCode || subcontractor.id}.pdf`, `Ledger - ${subcontractor.companyName}`, rows.map((row) => `${row.date} ${row.reference} ${row.type} Dr ${row.debitAmount} Cr ${row.creditAmount} Bal ${row.balance}`));
  });

  router.get('/api/v1/payment-vouchers/:id/print', async ({ params, user }) => {
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const payment = await store.find('payments', params.id);
    if (!payment) {
      throw notFound('Payment voucher not found');
    }
    const [bill, subcontractor] = await Promise.all([
      store.find('bills', payment.billId),
      store.find('subcontractors', payment.subcontractorId),
    ]);
    return htmlResponse(printHtml(`Payment Voucher - ${payment.voucherNumber}`, ['Field', 'Value'], [
      ['Vendor', subcontractor?.companyName || payment.subcontractorId],
      ['Bill', bill?.billNumber || payment.billId],
      ['Mode', payment.paymentMode],
      ['Date', payment.paymentDate],
      ['Paid Amount', payment.paidAmount],
      ['Bank Reference', payment.bankReference || '-'],
      ['Cheque Number', payment.chequeNumber || '-'],
      ['Status', payment.status],
    ]));
  });

  router.get('/api/v1/payment-vouchers/:id/pdf', async ({ params, user }) => {
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const payment = await store.find('payments', params.id);
    if (!payment) {
      throw notFound('Payment voucher not found');
    }
    const [bill, subcontractor] = await Promise.all([
      store.find('bills', payment.billId),
      store.find('subcontractors', payment.subcontractorId),
    ]);
    return pdfResponse(`${payment.voucherNumber}.pdf`, `Payment Voucher ${payment.voucherNumber}`, [
      `Vendor: ${subcontractor?.companyName || payment.subcontractorId}`,
      `Bill: ${bill?.billNumber || payment.billId}`,
      `Mode: ${payment.paymentMode}`,
      `Date: ${payment.paymentDate}`,
      `Paid Amount: ${payment.paidAmount}`,
      `Bank Reference: ${payment.bankReference || '-'}`,
      `Cheque Number: ${payment.chequeNumber || '-'}`,
      `Status: ${payment.status}`,
    ]);
  });
}

async function paymentAgingRows(store) {
  const [bills, payments] = await Promise.all([store.all('bills'), store.all('payments')]);
  return bills.filter((bill) => bill.status === 'APPROVED').map((bill) => {
    const paid = payments.filter((payment) => payment.billId === bill.id).reduce((total, payment) => total + Number(payment.paidAmount || 0), 0);
    const outstanding = Math.max(0, Number(bill.summary?.netPayable || 0) - paid);
    const ageDays = bill.approvedAt ? Math.max(0, Math.floor((Date.now() - new Date(bill.approvedAt).getTime()) / 86400000)) : 0;
    return {
      billId: bill.id,
      billNumber: bill.billNumber,
      subcontractorId: bill.subcontractorId,
      approvedAt: bill.approvedAt || bill.createdAt,
      netPayable: bill.summary.netPayable,
      paidAmount: paid,
      outstanding,
      ageDays,
      bucket: ageDays <= 30 ? '0-30' : ageDays <= 60 ? '31-60' : ageDays <= 90 ? '61-90' : '90+',
    };
  }).filter((row) => row.outstanding > 0);
}

async function ledgerRows(store, subcontractorId) {
  const [bills, payments] = await Promise.all([
    store.where('bills', (bill) => bill.subcontractorId === subcontractorId),
    store.where('payments', (payment) => payment.subcontractorId === subcontractorId),
  ]);
  const entries = [
    ...bills.map((bill) => ({ date: bill.approvedAt || bill.createdAt, reference: bill.billNumber, type: 'BILL', debitAmount: 0, creditAmount: bill.summary.netPayable })),
    ...payments.map((payment) => ({ date: payment.paymentDate, reference: payment.voucherNumber, type: 'PAYMENT', debitAmount: payment.paidAmount, creditAmount: 0 })),
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  let balance = 0;
  return entries.map((entry) => {
    balance += Number(entry.creditAmount || 0) - Number(entry.debitAmount || 0);
    return { ...entry, balance };
  });
}

function printHtml(title, headers, rows) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:Arial,sans-serif;margin:32px;color:#17202a}.print{margin-bottom:16px}h1{border-bottom:2px solid #0f766e;padding-bottom:12px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #d7dee8;padding:8px;text-align:left;font-size:13px}th{background:#eef2f6}@media print{.print{display:none}body{margin:16px}}</style></head><body><p class="print">Use your browser's print menu (Ctrl/Cmd+P) to print or save as PDF.</p><h1>${escapeHtml(title)}</h1><table><thead><tr>${headers.map((item) => `<th>${escapeHtml(item)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
}

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

module.exports = {
  registerFinanceRoutes,
};
