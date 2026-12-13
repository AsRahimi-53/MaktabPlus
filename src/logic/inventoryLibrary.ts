import type {
  AppDatabase,
  AttendanceRule,
  ExpenseRecord,
  IncomeRecord,
  InventoryItem,
  LibraryBook,
  LibraryTransaction,
  StationeryItem,
  StudentAttendance,
  Textbook,
} from '../types/schema';

export type InventoryTxKind = 'receipt' | 'issue' | 'consumption' | 'depreciation';

export function computeInventoryAfterDelta(
  currentQuantity: number,
  delta: number,
): { ok: boolean; nextQuantity: number } {
  const next = currentQuantity + delta;
  if (next < 0) {
    return { ok: false, nextQuantity: currentQuantity };
  }
  return { ok: true, nextQuantity: next };
}

export function reconcileInventoryTxStock(
  items: InventoryItem[],
  params: {
    kind: InventoryTxKind;
    oldItemId?: string;
    oldQuantity?: number;
    newItemId?: string;
    newQuantity?: number;
  },
): { ok: true; nextItems: InventoryItem[] } | { ok: false; error: 'ITEM_NOT_FOUND' | 'INSUFFICIENT_STOCK' } {
  const sign = params.kind === 'receipt' ? 1 : -1;
  const deltas = new Map<string, number>();

  if (params.oldItemId && typeof params.oldQuantity === 'number') {
    deltas.set(params.oldItemId, (deltas.get(params.oldItemId) || 0) - sign * params.oldQuantity);
  }
  if (params.newItemId && typeof params.newQuantity === 'number') {
    if (params.newQuantity <= 0) {
      return { ok: false, error: 'INSUFFICIENT_STOCK' };
    }
    deltas.set(params.newItemId, (deltas.get(params.newItemId) || 0) + sign * params.newQuantity);
  }

  for (const itemId of deltas.keys()) {
    if (!items.some((i) => i.Id === itemId)) {
      return { ok: false, error: 'ITEM_NOT_FOUND' };
    }
  }

  for (const [itemId, delta] of deltas.entries()) {
    const target = items.find((i) => i.Id === itemId)!;
    const check = computeInventoryAfterDelta(target.CurrentQuantity, delta);
    if (!check.ok) {
      return { ok: false, error: 'INSUFFICIENT_STOCK' };
    }
  }

  const nextItems = items.map((item) => {
    const delta = deltas.get(item.Id);
    if (!delta) return item;
    return { ...item, CurrentQuantity: item.CurrentQuantity + delta };
  });

  return { ok: true, nextItems };
}

export function computeTextbookRemaining(
  book: Pick<Textbook, 'ReceivedCount' | 'DistributedCount' | 'LostDamagedCount'>,
): number {
  return Math.max(0, book.ReceivedCount - book.DistributedCount - book.LostDamagedCount);
}

export function computeStationeryRemaining(
  item: Pick<StationeryItem, 'ReceivedCount' | 'DistributedCount' | 'LostDamagedCount'>,
): number {
  return Math.max(0, item.ReceivedCount - item.DistributedCount - item.LostDamagedCount);
}

export function applyDistributionStockDelta(
  params: {
    receivedCount: number;
    distributedCount: number;
    lostDamagedCount: number;
    oldQty: number;
    newQty: number;
  },
): { ok: true; nextDistributed: number; nextRemaining: number } | { ok: false; error: 'INSUFFICIENT_STOCK' } {
  const nextDistributed = params.distributedCount - params.oldQty + params.newQty;
  if (nextDistributed < 0) {
    return { ok: false, error: 'INSUFFICIENT_STOCK' };
  }
  const nextRemaining = params.receivedCount - nextDistributed - params.lostDamagedCount;
  if (nextRemaining < 0) {
    return { ok: false, error: 'INSUFFICIENT_STOCK' };
  }
  return { ok: true, nextDistributed, nextRemaining };
}

