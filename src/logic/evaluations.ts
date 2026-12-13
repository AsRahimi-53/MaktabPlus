import type {
  AppDatabase,
  StudentEvaluationRecord,
  Subject,
} from '../types/schema';
import { formatClassSectionLabel } from './classLabels';
import { isClassSectionAllowedForUser, type EffectiveUserAccess } from './permissions';

export interface EvaluationMaxConfig {
  assessmentMax: number;
  classActivityMax: number;
  homeworkMax: number;
}

export const DEFAULT_EVALUATION_MAX: EvaluationMaxConfig = {
  assessmentMax: 1,
  classActivityMax: 1,
  homeworkMax: 1,
};

export interface EvaluationDraftInput {
  assessmentScore: number;
  classActivityScore: number;
  homeworkScore: number;
  notes?: string;
}

export interface EvaluationChecklistDraftInput {
  assessmentDone: boolean;
  classActivityDone: boolean;
  homeworkDone: boolean;
  notes?: string;
}

export function isEvaluationCriterionChecked(score: number): boolean {
  return Number.isFinite(score) && score > 0;
}

export function getEvaluationChecklistCounts(
  rec: Pick<
    StudentEvaluationRecord,
    'AssessmentScore' | 'ClassActivityScore' | 'HomeworkScore'
  >,
): {
  assessmentDone: boolean;
  classActivityDone: boolean;
  homeworkDone: boolean;
  checksDone: number;
  maxChecks: number;
  percentage: number;
} {
  const assessmentDone = isEvaluationCriterionChecked(rec.AssessmentScore);
  const classActivityDone = isEvaluationCriterionChecked(rec.ClassActivityScore);
  const homeworkDone = isEvaluationCriterionChecked(rec.HomeworkScore);
  const checksDone =
    (assessmentDone ? 1 : 0) + (classActivityDone ? 1 : 0) + (homeworkDone ? 1 : 0);
  const maxChecks = 3;
  const percentage = Math.round((checksDone / maxChecks) * 1000) / 10;
  return {
    assessmentDone,
    classActivityDone,
    homeworkDone,
    checksDone,
    maxChecks,
    percentage,
  };
}

export interface StudentSubjectEvaluationSummary {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  recordsCount: number;
  assessmentSum: number;
  assessmentMaxSum: number;
  classActivitySum: number;
  classActivityMaxSum: number;
  homeworkSum: number;
  homeworkMaxSum: number;
  totalScore: number;
  maxTotalScore: number;
  averagePercentage: number;
}

export interface StudentEvaluationSummary {
  studentId: string;
  totalRecords: number;
  assessmentSum: number;
  assessmentMaxSum: number;
  classActivitySum: number;
  classActivityMaxSum: number;
  homeworkSum: number;
  homeworkMaxSum: number;
  grandTotal: number;
  grandMax: number;
  averagePercentage: number;
  bySubject: StudentSubjectEvaluationSummary[];
  records: (StudentEvaluationRecord & { subjectName: string; subjectCode: string })[];
}

export function clampEvaluationScore(value: number, max: number): number {
  if (!Number.isFinite(value) || value < 0 || !Number.isFinite(max) || max <= 0) {
    return 0;
  }
  const capped = Math.min(value, max);
  return Math.round(capped * 100) / 100;
}

export function normalizeEvaluationMax(maxConfig: Partial<EvaluationMaxConfig>): EvaluationMaxConfig {
  const sanitize = (v: number | undefined, fallback: number) => {
    if (!Number.isFinite(v) || (v ?? 0) <= 0) return fallback;
    return Math.min(100, Math.round((v as number) * 100) / 100);
  };
  return {
    assessmentMax: sanitize(maxConfig.assessmentMax, DEFAULT_EVALUATION_MAX.assessmentMax),
    classActivityMax: sanitize(maxConfig.classActivityMax, DEFAULT_EVALUATION_MAX.classActivityMax),
    homeworkMax: sanitize(maxConfig.homeworkMax, DEFAULT_EVALUATION_MAX.homeworkMax),
  };
}

