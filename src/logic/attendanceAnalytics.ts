import type {
  AppDatabase,
  AttendanceRule,
  AttendanceStatus,
  Personnel,
} from '../types/schema';
import { evaluateStudentAttendance } from './inventoryLibrary';
import { formatClassSectionLabel } from './classLabels';

export interface AttendanceSummaryCounts {
  totalEntities: number;
  totalRecords: number;
  present: number;
  absent: number;
  sick: number;
  excused: number;
  late: number;
  /** Weighted attendance rate ((present + late + excused + sick) / totalRecords * 100) */
  attendanceRate: number;
  /** Physical presence rate ((present + late) / totalRecords * 100) */
  presentRate: number;
  /** Unique individuals with >= 1 Absent record */
  absentPeopleCount: number;
  /** Unique students with absentDays > ExamAbsenceLimit */
  mahroomCount: number;
  /** Unique individuals with totalDays > 0 and below LowAttendancePercentage */
  lowAttendanceCount: number;
}

export interface DayAttendanceStats {
  date: string;
  totalInScope: number;
  marked: number;
  unmarked: number;
  present: number;
  absent: number;
  sick: number;
  excused: number;
  late: number;
}

export interface StudentAttendanceRankingItem {
  studentId: string;
  studentCode: string;
  fullName: string;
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
  belowLowThreshold: boolean;
  remainingBeforeMahroom: number;
}

export interface PersonnelAttendanceRankingItem {
  personnelId: string;
  personnelCode: string;
  fullName: string;
  personnelType: Personnel['PersonnelType'];
  totalDays: number;
  presentDays: number;
  absentDays: number;
  sickDays: number;
  excusedDays: number;
  lateDays: number;
  attendancePercentage: number;
}

export interface StudentAttendanceOverview {
  overall: AttendanceSummaryCounts;
  dayStats: DayAttendanceStats;
  mahroomStudents: StudentAttendanceRankingItem[];
  absentOrMahroomStudents: StudentAttendanceRankingItem[];
  topMostAbsent: StudentAttendanceRankingItem[];
  topMostPresent: StudentAttendanceRankingItem[];
  allRankings: StudentAttendanceRankingItem[];
}

export interface PersonnelAttendanceOverview {
  overall: AttendanceSummaryCounts;
  dayStats: DayAttendanceStats;
  absentPersonnel: PersonnelAttendanceRankingItem[];
  topMostAbsent: PersonnelAttendanceRankingItem[];
  topMostPresent: PersonnelAttendanceRankingItem[];
  allRankings: PersonnelAttendanceRankingItem[];
}

function countByStatus(statuses: AttendanceStatus[]) {
  let present = 0;
  let absent = 0;
  let sick = 0;
  let excused = 0;
  let late = 0;
  for (const status of statuses) {
    if (status === 'Present') present += 1;
    else if (status === 'Absent') absent += 1;
    else if (status === 'Sick') sick += 1;
    else if (status === 'Excused') excused += 1;
    else if (status === 'Late') late += 1;
  }
  return { present, absent, sick, excused, late };
}

