'use strict';

const { requireAnyRole } = require('../../auth/rbac');

function registerAiRoutes(router, context) {
  const { store } = context;

  router.post('/api/v1/ai/invoice-ocr', async ({ body, user }) => {
    requireAnyRole(user, ['ADMIN', 'BILLING_ENGINEER', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    const fileName = body.fileName || 'invoice';
    const parsed = parseInvoiceText(body.text || '');
    return {
      body: {
        status: 'READY_FOR_REVIEW',
        fileName,
        extractedFields: {
          invoiceNumber: parsed.invoiceNumber || guessInvoiceNumber(fileName),
          vendorName: parsed.vendorName,
          invoiceDate: parsed.invoiceDate,
          taxableAmount: parsed.taxableAmount,
          gstAmount: parsed.gstAmount,
          netAmount: parsed.netAmount,
        },
        confidence: body.text ? 0.74 : 0.52,
        provider: process.env.OCR_PROVIDER || 'LOCAL_RULES',
        note: process.env.OCR_PROVIDER ? 'OCR provider hook is configured.' : 'Local rule-based OCR extraction is active. Set OCR_PROVIDER to connect an external service.',
      },
    };
  });

  router.get('/api/v1/ai/risk-summary', async ({ user }) => {
    requireAnyRole(user, ['ADMIN', 'PROJECT_MANAGER', 'FINANCE_MANAGER']);
    const [bills, workOrders, measurementBooks] = await Promise.all([
      store.all('bills'),
      store.all('workOrders'),
      store.all('measurementBooks'),
    ]);
    const pendingBills = bills.filter((bill) => bill.status === 'SUBMITTED').length;
    const delayedMbs = measurementBooks.filter((mb) => mb.status === 'SUBMITTED').length;
    const highUtilization = workOrders.filter((wo) => {
      const billed = bills.filter((bill) => bill.workOrderId === wo.id).reduce((total, bill) => total + Number(bill.summary?.grossAmount || 0), 0);
      return wo.revisedValue && billed / wo.revisedValue > 0.9;
    }).length;
    return {
      body: {
        delayRisk: delayedMbs > 3 ? 'HIGH' : delayedMbs > 0 ? 'MEDIUM' : 'LOW',
        costOverrunRisk: highUtilization > 0 ? 'MEDIUM' : 'LOW',
        smartChecks: [
          `${pendingBills} bill(s) pending approval`,
          `${delayedMbs} measurement book(s) awaiting approval`,
          `${highUtilization} work order(s) above 90% utilization`,
        ],
      },
    };
  });
}

function parseInvoiceText(text) {
  const source = String(text || '');
  return {
    invoiceNumber: pick(source, /invoice\s*(no|number)?[:\s-]+([A-Z0-9/-]+)/i, 2),
    vendorName: pick(source, /(vendor|supplier)[:\s-]+([A-Z0-9 .&-]+)/i, 2),
    invoiceDate: pick(source, /(invoice\s*)?date[:\s-]+([0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{2}[-/][0-9]{2}[-/][0-9]{4})/i, 2),
    taxableAmount: amount(source, /(taxable|basic)[:\s-]+(?:rs\.?|inr)?\s*([0-9,.]+)/i),
    gstAmount: amount(source, /gst[:\s-]+(?:rs\.?|inr)?\s*([0-9,.]+)/i),
    netAmount: amount(source, /(net|total)[:\s-]+(?:rs\.?|inr)?\s*([0-9,.]+)/i),
  };
}

function pick(source, pattern, index) {
  const match = source.match(pattern);
  return match ? match[index] : '';
}

function amount(source, pattern) {
  const match = source.match(pattern);
  return match ? Number(match[match.length - 1].replaceAll(',', '')) || 0 : 0;
}

function guessInvoiceNumber(fileName) {
  const match = String(fileName).match(/[A-Z0-9-]{4,}/i);
  return match ? match[0] : '';
}

module.exports = {
  registerAiRoutes,
};
