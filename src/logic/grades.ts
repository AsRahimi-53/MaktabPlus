import type {
  AppDatabase,
  Exam,
  ExamSubject,
  ExamType,
  Grade,
  GradeChange,
  GradeResult,
  GradeRule,
  Subject,
} from '../types/schema';
import { formatClassSectionLabel } from './classLabels';
import {
  buildStudentEvaluationSummary,
  type StudentEvaluationSummary,
} from './evaluations';

export interface GradeCalculationOutput {
  total: number;
  percentage: number;
  result: GradeResult;
}

export type ExamComponentRule = Pick<
  GradeRule,
  | 'WrittenMax'
  | 'OralMax'
  | 'ActivityMax'
  | 'HomeworkMax'
  | 'TotalMax'
  | 'PassMark'
  | 'PassPercentage'
  | 'AllowedFailedSubjects'
  | 'ConditionalPassEnabled'
>;

export type FinalVerdict = 'Pass' | 'Conditional' | 'Repeat' | 'Pending';

export interface CombinedSubjectGrade {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  hasOral: boolean;
  hasMidterm: boolean;
  hasFinal: boolean;
  midtermGrade?: Grade;
  finalGrade?: Grade;
  midtermTotal: number; // max 40
  finalTotal: number; // max 60
  combinedTotal: number; // max 100
  status: 'Pass' | 'Fail' | 'Pending';
}

export interface StudentFinalResultRow {
  studentId: string;
  studentCode: string;
  fullName: string;
  fatherName: string;
  classSectionId: string;
  className: string;
  subjectResults: CombinedSubjectGrade[];
  midtermSum: number;
  finalSum: number;
  grandTotal: number;
  maxGrandTotal: number;
  averagePercentage: number;
  gradedSubjectCount: number;
  failedSubjectCount: number;
  verdict: FinalVerdict;
}

export function clampScore(value: number, max: number): number {
  if (!Number.isFinite(value) || value < 0 || max <= 0) return 0;
  if (value > max) return max;
  return Math.round(value * 100) / 100;
}

/**
 * Resolves the official Afghan school component limits:
 * - Midterm (4.5-month): Max 40, Pass >= 16 (< 16 Fail)
 *   - Written-only: 36 Written + 2 Activity + 2 Homework = 40
 *   - With Oral:    24 Written + 12 Oral + 2 Activity + 2 Homework = 40
 * - Final (Annual): Max 60 (Combined Midterm 40 + Final 60 = 100)
 *   - Written-only: 54 Written + 3 Activity + 3 Homework = 60
 *   - With Oral:    36 Written + 18 Oral + 3 Activity + 3 Homework = 60
 */
export function getExamComponentRule(examType: ExamType, hasOral: boolean): ExamComponentRule {
  if (examType === 'Midterm') {
    return hasOral
      ? {
          WrittenMax: 24,
          OralMax: 12,
          ActivityMax: 2,
          HomeworkMax: 2,
          TotalMax: 40,
          PassMark: 16,
          PassPercentage: 40,
          AllowedFailedSubjects: 3,
          ConditionalPassEnabled: false,
        }
      : {
          WrittenMax: 36,
          OralMax: 0,
          ActivityMax: 2,
          HomeworkMax: 2,
          TotalMax: 40,
          PassMark: 16,
          PassPercentage: 40,
          AllowedFailedSubjects: 3,
          ConditionalPassEnabled: false,
        };
  }

  if (examType === 'Final') {
    return hasOral
      ? {
          WrittenMax: 36,
          OralMax: 18,
          ActivityMax: 3,
          HomeworkMax: 3,
          TotalMax: 60,
          PassMark: 24,
          PassPercentage: 40,
          AllowedFailedSubjects: 3,
          ConditionalPassEnabled: false,
        }
      : {
          WrittenMax: 54,
          OralMax: 0,
          ActivityMax: 3,
          HomeworkMax: 3,
          TotalMax: 60,
          PassMark: 24,
          PassPercentage: 40,
          AllowedFailedSubjects: 3,
          ConditionalPassEnabled: false,
        };
  }

  return hasOral
    ? {
        WrittenMax: 60,
        OralMax: 20,
        ActivityMax: 10,
        HomeworkMax: 10,
        TotalMax: 100,
        PassMark: 40,
        PassPercentage: 40,
        AllowedFailedSubjects: 3,
        ConditionalPassEnabled: false,
      }
    : {
        WrittenMax: 80,
        OralMax: 0,
        ActivityMax: 10,
        HomeworkMax: 10,
        TotalMax: 100,
        PassMark: 40,
        PassPercentage: 40,
        AllowedFailedSubjects: 3,
        ConditionalPassEnabled: false,
      };
}

export function inferSubjectHasOral(subject: Pick<Subject, 'HasOral' | 'Name' | 'Code'> | undefined): boolean {
  if (!subject) return false;
  if (typeof subject.HasOral === 'boolean') return subject.HasOral;
  const text = `${subject.Code} ${subject.Name}`.toLowerCase();
  return (
    text.includes('قرآن') ||
    text.includes('تجوید') ||
    text.includes('قرائت') ||
    text.includes('پښتو') ||
    text.includes('دری') ||
    text.includes('انګلیسي') ||
    text.includes('عربي') ||
    text.includes('فقه') ||
    text.includes('isl') ||
    text.includes('lng')
  );
}