export function computeEvaluationTotals(
  scores: {
    assessmentScore: number;
    classActivityScore: number;
    homeworkScore: number;
  },
  maxConfig: EvaluationMaxConfig = DEFAULT_EVALUATION_MAX,
): {
  assessmentScore: number;
  classActivityScore: number;
  homeworkScore: number;
  totalScore: number;
  maxTotalScore: number;
  percentage: number;
} {
  const normMax = normalizeEvaluationMax(maxConfig);
  const assessmentScore = clampEvaluationScore(scores.assessmentScore, normMax.assessmentMax);
  const classActivityScore = clampEvaluationScore(
    scores.classActivityScore,
    normMax.classActivityMax,
  );
  const homeworkScore = clampEvaluationScore(scores.homeworkScore, normMax.homeworkMax);
  const totalScore = Math.round((assessmentScore + classActivityScore + homeworkScore) * 100) / 100;
  const maxTotalScore =
    Math.round((normMax.assessmentMax + normMax.classActivityMax + normMax.homeworkMax) * 100) / 100;
  const percentage =
    maxTotalScore > 0 ? Math.round((totalScore / maxTotalScore) * 1000) / 10 : 0;

  return {
    assessmentScore,
    classActivityScore,
    homeworkScore,
    totalScore,
    maxTotalScore,
    percentage,
  };
}

/**
 * Teachers can enter & submit new evaluations, which lock immediately on save.
 * Only the Manager (full Admin) can edit or delete submitted evaluation records.
 */
export function canUserModifyEvaluationRecord(
  access: Pick<EffectiveUserAccess, 'isFullAdmin'>,
  record?: Pick<StudentEvaluationRecord, 'IsLocked'> | null,
): boolean {
  if (access.isFullAdmin) return true;
  if (!record) return false;
  return !record.IsLocked;
}

export function applyStudentEvaluationsBatch(
  prev: AppDatabase,
  params: {
    schoolYearId: string;
    classSectionId: string;
    subjectId: string;
    date: string;
    title: string;
    maxConfig?: EvaluationMaxConfig;
    studentDrafts: Record<string, EvaluationDraftInput | EvaluationChecklistDraftInput>;
    recordedByUserId: string;
    recordedByName: string;
    submittedAt: string;
    isManager: boolean;
    idFactory: (prefix: string) => string;
  },
): {
  nextDb: AppDatabase;
  createdCount: number;
  updatedByManagerCount: number;
  skippedLockedCount: number;
} {
  const existingList = [...(prev.studentEvaluations || [])];
  const normMax = normalizeEvaluationMax(params.maxConfig || DEFAULT_EVALUATION_MAX);
  const normTitle = params.title.trim();
  const titleKey = normTitle.toLowerCase();

  let createdCount = 0;
  let updatedByManagerCount = 0;
  let skippedLockedCount = 0;

  for (const [studentId, rawDraft] of Object.entries(params.studentDrafts)) {
    const isChecklist = 'assessmentDone' in rawDraft;
    const totals = computeEvaluationTotals(
      isChecklist
        ? {
            assessmentScore: rawDraft.assessmentDone ? 1 : 0,
            classActivityScore: rawDraft.classActivityDone ? 1 : 0,
            homeworkScore: rawDraft.homeworkDone ? 1 : 0,
          }
        : {
            assessmentScore: rawDraft.assessmentScore,
            classActivityScore: rawDraft.classActivityScore,
            homeworkScore: rawDraft.homeworkScore,
          },
      isChecklist ? DEFAULT_EVALUATION_MAX : normMax,
    );
    const activeMax = isChecklist ? DEFAULT_EVALUATION_MAX : normMax;

    const existingIdx = existingList.findIndex(
      (rec) =>
        rec.SchoolYearId === params.schoolYearId &&
        rec.ClassSectionId === params.classSectionId &&
        rec.SubjectId === params.subjectId &&
        rec.StudentId === studentId &&
        rec.Date === params.date &&
        rec.Title.trim().toLowerCase() === titleKey,
    );

    if (existingIdx >= 0) {
      const current = existingList[existingIdx];
      if (!params.isManager && current.IsLocked) {
        skippedLockedCount += 1;
        continue;
      }
      existingList[existingIdx] = {
        ...current,
        AssessmentScore: totals.assessmentScore,
        AssessmentMax: activeMax.assessmentMax,
        ClassActivityScore: totals.classActivityScore,
        ClassActivityMax: activeMax.classActivityMax,
        HomeworkScore: totals.homeworkScore,
        HomeworkMax: activeMax.homeworkMax,
        TotalScore: totals.totalScore,
        MaxTotalScore: totals.maxTotalScore,
        Notes: (rawDraft.notes ?? current.Notes ?? '').trim(),
        IsLocked: true,
        UpdatedByManagerName: params.recordedByName,
        UpdatedAt: params.submittedAt,
      };
      updatedByManagerCount += 1;
    } else {
      const newRecord: StudentEvaluationRecord = {
        Id: params.idFactory('eval'),
        SchoolYearId: params.schoolYearId,
        ClassSectionId: params.classSectionId,
        SubjectId: params.subjectId,
        StudentId: studentId,
        Date: params.date,
        Title: normTitle,
        AssessmentScore: totals.assessmentScore,
        AssessmentMax: activeMax.assessmentMax,
        ClassActivityScore: totals.classActivityScore,
        ClassActivityMax: activeMax.classActivityMax,
        HomeworkScore: totals.homeworkScore,
        HomeworkMax: activeMax.homeworkMax,
        TotalScore: totals.totalScore,
        MaxTotalScore: totals.maxTotalScore,
        Notes: (rawDraft.notes ?? '').trim(),
        RecordedByUserId: params.recordedByUserId,
        RecordedByName: params.recordedByName,
        SubmittedAt: params.submittedAt,
        IsLocked: true,
      };
      existingList.unshift(newRecord);
      createdCount += 1;
    }
  }

  return {
    nextDb: {
      ...prev,
      studentEvaluations: existingList,
    },
    createdCount,
    updatedByManagerCount,
    skippedLockedCount,
  };
}

