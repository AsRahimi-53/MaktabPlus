import type {
  AppDatabase,
  AttendanceRule,
  AttendanceStatus,
  Student,
  StudentAttendance,
} from '../types/schema';
import { formatClassSectionLabel } from './classLabels';
import { evaluateStudentAttendance } from './inventoryLibrary';
import { ensureShamsiISO, parseDateParts } from '../utils/date';

export type AttendanceReportScope = 'ALL' | 'CLASS';
export type DailyReportPeriod = 'day' | 'dayByDay' | 'all';
export type DailyStatusFilter = 'BOTH' | 'PRESENT' | 'ABSENT';
export type QualityReportPeriod = 'day' | 'month' | 'year';
export type AttendanceQualityTier = 'Excellent' | 'Good' | 'Warning' | 'Mahroom' | 'NoData';

export interface DailyStudentEntry {
  studentId: string;
  studentCode: string;
  fullName: string;
  fatherName: string;
  classSectionId: string;
  className: string;
  status: AttendanceStatus;
  notes: string;
}

export interface DailyClassBlock {
  classSectionId: string;
  className: string;
  totalEnrolled: number;
  markedCount: number;
  unmarkedCount: number;
  presentCount: number;
  absentCount: number;
  sickCount: number;
  excusedCount: number;
  lateCount: number;
  presentStudents: DailyStudentEntry[];
  absentStudents: DailyStudentEntry[];
  otherStudents: DailyStudentEntry[];
}

export interface DailyReportDaySection {
  date: string;
  classes: DailyClassBlock[];
  totals: {
    totalEnrolled: number;
    markedCount: number;
    unmarkedCount: number;
    presentCount: number;
    absentCount: number;
    sickCount: number;
    excusedCount: number;
    lateCount: number;
  };
}

export interface CumulativeStudentRow {
  studentId: string;
  studentCode: string;
  fullName: string;
  fatherName: string;
  classSectionId: string;
  className: string;
  totalDays: number;
  presentDays: number;
  absentDays: number;
  sickDays: number;
  excusedDays: number;
  lateDays: number;
  attendancePercentage: number;
  isMahroom: boolean;
  presentDates: string[];
  absentDates: string[];
}

export interface CumulativeClassBlock {
  classSectionId: string;
  className: string;
  totalEnrolled: number;
  totalPresentMarks: number;
  totalAbsentMarks: number;
  totalOtherMarks: number;
  totalMarks: number;
  attendanceRate: number;
  rows: CumulativeStudentRow[];
}

export interface DailyClassAttendanceReport {
  scope: AttendanceReportScope;
  period: DailyReportPeriod;
  statusFilter: DailyStatusFilter;
  selectedDate: string;
  monthFilter: string;
  daySections: DailyReportDaySection[];
  cumulativeClasses: CumulativeClassBlock[];
  totals: {
    classesCount: number;
    studentsCount: number;
    daysCount: number;
    presentCount: number;
    absentCount: number;
    otherCount: number;
  };
}

export interface QualityStudentRow {
  studentId: string;
  studentCode: string;
  fullName: string;
  fatherName: string;
  classSectionId: string;
  className: string;
  totalDays: number;
  presentDays: number;
  absentDays: number;
  sickDays: number;
  excusedDays: number;
  lateDays: number;
  attendancePercentage: number;
  yearAbsentDays: number;
  isMahroom: boolean;
  belowLowThreshold: boolean;
  qualityTier: AttendanceQualityTier;
}

export interface QualityClassSummary {
  classSectionId: string;
  className: string;
  totalStudents: number;
  markedStudents: number;
  totalMarks: number;
  presentMarks: number;
  absentMarks: number;
  sickMarks: number;
  excusedMarks: number;
  lateMarks: number;
  avgAttendancePct: number;
  excellentCount: number;
  goodCount: number;
  warningCount: number;
  mahroomCount: number;
  noDataCount: number;
  students: QualityStudentRow[];
}