export function calculateGradeMetrics(
  scores: {
    written: number;
    oral: number;
    classActivity: number;
    homework: number;
  },
  rule: Pick<
    GradeRule,
    | 'WrittenMax'
    | 'OralMax'
    | 'ActivityMax'
    | 'HomeworkMax'
    | 'TotalMax'
    | 'PassMark'
    | 'PassPercentage'
    | 'ConditionalPassEnabled'
  >,
): GradeCalculationOutput {
  const w = clampScore(scores.written, rule.WrittenMax);
  const o = clampScore(scores.oral, rule.OralMax);
  const a = clampScore(scores.classActivity, rule.ActivityMax);
  const h = clampScore(scores.homework, rule.HomeworkMax);

  const rawTotal = w + o + a + h;
  const total = Math.round(Math.min(rawTotal, rule.TotalMax) * 100) / 100;
  const percentage =
    rule.TotalMax > 0 ? Math.round((total / rule.TotalMax) * 10000) / 100 : 0;

  let result: GradeResult = 'Fail';
  if (total >= rule.PassMark && percentage >= rule.PassPercentage) {
    result = 'Pass';
  } else if (
    rule.ConditionalPassEnabled &&
    percentage >= Math.max(0, rule.PassPercentage - 10)
  ) {
    result = 'Conditional';
  }

  return { total, percentage, result };
}

/**
 * Evaluates a combined subject total (Midterm max 40 + Final max 60 = 100).
 * Passing threshold: >= 40 passes, < 40 fails.
 */
export function evaluateCombinedSubject(
  midtermTotal: number,
  finalTotal: number,
  hasMidterm: boolean,
  hasFinal: boolean,
): { combinedTotal: number; status: 'Pass' | 'Fail' | 'Pending' } {
  const m = clampScore(midtermTotal, 40);
  const f = clampScore(finalTotal, 60);
  const combinedTotal = Math.round(Math.min(100, m + f) * 100) / 100;
  if (!hasMidterm && !hasFinal) {
    return { combinedTotal: 0, status: 'Pending' };
  }
  return {
    combinedTotal,
    status: combinedTotal >= 40 ? 'Pass' : 'Fail',
  };
}

/**
 * Evaluates annual student verdict from combined subject totals (out of 100):
 * - 0 subjects < 40 -> 'Pass' (بریالی)
 * - 1..3 subjects < 40 -> 'Conditional' (مشروط)
 * - > 3 subjects < 40 -> 'Repeat' (ټولګي تکرار)
 */
export function evaluateCombinedStudentVerdict(
  subjects: Pick<CombinedSubjectGrade, 'combinedTotal' | 'hasMidterm' | 'hasFinal'>[],
): { failedCount: number; gradedCount: number; verdict: FinalVerdict } {
  const graded = subjects.filter((s) => s.hasMidterm || s.hasFinal);
  if (graded.length === 0) {
    return { failedCount: 0, gradedCount: 0, verdict: 'Pending' };
  }
  const failedCount = graded.filter((s) => s.combinedTotal < 40).length;
  if (failedCount === 0) {
    return { failedCount: 0, gradedCount: graded.length, verdict: 'Pass' };
  }
  if (failedCount <= 3) {
    return { failedCount, gradedCount: graded.length, verdict: 'Conditional' };
  }
  return { failedCount, gradedCount: graded.length, verdict: 'Repeat' };
}

export function evaluateStudentOverallResult(
  subjectGrades: Pick<Grade, 'Result'>[],
  rule: Pick<GradeRule, 'AllowedFailedSubjects' | 'ConditionalPassEnabled'>,
): 'Pass' | 'Conditional' | 'Fail' {
  if (subjectGrades.length === 0) return 'Pass';
  const failedCount = subjectGrades.filter((g) => g.Result === 'Fail').length;
  const conditionalCount = subjectGrades.filter((g) => g.Result === 'Conditional').length;

  if (failedCount === 0 && conditionalCount === 0) return 'Pass';
  if (
    rule.ConditionalPassEnabled &&
    failedCount + conditionalCount <= rule.AllowedFailedSubjects
  ) {
    return 'Conditional';
  }
  return 'Fail';
}