export function applyEvaluationChecklistBatch(
  prev: AppDatabase,
  params: {
    schoolYearId: string;
    classSectionId: string;
    subjectId: string;
    date: string;
    title: string;
    studentDrafts: Record<string, EvaluationChecklistDraftInput>;
    recordedByUserId: string;
    recordedByName: string;
    submittedAt: string;
    isManager: boolean;
    idFactory: (prefix: string) => string;
  },
) {
  return applyStudentEvaluationsBatch(prev, {
    ...params,
    maxConfig: DEFAULT_EVALUATION_MAX,
  });
}

export function updateStudentEvaluationByManager(
  prev: AppDatabase,
  params: {
    recordId: string;
    isManager: boolean;
    managerName: string;
    updatedAt: string;
    patch: {
      date?: string;
      title?: string;
      assessmentScore?: number;
      assessmentMax?: number;
      classActivityScore?: number;
      classActivityMax?: number;
      homeworkScore?: number;
      homeworkMax?: number;
      assessmentDone?: boolean;
      classActivityDone?: boolean;
      homeworkDone?: boolean;
      notes?: string;
    };
  },
): { ok: true; nextDb: AppDatabase; updated: StudentEvaluationRecord } | { ok: false; reason: 'managerOnly' | 'notFound' } {
  if (!params.isManager) {
    return { ok: false, reason: 'managerOnly' };
  }
  const list = prev.studentEvaluations || [];
  const target = list.find((r) => r.Id === params.recordId);
  if (!target) {
    return { ok: false, reason: 'notFound' };
  }

  const useChecklist =
    typeof params.patch.assessmentDone === 'boolean' ||
    typeof params.patch.classActivityDone === 'boolean' ||
    typeof params.patch.homeworkDone === 'boolean';

  const maxConfig = useChecklist
    ? DEFAULT_EVALUATION_MAX
    : normalizeEvaluationMax({
        assessmentMax: params.patch.assessmentMax ?? target.AssessmentMax,
        classActivityMax: params.patch.classActivityMax ?? target.ClassActivityMax,
        homeworkMax: params.patch.homeworkMax ?? target.HomeworkMax,
      });

  const totals = computeEvaluationTotals(
    useChecklist
      ? {
          assessmentScore: params.patch.assessmentDone ? 1 : 0,
          classActivityScore: params.patch.classActivityDone ? 1 : 0,
          homeworkScore: params.patch.homeworkDone ? 1 : 0,
        }
      : {
          assessmentScore: params.patch.assessmentScore ?? target.AssessmentScore,
          classActivityScore: params.patch.classActivityScore ?? target.ClassActivityScore,
          homeworkScore: params.patch.homeworkScore ?? target.HomeworkScore,
        },
    maxConfig,
  );

  const updated: StudentEvaluationRecord = {
    ...target,
    Date: params.patch.date?.trim() || target.Date,
    Title: params.patch.title?.trim() || target.Title,
    AssessmentScore: totals.assessmentScore,
    AssessmentMax: maxConfig.assessmentMax,
    ClassActivityScore: totals.classActivityScore,
    ClassActivityMax: maxConfig.classActivityMax,
    HomeworkScore: totals.homeworkScore,
    HomeworkMax: maxConfig.homeworkMax,
    TotalScore: totals.totalScore,
    MaxTotalScore: totals.maxTotalScore,
    Notes: params.patch.notes !== undefined ? params.patch.notes.trim() : target.Notes,
    IsLocked: true,
    UpdatedByManagerName: params.managerName,
    UpdatedAt: params.updatedAt,
  };

  return {
    ok: true,
    updated,
    nextDb: {
      ...prev,
      studentEvaluations: list.map((r) => (r.Id === target.Id ? updated : r)),
    },
  };
}

