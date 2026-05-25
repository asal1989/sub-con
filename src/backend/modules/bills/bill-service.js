'use strict';

const { notFound, badRequest } = require('../../common/http-error');
const { calculateSubcontractorBill, createAccountingEntries } = require('../../domain/billing-engine');

async function createBillFromApprovedMeasurements({ store, createId, now }, body) {
  const workOrder = await store.find('workOrders', body.workOrderId);
  if (!workOrder) {
    throw notFound('Work order not found');
  }

  const measurementBookIds = body.measurementBookIds || [];
  const measurementBooks = [];
  for (const id of measurementBookIds) {
    const mb = await store.find('measurementBooks', id);
    if (!mb) {
      throw notFound(`Measurement book not found: ${id}`);
    }
    if (mb.status !== 'APPROVED') {
      throw badRequest(`Measurement book ${mb.mbNumber} is not approved`);
    }
    measurementBooks.push(mb);
  }

  const previousQuantities = await calculatePreviouslyBilledQuantities(store, workOrder.id);
  const currentQuantities = calculateMeasurementQuantities(measurementBooks);
  const items = workOrder.boqItems
    .map((boqItem) => ({
      itemCode: boqItem.itemCode,
      description: boqItem.description,
      unit: boqItem.unit,
      workOrderQuantity: boqItem.quantity,
      previousBilledQuantity: previousQuantities.get(boqItem.itemCode) || 0,
      currentQuantity: currentQuantities.get(boqItem.itemCode) || 0,
      rate: boqItem.rate,
      gstPercent: boqItem.gstPercent,
    }))
    .filter((item) => item.currentQuantity > 0);

  const calculated = calculateSubcontractorBill({
    billType: body.billType || 'RA',
    defaultGstPercent: workOrder.gstPercent,
    retentionPercent: body.deductions?.retentionPercent ?? workOrder.retentionPercent,
    tdsPercent: body.deductions?.tdsPercent ?? workOrder.tdsPercent,
    mobilizationAdvanceRecovery: body.deductions?.mobilizationAdvanceRecovery || 0,
    materialRecovery: body.deductions?.materialRecovery || 0,
    penaltyDeduction: body.deductions?.penaltyDeduction || 0,
    otherAdjustments: body.deductions?.otherAdjustments || 0,
    advanceAmount: body.advanceAmount || 0,
    items,
  });

  const bill = {
    id: createId(),
    billNumber: body.billNumber || `BILL-${String((await store.count('bills')) + 1).padStart(4, '0')}`,
    billType: calculated.billType,
    projectId: workOrder.projectId,
    workOrderId: workOrder.id,
    subcontractorId: workOrder.subcontractorId,
    billingPeriodStart: body.billingPeriodStart || null,
    billingPeriodEnd: body.billingPeriodEnd || null,
    status: 'DRAFT',
    measurementBookIds,
    items: calculated.items,
    summary: calculated.summary,
    accountingEntries: createAccountingEntries(calculated, {
      projectCode: body.projectCode,
      subcontractorCode: body.subcontractorCode,
    }),
    createdBy: body.createdBy || null,
    submittedAt: null,
    approvedAt: null,
    createdAt: now(),
    updatedAt: now(),
  };

  return store.insert('bills', bill);
}

async function calculatePreviouslyBilledQuantities(store, workOrderId) {
  const quantities = new Map();
  for (const bill of await store.where('bills', (entry) => entry.workOrderId === workOrderId && entry.status !== 'CANCELLED')) {
    for (const item of bill.items || []) {
      quantities.set(item.itemCode, (quantities.get(item.itemCode) || 0) + item.currentBilledQuantity);
    }
  }
  return quantities;
}

function calculateMeasurementQuantities(measurementBooks) {
  const quantities = new Map();
  for (const mb of measurementBooks) {
    for (const item of mb.items || []) {
      quantities.set(item.itemCode, (quantities.get(item.itemCode) || 0) + item.completedQuantity);
    }
  }
  return quantities;
}

module.exports = {
  createBillFromApprovedMeasurements,
};