export function buildClassFinalResults(
  db: Pick<
    AppDatabase,
    | 'students'
    | 'studentEnrollments'
    | 'classSections'
    | 'classes'
    | 'sections'
    | 'subjects'
    | 'classSubjects'
    | 'exams'
    | 'examSubjects'
    | 'grades'
  >,
  schoolYearId: string,
  classSectionId: string,
): {
  subjects: Subject[];
  rows: StudentFinalResultRow[];
} {
  const cs = db.classSections.find((c) => c.Id === classSectionId);
  const className = formatClassSectionLabel(cs, db.classes, db.sections);

  const yearMidtermIds = new Set(
    db.exams
      .filter((e) => e.SchoolYearId === schoolYearId && e.ExamType === 'Midterm')
      .map((e) => e.Id),
  );
  const yearFinalIds = new Set(
    db.exams
      .filter((e) => e.SchoolYearId === schoolYearId && e.ExamType === 'Final')
      .map((e) => e.Id),
  );

  // Collect subjects belonging to this class (from classSubjects and any examSubjects for this class)
  const classSubjectIds = new Set<string>();
  for (const csub of db.classSubjects) {
    if (csub.ClassSectionId === classSectionId) classSubjectIds.add(csub.SubjectId);
  }
  for (const exs of db.examSubjects) {
    if (
      exs.ClassSectionId === classSectionId &&
      (yearMidtermIds.has(exs.ExamId) || yearFinalIds.has(exs.ExamId))
    ) {
      classSubjectIds.add(exs.SubjectId);
    }
  }

  const subjects = db.subjects.filter((s) => classSubjectIds.has(s.Id));

  const midtermEsBySubject = new Map<string, string[]>();
  const finalEsBySubject = new Map<string, string[]>();
  for (const exs of db.examSubjects) {
    if (exs.ClassSectionId !== classSectionId) continue;
    if (yearMidtermIds.has(exs.ExamId)) {
      const list = midtermEsBySubject.get(exs.SubjectId) || [];
      list.push(exs.Id);
      midtermEsBySubject.set(exs.SubjectId, list);
    } else if (yearFinalIds.has(exs.ExamId)) {
      const list = finalEsBySubject.get(exs.SubjectId) || [];
      list.push(exs.Id);
      finalEsBySubject.set(exs.SubjectId, list);
    }
  }

  const enrolledIds = new Set(
    db.studentEnrollments
      .filter(
        (se) =>
          se.SchoolYearId === schoolYearId &&
          se.ClassSectionId === classSectionId &&
          se.Status !== 'Withdrawn',
      )
      .map((se) => se.StudentId),
  );

  const students = db.students
    .filter((st) => enrolledIds.has(st.Id))
    .sort((a, b) => a.StudentCode.localeCompare(b.StudentCode));

  const rows: StudentFinalResultRow[] = students.map((st) => {
    const subjectResults: CombinedSubjectGrade[] = subjects.map((sub) => {
      const midEsIds = midtermEsBySubject.get(sub.Id) || [];
      const finEsIds = finalEsBySubject.get(sub.Id) || [];

      const midtermGrade = db.grades.find(
        (g) => g.StudentId === st.Id && midEsIds.includes(g.ExamSubjectId),
      );
      const finalGrade = db.grades.find(
        (g) => g.StudentId === st.Id && finEsIds.includes(g.ExamSubjectId),
      );

      const hasMidterm = Boolean(midtermGrade);
      const hasFinal = Boolean(finalGrade);
      const midtermTotal = midtermGrade ? clampScore(midtermGrade.Total, 40) : 0;
      const finalTotal = finalGrade ? clampScore(finalGrade.Total, 60) : 0;
      const evalRes = evaluateCombinedSubject(midtermTotal, finalTotal, hasMidterm, hasFinal);

      return {
        subjectId: sub.Id,
        subjectCode: sub.Code,
        subjectName: sub.Name,
        hasOral: inferSubjectHasOral(sub),
        hasMidterm,
        hasFinal,
        midtermGrade,
        finalGrade,
        midtermTotal,
        finalTotal,
        combinedTotal: evalRes.combinedTotal,
        status: evalRes.status,
      };
    });

    const midtermSum =
      Math.round(subjectResults.reduce((s, r) => s + r.midtermTotal, 0) * 100) / 100;
    const finalSum =
      Math.round(subjectResults.reduce((s, r) => s + r.finalTotal, 0) * 100) / 100;
    const grandTotal =
      Math.round(subjectResults.reduce((s, r) => s + r.combinedTotal, 0) * 100) / 100;
    const verdictInfo = evaluateCombinedStudentVerdict(subjectResults);
    const maxGrandTotal = verdictInfo.gradedCount * 100;
    const averagePercentage =
      maxGrandTotal > 0 ? Math.round((grandTotal / maxGrandTotal) * 1000) / 10 : 0;

    return {
      studentId: st.Id,
      studentCode: st.StudentCode,
      fullName: `${st.FirstName} ${st.FatherName}`,
      fatherName: st.FatherName,
      classSectionId,
      className,
      subjectResults,
      midtermSum,
      finalSum,
      grandTotal,
      maxGrandTotal,
      averagePercentage,
      gradedSubjectCount: verdictInfo.gradedCount,
      failedSubjectCount: verdictInfo.failedCount,
      verdict: verdictInfo.verdict,
    };
  });

  return { subjects, rows };
}

