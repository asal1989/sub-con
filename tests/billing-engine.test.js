'use strict';

const assert = require('node:assert/strict');
const {
  BILL_TYPES,
  calculateSubcontractorBill,
  createAccountingEntries,
} = require('../src/backend/domain/billing-engine');

function testRaBillCalculation() {
  const bill = calculateSubcontractorBill({
    billType: BILL_TYPES.RA,
    defaultGstPercent: 18,
    retentionPercent: 5,
    tdsPercent: 1,
    mobilizationAdvanceRecovery: 1000,
    materialRecovery: 500,
    penaltyDeduction: 250,
    otherAdjustments: 100,
    items: [
      {
        itemCode: 'ELEC-001',
        description: 'Conduit installation',
        unit: 'm',
        workOrderQuantity: 1000,
        previousBilledQuantity: 300,
        currentQuantity: 200,
        rate: 50,
      },
      {
        itemCode: 'ELEC-002',
        description: 'Cable pulling',
        unit: 'm',
        workOrderQuantity: 500,
        previousBilledQuantity: 100,
        currentQuantity: 50,
        rate: 120,
        gstPercent: 12,
      },
    ],
  });

  assert.equal(bill.summary.grossAmount, 16000);
  assert.equal(bill.summary.gstAmount, 2520);
  assert.equal(bill.summary.retentionAmount, 800);
  assert.equal(bill.summary.tdsAmount, 160);
  assert.equal(bill.summary.totalDeductions, 2610);
  assert.equal(bill.summary.netPayable, 15910);
  assert.equal(bill.items[0].cumulativeBilledQuantity, 500);
  assert.equal(bill.items[0].balanceQuantity, 500);
}

function testOverbillingGuard() {
  assert.throws(() => calculateSubcontractorBill({
    billType: BILL_TYPES.RA,
    items: [
      {
        itemCode: 'CIV-001',
        description: 'Block work',
        unit: 'sqm',
        workOrderQuantity: 100,
        previousBilledQuantity: 80,
        currentQuantity: 25,
        rate: 500,
      },
    ],
  }), /exceeds work order quantity/);
}

function testAdvanceBillCalculation() {
  const bill = calculateSubcontractorBill({
    billType: BILL_TYPES.ADVANCE,
    advanceAmount: 100000,
    defaultGstPercent: 18,
    tdsPercent: 1,
  });

  assert.equal(bill.summary.grossAmount, 100000);
  assert.equal(bill.summary.gstAmount, 18000);
  assert.equal(bill.summary.tdsAmount, 1000);
  assert.equal(bill.summary.netPayable, 117000);
}

function testBalancedAccountingEntries() {
  const bill = calculateSubcontractorBill({
    billType: BILL_TYPES.RA,
    defaultGstPercent: 18,
    retentionPercent: 5,
    tdsPercent: 1,
    items: [
      {
        itemCode: 'PLB-001',
        description: 'Pipe installation',
        unit: 'm',
        workOrderQuantity: 100,
        previousBilledQuantity: 0,
        currentQuantity: 100,
        rate: 100,
      },
    ],
  });

  const entries = createAccountingEntries(bill, {
    projectCode: 'PRJ-001',
    subcontractorCode: 'SC-001',
  });

  const debit = entries.reduce((total, entry) => total + entry.debitAmount, 0);
  const credit = entries.reduce((total, entry) => total + entry.creditAmount, 0);

  assert.equal(entries.length, 5);
  assert.equal(debit, credit);
}

module.exports = {
  testRaBillCalculation,
  testOverbillingGuard,
  testAdvanceBillCalculation,
  testBalancedAccountingEntries,
};

