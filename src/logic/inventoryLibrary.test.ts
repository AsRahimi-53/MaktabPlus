import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDistributionStockDelta,
  applyReturnStockDelta,
  computeEffectiveLibraryLoanStatus,
  computeFinanceSummary,
  computeInventoryAfterDelta,
  computeLibraryAvailableCopies,
  computeSchoolAssetValuation,
  computeStationeryRemaining,
  computeTextbookRemaining,
  evaluateStudentAttendance,
  reconcileInventoryTxStock,
} from './inventoryLibrary';
import type { InventoryItem } from '../types/schema';

test('inventory delta rejects negative stock', () => {
  assert.deepEqual(computeInventoryAfterDelta(10, -4), { ok: true, nextQuantity: 6 });
  assert.deepEqual(computeInventoryAfterDelta(3, -5), { ok: false, nextQuantity: 3 });
});

test('reconcileInventoryTxStock handles receipt/issue/consumption/depreciation edits and deletes accurately', () => {
  const baseItems: InventoryItem[] = [
    { Id: 'i1', Code: 'A1', Name: 'Desk', Category: 'Furniture', Unit: 'pcs', CurrentQuantity: 20, UnitPrice: 100, Condition: 'New', Notes: '' },
    { Id: 'i2', Code: 'A2', Name: 'Chair', Category: 'Furniture', Unit: 'pcs', CurrentQuantity: 10, UnitPrice: 50, Condition: 'Good', Notes: '' },
  ];

  // Create receipt +5 on i1 -> 25
  const rCreate = reconcileInventoryTxStock(baseItems, { kind: 'receipt', newItemId: 'i1', newQuantity: 5 });
  assert.equal(rCreate.ok, true);
  if (rCreate.ok) assert.equal(rCreate.nextItems[0].CurrentQuantity, 25);

  // Edit receipt on i1 from 5 to 8 -> +3 -> 28
  if (rCreate.ok) {
    const rEdit = reconcileInventoryTxStock(rCreate.nextItems, {
      kind: 'receipt',
      oldItemId: 'i1',
      oldQuantity: 5,
      newItemId: 'i1',
      newQuantity: 8,
    });
    assert.equal(rEdit.ok, true);
    if (rEdit.ok) assert.equal(rEdit.nextItems[0].CurrentQuantity, 28);
  }

  // Delete receipt of 25 on i1 when stock is 20 -> rejected due to negative stock
  const rDelFail = reconcileInventoryTxStock(baseItems, { kind: 'receipt', oldItemId: 'i1', oldQuantity: 25 });
  assert.deepEqual(rDelFail, { ok: false, error: 'INSUFFICIENT_STOCK' });

  // Edit issue moving 4 from i1 to 3 on i2 -> restores +4 to i1 (24), subtracts 3 from i2 (7)
  const iEdit = reconcileInventoryTxStock(baseItems, {
    kind: 'issue',
    oldItemId: 'i1',
    oldQuantity: 4,
    newItemId: 'i2',
    newQuantity: 3,
  });
  assert.equal(iEdit.ok, true);
  if (iEdit.ok) {
    assert.equal(iEdit.nextItems[0].CurrentQuantity, 24);
    assert.equal(iEdit.nextItems[1].CurrentQuantity, 7);
  }

  // Delete consumption / depreciation restores stock
  const cDel = reconcileInventoryTxStock(baseItems, { kind: 'consumption', oldItemId: 'i2', oldQuantity: 4 });
  assert.equal(cDel.ok, true);
  if (cDel.ok) assert.equal(cDel.nextItems[1].CurrentQuantity, 14);
});

test('textbook, stationery remaining, distribution & return deltas calculate accurately', () => {
  assert.equal(
    computeTextbookRemaining({ ReceivedCount: 100, DistributedCount: 72, LostDamagedCount: 5 }),
    23,
  );
  assert.equal(
    computeStationeryRemaining({ ReceivedCount: 50, DistributedCount: 15, LostDamagedCount: 5 }),
    30,
  );

  // Distribute 10 -> OK
  const distOk = applyDistributionStockDelta({
    receivedCount: 50,
    distributedCount: 15,
    lostDamagedCount: 5,
    oldQty: 0,
    newQty: 10,
  });
  assert.deepEqual(distOk, { ok: true, nextDistributed: 25, nextRemaining: 20 });

  // Distribute 40 -> rejected
  const distFail = applyDistributionStockDelta({
    receivedCount: 50,
    distributedCount: 15,
    lostDamagedCount: 5,
    oldQty: 0,
    newQty: 40,
  });
  assert.deepEqual(distFail, { ok: false, error: 'INSUFFICIENT_STOCK' });

  // Return 6 good + 2 lost/damaged from 25 distributed
  const retOk = applyReturnStockDelta({
    receivedCount: 50,
    distributedCount: 25,
    returnedCount: 0,
    lostDamagedCount: 5,
    oldGood: 0,
    oldLostDamaged: 0,
    newGood: 6,
    newLostDamaged: 2,
  });
  assert.deepEqual(retOk, {
    ok: true,
    nextDistributed: 17,
    nextReturned: 6,
    nextLostDamaged: 7,
    nextRemaining: 26,
    inventoryDelta: 6,
  });
});