export function createGradeChangeRecord(params: {
  id: string;
  gradeId: string;
  oldValue: number;
  newValue: number;
  reason: string;
  changedBy: string;
  changedAt: string;
}): GradeChange | null {
  if (params.oldValue === params.newValue) return null;
  return {
    Id: params.id,
    GradeId: params.gradeId,
    OldValue: params.oldValue,
    NewValue: params.newValue,
    Reason: params.reason.trim() || 'Score adjustment',
    ChangedBy: params.changedBy,
    ChangedAt: params.changedAt,
  };
}

export interface DraftStudentScore {
  Written: number;
  Oral: number;
  ClassActivity: number;
  Homework: number;
}

export function applySubjectGradesBatch(
  prev: AppDatabase,
  params: {
    schoolYearId: string;
    examType: ExamType;
    examId?: string;
    classSectionId: string;
    subjectId: string;
    hasOral: boolean;
    studentDrafts: Record<string, DraftStudentScore>;
    changedBy: string;
    nowIso: string;
    todayIso: string;
    idFactory: (prefix: string) => string;
  },
): {
  nextDb: AppDatabase;
  savedCount: number;
  examId: string;
  examSubjectId: string;
} {
  const rule = getExamComponentRule(params.examType, params.hasOral);

  // 1. Ensure Exam exists for schoolYearId & examType
  let exam =
    (params.examId && prev.exams.find((e) => e.Id === params.examId)) ||
    prev.exams.find(
      (e) => e.SchoolYearId === params.schoolYearId && e.ExamType === params.examType,
    );

  let nextExams = prev.exams;
  if (!exam) {
    const yrName =
      prev.schoolYears.find((y) => y.Id === params.schoolYearId)?.YearName || '';
    exam = {
      Id: params.idFactory('ex'),
      SchoolYearId: params.schoolYearId,
      ExamType: params.examType,
      Name:
        params.examType === 'Midterm'
          ? `څلورنیم میاشتنۍ ازموینه ${yrName}`
          : `کلنۍ ازموینه ${yrName}`,
      StartDate: params.todayIso,
      EndDate: params.todayIso,
      Status: 'InProgress',
    };
    nextExams = [...prev.exams, exam];
  }

  // 2. Ensure ExamSubject exists for (exam, classSection, subject)
  let exSub = prev.examSubjects.find(
    (es) =>
      es.ExamId === exam!.Id &&
      es.ClassSectionId === params.classSectionId &&
      es.SubjectId === params.subjectId,
  );

  let nextExamSubjects = prev.examSubjects;
  if (!exSub) {
    const classSub = prev.classSubjects.find(
      (cs) =>
        cs.ClassSectionId === params.classSectionId &&
        cs.SubjectId === params.subjectId,
    );
    exSub = {
      Id: params.idFactory('exs'),
      ExamId: exam.Id,
      ClassSectionId: params.classSectionId,
      SubjectId: params.subjectId,
      ExamDate: params.todayIso,
      TeacherId: classSub?.PersonnelId || prev.personnel[0]?.Id || '',
      MaxMarks: rule.TotalMax,
      HasOral: params.hasOral,
    };
    nextExamSubjects = [...prev.examSubjects, exSub];
  } else if (exSub.HasOral !== params.hasOral || exSub.MaxMarks !== rule.TotalMax) {
    exSub = {
      ...exSub,
      HasOral: params.hasOral,
      MaxMarks: rule.TotalMax,
    };
    nextExamSubjects = prev.examSubjects.map((es) =>
      es.Id === exSub!.Id ? exSub! : es,
    );
  }

  // 3. Upsert Grade records for all student drafts in the batch
  let nextGrades = [...prev.grades];
  const newChanges: GradeChange[] = [];
  let savedCount = 0;

  for (const [studentId, draft] of Object.entries(params.studentDrafts)) {
    const clampedScores = {
      Written: clampScore(draft.Written, rule.WrittenMax),
      Oral: clampScore(draft.Oral, rule.OralMax),
      ClassActivity: clampScore(draft.ClassActivity, rule.ActivityMax),
      Homework: clampScore(draft.Homework, rule.HomeworkMax),
    };

    const calc = calculateGradeMetrics(
      {
        written: clampedScores.Written,
        oral: clampedScores.Oral,
        classActivity: clampedScores.ClassActivity,
        homework: clampedScores.Homework,
      },
      rule,
    );

    const existingIdx = nextGrades.findIndex(
      (g) => g.ExamSubjectId === exSub!.Id && g.StudentId === studentId,
    );

    if (existingIdx >= 0) {
      const existing = nextGrades[existingIdx];
      const updated: Grade = {
        ...existing,
        ...clampedScores,
        Total: calc.total,
        Percentage: calc.percentage,
        Result: calc.result,
        UpdatedAt: params.nowIso,
      };
      nextGrades[existingIdx] = updated;

      const changeLog = createGradeChangeRecord({
        id: params.idFactory('gc'),
        gradeId: existing.Id,
        oldValue: existing.Total,
        newValue: updated.Total,
        reason: `${params.examType} batch save`,
        changedBy: params.changedBy,
        changedAt: params.nowIso,
      });
      if (changeLog) newChanges.push(changeLog);
    } else {
      nextGrades.push({
        Id: params.idFactory('gr'),
        ExamSubjectId: exSub.Id,
        StudentId: studentId,
        ...clampedScores,
        Total: calc.total,
        Percentage: calc.percentage,
        Result: calc.result,
        RecordedAt: params.nowIso,
        UpdatedAt: params.nowIso,
      });
    }
    savedCount += 1;
  }

  return {
    nextDb: {
      ...prev,
      exams: nextExams,
      examSubjects: nextExamSubjects,
      grades: nextGrades,
      gradeChanges:
        newChanges.length > 0
          ? [...newChanges, ...prev.gradeChanges]
          : prev.gradeChanges,
    },
    savedCount,
    examId: exam.Id,
    examSubjectId: exSub.Id,
  };
}