export interface AttendanceQualityReport {
  periodType: QualityReportPeriod;
  scope: AttendanceReportScope;
  selectedDate: string;
  selectedMonth: string;
  yearName: string;
  rule: Pick<AttendanceRule, 'ExamAbsenceLimit' | 'LowAttendancePercentage'>;
  classSummaries: QualityClassSummary[];
  allRows: QualityStudentRow[];
  totals: {
    classesCount: number;
    totalStudents: number;
    markedStudents: number;
    totalMarks: number;
    presentMarks: number;
    absentMarks: number;
    sickMarks: number;
    excusedMarks: number;
    lateMarks: number;
    avgAttendancePct: number;
    excellentCount: number;
    goodCount: number;
    warningCount: number;
    mahroomCount: number;
    noDataCount: number;
  };
}

function getScopedClassSections(
  db: Pick<AppDatabase, 'classSections' | 'classes' | 'sections'>,
  schoolYearId: string,
  options: {
    scope: AttendanceReportScope;
    classSectionId?: string;
    allowedClassSectionIds?: string[];
  },
) {
  const allowedSet =
    options.allowedClassSectionIds && options.allowedClassSectionIds.length > 0
      ? new Set(options.allowedClassSectionIds)
      : null;

  let list = db.classSections.filter((cs) => cs.SchoolYearId === schoolYearId);
  if (allowedSet) {
    list = list.filter((cs) => allowedSet.has(cs.Id));
  }
  if (options.scope === 'CLASS' && options.classSectionId) {
    list = list.filter((cs) => cs.Id === options.classSectionId);
  }

  return list.map((cs) => ({
    cs,
    label: formatClassSectionLabel(cs, db.classes, db.sections, cs.Id),
  }));
}

function getEnrolledStudentsByClass(
  db: Pick<AppDatabase, 'students' | 'studentEnrollments'>,
  schoolYearId: string,
  classSectionIds: string[],
): Map<string, Student[]> {
  const studentMap = new Map(db.students.map((s) => [s.Id, s]));
  const csSet = new Set(classSectionIds);
  const byClass = new Map<string, Student[]>();
  const seenPerClass = new Map<string, Set<string>>();

  for (const csId of classSectionIds) {
    byClass.set(csId, []);
    seenPerClass.set(csId, new Set());
  }

  for (const enr of db.studentEnrollments) {
    if (
      enr.SchoolYearId !== schoolYearId ||
      enr.Status === 'Withdrawn' ||
      !csSet.has(enr.ClassSectionId)
    ) {
      continue;
    }
    const st = studentMap.get(enr.StudentId);
    if (!st) continue;
    const seen = seenPerClass.get(enr.ClassSectionId)!;
    if (seen.has(st.Id)) continue;
    seen.add(st.Id);
    byClass.get(enr.ClassSectionId)!.push(st);
  }

  for (const [, list] of byClass.entries()) {
    list.sort((a, b) => a.StudentCode.localeCompare(b.StudentCode));
  }

  return byClass;
}

function buildDaySectionForDate(
  date: string,
  scopedClasses: { cs: { Id: string }; label: string }[],
  enrolledByClass: Map<string, Student[]>,
  recordsForDate: StudentAttendance[],
): DailyReportDaySection {
  const recByCsStudent = new Map<string, StudentAttendance>();
  for (const rec of recordsForDate) {
    recByCsStudent.set(`${rec.ClassSectionId}::${rec.StudentId}`, rec);
  }

  const classes: DailyClassBlock[] = [];
  let totalEnrolled = 0;
  let markedCount = 0;
  let unmarkedCount = 0;
  let presentCount = 0;
  let absentCount = 0;
  let sickCount = 0;
  let excusedCount = 0;
  let lateCount = 0;

  for (const { cs, label } of scopedClasses) {
    const enrolled = enrolledByClass.get(cs.Id) || [];
    const presentStudents: DailyStudentEntry[] = [];
    const absentStudents: DailyStudentEntry[] = [];
    const otherStudents: DailyStudentEntry[] = [];
    let cSick = 0;
    let cExcused = 0;
    let cLate = 0;
    let cMarked = 0;

    for (const st of enrolled) {
      const rec = recByCsStudent.get(`${cs.Id}::${st.Id}`);
      if (!rec) continue;
      cMarked += 1;
      const entry: DailyStudentEntry = {
        studentId: st.Id,
        studentCode: st.StudentCode,
        fullName: `${st.FirstName} ${st.FatherName}`.trim(),
        fatherName: st.FatherName,
        classSectionId: cs.Id,
        className: label,
        status: rec.Status,
        notes: rec.Notes || '',
      };
      if (rec.Status === 'Present') {
        presentStudents.push(entry);
      } else if (rec.Status === 'Absent') {
        absentStudents.push(entry);
      } else {
        otherStudents.push(entry);
        if (rec.Status === 'Sick') cSick += 1;
        else if (rec.Status === 'Excused') cExcused += 1;
        else if (rec.Status === 'Late') cLate += 1;
      }
    }

    const cUnmarked = Math.max(0, enrolled.length - cMarked);
    classes.push({
      classSectionId: cs.Id,
      className: label,
      totalEnrolled: enrolled.length,
      markedCount: cMarked,
      unmarkedCount: cUnmarked,
      presentCount: presentStudents.length,
      absentCount: absentStudents.length,
      sickCount: cSick,
      excusedCount: cExcused,
      lateCount: cLate,
      presentStudents,
      absentStudents,
      otherStudents,
    });

    totalEnrolled += enrolled.length;
    markedCount += cMarked;
    unmarkedCount += cUnmarked;
    presentCount += presentStudents.length;
    absentCount += absentStudents.length;
    sickCount += cSick;
    excusedCount += cExcused;
    lateCount += cLate;
  }

  return {
    date,
    classes,
    totals: {
      totalEnrolled,
      markedCount,
      unmarkedCount,
      presentCount,
      absentCount,
      sickCount,
      excusedCount,
      lateCount,
    },
  };
}