export function computeStudentAttendanceOverview(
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
  opts?: {
    classSectionId?: string;
    selectedDate?: string;
    rule?: Pick<AttendanceRule, 'ExamAbsenceLimit' | 'LowAttendancePercentage'>;
    topLimit?: number;
  },
): StudentAttendanceOverview {
  const topLimit = opts?.topLimit ?? 5;
  const classFilter = opts?.classSectionId && opts.classSectionId !== 'ALL' ? opts.classSectionId : null;
  const selectedDate = opts?.selectedDate || '';

  const rule =
    opts?.rule ||
    db.attendanceRules.find((r) => r.SchoolYearId === schoolYearId) || {
      ExamAbsenceLimit: 12,
      LowAttendancePercentage: 75,
    };

  const getCsName = (csId: string) => {
    const cs = db.classSections.find((x) => x.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections);
  };

  // Active (non-withdrawn) enrollments for existing students in the school year
  const existingStudentIds = new Set(db.students.map((s) => s.Id));
  const yearEnrollments = db.studentEnrollments.filter(
    (e) =>
      existingStudentIds.has(e.StudentId) &&
      e.SchoolYearId === schoolYearId &&
      e.Status !== 'Withdrawn' &&
      (!classFilter || e.ClassSectionId === classFilter),
  );

  // Deduplicate studentIds preserving first valid enrollment in scope
  const enrollmentByStudent = new Map<string, string>();
  for (const enr of yearEnrollments) {
    if (!enrollmentByStudent.has(enr.StudentId)) {
      enrollmentByStudent.set(enr.StudentId, enr.ClassSectionId);
    }
  }

  const scopedStudentIds = new Set(enrollmentByStudent.keys());
  const scopedRecords = db.studentAttendance.filter(
    (rec) =>
      rec.SchoolYearId === schoolYearId &&
      (!classFilter || rec.ClassSectionId === classFilter) &&
      scopedStudentIds.has(rec.StudentId),
  );

  const allRankings: StudentAttendanceRankingItem[] = [];
  for (const [studentId, csId] of enrollmentByStudent.entries()) {
    const student = db.students.find((s) => s.Id === studentId);
    if (!student) continue;
    const studentRecs = scopedRecords.filter((r) => r.StudentId === studentId);
    const summary = evaluateStudentAttendance(studentRecs, rule);
    allRankings.push({
      studentId,
      studentCode: student.StudentCode,
      fullName: `${student.FirstName} ${student.FatherName}`.trim(),
      classSectionId: csId,
      className: getCsName(csId),
      totalDays: summary.totalDays,
      presentDays: summary.presentDays,
      absentDays: summary.absentDays,
      sickDays: summary.sickDays,
      excusedDays: summary.excusedDays,
      lateDays: summary.lateDays,
      attendancePercentage: summary.attendancePercentage,
      isMahroom: summary.exceedsAbsenceLimit,
      belowLowThreshold: summary.totalDays > 0 && summary.belowLowAttendanceThreshold,
      remainingBeforeMahroom: Math.max(0, rule.ExamAbsenceLimit - summary.absentDays),
    });
  }

  const totalRecords = scopedRecords.length;
  const counts = countByStatus(scopedRecords.map((r) => r.Status));
  const attendanceRate =
    totalRecords > 0
      ? Math.round(((counts.present + counts.late + counts.excused + counts.sick) / totalRecords) * 100)
      : 0;
  const presentRate =
    totalRecords > 0 ? Math.round(((counts.present + counts.late) / totalRecords) * 100) : 0;

  const mahroomStudents = [...allRankings]
    .filter((s) => s.isMahroom)
    .sort(
      (a, b) =>
        b.absentDays - a.absentDays ||
        a.attendancePercentage - b.attendancePercentage ||
        a.studentCode.localeCompare(b.studentCode),
    );

  const absentOrMahroomStudents = [...allRankings]
    .filter((s) => s.isMahroom || s.absentDays > 0)
    .sort(
      (a, b) =>
        Number(b.isMahroom) - Number(a.isMahroom) ||
        b.absentDays - a.absentDays ||
        a.attendancePercentage - b.attendancePercentage ||
        a.studentCode.localeCompare(b.studentCode),
    );

  const topMostAbsent = [...allRankings]
    .filter((s) => s.absentDays > 0)
    .sort(
      (a, b) =>
        b.absentDays - a.absentDays ||
        a.attendancePercentage - b.attendancePercentage ||
        a.studentCode.localeCompare(b.studentCode),
    )
    .slice(0, topLimit);

  const topMostPresent = [...allRankings]
    .filter((s) => s.presentDays > 0)
    .sort(
      (a, b) =>
        b.presentDays - a.presentDays ||
        b.attendancePercentage - a.attendancePercentage ||
        a.absentDays - b.absentDays ||
        a.studentCode.localeCompare(b.studentCode),
    )
    .slice(0, topLimit);

  const dateRecs = selectedDate ? scopedRecords.filter((r) => r.Date === selectedDate) : [];
  const dateCounts = countByStatus(dateRecs.map((r) => r.Status));
  const totalInScope = allRankings.length;
  const markedStudentIds = new Set(dateRecs.map((r) => r.StudentId));

  return {
    overall: {
      totalEntities: totalInScope,
      totalRecords,
      ...counts,
      attendanceRate,
      presentRate,
      absentPeopleCount: allRankings.filter((s) => s.absentDays > 0).length,
      mahroomCount: mahroomStudents.length,
      lowAttendanceCount: allRankings.filter((s) => s.belowLowThreshold).length,
    },
    dayStats: {
      date: selectedDate,
      totalInScope,
      marked: markedStudentIds.size,
      unmarked: Math.max(0, totalInScope - markedStudentIds.size),
      ...dateCounts,
    },
    mahroomStudents,
    absentOrMahroomStudents,
    topMostAbsent,
    topMostPresent,
    allRankings,
  };
}