export interface ClassExamStatsRow {
  classSectionId: string;
  className: string;
  enrolledCount: number;
  midterm: {
    studentsGraded: number;
    studentsPass: number;
    studentsFail: number;
    subjectEntries: number;
    subjectPass: number;
    subjectFail: number;
    totalMarks: number;
    maxMarks: number;
    avgPct: number;
  };
  final: {
    studentsGraded: number;
    subjectEntries: number;
    totalMarks: number;
    maxMarks: number;
    avgPct: number;
  };
  combined: {
    studentsEvaluated: number;
    pass: number;
    conditional: number;
    repeat: number;
    pending: number;
    totalMarks: number;
    maxMarks: number;
    avgPct: number;
  };
}

export interface SubjectExamStatsRow {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  hasOral: boolean;
  midtermEntries: number;
  midtermPassCount: number;
  midtermFailCount: number;
  midtermAvgMarks: number; // out of 40
  midtermAvgPct: number;
  finalEntries: number;
  finalAvgMarks: number; // out of 60
  finalAvgPct: number;
  combinedEntries: number;
  combinedPassCount: number;
  combinedFailCount: number;
  combinedAvgMarks: number; // out of 100
}

export interface ExamAnalyticsSummary {
  classStats: ClassExamStatsRow[];
  subjectStats: SubjectExamStatsRow[];
  totals: {
    enrolledStudents: number;
    midterm: {
      studentsGraded: number;
      studentsPass: number;
      studentsFail: number;
      subjectEntries: number;
      subjectPass: number;
      subjectFail: number;
      avgPct: number;
    };
    final: {
      studentsGraded: number;
      subjectEntries: number;
      avgPct: number;
    };
    combined: {
      studentsEvaluated: number;
      pass: number;
      conditional: number;
      repeat: number;
      pending: number;
      avgPct: number;
    };
  };
}