export function buildDailyClassAttendanceReport(
  db: Pick<
    AppDatabase,
    | 'students'
    | 'studentEnrollments'
    | 'classSections'
    | 'classes'
    | 'sections'
    | 'studentAttendance'
    | 'attendanceRules'
  >,
  schoolYearId: string,
  options: {
    scope: AttendanceReportScope;
    classSectionId?: string;
    allowedClassSectionIds?: string[];
    period: DailyReportPeriod;
    statusFilter?: DailyStatusFilter;
    selectedDate: string;
    monthFilter?: string; // 'ALL' or 'YYYY-MM'
    rule?: Pick<AttendanceRule, 'ExamAbsenceLimit' | 'LowAttendancePercentage'>;
  },
): DailyClassAttendanceReport {
  const statusFilter: DailyStatusFilter = options.statusFilter || 'BOTH';
  const monthFilter = options.monthFilter || 'ALL';
  const selectedDate = ensureShamsiISO(options.selectedDate) || options.selectedDate;
  const rule =
    options.rule ||
    db.attendanceRules.find((r) => r.SchoolYearId === schoolYearId) || {
      ExamAbsenceLimit: 12,
      LowAttendancePercentage: 75,
    };

  const scopedClasses = getScopedClassSections(db, schoolYearId, {
    scope: options.scope,
    classSectionId: options.classSectionId,
    allowedClassSectionIds: options.allowedClassSectionIds,
  });
  const classIds = scopedClasses.map((x) => x.cs.Id);
  const classIdSet = new Set(classIds);
  const enrolledByClass = getEnrolledStudentsByClass(db, schoolYearId, classIds);
  const enrolledStudentIds = new Set<string>();
  for (const list of enrolledByClass.values()) {
    for (const s of list) enrolledStudentIds.add(s.Id);
  }

  const scopedRecords = db.studentAttendance.filter(
    (rec) =>
      rec.SchoolYearId === schoolYearId &&
      classIdSet.has(rec.ClassSectionId) &&
      enrolledStudentIds.has(rec.StudentId),
  );

  if (options.period === 'day') {
    const dayRecords = scopedRecords.filter(
      (r) => (ensureShamsiISO(r.Date) || r.Date) === selectedDate,
    );
    const daySection = buildDaySectionForDate(
      selectedDate,
      scopedClasses,
      enrolledByClass,
      dayRecords,
    );
    return {
      scope: options.scope,
      period: 'day',
      statusFilter,
      selectedDate,
      monthFilter,
      daySections: [daySection],
      cumulativeClasses: [],
      totals: {
        classesCount: scopedClasses.length,
        studentsCount: enrolledStudentIds.size,
        daysCount: 1,
        presentCount: daySection.totals.presentCount,
        absentCount: daySection.totals.absentCount,
        otherCount:
          daySection.totals.sickCount +
          daySection.totals.excusedCount +
          daySection.totals.lateCount,
      },
    };
  }

  if (options.period === 'dayByDay') {
    const dateSet = new Set<string>();
    const recordsByDate = new Map<string, StudentAttendance[]>();
    for (const rec of scopedRecords) {
      const d = ensureShamsiISO(rec.Date) || rec.Date;
      if (monthFilter !== 'ALL' && !d.startsWith(monthFilter)) continue;
      dateSet.add(d);
      const arr = recordsByDate.get(d);
      if (arr) arr.push(rec);
      else recordsByDate.set(d, [rec]);
    }
    const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
    const daySections = sortedDates.map((d) =>
      buildDaySectionForDate(d, scopedClasses, enrolledByClass, recordsByDate.get(d) || []),
    );
    const presentCount = daySections.reduce((s, d) => s + d.totals.presentCount, 0);
    const absentCount = daySections.reduce((s, d) => s + d.totals.absentCount, 0);
    const otherCount = daySections.reduce(
      (s, d) => s + d.totals.sickCount + d.totals.excusedCount + d.totals.lateCount,
      0,
    );

    return {
      scope: options.scope,
      period: 'dayByDay',
      statusFilter,
      selectedDate,
      monthFilter,
      daySections,
      cumulativeClasses: [],
      totals: {
        classesCount: scopedClasses.length,
        studentsCount: enrolledStudentIds.size,
        daysCount: daySections.length,
        presentCount,
        absentCount,
        otherCount,
      },
    };
  }

  // period === 'all' (Cumulative class-by-class attendance roster across all recorded days)
  const cumulativeClasses: CumulativeClassBlock[] = [];
  let totalPresent = 0;
  let totalAbsent = 0;
  let totalOther = 0;

  for (const { cs, label } of scopedClasses) {
    const enrolled = enrolledByClass.get(cs.Id) || [];
    const classRecs = scopedRecords.filter((r) => r.ClassSectionId === cs.Id);
    const rows: CumulativeStudentRow[] = enrolled.map((st) => {
      const stRecs = classRecs
        .filter((r) => r.StudentId === st.Id)
        .sort((a, b) => a.Date.localeCompare(b.Date));
      const summary = evaluateStudentAttendance(stRecs, rule);
      const presentDates = stRecs
        .filter((r) => r.Status === 'Present')
        .map((r) => ensureShamsiISO(r.Date) || r.Date);
      const absentDates = stRecs
        .filter((r) => r.Status === 'Absent')
        .map((r) => ensureShamsiISO(r.Date) || r.Date);

      return {
        studentId: st.Id,
        studentCode: st.StudentCode,
        fullName: `${st.FirstName} ${st.FatherName}`.trim(),
        fatherName: st.FatherName,
        classSectionId: cs.Id,
        className: label,
        totalDays: summary.totalDays,
        presentDays: summary.presentDays,
        absentDays: summary.absentDays,
        sickDays: summary.sickDays,
        excusedDays: summary.excusedDays,
        lateDays: summary.lateDays,
        attendancePercentage: summary.attendancePercentage,
        isMahroom: summary.exceedsAbsenceLimit,
        presentDates,
        absentDates,
      };
    });

    const cPresent = rows.reduce((s, r) => s + r.presentDays, 0);
    const cAbsent = rows.reduce((s, r) => s + r.absentDays, 0);
    const cOther = rows.reduce((s, r) => s + r.sickDays + r.excusedDays + r.lateDays, 0);
    const cTotal = cPresent + cAbsent + cOther;
    const cRate = cTotal > 0 ? Math.round(((cPresent + cOther) / cTotal) * 100) : 0;

    totalPresent += cPresent;
    totalAbsent += cAbsent;
    totalOther += cOther;

    cumulativeClasses.push({
      classSectionId: cs.Id,
      className: label,
      totalEnrolled: enrolled.length,
      totalPresentMarks: cPresent,
      totalAbsentMarks: cAbsent,
      totalOtherMarks: cOther,
      totalMarks: cTotal,
      attendanceRate: cRate,
      rows,
    });
  }

  const uniqueDatesCount = new Set(
    scopedRecords.map((r) => ensureShamsiISO(r.Date) || r.Date),
  ).size;

  return {
    scope: options.scope,
    period: 'all',
    statusFilter,
    selectedDate,
    monthFilter,
    daySections: [],
    cumulativeClasses,
    totals: {
      classesCount: scopedClasses.length,
      studentsCount: enrolledStudentIds.size,
      daysCount: uniqueDatesCount,
      presentCount: totalPresent,
      absentCount: totalAbsent,
      otherCount: totalOther,
    },
  };
}

