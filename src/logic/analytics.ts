import type { AppDatabase, Personnel } from '../types/schema';
import { computeExamAnalytics, type ExamAnalyticsSummary } from './grades';
import {
  computeFinanceSummary,
  computeSchoolAssetValuation,
  computeStationeryRemaining,
  computeTextbookRemaining,
  type SchoolAssetValuation,
} from './inventoryLibrary';
import { countClassSectionStudents, formatClassSectionLabel } from './promotion';
import { getEffectivePlanProgress } from './plansTasks';

import { todayShamsiISO } from '../utils/date';

export interface AttendanceStats {
  total: number;
  present: number;
  absent: number;
  sick: number;
  late: number;
  excused: number;
  presentRate: number;
  attendanceRate: number;
  latestDate: string;
  latestTotal: number;
  latestPresent: number;
  latestAbsent: number;
  todayDate: string;
  todayTotal: number;
  todayPresent: number;
  todayAbsent: number;
  todaySick: number;
  todayLate: number;
  todayExcused: number;
  todayAttendanceRate: number;
}

export interface ClassSectionSummary {
  id: string;
  name: string;
  shift: string;
  supervisorName: string;
  studentCount: number;
  subjectCount: number;
  weeklyPeriods: number;
  attendanceRate: number;
  averageGradePct: number;
  midtermAvgPct: number;
  finalAvgPct: number;
  combinedAvgPct: number;
  midtermEntries: number;
  finalEntries: number;
}

export interface PersonnelRoleStat {
  type: Personnel['PersonnelType'];
  count: number;
  weeklyHours: number;
}

export interface ExamResultBreakdown {
  totalGraded: number;
  pass: number;
  conditional: number;
  fail: number;
  averagePct: number;
}

export interface DashboardAnalytics {
  attendanceStats: AttendanceStats;
  classSummaries: ClassSectionSummary[];
  personnelBreakdown: PersonnelRoleStat[];
  studentStatusBreakdown: { status: string; count: number }[];
  examResultBreakdown: ExamResultBreakdown;
  examAnalytics: ExamAnalyticsSummary;
  financeSummary: { totalIncome: number; totalExpenses: number; netBalance: number };
  financeByCategory: { categoryName: string; type: 'Income' | 'Expense'; amount: number }[];
  operationsSummary: {
    totalBooks: number;
    availableBooks: number;
    activeLoans: number;
    overdueLoans: number;
    textbooksDistributed: number;
    textbooksRemaining: number;
    stationeryDistributed: number;
    stationeryRemaining: number;
    inventoryItemsCount: number;
    inventoryTotalValue: number;
    lowStockCount: number;
    plansCount: number;
    avgPlanProgress: number;
    tasksTotal: number;
    tasksCompleted: number;
  };
  assetValuation: SchoolAssetValuation;
}

