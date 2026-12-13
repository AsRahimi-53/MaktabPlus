import type {
  AppDatabase,
  ClassSection,
  GradeResult,
  GradeRule,
  SchoolClass,
  SchoolYear,
  Section,
  StudentExitHistory,
} from '../types/schema';
import { buildClassFinalResults, evaluateStudentOverallResult } from './grades';
import { formatClassSectionLabel, repairClassSectionsData } from './classLabels';

export { formatClassSectionLabel, repairClassSectionsData };

export type PromotionAction = 'Promote' | 'Repeat' | 'Graduate' | 'KeepSame' | 'Pending';

export interface StudentPromotionCandidate {
  studentId: string;
  studentCode: string;
  fullName: string;
  currentClassSectionId: string;
  currentClassId: string;
  currentSectionId: string;
  currentClassName: string;
  currentLevel: number;
  gradedSubjectsCount: number;
  averagePercentage: number;
  overallResult: GradeResult | 'Pending';
  recommendedAction: PromotionAction;
  targetClassId: string;
  targetSectionId: string;
}

export interface PromotionDecisionInput {
  studentId: string;
  sourceClassSectionId: string;
  sourceSectionId: string;
  action: PromotionAction;
  targetClassId: string;
  targetSectionId: string;
}

export interface ProjectedClassStat {
  classId: string;
  sectionId: string;
  className: string;
  sectionName: string;
  label: string;
  level: number;
  promotedInCount: number;
  repeatedCount: number;
  existingTargetCount: number;
  totalCount: number;
}

const EASTERN_TO_ASCII: Record<string, string> = {
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

const ASCII_TO_EASTERN: Record<string, string> = {
  '0': '۰',
  '1': '۱',
  '2': '۲',
  '3': '۳',
  '4': '۴',
  '5': '۵',
  '6': '۶',
  '7': '۷',
  '8': '۸',
  '9': '۹',
};

export function normalizeDigitsToAscii(input: string): string {
  return input.replace(/[۰-۹٠-٩]/g, (ch) => EASTERN_TO_ASCII[ch] || ch);
}

export function toEasternDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => ASCII_TO_EASTERN[d] || d);
}

export function parseShamsiYearNumber(yearName: string): number | null {
  const digits = normalizeDigitsToAscii(yearName).match(/\d{4}/);
  return digits ? Number(digits[0]) : null;
}

export function suggestNextShamsiYearName(currentYearName: string): string {
  const parsed = parseShamsiYearNumber(currentYearName);
  const nextNum = parsed ? parsed + 1 : 1406;
  const hasEastern = /[۰-۹]/.test(currentYearName);
  return hasEastern ? toEasternDigits(nextNum) : String(nextNum);
}

export function findOrBuildNextSchoolYear(
  sourceYear: SchoolYear | undefined,
  existingYears: SchoolYear[],
): { year: SchoolYear; isNew: boolean } {
  const sourceNum = sourceYear ? parseShamsiYearNumber(sourceYear.YearName) : null;
  const sortedNext = existingYears
    .filter((y) => {
      const n = parseShamsiYearNumber(y.YearName);
      return sourceNum !== null && n !== null && n > sourceNum;
    })
    .sort((a, b) => (parseShamsiYearNumber(a.YearName) || 0) - (parseShamsiYearNumber(b.YearName) || 0));

  if (sortedNext.length > 0) {
    return { year: sortedNext[0], isNew: false };
  }

  const nextNum = sourceNum !== null ? sourceNum + 1 : 1406;
  const yearName = sourceYear && /[۰-۹]/.test(sourceYear.YearName) ? toEasternDigits(nextNum) : String(nextNum);
  const asciiYear = String(nextNum);

  return {
    isNew: true,
    year: {
      Id: `sy-${asciiYear}`,
      YearName: yearName,
      StartDate: `${asciiYear}-01-01`,
      EndDate: `${asciiYear}-12-29`,
      IsCurrent: false,
      Status: 'Planned',
    },
  };
}

/**
 * Computes active enrollment count for a specific ClassSection in a SchoolYear directly
 * from valid (non-withdrawn) enrollments linked to existing students.
 */