export function buildAttendanceQualityReport(
  db: Pick<
    AppDatabase,
    | 'students'
    | 'studentEnrollments'
    | 'classSections'
    | 'classes'
    | 'sections'
    | 'schoolYears'
    | 'studentAttendance'
    | 'attendanceRules'
  >,
  schoolYearId: string,
  options: {
    periodType: QualityReportPeriod;
    scope: AttendanceReportScope;
    classSectionId?: string;
    allowedClassSectionIds?: string[];
    selectedDate: string;
    selectedMonth?: string; // 'YYYY-MM'
    rule?: Pick<AttendanceRule, 'ExamAbsenceLimit' | 'LowAttendancePercentage'>;
  },
): AttendanceQualityReport {
  const selectedDate = ensureShamsiISO(options.selectedDate) || options.selectedDate;
  const dateParts = parseDateParts(selectedDate);
  const defaultMonth = dateParts
    ? `${String(dateParts.year).padStart(4, '0')}-${String(dateParts.month).padStart(2, '0')}`
    : selectedDate.slice(0, 7);
  const selectedMonth = options.selectedMonth || defaultMonth;
  const yearName = db.schoolYears.find((y) => y.Id === schoolYearId)?.YearName || '';

  const rule =
    options.rule ||
    db.attendanceRules.find((r) => r.SchoolYearId === schoolYearId) || {
      ExamAbsenceLimit: 12,
      LowAttendancePercentage: 75,
    };

  const scopedClasses = getScopedClassSections(db, schoolYearId, {
    scope: options.scope,
    classSectionId: options.classSectionId,
    allowedClassSectionIds: options.allowedClassSectionIds,
  });
  const classIds = scopedClasses.map((x) => x.cs.Id);
  const enrolledByClass = getEnrolledStudentsByClass(db, schoolYearId, classIds);

  const yearRecsByStudent = new Map<string, StudentAttendance[]>();
  const periodRecsByStudent = new Map<string, StudentAttendance[]>();

  for (const rec of db.studentAttendance) {
    if (rec.SchoolYearId !== schoolYearId) continue;
    const normDate = ensureShamsiISO(rec.Date) || rec.Date;

    const yList = yearRecsByStudent.get(rec.StudentId);
    if (yList) yList.push(rec);
    else yearRecsByStudent.set(rec.StudentId, [rec]);

    const matchesPeriod =
      options.periodType === 'year'
        ? true
        : options.periodType === 'month'
          ? normDate.startsWith(selectedMonth)
          : normDate === selectedDate;

    if (matchesPeriod) {
      const pList = periodRecsByStudent.get(rec.StudentId);
      if (pList) pList.push(rec);
      else periodRecsByStudent.set(rec.StudentId, [rec]);
    }
  }

  const classSummaries: QualityClassSummary[] = [];
  const allRows: QualityStudentRow[] = [];

  for (const { cs, label } of scopedClasses) {
    const enrolled = enrolledByClass.get(cs.Id) || [];
    const students: QualityStudentRow[] = enrolled.map((st) => {
      const yearRecs = yearRecsByStudent.get(st.Id) || [];
      const yearSummary = evaluateStudentAttendance(yearRecs, rule);
      const periodRecs = periodRecsByStudent.get(st.Id) || [];
      const periodSummary = evaluateStudentAttendance(periodRecs, rule);

      let qualityTier: AttendanceQualityTier = 'NoData';
      if (periodSummary.totalDays === 0) {
        qualityTier = 'NoData';
      } else if (yearSummary.exceedsAbsenceLimit) {
        qualityTier = 'Mahroom';
      } else if (periodSummary.attendancePercentage < rule.LowAttendancePercentage) {
        qualityTier = 'Warning';
      } else if (periodSummary.attendancePercentage >= 90) {
        qualityTier = 'Excellent';
      } else {
        qualityTier = 'Good';
      }

      const row: QualityStudentRow = {
        studentId: st.Id,
        studentCode: st.StudentCode,
        fullName: `${st.FirstName} ${st.FatherName}`.trim(),
        fatherName: st.FatherName,
        classSectionId: cs.Id,
        className: label,
        totalDays: periodSummary.totalDays,
        presentDays: periodSummary.presentDays,
        absentDays: periodSummary.absentDays,
        sickDays: periodSummary.sickDays,
        excusedDays: periodSummary.excusedDays,
        lateDays: periodSummary.lateDays,
        attendancePercentage: periodSummary.totalDays > 0 ? periodSummary.attendancePercentage : 0,
        yearAbsentDays: yearSummary.absentDays,
        isMahroom: yearSummary.exceedsAbsenceLimit,
        belowLowThreshold:
          periodSummary.totalDays > 0 &&
          periodSummary.attendancePercentage < rule.LowAttendancePercentage,
        qualityTier,
      };
      allRows.push(row);
      return row;
    });

    const markedStudents = students.filter((s) => s.totalDays > 0).length;
    const totalMarks = students.reduce((s, r) => s + r.totalDays, 0);
    const presentMarks = students.reduce((s, r) => s + r.presentDays, 0);
    const absentMarks = students.reduce((s, r) => s + r.absentDays, 0);
    const sickMarks = students.reduce((s, r) => s + r.sickDays, 0);
    const excusedMarks = students.reduce((s, r) => s + r.excusedDays, 0);
    const lateMarks = students.reduce((s, r) => s + r.lateDays, 0);
    const effectivePresentMarks = presentMarks + lateMarks + excusedMarks + sickMarks;
    const avgAttendancePct =
      totalMarks > 0 ? Math.round((effectivePresentMarks / totalMarks) * 10000) / 100 : 0;

    classSummaries.push({
      classSectionId: cs.Id,
      className: label,
      totalStudents: students.length,
      markedStudents,
      totalMarks,
      presentMarks,
      absentMarks,
      sickMarks,
      excusedMarks,
      lateMarks,
      avgAttendancePct,
      excellentCount: students.filter((s) => s.qualityTier === 'Excellent').length,
      goodCount: students.filter((s) => s.qualityTier === 'Good').length,
      warningCount: students.filter((s) => s.qualityTier === 'Warning').length,
      mahroomCount: students.filter((s) => s.qualityTier === 'Mahroom').length,
      noDataCount: students.filter((s) => s.qualityTier === 'NoData').length,
      students,
    });
  }

  const totalMarks = classSummaries.reduce((s, c) => s + c.totalMarks, 0);
  const presentMarks = classSummaries.reduce((s, c) => s + c.presentMarks, 0);
  const absentMarks = classSummaries.reduce((s, c) => s + c.absentMarks, 0);
  const sickMarks = classSummaries.reduce((s, c) => s + c.sickMarks, 0);
  const excusedMarks = classSummaries.reduce((s, c) => s + c.excusedMarks, 0);
  const lateMarks = classSummaries.reduce((s, c) => s + c.lateMarks, 0);
  const effectiveTotal = presentMarks + lateMarks + excusedMarks + sickMarks;

  return {
    periodType: options.periodType,
    scope: options.scope,
    selectedDate,
    selectedMonth,
    yearName,
    rule,
    classSummaries,
    allRows,
    totals: {
      classesCount: classSummaries.length,
      totalStudents: allRows.length,
      markedStudents: allRows.filter((r) => r.totalDays > 0).length,
      totalMarks,
      presentMarks,
      absentMarks,
      sickMarks,
      excusedMarks,
      lateMarks,
      avgAttendancePct:
        totalMarks > 0 ? Math.round((effectiveTotal / totalMarks) * 10000) / 100 : 0,
      excellentCount: allRows.filter((r) => r.qualityTier === 'Excellent').length,
      goodCount: allRows.filter((r) => r.qualityTier === 'Good').length,
      warningCount: allRows.filter((r) => r.qualityTier === 'Warning').length,
      mahroomCount: allRows.filter((r) => r.qualityTier === 'Mahroom').length,
      noDataCount: allRows.filter((r) => r.qualityTier === 'NoData').length,
    },
  };
}