export function computeDashboardAnalytics(
  db: AppDatabase,
  activeYearId: string,
): DashboardAnalytics {
  const activeStudentIds = new Set(db.students.map((s) => s.Id));
  const yearAttendance = db.studentAttendance.filter(
    (a) => a.SchoolYearId === activeYearId && activeStudentIds.has(a.StudentId),
  );
  const present = yearAttendance.filter((a) => a.Status === 'Present').length;
  const absent = yearAttendance.filter((a) => a.Status === 'Absent').length;
  const sick = yearAttendance.filter((a) => a.Status === 'Sick').length;
  const late = yearAttendance.filter((a) => a.Status === 'Late').length;
  const excused = yearAttendance.filter((a) => a.Status === 'Excused').length;
  const attTotal = yearAttendance.length;
  const presentRate = attTotal > 0 ? Math.round(((present + late) / attTotal) * 100) : 0;
  const attendanceRate =
    attTotal > 0 ? Math.round(((present + late + excused + sick) / attTotal) * 100) : 0;

  const latestDate =
    yearAttendance.length > 0
      ? yearAttendance.reduce((max, r) => (r.Date > max ? r.Date : max), yearAttendance[0].Date)
      : '';
  const latestDayRecs = latestDate ? yearAttendance.filter((a) => a.Date === latestDate) : [];
  const latestTotal = latestDayRecs.length;
  const latestPresent = latestDayRecs.filter(
    (a) => a.Status === 'Present' || a.Status === 'Late',
  ).length;
  const latestAbsent = latestDayRecs.filter((a) => a.Status === 'Absent').length;

  const todayDate = todayShamsiISO();
  const todayRecs = yearAttendance.filter((a) => a.Date === todayDate);
  const todayPresent = todayRecs.filter((a) => a.Status === 'Present').length;
  const todayAbsent = todayRecs.filter((a) => a.Status === 'Absent').length;
  const todaySick = todayRecs.filter((a) => a.Status === 'Sick').length;
  const todayLate = todayRecs.filter((a) => a.Status === 'Late').length;
  const todayExcused = todayRecs.filter((a) => a.Status === 'Excused').length;
  const todayTotal = todayRecs.length;
  const todayAttendanceRate =
    todayTotal > 0
      ? Math.round(((todayPresent + todayLate + todayExcused + todaySick) / todayTotal) * 100)
      : 0;

  const yearClassSections = db.classSections.filter((cs) => cs.SchoolYearId === activeYearId);
  const examAnalytics = computeExamAnalytics(db, activeYearId);
  const examStatsByClassId = new Map(
    examAnalytics.classStats.map((row) => [row.classSectionId, row]),
  );

  const classSummaries: ClassSectionSummary[] = yearClassSections.map((cs) => {
    const sup = db.personnel.find((p) => p.Id === cs.SupervisorPersonnelId);

    const studentCount = countClassSectionStudents(db, cs.Id, activeYearId);
    const classSubjects = db.classSubjects.filter((sub) => sub.ClassSectionId === cs.Id);
    const weeklyPeriods = classSubjects.reduce((acc, sub) => acc + sub.WeeklyPeriods, 0);

    const csAtt = yearAttendance.filter((a) => a.ClassSectionId === cs.Id);
    const csAttPresent = csAtt.filter(
      (a) =>
        a.Status === 'Present' ||
        a.Status === 'Late' ||
        a.Status === 'Excused' ||
        a.Status === 'Sick',
    ).length;
    const csAttRate = csAtt.length > 0 ? Math.round((csAttPresent / csAtt.length) * 100) : 0;

    const csExam = examStatsByClassId.get(cs.Id);
    const midtermAvgPct = csExam?.midterm.avgPct ?? 0;
    const finalAvgPct = csExam?.final.avgPct ?? 0;
    const combinedAvgPct = csExam?.combined.avgPct ?? 0;

    return {
      id: cs.Id,
      name: formatClassSectionLabel(cs, db.classes, db.sections),
      shift: cs.Shift,
      supervisorName: sup ? `${sup.FirstName} ${sup.FatherName}` : '—',
      studentCount,
      subjectCount: classSubjects.length,
      weeklyPeriods,
      attendanceRate: csAttRate,
      averageGradePct: Math.round(combinedAvgPct),
      midtermAvgPct,
      finalAvgPct,
      combinedAvgPct,
      midtermEntries: csExam?.midterm.subjectEntries ?? 0,
      finalEntries: csExam?.final.subjectEntries ?? 0,
    };
  });

  const personnelTypes: Personnel['PersonnelType'][] = ['Teacher', 'Mudarris', 'Admin', 'Support'];
  const personnelBreakdown: PersonnelRoleStat[] = personnelTypes.map((type) => {
    const matched = db.personnel.filter((p) => p.PersonnelType === type);
    return {
      type,
      count: matched.length,
      weeklyHours: matched.reduce((acc, p) => acc + (p.WeeklyTeachingHours || 0), 0),
    };
  });

  const studentStatuses = ['Active', 'Suspended', 'Graduated', 'Transferred', 'Dropped'] as const;
  const studentStatusBreakdown = studentStatuses.map((status) => ({
    status,
    count: db.students.filter((s) => s.Status === status).length,
  }));

  const financeSummary = computeFinanceSummary(db.income, db.expenses);
  const financeByCategory = db.financeCategories
    .map((cat) => {
      const amount =
        cat.Type === 'Income'
          ? db.income.filter((r) => r.CategoryId === cat.Id).reduce((s, r) => s + r.Amount, 0)
          : db.expenses.filter((r) => r.CategoryId === cat.Id).reduce((s, r) => s + r.Amount, 0);
      return {
        categoryName: cat.Name,
        type: cat.Type,
        amount,
      };
    })
    .filter((x) => x.amount > 0);

  const totalBooks = db.libraryBooks.reduce((s, b) => s + b.Copies, 0);
  const activeLoansList = db.libraryTransactions.filter(
    (tr) => tr.Status === 'Borrowed' || tr.Status === 'Overdue',
  );
  const availableBooks = Math.max(0, totalBooks - activeLoansList.length);
  const overdueLoans = db.libraryTransactions.filter((tr) => tr.Status === 'Overdue').length;

  const yearTextbooks = db.textbooks.filter((tb) => tb.SchoolYearId === activeYearId);
  const textbooksDistributed = yearTextbooks.reduce((s, tb) => s + tb.DistributedCount, 0);
  const textbooksRemaining = yearTextbooks.reduce((s, tb) => s + computeTextbookRemaining(tb), 0);

  const yearStationeryItems = (db.stationeryItems || []).filter(
    (st) => !st.SchoolYearId || st.SchoolYearId === activeYearId,
  );
  const stationeryDistributed =
    yearStationeryItems.length > 0
      ? yearStationeryItems.reduce((s, st) => s + st.DistributedCount, 0)
      : db.stationeryDistribution
          .filter((sd) => !sd.SchoolYearId || sd.SchoolYearId === activeYearId)
          .reduce((s, sd) => s + sd.Quantity, 0);
  const stationeryRemaining = yearStationeryItems.reduce(
    (s, st) => s + computeStationeryRemaining(st),
    0,
  );

  const assetValuation = computeSchoolAssetValuation(db, activeYearId);
  const inventoryTotalValue = assetValuation.inventoryTotalValue;
  const lowStockCount = db.inventoryItems.filter((item) => item.CurrentQuantity <= 5).length;

  const planLatestPercentages = db.plans.map((p) =>
    getEffectivePlanProgress(p, db.planProgress),
  );
  const avgPlanProgress =
    planLatestPercentages.length > 0
      ? Math.round(planLatestPercentages.reduce((a, b) => a + b, 0) / planLatestPercentages.length)
      : 0;

  const tasksCompleted = db.tasks.filter((tk) => tk.Status === 'Completed').length;

  return {
    attendanceStats: {
      total: attTotal,
      present,
      absent,
      sick,
      late,
      excused,
      presentRate,
      attendanceRate,
      latestDate,
      latestTotal,
      latestPresent,
      latestAbsent,
      todayDate,
      todayTotal,
      todayPresent,
      todayAbsent,
      todaySick,
      todayLate,
      todayExcused,
      todayAttendanceRate,
    },
    classSummaries,
    personnelBreakdown,
    studentStatusBreakdown,
    examResultBreakdown: {
      totalGraded: examAnalytics.totals.combined.studentsEvaluated,
      pass: examAnalytics.totals.combined.pass,
      conditional: examAnalytics.totals.combined.conditional,
      fail: examAnalytics.totals.combined.repeat,
      averagePct: Math.round(examAnalytics.totals.combined.avgPct),
    },
    examAnalytics,
    financeSummary,
    financeByCategory,
    operationsSummary: {
      totalBooks,
      availableBooks,
      activeLoans: activeLoansList.length,
      overdueLoans,
      textbooksDistributed,
      textbooksRemaining,
      stationeryDistributed,
      stationeryRemaining,
      inventoryItemsCount: db.inventoryItems.length,
      inventoryTotalValue,
      lowStockCount,
      plansCount: db.plans.length,
      avgPlanProgress,
      tasksTotal: db.tasks.length,
      tasksCompleted,
    },
    assetValuation,
  };
}