export function deleteStudentEvaluationByManager(
  prev: AppDatabase,
  params: { recordId: string; isManager: boolean },
): { ok: true; nextDb: AppDatabase } | { ok: false; reason: 'managerOnly' | 'notFound' } {
  if (!params.isManager) {
    return { ok: false, reason: 'managerOnly' };
  }
  const list = prev.studentEvaluations || [];
  if (!list.some((r) => r.Id === params.recordId)) {
    return { ok: false, reason: 'notFound' };
  }
  return {
    ok: true,
    nextDb: {
      ...prev,
      studentEvaluations: list.filter((r) => r.Id !== params.recordId),
    },
  };
}

/**
 * Summarizes a single student's continuous evaluation, class activity, and homework
 * using tick-mark semantics (1 tick = completed for a session, 0 = not completed).
 */
export function buildStudentEvaluationSummary(
  db: {
    studentEvaluations?: StudentEvaluationRecord[];
    subjects: Subject[];
  },
  studentId: string,
  schoolYearId?: string,
): StudentEvaluationSummary {
  const subjectMap = new Map(db.subjects.map((s) => [s.Id, s]));
  const matching = (db.studentEvaluations || [])
    .filter(
      (r) =>
        r.StudentId === studentId &&
        (!schoolYearId || !r.SchoolYearId || r.SchoolYearId === schoolYearId),
    )
    .sort((a, b) => {
      if (a.Date !== b.Date) return b.Date.localeCompare(a.Date);
      return b.SubmittedAt.localeCompare(a.SubmittedAt);
    });

  const bySubMap = new Map<string, StudentSubjectEvaluationSummary>();
  let assessmentSum = 0;
  let assessmentMaxSum = 0;
  let classActivitySum = 0;
  let classActivityMaxSum = 0;
  let homeworkSum = 0;
  let homeworkMaxSum = 0;
  let grandTotal = 0;
  let grandMax = 0;

  const records = matching.map((rec) => {
    const sub = subjectMap.get(rec.SubjectId);
    const subjectName = sub?.Name || rec.SubjectId;
    const subjectCode = sub?.Code || '';
    const counts = getEvaluationChecklistCounts(rec);

    const aTick = counts.assessmentDone ? 1 : 0;
    const actTick = counts.classActivityDone ? 1 : 0;
    const hwTick = counts.homeworkDone ? 1 : 0;

    assessmentSum += aTick;
    assessmentMaxSum += 1;
    classActivitySum += actTick;
    classActivityMaxSum += 1;
    homeworkSum += hwTick;
    homeworkMaxSum += 1;
    grandTotal += counts.checksDone;
    grandMax += counts.maxChecks;

    const existingSub = bySubMap.get(rec.SubjectId) || {
      subjectId: rec.SubjectId,
      subjectCode,
      subjectName,
      recordsCount: 0,
      assessmentSum: 0,
      assessmentMaxSum: 0,
      classActivitySum: 0,
      classActivityMaxSum: 0,
      homeworkSum: 0,
      homeworkMaxSum: 0,
      totalScore: 0,
      maxTotalScore: 0,
      averagePercentage: 0,
    };

    existingSub.recordsCount += 1;
    existingSub.assessmentSum += aTick;
    existingSub.assessmentMaxSum += 1;
    existingSub.classActivitySum += actTick;
    existingSub.classActivityMaxSum += 1;
    existingSub.homeworkSum += hwTick;
    existingSub.homeworkMaxSum += 1;
    existingSub.totalScore += counts.checksDone;
    existingSub.maxTotalScore += counts.maxChecks;
    existingSub.averagePercentage =
      existingSub.maxTotalScore > 0
        ? Math.round((existingSub.totalScore / existingSub.maxTotalScore) * 1000) / 10
        : 0;
    bySubMap.set(rec.SubjectId, existingSub);

    return {
      ...rec,
      subjectName,
      subjectCode,
    };
  });

  return {
    studentId,
    totalRecords: records.length,
    assessmentSum,
    assessmentMaxSum,
    classActivitySum,
    classActivityMaxSum,
    homeworkSum,
    homeworkMaxSum,
    grandTotal,
    grandMax,
    averagePercentage: grandMax > 0 ? Math.round((grandTotal / grandMax) * 1000) / 10 : 0,
    bySubject: Array.from(bySubMap.values()).sort((a, b) =>
      a.subjectName.localeCompare(b.subjectName),
    ),
    records,
  };
}