export function applyReturnStockDelta(
  params: {
    receivedCount: number;
    distributedCount: number;
    returnedCount: number;
    lostDamagedCount: number;
    oldGood: number;
    oldLostDamaged: number;
    newGood: number;
    newLostDamaged: number;
  },
):
  | {
      ok: true;
      nextDistributed: number;
      nextReturned: number;
      nextLostDamaged: number;
      nextRemaining: number;
      inventoryDelta: number;
    }
  | { ok: false; error: 'INVALID_RETURN_QUANTITY' } {
  const oldTotalSettled = params.oldGood + params.oldLostDamaged;
  const newTotalSettled = params.newGood + params.newLostDamaged;

  const nextDistributed = params.distributedCount + oldTotalSettled - newTotalSettled;
  const nextReturned = params.returnedCount - params.oldGood + params.newGood;
  const nextLostDamaged = params.lostDamagedCount - params.oldLostDamaged + params.newLostDamaged;
  const nextRemaining = params.receivedCount - nextDistributed - nextLostDamaged;

  if (nextDistributed < 0 || nextReturned < 0 || nextLostDamaged < 0 || nextRemaining < 0) {
    return { ok: false, error: 'INVALID_RETURN_QUANTITY' };
  }

  return {
    ok: true,
    nextDistributed,
    nextReturned,
    nextLostDamaged,
    nextRemaining,
    inventoryDelta: params.newGood - params.oldGood,
  };
}

export function computeLibraryAvailableCopies(
  book: Pick<LibraryBook, 'Id' | 'Copies'>,
  transactions: Pick<LibraryTransaction, 'BookId' | 'Status' | 'Quantity'>[],
): number {
  const activeLoans = transactions.reduce((sum, t) => {
    if (t.BookId !== book.Id) return sum;
    if (t.Status === 'Borrowed' || t.Status === 'Overdue' || t.Status === 'Lost') {
      return sum + Math.max(1, t.Quantity ?? 1);
    }
    return sum;
  }, 0);
  return Math.max(0, book.Copies - activeLoans);
}

export function computeEffectiveLibraryLoanStatus(
  tr: Pick<LibraryTransaction, 'Status' | 'DueDate'>,
  todayISO: string,
): LibraryTransaction['Status'] {
  if (tr.Status === 'Borrowed' && tr.DueDate && todayISO && tr.DueDate < todayISO) {
    return 'Overdue';
  }
  return tr.Status;
}

export interface SchoolAssetValuation {
  inventoryTotalValue: number;
  generalLibraryValue: number;
  textbooksTotalValue: number;
  textbooksRemainingValue: number;
  textbooksDistributedValue: number;
  textbooksStandaloneRemainingValue: number;
  stationeryTotalValue: number;
  stationeryRemainingValue: number;
  stationeryDistributedValue: number;
  stationeryStandaloneRemainingValue: number;
  grandTotalValuation: number;
}