export function countClassSectionStudents(
  db: Pick<AppDatabase, 'studentEnrollments' | 'students'>,
  classSectionId: string,
  schoolYearId: string,
): number {
  const studentIds = new Set(db.students.map((s) => s.Id));
  const uniqueEnrolled = new Set<string>();
  for (const enr of db.studentEnrollments) {
    if (
      enr.SchoolYearId === schoolYearId &&
      enr.ClassSectionId === classSectionId &&
      enr.Status !== 'Withdrawn' &&
      studentIds.has(enr.StudentId)
    ) {
      uniqueEnrolled.add(enr.StudentId);
    }
  }
  return uniqueEnrolled.size;
}

export function getClassEnrollmentSummary(
  db: Pick<AppDatabase, 'classSections' | 'classes' | 'sections' | 'studentEnrollments' | 'students'>,
  schoolYearId: string,
) {
  return db.classSections
    .filter((cs) => cs.SchoolYearId === schoolYearId)
    .map((cs) => {
      const classObj = db.classes.find((c) => c.Id === cs.ClassId);
      const sectionObj = db.sections.find((s) => s.Id === cs.SectionId);
      const studentCount = countClassSectionStudents(db, cs.Id, schoolYearId);
      return {
        classSection: cs,
        classObj,
        sectionObj,
        label: formatClassSectionLabel(cs, db.classes, db.sections),
        level: classObj?.Level ?? 0,
        studentCount,
      };
    })
    .sort((a, b) => a.level - b.level || a.label.localeCompare(b.label));
}

export function findNextHigherClass(
  currentClass: SchoolClass | undefined,
  classes: SchoolClass[],
): SchoolClass | null {
  if (!currentClass) return null;
  const activeClasses = classes.filter((c) => c.IsActive);
  // Strict next grade level (e.g. Level 7 -> Level 8 -> Level 9 -> Level 10)
  const exactNext = activeClasses.find((c) => c.Level === currentClass.Level + 1);
  if (exactNext) return exactNext;

  // Special case: non-hifz top classes with custom gap only if level >= 6
  if (currentClass.Level >= 6) {
    const higher = activeClasses
      .filter((c) => c.Level > currentClass.Level)
      .sort((a, b) => a.Level - b.Level);
    return higher[0] || null;
  }
  return null;
}

const FALLBACK_PROMOTION_RULE: Pick<
  GradeRule,
  'AllowedFailedSubjects' | 'ConditionalPassEnabled'
> = {
  AllowedFailedSubjects: 3,
  ConditionalPassEnabled: true,
};

