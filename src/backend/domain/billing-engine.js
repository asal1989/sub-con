'use strict';

const BILL_TYPES = Object.freeze({
  RA: 'RA',
  FINAL: 'FINAL',
  ADVANCE: 'ADVANCE',
  EXTRA_ITEM: 'EXTRA_ITEM',
});

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function roundQuantity(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

function numberOrZero(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function assertNonNegative(name, value) {
  if (numberOrZero(value) < 0) {
    throw new Error(`${name} cannot be negative`);
  }
}

function assertRequiredItemFields(item) {
  const required = ['itemCode', 'description', 'unit', 'workOrderQuantity', 'rate', 'currentQuantity'];
  for (const field of required) {
    if (item[field] === undefined || item[field] === null || item[field] === '') {
      throw new Error(`Bill item is missing ${field}`);
    }
  }
}

function calculateBillItem(item, options) {
  assertRequiredItemFields(item);

  const workOrderQuantity = numberOrZero(item.workOrderQuantity);
  const previousBilledQuantity = numberOrZero(item.previousBilledQuantity);
  const currentBilledQuantity = numberOrZero(item.currentQuantity);
  const rate = numberOrZero(item.rate);
  const gstPercent = item.gstPercent === undefined ? numberOrZero(options.defaultGstPercent) : numberOrZero(item.gstPercent);

  assertNonNegative('workOrderQuantity', workOrderQuantity);
  assertNonNegative('previousBilledQuantity', previousBilledQuantity);
  assertNonNegative('currentQuantity', currentBilledQuantity);
  assertNonNegative('rate', rate);
  assertNonNegative('gstPercent', gstPercent);

  const cumulativeBilledQuantity = roundQuantity(previousBilledQuantity + currentBilledQuantity);
  if (options.preventOverBilling !== false && cumulativeBilledQuantity > workOrderQuantity) {
    throw new Error(`Item ${item.itemCode} exceeds work order quantity`);
  }

  const balanceQuantity = roundQuantity(workOrderQuantity - cumulativeBilledQuantity);
  const taxableAmount = roundMoney(currentBilledQuantity * rate);
  const gstAmount = roundMoney(taxableAmount * (gstPercent / 100));
  const totalAmount = roundMoney(taxableAmount + gstAmount);

  return {
    itemCode: item.itemCode,
    description: item.description,
    unit: item.unit,
    workOrderQuantity: roundQuantity(workOrderQuantity),
    previousBilledQuantity: roundQuantity(previousBilledQuantity),
    currentBilledQuantity: roundQuantity(currentBilledQuantity),
    cumulativeBilledQuantity,
    balanceQuantity,
    rate: roundMoney(rate),
    taxableAmount,
    gstPercent,
    gstAmount,
    totalAmount,
  };
}

function sum(items, field) {
  return items.reduce((total, item) => total + numberOrZero(item[field]), 0);
}

function calculateSubcontractorBill(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Billing input is required');
  }

  const billType = input.billType || BILL_TYPES.RA;
  if (!Object.values(BILL_TYPES).includes(billType)) {
    throw new Error(`Unsupported bill type: ${billType}`);
  }

  const items = Array.isArray(input.items) ? input.items : [];
  if (billType !== BILL_TYPES.ADVANCE && items.length === 0) {
    throw new Error('At least one bill item is required');
  }

  const options = {
    defaultGstPercent: numberOrZero(input.defaultGstPercent),
    preventOverBilling: input.preventOverBilling,
  };

  const calculatedItems = items.map((item) => calculateBillItem(item, options));
  const grossAmount = billType === BILL_TYPES.ADVANCE
    ? roundMoney(numberOrZero(input.advanceAmount))
    : roundMoney(sum(calculatedItems, 'taxableAmount'));

  assertNonNegative('grossAmount', grossAmount);

  const gstAmount = billType === BILL_TYPES.ADVANCE
    ? roundMoney(grossAmount * (numberOrZero(input.defaultGstPercent) / 100))
    : roundMoney(sum(calculatedItems, 'gstAmount'));

  const retentionPercent = numberOrZero(input.retentionPercent);
  const tdsPercent = numberOrZero(input.tdsPercent);
  const mobilizationAdvanceRecovery = roundMoney(numberOrZero(input.mobilizationAdvanceRecovery));
  const materialRecovery = roundMoney(numberOrZero(input.materialRecovery));
  const penaltyDeduction = roundMoney(numberOrZero(input.penaltyDeduction));
  const otherAdjustments = roundMoney(numberOrZero(input.otherAdjustments));

  assertNonNegative('retentionPercent', retentionPercent);
  assertNonNegative('tdsPercent', tdsPercent);
  assertNonNegative('mobilizationAdvanceRecovery', mobilizationAdvanceRecovery);
  assertNonNegative('materialRecovery', materialRecovery);
  assertNonNegative('penaltyDeduction', penaltyDeduction);

  const retentionAmount = roundMoney(grossAmount * (retentionPercent / 100));
  const tdsAmount = roundMoney(grossAmount * (tdsPercent / 100));
  const totalDeductions = roundMoney(
    retentionAmount +
    mobilizationAdvanceRecovery +
    materialRecovery +
    penaltyDeduction +
    tdsAmount -
    otherAdjustments
  );
  const netPayable = roundMoney(grossAmount + gstAmount - totalDeductions);

  return {
    billType,
    items: calculatedItems,
    summary: {
      grossAmount,
      gstAmount,
      retentionPercent,
      retentionAmount,
      mobilizationAdvanceRecovery,
      materialRecovery,
      penaltyDeduction,
      otherAdjustments,
      tdsPercent,
      tdsAmount,
      totalDeductions,
      netPayable,
    },
  };
}

function createAccountingEntries(bill, context = {}) {
  if (!bill || !bill.summary) {
    throw new Error('Calculated bill is required');
  }

  const projectCode = context.projectCode || 'PROJECT';
  const subcontractorCode = context.subcontractorCode || 'SUBCONTRACTOR';
  const narration = `${bill.billType} bill for ${subcontractorCode} on ${projectCode}`;
  const entries = [
    {
      accountCode: 'SUBCONTRACTOR_WORK_EXPENSE',
      debitAmount: bill.summary.grossAmount,
      creditAmount: 0,
      narration,
    },
    {
      accountCode: 'GST_INPUT_CREDIT',
      debitAmount: bill.summary.gstAmount,
      creditAmount: 0,
      narration,
    },
    {
      accountCode: 'VENDOR_PAYABLE',
      debitAmount: 0,
      creditAmount: bill.summary.netPayable,
      narration,
    },
  ];

  if (bill.summary.tdsAmount > 0) {
    entries.push({
      accountCode: 'TDS_PAYABLE',
      debitAmount: 0,
      creditAmount: bill.summary.tdsAmount,
      narration: `${narration} - TDS`,
    });
  }

  if (bill.summary.retentionAmount > 0) {
    entries.push({
      accountCode: 'RETENTION_PAYABLE',
      debitAmount: 0,
      creditAmount: bill.summary.retentionAmount,
      narration: `${narration} - retention`,
    });
  }

  return entries.map((entry) => ({
    ...entry,
    debitAmount: roundMoney(entry.debitAmount),
    creditAmount: roundMoney(entry.creditAmount),
  }));
}

module.exports = {
  BILL_TYPES,
  calculateSubcontractorBill,
  createAccountingEntries,
  roundMoney,
  roundQuantity,
};