export function computeExamAnalytics(
  db: Pick<
    AppDatabase,
    | 'students'
    | 'studentEnrollments'
    | 'classSections'
    | 'classes'
    | 'sections'
    | 'subjects'
    | 'classSubjects'
    | 'exams'
    | 'examSubjects'
    | 'grades'
  >,
  schoolYearId: string,
): ExamAnalyticsSummary {
  const yearClassSections = db.classSections.filter(
    (cs) => cs.SchoolYearId === schoolYearId,
  );

  const subjectAcc = new Map<
    string,
    {
      subject: Subject;
      midEntries: number;
      midPass: number;
      midFail: number;
      midTotal: number;
      finEntries: number;
      finTotal: number;
      combEntries: number;
      combPass: number;
      combFail: number;
      combTotal: number;
    }
  >();

  const classStats: ClassExamStatsRow[] = yearClassSections.map((cs) => {
    const className = formatClassSectionLabel(cs, db.classes, db.sections);

    const matrix = buildClassFinalResults(db, schoolYearId, cs.Id);
    const enrolledCount = matrix.rows.length;

    for (const sub of matrix.subjects) {
      if (!subjectAcc.has(sub.Id)) {
        subjectAcc.set(sub.Id, {
          subject: sub,
          midEntries: 0,
          midPass: 0,
          midFail: 0,
          midTotal: 0,
          finEntries: 0,
          finTotal: 0,
          combEntries: 0,
          combPass: 0,
          combFail: 0,
          combTotal: 0,
        });
      }
    }

    let midStudentsGraded = 0;
    let midStudentsPass = 0;
    let midStudentsFail = 0;
    let midSubjectEntries = 0;
    let midSubjectPass = 0;
    let midSubjectFail = 0;
    let midTotalMarks = 0;

    let finStudentsGraded = 0;
    let finSubjectEntries = 0;
    let finTotalMarks = 0;

    let combPass = 0;
    let combConditional = 0;
    let combRepeat = 0;
    let combPending = 0;
    let combTotalMarks = 0;
    let combMaxMarks = 0;

    for (const row of matrix.rows) {
      const gradedMidSubs = row.subjectResults.filter((sr) => sr.hasMidterm);
      if (gradedMidSubs.length > 0) {
        midStudentsGraded += 1;
        const hasAnyMidFail = gradedMidSubs.some((sr) => sr.midtermTotal < 16);
        if (hasAnyMidFail) midStudentsFail += 1;
        else midStudentsPass += 1;
      }

      const gradedFinSubs = row.subjectResults.filter((sr) => sr.hasFinal);
      if (gradedFinSubs.length > 0) {
        finStudentsGraded += 1;
      }

      for (const sr of row.subjectResults) {
        const acc = subjectAcc.get(sr.subjectId);
        if (sr.hasMidterm) {
          midSubjectEntries += 1;
          midTotalMarks += sr.midtermTotal;
          if (sr.midtermTotal >= 16) midSubjectPass += 1;
          else midSubjectFail += 1;

          if (acc) {
            acc.midEntries += 1;
            acc.midTotal += sr.midtermTotal;
            if (sr.midtermTotal >= 16) acc.midPass += 1;
            else acc.midFail += 1;
          }
        }
        if (sr.hasFinal) {
          finSubjectEntries += 1;
          finTotalMarks += sr.finalTotal;
          if (acc) {
            acc.finEntries += 1;
            acc.finTotal += sr.finalTotal;
          }
        }
        if (sr.hasMidterm || sr.hasFinal) {
          if (acc) {
            acc.combEntries += 1;
            acc.combTotal += sr.combinedTotal;
            if (sr.combinedTotal >= 40) acc.combPass += 1;
            else acc.combFail += 1;
          }
        }
      }

      if (row.verdict === 'Pass') combPass += 1;
      else if (row.verdict === 'Conditional') combConditional += 1;
      else if (row.verdict === 'Repeat') combRepeat += 1;
      else combPending += 1;

      if (row.maxGrandTotal > 0) {
        combTotalMarks += row.grandTotal;
        combMaxMarks += row.maxGrandTotal;
      }
    }

    const midMaxMarks = midSubjectEntries * 40;
    const finMaxMarks = finSubjectEntries * 60;

    return {
      classSectionId: cs.Id,
      className,
      enrolledCount,
      midterm: {
        studentsGraded: midStudentsGraded,
        studentsPass: midStudentsPass,
        studentsFail: midStudentsFail,
        subjectEntries: midSubjectEntries,
        subjectPass: midSubjectPass,
        subjectFail: midSubjectFail,
        totalMarks: Math.round(midTotalMarks * 100) / 100,
        maxMarks: midMaxMarks,
        avgPct:
          midMaxMarks > 0
            ? Math.round((midTotalMarks / midMaxMarks) * 1000) / 10
            : 0,
      },
      final: {
        studentsGraded: finStudentsGraded,
        subjectEntries: finSubjectEntries,
        totalMarks: Math.round(finTotalMarks * 100) / 100,
        maxMarks: finMaxMarks,
        avgPct:
          finMaxMarks > 0
            ? Math.round((finTotalMarks / finMaxMarks) * 1000) / 10
            : 0,
      },
      combined: {
        studentsEvaluated: combPass + combConditional + combRepeat,
        pass: combPass,
        conditional: combConditional,
        repeat: combRepeat,
        pending: combPending,
        totalMarks: Math.round(combTotalMarks * 100) / 100,
        maxMarks: combMaxMarks,
        avgPct:
          combMaxMarks > 0
            ? Math.round((combTotalMarks / combMaxMarks) * 1000) / 10
            : 0,
      },
    };
  });

  const subjectStats: SubjectExamStatsRow[] = Array.from(subjectAcc.values()).map(
    (item) => ({
      subjectId: item.subject.Id,
      subjectCode: item.subject.Code,
      subjectName: item.subject.Name,
      hasOral: inferSubjectHasOral(item.subject),
      midtermEntries: item.midEntries,
      midtermPassCount: item.midPass,
      midtermFailCount: item.midFail,
      midtermAvgMarks:
        item.midEntries > 0
          ? Math.round((item.midTotal / item.midEntries) * 10) / 10
          : 0,
      midtermAvgPct:
        item.midEntries > 0
          ? Math.round((item.midTotal / (item.midEntries * 40)) * 1000) / 10
          : 0,
      finalEntries: item.finEntries,
      finalAvgMarks:
        item.finEntries > 0
          ? Math.round((item.finTotal / item.finEntries) * 10) / 10
          : 0,
      finalAvgPct:
        item.finEntries > 0
          ? Math.round((item.finTotal / (item.finEntries * 60)) * 1000) / 10
          : 0,
      combinedEntries: item.combEntries,
      combinedPassCount: item.combPass,
      combinedFailCount: item.combFail,
      combinedAvgMarks:
        item.combEntries > 0
          ? Math.round((item.combTotal / item.combEntries) * 10) / 10
          : 0,
    }),
  );

  const totalMidMarks = classStats.reduce((s, c) => s + c.midterm.totalMarks, 0);
  const totalMidMax = classStats.reduce((s, c) => s + c.midterm.maxMarks, 0);
  const totalFinMarks = classStats.reduce((s, c) => s + c.final.totalMarks, 0);
  const totalFinMax = classStats.reduce((s, c) => s + c.final.maxMarks, 0);
  const totalCombMarks = classStats.reduce((s, c) => s + c.combined.totalMarks, 0);
  const totalCombMax = classStats.reduce((s, c) => s + c.combined.maxMarks, 0);

  return {
    classStats,
    subjectStats,
    totals: {
      enrolledStudents: classStats.reduce((s, c) => s + c.enrolledCount, 0),
      midterm: {
        studentsGraded: classStats.reduce((s, c) => s + c.midterm.studentsGraded, 0),
        studentsPass: classStats.reduce((s, c) => s + c.midterm.studentsPass, 0),
        studentsFail: classStats.reduce((s, c) => s + c.midterm.studentsFail, 0),
        subjectEntries: classStats.reduce((s, c) => s + c.midterm.subjectEntries, 0),
        subjectPass: classStats.reduce((s, c) => s + c.midterm.subjectPass, 0),
        subjectFail: classStats.reduce((s, c) => s + c.midterm.subjectFail, 0),
        avgPct:
          totalMidMax > 0
            ? Math.round((totalMidMarks / totalMidMax) * 1000) / 10
            : 0,
      },
      final: {
        studentsGraded: classStats.reduce((s, c) => s + c.final.studentsGraded, 0),
        subjectEntries: classStats.reduce((s, c) => s + c.final.subjectEntries, 0),
        avgPct:
          totalFinMax > 0
            ? Math.round((totalFinMarks / totalFinMax) * 1000) / 10
            : 0,
      },
      combined: {
        studentsEvaluated: classStats.reduce(
          (s, c) => s + c.combined.studentsEvaluated,
          0,
        ),
        pass: classStats.reduce((s, c) => s + c.combined.pass, 0),
        conditional: classStats.reduce((s, c) => s + c.combined.conditional, 0),
        repeat: classStats.reduce((s, c) => s + c.combined.repeat, 0),
        pending: classStats.reduce((s, c) => s + c.combined.pending, 0),
        avgPct:
          totalCombMax > 0
            ? Math.round((totalCombMarks / totalCombMax) * 1000) / 10
            : 0,
      },
    },
  };
}