export interface EvaluationChecklistReportParams {
  period: 'month' | 'year';
  monthPrefix?: string; // e.g. '1405-03'
  classSectionId?: string; // 'ALL' or specific ClassSection.Id
  subjectId?: string; // 'ALL' or specific Subject.Id
  access?: Pick<EffectiveUserAccess, 'assignedClassSectionIds'>;
}

export interface EvaluationChecklistStudentReportRow {
  studentId: string;
  studentCode: string;
  fullName: string;
  classSectionId: string;
  classLabel: string;
  sessionsCount: number;
  assessmentsDone: number;
  activitiesDone: number;
  homeworkDone: number;
  totalTicks: number;
  maxPossibleTicks: number;
  averagePercentage: number;
}

export interface EvaluationChecklistSubjectBreakdownRow {
  classSectionId: string;
  classLabel: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  sessionsSelected: number;
  studentRecordsCount: number;
  assessmentsDone: number;
  activitiesDone: number;
  homeworkDone: number;
  totalTicks: number;
  maxPossibleTicks: number;
  averagePercentage: number;
}

export interface EvaluationChecklistReportResult {
  period: 'month' | 'year';
  monthPrefix: string;
  sessionsSelected: number;
  totalStudentEvaluations: number;
  totalAssessmentsDone: number;
  totalActivitiesDone: number;
  totalHomeworkDone: number;
  totalTicks: number;
  maxPossibleTicks: number;
  overallAveragePercentage: number;
  studentRows: EvaluationChecklistStudentReportRow[];
  subjectBreakdown: EvaluationChecklistSubjectBreakdownRow[];
}

function makeSessionSignature(rec: Pick<StudentEvaluationRecord, 'ClassSectionId' | 'SubjectId' | 'Date' | 'Title'>): string {
  return `${rec.ClassSectionId}::${rec.SubjectId}::${rec.Date}::${(rec.Title || '').trim().toLowerCase()}`;
}

/**
 * Generates Monthly or Annual tick-mark summary reports grouped by Class & Subject:
 * - Total times each subject was selected/evaluated (sessionsSelected)
 * - How many Assessments, Class Activities, and Homework ticks each student earned
 * - Individual & class/subject average percentage
 */