export function computeSchoolAssetValuation(
  db: Pick<
    AppDatabase,
    'inventoryItems' | 'libraryBooks' | 'textbooks' | 'stationeryItems' | 'stationeryDistribution'
  >,
  schoolYearId?: string,
): SchoolAssetValuation {
  const inventoryTotalValue = (db.inventoryItems || []).reduce(
    (s, item) => s + (Number(item.CurrentQuantity) || 0) * (Number(item.UnitPrice) || 0),
    0,
  );
  const inventoryIds = new Set((db.inventoryItems || []).map((i) => i.Id));

  const generalLibraryValue = (db.libraryBooks || []).reduce(
    (s, b) => s + (Number(b.Copies) || 0) * (Number(b.UnitPrice) || 0),
    0,
  );

  const yearTextbooks = schoolYearId
    ? (db.textbooks || []).filter((tb) => !tb.SchoolYearId || tb.SchoolYearId === schoolYearId)
    : db.textbooks || [];

  let textbooksTotalValue = 0;
  let textbooksRemainingValue = 0;
  let textbooksDistributedValue = 0;
  let textbooksStandaloneRemainingValue = 0;

  for (const tb of yearTextbooks) {
    const unitPrice = Number(tb.UnitPrice) || 0;
    const rem = computeTextbookRemaining(tb);
    textbooksTotalValue += (Number(tb.ReceivedCount) || 0) * unitPrice;
    textbooksRemainingValue += rem * unitPrice;
    textbooksDistributedValue += (Number(tb.DistributedCount) || 0) * unitPrice;
    if (!tb.InventoryItemId || !inventoryIds.has(tb.InventoryItemId)) {
      textbooksStandaloneRemainingValue += rem * unitPrice;
    }
  }

  const yearStationeryItems = schoolYearId
    ? (db.stationeryItems || []).filter((st) => !st.SchoolYearId || st.SchoolYearId === schoolYearId)
    : db.stationeryItems || [];

  let stationeryTotalValue = 0;
  let stationeryRemainingValue = 0;
  let stationeryDistributedValue = 0;
  let stationeryStandaloneRemainingValue = 0;

  for (const st of yearStationeryItems) {
    const unitPrice = Number(st.UnitPrice) || 0;
    const rem = computeStationeryRemaining(st);
    stationeryTotalValue += (Number(st.ReceivedCount) || 0) * unitPrice;
    stationeryRemainingValue += rem * unitPrice;
    stationeryDistributedValue += (Number(st.DistributedCount) || 0) * unitPrice;
    if (!st.InventoryItemId || !inventoryIds.has(st.InventoryItemId)) {
      stationeryStandaloneRemainingValue += rem * unitPrice;
    }
  }

  // Add value of any standalone stationery distributions not linked to a registered StationeryItem
  const yearStationeryDist = schoolYearId
    ? (db.stationeryDistribution || []).filter((sd) => !sd.SchoolYearId || sd.SchoolYearId === schoolYearId)
    : db.stationeryDistribution || [];
  for (const sd of yearStationeryDist) {
    if (!sd.StationeryItemId && (Number(sd.UnitPrice) || 0) > 0) {
      stationeryDistributedValue += (Number(sd.Quantity) || 0) * (Number(sd.UnitPrice) || 0);
    }
  }

  const grandTotalValuation =
    inventoryTotalValue +
    generalLibraryValue +
    textbooksStandaloneRemainingValue +
    stationeryStandaloneRemainingValue;

  return {
    inventoryTotalValue,
    generalLibraryValue,
    textbooksTotalValue,
    textbooksRemainingValue,
    textbooksDistributedValue,
    textbooksStandaloneRemainingValue,
    stationeryTotalValue,
    stationeryRemainingValue,
    stationeryDistributedValue,
    stationeryStandaloneRemainingValue,
    grandTotalValuation,
  };
}

export function computeFinanceSummary(
  income: Pick<IncomeRecord, 'Amount'>[],
  expenses: Pick<ExpenseRecord, 'Amount'>[],
): { totalIncome: number; totalExpenses: number; netBalance: number } {
  const totalIncome = income.reduce((sum, r) => sum + (Number(r.Amount) || 0), 0);
  const totalExpenses = expenses.reduce((sum, r) => sum + (Number(r.Amount) || 0), 0);
  return {
    totalIncome,
    totalExpenses,
    netBalance: totalIncome - totalExpenses,
  };
}

export interface StudentAttendanceSummary {
  totalDays: number;
  presentDays: number;
  absentDays: number;
  sickDays: number;
  lateDays: number;
  excusedDays: number;
  attendancePercentage: number;
  exceedsAbsenceLimit: boolean;
  belowLowAttendanceThreshold: boolean;
}

export function evaluateStudentAttendance(
  records: Pick<StudentAttendance, 'Status'>[],
  rule?: Pick<AttendanceRule, 'ExamAbsenceLimit' | 'LowAttendancePercentage'>,
): StudentAttendanceSummary {
  const totalDays = records.length;
  const presentDays = records.filter((r) => r.Status === 'Present').length;
  const sickDays = records.filter((r) => r.Status === 'Sick').length;
  const lateDays = records.filter((r) => r.Status === 'Late').length;
  const excusedDays = records.filter((r) => r.Status === 'Excused').length;
  const absentDays = records.filter((r) => r.Status === 'Absent').length;

  const effectivePresent = presentDays + lateDays + excusedDays + sickDays;
  const attendancePercentage =
    totalDays > 0 ? Math.round((effectivePresent / totalDays) * 10000) / 100 : 100;

  return {
    totalDays,
    presentDays,
    absentDays,
    sickDays,
    lateDays,
    excusedDays,
    attendancePercentage,
    exceedsAbsenceLimit: rule ? absentDays > rule.ExamAbsenceLimit : false,
    belowLowAttendanceThreshold: rule ? attendancePercentage < rule.LowAttendancePercentage : false,
  };
}