export function evaluateYearPromotionCandidates(
  db: Pick<
    AppDatabase,
    | 'students'
    | 'studentEnrollments'
    | 'classSections'
    | 'classes'
    | 'sections'
    | 'exams'
    | 'examSubjects'
    | 'grades'
    | 'gradeRules'
  > &
    Partial<Pick<AppDatabase, 'subjects' | 'classSubjects'>>,
  sourceYearId: string,
  examIdFilter?: string,
): StudentPromotionCandidate[] {
  const yearExams = db.exams.filter((e) => e.SchoolYearId === sourceYearId);
  const selectedExams = examIdFilter
    ? yearExams.filter((e) => e.Id === examIdFilter)
    : yearExams;

  const targetExamIds = new Set(selectedExams.map((e) => e.Id));
  const rule =
    db.gradeRules.find(
      (r) =>
        r.SchoolYearId === sourceYearId &&
        r.ExamType === (selectedExams[0]?.ExamType || 'Final'),
    ) ||
    db.gradeRules.find((r) => r.SchoolYearId === sourceYearId) ||
    FALLBACK_PROMOTION_RULE;

  const enrollments = db.studentEnrollments.filter(
    (se) => se.SchoolYearId === sourceYearId && se.Status !== 'Withdrawn',
  );

  // Precompute combined (Midterm 40 + Final 60 = 100) class results when evaluating the full academic year
  const combinedByStudentId = new Map<
    string,
    { averagePercentage: number; gradedSubjectsCount: number; overallResult: GradeResult | 'Pending' }
  >();
  if (!examIdFilter && db.subjects && db.classSubjects) {
    const classSectionIds = Array.from(new Set(enrollments.map((e) => e.ClassSectionId)));
    for (const csId of classSectionIds) {
      const matrix = buildClassFinalResults(
        {
          students: db.students,
          studentEnrollments: db.studentEnrollments,
          classSections: db.classSections,
          classes: db.classes,
          sections: db.sections,
          subjects: db.subjects,
          classSubjects: db.classSubjects,
          exams: db.exams,
          examSubjects: db.examSubjects,
          grades: db.grades,
        },
        sourceYearId,
        csId,
      );
      for (const row of matrix.rows) {
        combinedByStudentId.set(row.studentId, {
          averagePercentage: row.averagePercentage,
          gradedSubjectsCount: row.gradedSubjectCount,
          overallResult: row.verdict === 'Repeat' ? 'Fail' : row.verdict,
        });
      }
    }
  }

  const candidates: StudentPromotionCandidate[] = [];
  for (const enr of enrollments) {
    const student = db.students.find((s) => s.Id === enr.StudentId);
    if (!student) continue;

    const cs = db.classSections.find((c) => c.Id === enr.ClassSectionId);
    const cls = db.classes.find((c) => c.Id === cs?.ClassId);

    const combinedSummary = combinedByStudentId.get(student.Id);
    let gradedSubjectsCount = 0;
    let avgPct = 0;
    let overallResult: GradeResult | 'Pending' = 'Pending';

    if (combinedSummary && combinedSummary.gradedSubjectsCount > 0) {
      gradedSubjectsCount = combinedSummary.gradedSubjectsCount;
      avgPct = combinedSummary.averagePercentage;
      overallResult = combinedSummary.overallResult;
    } else {
      const preferredSubjectIds = new Set(
        db.examSubjects
          .filter((es) => targetExamIds.has(es.ExamId))
          .map((es) => es.Id),
      );
      const studentGrades = db.grades.filter(
        (g) => g.StudentId === student.Id && preferredSubjectIds.has(g.ExamSubjectId),
      );
      gradedSubjectsCount = studentGrades.length;
      avgPct =
        studentGrades.length > 0
          ? Math.round(
              (studentGrades.reduce((sum, g) => sum + g.Percentage, 0) / studentGrades.length) * 10,
            ) / 10
          : 0;
      overallResult =
        studentGrades.length === 0
          ? 'Pending'
          : studentGrades.every((g) => g.Result === 'Fail')
            ? 'Fail'
            : evaluateStudentOverallResult(studentGrades, rule);
    }

    const nextClass = findNextHigherClass(cls, db.classes);
    let recommendedAction: PromotionAction = 'Pending';
    let targetClassId = cls?.Id || '';

    if (overallResult === 'Pass' || overallResult === 'Conditional') {
      if (nextClass) {
        recommendedAction = 'Promote';
        targetClassId = nextClass.Id;
      } else if (cls && cls.Level >= 9) {
        recommendedAction = 'Graduate';
        targetClassId = '';
      } else {
        recommendedAction = 'KeepSame';
        targetClassId = cls?.Id || '';
      }
    } else if (overallResult === 'Fail') {
      recommendedAction = 'Repeat';
      targetClassId = cls?.Id || '';
    }

    candidates.push({
      studentId: student.Id,
      studentCode: student.StudentCode,
      fullName: `${student.FirstName} ${student.FatherName}`,
      currentClassSectionId: enr.ClassSectionId,
      currentClassId: cs?.ClassId || '',
      currentSectionId: cs?.SectionId || db.sections[0]?.Id || '',
      currentClassName: cls?.Name || '—',
      currentLevel: cls?.Level ?? 0,
      gradedSubjectsCount,
      averagePercentage: avgPct,
      overallResult,
      recommendedAction,
      targetClassId,
      targetSectionId: cs?.SectionId || db.sections[0]?.Id || '',
    });
  }

  return candidates.sort(
    (a, b) => a.currentLevel - b.currentLevel || a.studentCode.localeCompare(b.studentCode),
  );
}