export function buildEvaluationChecklistReport(
  db: AppDatabase,
  schoolYearId: string,
  params: EvaluationChecklistReportParams,
): EvaluationChecklistReportResult {
  const csFilter = params.classSectionId && params.classSectionId !== 'ALL' ? params.classSectionId : '';
  const subFilter = params.subjectId && params.subjectId !== 'ALL' ? params.subjectId : '';
  const monthPrefix = (params.monthPrefix || '').trim();

  const subjectMap = new Map(db.subjects.map((s) => [s.Id, s]));
  const studentMap = new Map(db.students.map((s) => [s.Id, s]));
  const csLabelMap = new Map<string, string>();
  const getCsLabel = (csId: string) => {
    if (!csLabelMap.has(csId)) {
      const cs = db.classSections.find((c) => c.Id === csId);
      csLabelMap.set(csId, formatClassSectionLabel(cs, db.classes, db.sections, csId));
    }
    return csLabelMap.get(csId) || csId;
  };

  const filteredRecords = (db.studentEvaluations || []).filter((rec) => {
    if (rec.SchoolYearId && rec.SchoolYearId !== schoolYearId) return false;
    if (
      params.access &&
      params.access.assignedClassSectionIds.length > 0 &&
      !params.access.assignedClassSectionIds.includes(rec.ClassSectionId)
    ) {
      return false;
    }
    if (csFilter && rec.ClassSectionId !== csFilter) return false;
    if (subFilter && rec.SubjectId !== subFilter) return false;
    if (params.period === 'month' && monthPrefix) {
      if (!rec.Date || !rec.Date.startsWith(monthPrefix)) return false;
    }
    return true;
  });

  // Track unique evaluation sessions across the filtered scope
  const globalSessions = new Set<string>();
  const classSubjectSessions = new Map<string, Set<string>>();
  const studentRecordMap = new Map<
    string,
    {
      studentId: string;
      classSectionId: string;
      sessions: Set<string>;
      assessmentsDone: number;
      activitiesDone: number;
      homeworkDone: number;
    }
  >();
  const subjectAggMap = new Map<
    string,
    {
      classSectionId: string;
      subjectId: string;
      sessions: Set<string>;
      studentRecordsCount: number;
      assessmentsDone: number;
      activitiesDone: number;
      homeworkDone: number;
    }
  >();

  let totalAssessmentsDone = 0;
  let totalActivitiesDone = 0;
  let totalHomeworkDone = 0;

  for (const rec of filteredRecords) {
    const sessSig = makeSessionSignature(rec);
    globalSessions.add(sessSig);

    const csKey = `${rec.ClassSectionId}::${rec.SubjectId}`;
    if (!classSubjectSessions.has(csKey)) {
      classSubjectSessions.set(csKey, new Set<string>());
    }
    classSubjectSessions.get(csKey)!.add(sessSig);

    const counts = getEvaluationChecklistCounts(rec);
    const aTick = counts.assessmentDone ? 1 : 0;
    const actTick = counts.classActivityDone ? 1 : 0;
    const hwTick = counts.homeworkDone ? 1 : 0;

    totalAssessmentsDone += aTick;
    totalActivitiesDone += actTick;
    totalHomeworkDone += hwTick;

    // Student aggregation (scoped by student + classSectionId)
    const stuKey = `${rec.ClassSectionId}::${rec.StudentId}`;
    const stuAgg = studentRecordMap.get(stuKey) || {
      studentId: rec.StudentId,
      classSectionId: rec.ClassSectionId,
      sessions: new Set<string>(),
      assessmentsDone: 0,
      activitiesDone: 0,
      homeworkDone: 0,
    };
    stuAgg.sessions.add(sessSig);
    stuAgg.assessmentsDone += aTick;
    stuAgg.activitiesDone += actTick;
    stuAgg.homeworkDone += hwTick;
    studentRecordMap.set(stuKey, stuAgg);

    // Subject + Class aggregation
    const subAgg = subjectAggMap.get(csKey) || {
      classSectionId: rec.ClassSectionId,
      subjectId: rec.SubjectId,
      sessions: new Set<string>(),
      studentRecordsCount: 0,
      assessmentsDone: 0,
      activitiesDone: 0,
      homeworkDone: 0,
    };
    subAgg.sessions.add(sessSig);
    subAgg.studentRecordsCount += 1;
    subAgg.assessmentsDone += aTick;
    subAgg.activitiesDone += actTick;
    subAgg.homeworkDone += hwTick;
    subjectAggMap.set(csKey, subAgg);
  }

  // If a specific ClassSection is selected, include all currently enrolled students even if 0 records yet
  if (csFilter) {
    const enrolled = db.studentEnrollments.filter(
      (e) =>
        e.SchoolYearId === schoolYearId &&
        e.ClassSectionId === csFilter &&
        e.Status !== 'Withdrawn',
    );
    for (const enr of enrolled) {
      const stuKey = `${csFilter}::${enr.StudentId}`;
      if (!studentRecordMap.has(stuKey)) {
        studentRecordMap.set(stuKey, {
          studentId: enr.StudentId,
          classSectionId: csFilter,
          sessions: new Set<string>(),
          assessmentsDone: 0,
          activitiesDone: 0,
          homeworkDone: 0,
        });
      }
    }
  }

  const sessionsSelected = globalSessions.size;

  const studentRows: EvaluationChecklistStudentReportRow[] = Array.from(studentRecordMap.values())
    .map((item) => {
      const stu = studentMap.get(item.studentId);
      const sessionsCount =
        csFilter && subFilter
          ? Math.max(sessionsSelected, item.sessions.size)
          : item.sessions.size;
      const totalTicks = item.assessmentsDone + item.activitiesDone + item.homeworkDone;
      const maxPossibleTicks = sessionsCount * 3;
      const averagePercentage =
        maxPossibleTicks > 0 ? Math.round((totalTicks / maxPossibleTicks) * 1000) / 10 : 0;

      return {
        studentId: item.studentId,
        studentCode: stu?.StudentCode || item.studentId,
        fullName: stu ? `${stu.FirstName} ${stu.FatherName}`.trim() : item.studentId,
        classSectionId: item.classSectionId,
        classLabel: getCsLabel(item.classSectionId),
        sessionsCount,
        assessmentsDone: item.assessmentsDone,
        activitiesDone: item.activitiesDone,
        homeworkDone: item.homeworkDone,
        totalTicks,
        maxPossibleTicks,
        averagePercentage,
      };
    })
    .sort((a, b) => {
      if (a.classLabel !== b.classLabel) return a.classLabel.localeCompare(b.classLabel);
      return a.studentCode.localeCompare(b.studentCode);
    });

  const subjectBreakdown: EvaluationChecklistSubjectBreakdownRow[] = Array.from(
    subjectAggMap.values(),
  )
    .map((item) => {
      const sub = subjectMap.get(item.subjectId);
      const totalTicks = item.assessmentsDone + item.activitiesDone + item.homeworkDone;
      const maxPossibleTicks = item.studentRecordsCount * 3;
      const averagePercentage =
        maxPossibleTicks > 0 ? Math.round((totalTicks / maxPossibleTicks) * 1000) / 10 : 0;

      return {
        classSectionId: item.classSectionId,
        classLabel: getCsLabel(item.classSectionId),
        subjectId: item.subjectId,
        subjectCode: sub?.Code || '',
        subjectName: sub?.Name || item.subjectId,
        sessionsSelected: item.sessions.size,
        studentRecordsCount: item.studentRecordsCount,
        assessmentsDone: item.assessmentsDone,
        activitiesDone: item.activitiesDone,
        homeworkDone: item.homeworkDone,
        totalTicks,
        maxPossibleTicks,
        averagePercentage,
      };
    })
    .sort((a, b) => {
      if (a.classLabel !== b.classLabel) return a.classLabel.localeCompare(b.classLabel);
      return a.subjectName.localeCompare(b.subjectName);
    });

  const totalTicks = totalAssessmentsDone + totalActivitiesDone + totalHomeworkDone;
  const maxPossibleTicks =
    csFilter && subFilter && studentRows.length > 0 && sessionsSelected > 0
      ? studentRows.reduce((s, r) => s + r.maxPossibleTicks, 0)
      : filteredRecords.length * 3;
  const overallAveragePercentage =
    maxPossibleTicks > 0 ? Math.round((totalTicks / maxPossibleTicks) * 1000) / 10 : 0;

  return {
    period: params.period,
    monthPrefix,
    sessionsSelected,
    totalStudentEvaluations: filteredRecords.length,
    totalAssessmentsDone,
    totalActivitiesDone,
    totalHomeworkDone,
    totalTicks,
    maxPossibleTicks,
    overallAveragePercentage,
    studentRows,
    subjectBreakdown,
  };
}