test('library available copies & effective overdue detection handle multi-copy, Lost, and past DueDate', () => {
  assert.equal(
    computeLibraryAvailableCopies(
      { Id: 'b1', Copies: 8 },
      [
        { BookId: 'b1', Status: 'Borrowed', Quantity: 2 },
        { BookId: 'b1', Status: 'Returned', Quantity: 3 },
        { BookId: 'b1', Status: 'Overdue', Quantity: 1 },
        { BookId: 'b1', Status: 'Lost', Quantity: 2 },
      ],
    ),
    3,
  );

  assert.equal(
    computeEffectiveLibraryLoanStatus({ Status: 'Borrowed', DueDate: '1405-08-01' }, '1405-08-15'),
    'Overdue',
  );
  assert.equal(
    computeEffectiveLibraryLoanStatus({ Status: 'Returned', DueDate: '1405-08-01' }, '1405-08-15'),
    'Returned',
  );
});

test('computeSchoolAssetValuation sums warehouse, library, textbooks & stationery without double counting', () => {
  const valuation = computeSchoolAssetValuation(
    {
      inventoryItems: [
        { Id: 'inv-1', Code: 'A1', Name: 'Desk', Category: 'Furniture', Unit: 'pcs', CurrentQuantity: 10, UnitPrice: 1000, Condition: 'New', Notes: '' },
        { Id: 'inv-tb', Code: 'TB1', Name: 'Math Grade 7', Category: 'Textbooks', Unit: 'book', CurrentQuantity: 20, UnitPrice: 150, Condition: 'New', Notes: '' },
      ],
      libraryBooks: [
        { Id: 'lb-1', Code: 'L1', Title: 'History', Author: 'A', Category: 'History', Copies: 5, AvailableCopies: 4, UnitPrice: 400, Shelf: 'A1', Condition: 'New', Source: 'Donation', Location: 'Main', Notes: '' },
      ],
      textbooks: [
        // Linked to inv-tb (should NOT be added again to grandTotalValuation!)
        { Id: 'tb-1', ClassId: 'c1', BookName: 'Math Grade 7', SubjectId: 's1', ReceivedCount: 50, DistributedCount: 30, ReturnedCount: 0, LostDamagedCount: 0, RemainingCount: 20, UnitPrice: 150, InventoryItemId: 'inv-tb', Source: 'MoE', DocumentNumber: 'D1', ReceiptDate: '1405-01-01', SchoolYearId: 'sy-1405' },
        // Standalone textbook (remaining = 10 * 200 = 2000 SHOULD be added to grandTotalValuation)
        { Id: 'tb-2', ClassId: 'c1', BookName: 'Physics Grade 7', SubjectId: 's2', ReceivedCount: 20, DistributedCount: 10, ReturnedCount: 0, LostDamagedCount: 0, RemainingCount: 10, UnitPrice: 200, Source: 'MoE', DocumentNumber: 'D2', ReceiptDate: '1405-01-01', SchoolYearId: 'sy-1405' },
      ],
      stationeryItems: [
        { Id: 'sti-1', Code: 'ST1', ItemName: 'Notebook', Category: 'Notebooks', Unit: 'pcs', ReceivedCount: 100, DistributedCount: 40, ReturnedCount: 0, LostDamagedCount: 0, RemainingCount: 60, UnitPrice: 50, Source: 'Donation', DocumentNumber: 'SD1', ReceiptDate: '1405-01-01', SchoolYearId: 'sy-1405', Notes: '' },
      ],
      stationeryDistribution: [],
    },
    'sy-1405',
  );

  assert.equal(valuation.inventoryTotalValue, 10 * 1000 + 20 * 150); // 13000
  assert.equal(valuation.generalLibraryValue, 5 * 400); // 2000
  assert.equal(valuation.textbooksRemainingValue, 20 * 150 + 10 * 200); // 5000
  assert.equal(valuation.textbooksStandaloneRemainingValue, 2000);
  assert.equal(valuation.stationeryRemainingValue, 60 * 50); // 3000
  assert.equal(valuation.grandTotalValuation, 13000 + 2000 + 2000 + 3000); // 20000
});

test('finance summary computes income, expenses, and net balance', () => {
  const res = computeFinanceSummary(
    [{ Amount: 50000 }, { Amount: 25000 }],
    [{ Amount: 18000 }, { Amount: 12000 }],
  );
  assert.deepEqual(res, { totalIncome: 75000, totalExpenses: 30000, netBalance: 45000 });
});

test('student attendance flags exam absence limit and low percentage', () => {
  const summary = evaluateStudentAttendance(
    [
      { Status: 'Present' },
      { Status: 'Absent' },
      { Status: 'Absent' },
      { Status: 'Absent' },
      { Status: 'Present' },
    ],
    { ExamAbsenceLimit: 2, LowAttendancePercentage: 75 },
  );
  assert.equal(summary.absentDays, 3);
  assert.equal(summary.attendancePercentage, 40);
  assert.equal(summary.exceedsAbsenceLimit, true);
  assert.equal(summary.belowLowAttendanceThreshold, true);
});

test('student attendance evaluates all 5 statuses including Sick and Excused cleanly', () => {
  const summary = evaluateStudentAttendance(
    [
      { Status: 'Present' },
      { Status: 'Sick' },
      { Status: 'Excused' },
      { Status: 'Late' },
      { Status: 'Absent' },
    ],
    { ExamAbsenceLimit: 2, LowAttendancePercentage: 75 },
  );
  assert.equal(summary.presentDays, 1);
  assert.equal(summary.sickDays, 1);
  assert.equal(summary.excusedDays, 1);
  assert.equal(summary.lateDays, 1);
  assert.equal(summary.absentDays, 1);
  assert.equal(summary.attendancePercentage, 80);
  assert.equal(summary.exceedsAbsenceLimit, false);
  assert.equal(summary.belowLowAttendanceThreshold, false);
});