export function computePersonnelAttendanceOverview(
  db: Pick<AppDatabase, 'personnel' | 'personnelAttendance'>,
  opts?: {
    selectedDate?: string;
    lowThresholdPct?: number;
    topLimit?: number;
  },
): PersonnelAttendanceOverview {
  const topLimit = opts?.topLimit ?? 5;
  const lowThresholdPct = opts?.lowThresholdPct ?? 75;
  const selectedDate = opts?.selectedDate || '';

  const personnelIds = new Set(db.personnel.map((p) => p.Id));
  const scopedRecords = db.personnelAttendance.filter((r) => personnelIds.has(r.PersonnelId));

  const allRankings: PersonnelAttendanceRankingItem[] = db.personnel.map((p) => {
    const recs = scopedRecords.filter((r) => r.PersonnelId === p.Id);
    const summary = evaluateStudentAttendance(
      recs.map((r) => ({ Status: r.Status })),
      { ExamAbsenceLimit: 999, LowAttendancePercentage: lowThresholdPct },
    );
    return {
      personnelId: p.Id,
      personnelCode: p.PersonnelCode,
      fullName: `${p.FirstName} ${p.FatherName}`.trim(),
      personnelType: p.PersonnelType,
      totalDays: summary.totalDays,
      presentDays: summary.presentDays,
      absentDays: summary.absentDays,
      sickDays: summary.sickDays,
      excusedDays: summary.excusedDays,
      lateDays: summary.lateDays,
      attendancePercentage: summary.attendancePercentage,
    };
  });

  const totalRecords = scopedRecords.length;
  const counts = countByStatus(scopedRecords.map((r) => r.Status));
  const attendanceRate =
    totalRecords > 0
      ? Math.round(((counts.present + counts.late + counts.excused + counts.sick) / totalRecords) * 100)
      : 0;
  const presentRate =
    totalRecords > 0 ? Math.round(((counts.present + counts.late) / totalRecords) * 100) : 0;

  const absentPersonnel = [...allRankings]
    .filter((p) => p.absentDays > 0)
    .sort(
      (a, b) =>
        b.absentDays - a.absentDays ||
        a.attendancePercentage - b.attendancePercentage ||
        a.personnelCode.localeCompare(b.personnelCode),
    );

  const topMostAbsent = absentPersonnel.slice(0, topLimit);
  const topMostPresent = [...allRankings]
    .filter((p) => p.presentDays > 0)
    .sort(
      (a, b) =>
        b.presentDays - a.presentDays ||
        b.attendancePercentage - a.attendancePercentage ||
        a.absentDays - b.absentDays ||
        a.personnelCode.localeCompare(b.personnelCode),
    )
    .slice(0, topLimit);

  const dateRecs = selectedDate ? scopedRecords.filter((r) => r.Date === selectedDate) : [];
  const dateCounts = countByStatus(dateRecs.map((r) => r.Status));
  const markedIds = new Set(dateRecs.map((r) => r.PersonnelId));

  return {
    overall: {
      totalEntities: db.personnel.length,
      totalRecords,
      ...counts,
      attendanceRate,
      presentRate,
      absentPeopleCount: absentPersonnel.length,
      mahroomCount: 0,
      lowAttendanceCount: allRankings.filter(
        (p) => p.totalDays > 0 && p.attendancePercentage < lowThresholdPct,
      ).length,
    },
    dayStats: {
      date: selectedDate,
      totalInScope: db.personnel.length,
      marked: markedIds.size,
      unmarked: Math.max(0, db.personnel.length - markedIds.size),
      ...dateCounts,
    },
    absentPersonnel,
    topMostAbsent,
    topMostPresent,
    allRankings,
  };
}
