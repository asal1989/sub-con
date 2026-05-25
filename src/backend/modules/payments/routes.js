'use strict';

const { nextCode } = require('../../common/id');
const { badRequest, notFound } = require('../../common/http-error');
const { requireFields } = require('../../common/validation');
const { requireAnyRole } = require('../../auth/rbac');
const { requestMeta, writeAudit } = require('../../audit/audit-service');

function registerPaymentRoutes(router, context) {
  const { store, now, createId } = context;

  router.get('/api/v1/payment-vouchers', async ({ query, user }) => {
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'SUBCONTRACTOR_PORTAL_USER']);
    const records = (await store.all('payments')).filter((payment) => {
      const portalOk = user.roleCode !== 'SUBCONTRACTOR_PORTAL_USER' || payment.subcontractorId === user.portalSubcontractorId;
      const billOk = !query.billId || payment.billId === query.billId;
      const subcontractorOk = !query.subcontractorId || payment.subcontractorId === query.subcontractorId;
      return portalOk && billOk && subcontractorOk;
    });

    return { body: records };
  });

  router.post('/api/v1/payment-vouchers', async (request) => {
    const { body, user } = request;
    requireAnyRole(user, ['ADMIN', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER']);
    requireFields(body, ['billId', 'subcontractorId', 'paymentMode', 'paymentDate', 'paidAmount']);

    const bill = await store.find('bills', body.billId);
    if (!bill) {
      throw notFound('Bill not found');
    }
    if (bill.status !== 'APPROVED') {
      throw badRequest('Only approved bills can be paid');
    }

    const paidAmount = Number(body.paidAmount);
    if (paidAmount <= 0) {
      throw badRequest('paidAmount must be greater than zero');
    }

    const count = await store.count('payments');
    const payment = {
      id: createId(),
      voucherNumber: body.voucherNumber || nextCode('PV', count),
      billId: bill.id,
      subcontractorId: body.subcontractorId,
      paymentMode: body.paymentMode,
      paymentDate: body.paymentDate,
      paidAmount,
      bankReference: body.bankReference || null,
      chequeNumber: body.chequeNumber || null,
      status: body.status || 'CREATED',
      createdBy: body.createdBy || null,
      approvedBy: body.approvedBy || null,
      createdAt: now(),
    };

    const created = await store.insert('payments', payment);
    await writeAudit(context, {
      user,
      action: 'PAYMENT_VOUCHER_CREATED',
      entityType: 'PAYMENT_VOUCHER',
      entityId: created.id,
      afterData: created,
      ...requestMeta(request),
    });
    return { status: 201, body: created };
  });
}

module.exports = {
  registerPaymentRoutes,
};