export function computeProjectedClassStats(
  decisions: PromotionDecisionInput[],
  db: Pick<AppDatabase, 'classes' | 'sections' | 'classSections' | 'studentEnrollments' | 'students'>,
  targetYearId?: string,
): ProjectedClassStat[] {
  const map = new Map<string, ProjectedClassStat>();

  const ensureEntry = (classId: string, sectionId: string): ProjectedClassStat | null => {
    const cls = db.classes.find((c) => c.Id === classId);
    const sec = db.sections.find((s) => s.Id === sectionId);
    if (!cls || !sec) return null;
    const key = `${classId}::${sectionId}`;
    const existing = map.get(key);
    if (existing) return existing;
    const created: ProjectedClassStat = {
      classId,
      sectionId,
      className: cls.Name,
      sectionName: sec.Name,
      label: formatClassSectionLabel({ ClassId: classId, SectionId: sectionId }, db.classes, db.sections),
      level: cls.Level,
      promotedInCount: 0,
      repeatedCount: 0,
      existingTargetCount: 0,
      totalCount: 0,
    };
    map.set(key, created);
    return created;
  };

  // Include existing enrollments in target year if any
  if (targetYearId) {
    for (const cs of db.classSections) {
      if (cs.SchoolYearId !== targetYearId) continue;
      const entry = ensureEntry(cs.ClassId, cs.SectionId);
      if (entry) {
        entry.existingTargetCount = countClassSectionStudents(db, cs.Id, targetYearId);
        entry.totalCount = entry.existingTargetCount;
      }
    }
  }

  // Track students included in incoming batch so we don't double-count if already enrolled in targetYearId
  const decidingIds = new Set(decisions.map((d) => d.studentId));
  const alreadyEnrolledInTarget = new Map<string, string>();
  if (targetYearId) {
    for (const enr of db.studentEnrollments) {
      if (enr.SchoolYearId === targetYearId && decidingIds.has(enr.StudentId) && enr.Status !== 'Withdrawn') {
        alreadyEnrolledInTarget.set(enr.StudentId, enr.ClassSectionId);
      }
    }
  }

  for (const dec of decisions) {
    if (dec.action === 'Graduate' || dec.action === 'Pending' || !dec.targetClassId) continue;
    const secId = dec.targetSectionId || dec.sourceSectionId || db.sections[0]?.Id;
    if (!secId) continue;
    const entry = ensureEntry(dec.targetClassId, secId);
    if (!entry) continue;

    // Avoid double counting if student already occupies that exact target ClassSection
    const prevCsId = alreadyEnrolledInTarget.get(dec.studentId);
    const prevCs = prevCsId ? db.classSections.find((c) => c.Id === prevCsId) : null;
    if (prevCs && prevCs.ClassId === dec.targetClassId && prevCs.SectionId === secId) {
      continue;
    }

    if (dec.action === 'Promote') {
      entry.promotedInCount += 1;
      entry.totalCount += 1;
    } else if (dec.action === 'Repeat' || dec.action === 'KeepSame') {
      entry.repeatedCount += 1;
      entry.totalCount += 1;
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => a.level - b.level || a.label.localeCompare(b.label),
  );
}

export function applyYearPromotion(
  db: AppDatabase,
  params: {
    sourceYearId: string;
    decisions: PromotionDecisionInput[];
    promotionDate: string;
    activateTargetYear?: boolean;
    idFactory: (prefix: string) => string;
  },
): {
  nextDb: AppDatabase;
  targetYear: SchoolYear;
  promotedCount: number;
  repeatedCount: number;
  graduatedCount: number;
  nextYearStats: ProjectedClassStat[];
} {
  const sourceYear = db.schoolYears.find((y) => y.Id === params.sourceYearId);
  const { year: resolvedTargetYear, isNew } = findOrBuildNextSchoolYear(sourceYear, db.schoolYears);
  const targetYear: SchoolYear = params.activateTargetYear
    ? { ...resolvedTargetYear, IsCurrent: true, Status: 'Active' }
    : resolvedTargetYear;

  let schoolYears = isNew
    ? [...db.schoolYears, targetYear]
    : db.schoolYears.map((y) => (y.Id === targetYear.Id ? targetYear : y));

  if (params.activateTargetYear) {
    schoolYears = schoolYears.map((y) => ({
      ...y,
      IsCurrent: y.Id === targetYear.Id,
      Status: y.Id === targetYear.Id ? 'Active' : y.Id === params.sourceYearId ? 'Closed' : y.Status,
    }));
  }

  let classSections = [...db.classSections];
  const findOrCreateTargetClassSection = (
    classId: string,
    sectionId: string,
    sourceCsId: string,
  ): ClassSection => {
    const existing = classSections.find(
      (cs) =>
        cs.SchoolYearId === targetYear.Id &&
        cs.ClassId === classId &&
        cs.SectionId === sectionId,
    );
    if (existing) return existing;

    const sourceCs = db.classSections.find((cs) => cs.Id === sourceCsId);
    const created: ClassSection = {
      Id: params.idFactory('cs'),
      SchoolYearId: targetYear.Id,
      ClassId: classId,
      SectionId: sectionId,
      Shift: sourceCs?.Shift || 'Morning',
      SupervisorPersonnelId: sourceCs?.SupervisorPersonnelId || db.personnel[0]?.Id || '',
      SupervisorStartDate: targetYear.StartDate,
      Status: 'Active',
      Notes: '',
    };
    classSections = [...classSections, created];
    return created;
  };

  let studentEnrollments = [...db.studentEnrollments];
  let students = [...db.students];
  let studentExitHistory = [...db.studentExitHistory];
  let studentStatusHistory = [...db.studentStatusHistory];

  let promotedCount = 0;
  let repeatedCount = 0;
  let graduatedCount = 0;

  for (const dec of params.decisions) {
    if (dec.action === 'Pending') continue;

    if (dec.action === 'Graduate') {
      graduatedCount += 1;
      studentEnrollments = studentEnrollments.map((enr) =>
        enr.StudentId === dec.studentId && enr.SchoolYearId === params.sourceYearId
          ? { ...enr, Status: 'Promoted' }
          : enr,
      );
      students = students.map((st) =>
        st.Id === dec.studentId
          ? { ...st, Status: 'Graduated', UpdatedAt: params.promotionDate }
          : st,
      );
      const exitRec: StudentExitHistory = {
        Id: params.idFactory('sex'),
        StudentId: dec.studentId,
        ExitStatus: 'Graduated',
        ExitDate: params.promotionDate,
        Reason: 'د کلنۍ ازموینې له مخې فراغت',
        LetterNumber: `GRAD-${parseShamsiYearNumber(sourceYear?.YearName || '') || '1405'}`,
        NewSchool: '',
        Notes: '',
      };
      studentExitHistory = [exitRec, ...studentExitHistory];
      studentStatusHistory = [
        {
          Id: params.idFactory('ssh'),
          StudentId: dec.studentId,
          Status: 'Graduated',
          Date: params.promotionDate,
          Reason: 'فراغت',
          DocumentNumber: exitRec.LetterNumber,
          Notes: '',
        },
        ...studentStatusHistory,
      ];
      continue;
    }

    if (!dec.targetClassId) continue;

    const targetCs = findOrCreateTargetClassSection(
      dec.targetClassId,
      dec.targetSectionId || dec.sourceSectionId || db.sections[0]?.Id || 'sec-a',
      dec.sourceClassSectionId,
    );

    const sourceStatus = dec.action === 'Repeat' ? 'Repeated' : 'Promoted';
    if (dec.action === 'Repeat') {
      repeatedCount += 1;
    } else {
      promotedCount += 1;
    }

    studentEnrollments = studentEnrollments.map((enr) =>
      enr.StudentId === dec.studentId && enr.SchoolYearId === params.sourceYearId
        ? { ...enr, Status: sourceStatus }
        : enr,
    );

    // Replace or insert target year enrollment cleanly
    studentEnrollments = [
      ...studentEnrollments.filter(
        (enr) => !(enr.StudentId === dec.studentId && enr.SchoolYearId === targetYear.Id),
      ),
      {
        Id: params.idFactory('se'),
        StudentId: dec.studentId,
        SchoolYearId: targetYear.Id,
        ClassSectionId: targetCs.Id,
        EnrollmentDate: params.promotionDate,
        Status: 'Active',
        Notes:
          dec.action === 'Repeat'
            ? 'د کلنۍ ازموینې له مخې تکرار'
            : 'لوړ ټولګي ته ارتقا',
      },
    ];
  }

  const nextDb: AppDatabase = {
    ...db,
    schoolYears,
    classSections,
    studentEnrollments,
    students,
    studentExitHistory,
    studentStatusHistory,
  };

  const nextYearStats = computeProjectedClassStats([], nextDb, targetYear.Id);

  return {
    nextDb,
    targetYear,
    promotedCount,
    repeatedCount,
    graduatedCount,
    nextYearStats,
  };
}