export interface StudentProfileExamSubjectItem {
  examSubjectId: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  examDate: string;
  maxMarks: number;
  hasOral: boolean;
  grade?: Grade;
}

export interface StudentProfileExamEntry {
  exam: Exam;
  inActiveYear: boolean;
  subjectsCount: number;
  gradedCount: number;
  passCount: number;
  failCount: number;
  obtainedTotal: number;
  gradedMaxTotal: number;
  scheduledMaxTotal: number;
  averagePercentage: number;
  items: StudentProfileExamSubjectItem[];
}

export interface StudentProfileGradeEntry {
  grade: Grade;
  examSubject?: ExamSubject;
  exam?: Exam;
  subject?: Subject;
}

export interface StudentAttendanceCounts {
  totalDays: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  sickDays: number;
  excusedDays: number;
  attendanceRate: number;
}

export interface StudentAcademicDossier {
  studentId: string;
  schoolYearId: string;
  classSectionId: string;
  className: string;
  reportCard: StudentFinalResultRow | null;
  exams: StudentProfileExamEntry[];
  allGrades: StudentProfileGradeEntry[];
  averagePercentage: number;
  attendance: StudentAttendanceCounts;
  evaluations: StudentEvaluationSummary;
}

export function buildStudentAcademicDossier(
  db: Pick<
    AppDatabase,
    | 'students'
    | 'studentEnrollments'
    | 'classSections'
    | 'classes'
    | 'sections'
    | 'subjects'
    | 'classSubjects'
    | 'exams'
    | 'examSubjects'
    | 'grades'
    | 'studentAttendance'
    | 'studentEvaluations'
  >,
  studentId: string,
  schoolYearId: string,
): StudentAcademicDossier {
  const enrollment =
    db.studentEnrollments.find(
      (e) => e.StudentId === studentId && e.SchoolYearId === schoolYearId && e.Status !== 'Withdrawn',
    ) ||
    db.studentEnrollments.find((e) => e.StudentId === studentId && e.Status !== 'Withdrawn');

  const classSectionId = enrollment?.ClassSectionId || '';
  const cs = classSectionId ? db.classSections.find((c) => c.Id === classSectionId) : undefined;
  const className = formatClassSectionLabel(cs, db.classes, db.sections);

  let reportCard: StudentFinalResultRow | null = null;
  if (classSectionId) {
    const matrix = buildClassFinalResults(db, schoolYearId, classSectionId);
    reportCard = matrix.rows.find((r) => r.studentId === studentId) || null;
  }

  const studentGrades = db.grades.filter((g) => g.StudentId === studentId);
  const gradeByExamSubjectId = new Map(studentGrades.map((g) => [g.ExamSubjectId, g]));

  const allGrades: StudentProfileGradeEntry[] = studentGrades
    .map((g) => {
      const es = db.examSubjects.find((x) => x.Id === g.ExamSubjectId);
      const ex = db.exams.find((x) => x.Id === es?.ExamId);
      const sub = db.subjects.find((x) => x.Id === es?.SubjectId);
      return { grade: g, examSubject: es, exam: ex, subject: sub };
    })
    .sort((a, b) => {
      const dateA = a.exam?.StartDate || a.grade.RecordedAt || '';
      const dateB = b.exam?.StartDate || b.grade.RecordedAt || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return (a.subject?.Name || '').localeCompare(b.subject?.Name || '');
    });

  // Collect all relevant exams: exams in schoolYearId assigned to student's class OR any exam containing a grade for this student
  const relevantExamIds = new Set<string>();
  for (const ex of db.exams) {
    if (ex.SchoolYearId !== schoolYearId) continue;
    const hasClassEs =
      Boolean(classSectionId) &&
      db.examSubjects.some((es) => es.ExamId === ex.Id && es.ClassSectionId === classSectionId);
    const hasStudentGrade = db.examSubjects.some(
      (es) => es.ExamId === ex.Id && gradeByExamSubjectId.has(es.Id),
    );
    if (hasClassEs || hasStudentGrade || db.exams.filter((e) => e.SchoolYearId === schoolYearId).length > 0) {
      if (hasClassEs || hasStudentGrade) {
        relevantExamIds.add(ex.Id);
      }
    }
  }
  for (const entry of allGrades) {
    if (entry.exam) relevantExamIds.add(entry.exam.Id);
  }

  const exams: StudentProfileExamEntry[] = db.exams
    .filter((ex) => relevantExamIds.has(ex.Id))
    .sort((a, b) => (b.StartDate || '').localeCompare(a.StartDate || ''))
    .map((ex) => {
      const matchingEs = db.examSubjects.filter((es) => {
        if (es.ExamId !== ex.Id) return false;
        if (gradeByExamSubjectId.has(es.Id)) return true;
        return Boolean(classSectionId) && es.ClassSectionId === classSectionId;
      });

      const items: StudentProfileExamSubjectItem[] = matchingEs.map((es) => {
        const sub = db.subjects.find((s) => s.Id === es.SubjectId);
        const grade = gradeByExamSubjectId.get(es.Id);
        return {
          examSubjectId: es.Id,
          subjectId: es.SubjectId,
          subjectCode: sub?.Code || '',
          subjectName: sub?.Name || es.SubjectId,
          examDate: es.ExamDate || ex.StartDate,
          maxMarks: es.MaxMarks || (ex.ExamType === 'Midterm' ? 40 : ex.ExamType === 'Final' ? 60 : 100),
          hasOral: typeof es.HasOral === 'boolean' ? es.HasOral : inferSubjectHasOral(sub),
          grade,
        };
      });

      const gradedItems = items.filter((it) => Boolean(it.grade));
      const obtainedTotal =
        Math.round(gradedItems.reduce((sum, it) => sum + (it.grade?.Total || 0), 0) * 100) / 100;
      const gradedMaxTotal = gradedItems.reduce((sum, it) => sum + it.maxMarks, 0);
      const scheduledMaxTotal = items.reduce((sum, it) => sum + it.maxMarks, 0);
      const averagePercentage =
        gradedMaxTotal > 0 ? Math.round((obtainedTotal / gradedMaxTotal) * 1000) / 10 : 0;
      const failCount = gradedItems.filter((it) => it.grade?.Result === 'Fail').length;
      const passCount = gradedItems.filter((it) => it.grade?.Result === 'Pass').length;

      return {
        exam: ex,
        inActiveYear: ex.SchoolYearId === schoolYearId,
        subjectsCount: items.length,
        gradedCount: gradedItems.length,
        passCount,
        failCount,
        obtainedTotal,
        gradedMaxTotal,
        scheduledMaxTotal,
        averagePercentage,
        items,
      };
    });

  const averagePercentage =
    reportCard && reportCard.gradedSubjectCount > 0
      ? reportCard.averagePercentage
      : allGrades.length > 0
        ? Math.round(
            (allGrades.reduce((sum, item) => sum + item.grade.Percentage, 0) / allGrades.length) *
              10,
          ) / 10
        : 0;

  const yearAttendance = db.studentAttendance.filter(
    (a) => a.StudentId === studentId && a.SchoolYearId === schoolYearId,
  );
  const presentDays = yearAttendance.filter((a) => a.Status === 'Present').length;
  const absentDays = yearAttendance.filter((a) => a.Status === 'Absent').length;
  const lateDays = yearAttendance.filter((a) => a.Status === 'Late').length;
  const sickDays = yearAttendance.filter((a) => a.Status === 'Sick').length;
  const excusedDays = yearAttendance.filter((a) => a.Status === 'Excused').length;
  const totalDays = yearAttendance.length;
  const attendanceRate =
    totalDays > 0
      ? Math.round(((presentDays + lateDays + excusedDays + sickDays) / totalDays) * 100)
      : 0;

  const evaluations = buildStudentEvaluationSummary(db, studentId, schoolYearId);

  return {
    studentId,
    schoolYearId,
    classSectionId,
    className,
    reportCard,
    exams,
    allGrades,
    averagePercentage,
    attendance: {
      totalDays,
      presentDays,
      absentDays,
      lateDays,
      sickDays,
      excusedDays,
      attendanceRate,
    },
    evaluations,
  };
}

