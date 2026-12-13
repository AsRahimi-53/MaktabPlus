import type {
  AppDatabase,
  AttendanceStatus,
  PersonnelAttendance,
  StudentAttendance,
  StudentEvaluationRecord,
} from '../types/schema';

export type DailyBatchKind =
  | 'student_attendance'
  | 'personnel_attendance'
  | 'continuous_eval'
  | 'bulk_distribution';

export interface StudentAttendanceBatchEntry {
  status: AttendanceStatus;
  notes: string;
  recordId: string;
}

export interface PersonnelAttendanceBatchEntry {
  status: AttendanceStatus;
  notes: string;
  recordId: string;
}

export interface ContinuousEvalBatchEntry {
  recordId: string;
  subjectId: string;
  studentId: string;
  title: string;
  assessmentScore: number;
  assessmentMax: number;
  classActivityScore: number;
  classActivityMax: number;
  homeworkScore: number;
  homeworkMax: number;
  notes: string;
  recordedByUserId: string;
  recordedByName: string;
  submittedAt: string;
  isLocked: boolean;
}

export interface BulkDistributionBatchEntry {
  kind: 'textbook' | 'stationery';
  recordId: string;
  itemId: string;
  recipientId: string;
  quantity: number;
  notes: string;
}

export interface DailyRecordBatchInput {
  id: string;
  licenseId: string;
  kind: DailyBatchKind;
  schoolYearId: string;
  classSectionId: string;
  date: string;
  recordCount: number;
  entries: Record<string, Record<string, unknown>>;
  updatedBy: string;
  clientUpdatedAt: string;
}

export interface RemoteDailyRecordBatch extends DailyRecordBatchInput {
  createdAt?: string;
  updatedAt?: string;
}

export interface PendingBatchScope {
  kind: DailyBatchKind;
  schoolYearId: string;
  classSectionId: string;
  date: string;
}

const KIND_PREFIX: Record<DailyBatchKind, string> = {
  student_attendance: 'sa',
  personnel_attendance: 'pa',
  continuous_eval: 'ce',
  bulk_distribution: 'bd',
};

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function sanitizeSlugToken(raw: string, fallback: string): string {
  const ascii = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24);
  return ascii || fallback;
}

export function buildDailyBatchId(
  licenseId: string,
  kind: DailyBatchKind,
  classSectionId: string,
  date: string,
): string {
  const prefix = KIND_PREFIX[kind];
  const licPrefix = (licenseId || '').toLowerCase().replace(/[^a-f0-9]/g, '').slice(0, 16).padEnd(16, '0');
  const scopeNorm = (classSectionId || 'all').trim() || 'all';
  const scopeSlug = sanitizeSlugToken(scopeNorm, 'scope');
  const scopeHash = fnv1aHex(scopeNorm);
  const dateToken = sanitizeSlugToken((date || '').replace(/-/g, ''), 'undated');
  return `${prefix}_${licPrefix}_${scopeSlug}_${scopeHash}_${dateToken}`.slice(0, 128);
}

export function buildBatchScopeKey(scope: PendingBatchScope): string {
  return `${scope.kind}::${scope.schoolYearId}::${scope.classSectionId}::${scope.date}`;
}

export function buildStudentAttendanceBatch(params: {
  db: AppDatabase;
  licenseId: string;
  schoolYearId: string;
  classSectionId: string;
  date: string;
  updatedBy: string;
  clientUpdatedAt: string;
}): DailyRecordBatchInput {
  const entries: Record<string, Record<string, unknown>> = {};
  const matches = params.db.studentAttendance.filter(
    (a) =>
      a.SchoolYearId === params.schoolYearId &&
      a.ClassSectionId === params.classSectionId &&
      a.Date === params.date,
  );
  for (const rec of matches) {
    entries[rec.StudentId] = {
      status: rec.Status,
      notes: (rec.Notes || '').slice(0, 200),
      recordId: rec.Id,
    };
  }
  const id = buildDailyBatchId(
    params.licenseId,
    'student_attendance',
    params.classSectionId,
    params.date,
  );
  return {
    id,
    licenseId: params.licenseId,
    kind: 'student_attendance',
    schoolYearId: params.schoolYearId,
    classSectionId: params.classSectionId,
    date: params.date,
    recordCount: Object.keys(entries).length,
    entries,
    updatedBy: (params.updatedBy || 'admin').slice(0, 64),
    clientUpdatedAt: params.clientUpdatedAt,
  };
}

export function buildPersonnelAttendanceBatch(params: {
  db: AppDatabase;
  licenseId: string;
  schoolYearId: string;
  date: string;
  updatedBy: string;
  clientUpdatedAt: string;
}): DailyRecordBatchInput {
  const entries: Record<string, Record<string, unknown>> = {};
  const matches = params.db.personnelAttendance.filter((a) => a.Date === params.date);
  for (const rec of matches) {
    entries[rec.PersonnelId] = {
      status: rec.Status,
      notes: (rec.Notes || '').slice(0, 200),
      recordId: rec.Id,
    };
  }
  const id = buildDailyBatchId(params.licenseId, 'personnel_attendance', 'all', params.date);
  return {
    id,
    licenseId: params.licenseId,
    kind: 'personnel_attendance',
    schoolYearId: params.schoolYearId || '',
    classSectionId: 'all',
    date: params.date,
    recordCount: Object.keys(entries).length,
    entries,
    updatedBy: (params.updatedBy || 'admin').slice(0, 64),
    clientUpdatedAt: params.clientUpdatedAt,
  };
}

export function buildContinuousEvalBatch(params: {
  db: AppDatabase;
  licenseId: string;
  schoolYearId: string;
  classSectionId: string;
  date: string;
  updatedBy: string;
  clientUpdatedAt: string;
}): DailyRecordBatchInput {
  const entries: Record<string, Record<string, unknown>> = {};
  const matches = (params.db.studentEvaluations || []).filter(
    (ev) =>
      ev.SchoolYearId === params.schoolYearId &&
      ev.ClassSectionId === params.classSectionId &&
      ev.Date === params.date,
  );
  for (const ev of matches) {
    const key = `${ev.SubjectId}__${ev.StudentId}__${fnv1aHex(ev.Title || '')}`;
    entries[key] = {
      recordId: ev.Id,
      subjectId: ev.SubjectId,
      studentId: ev.StudentId,
      title: ev.Title.slice(0, 120),
      assessmentScore: ev.AssessmentScore,
      assessmentMax: ev.AssessmentMax,
      classActivityScore: ev.ClassActivityScore,
      classActivityMax: ev.ClassActivityMax,
      homeworkScore: ev.HomeworkScore,
      homeworkMax: ev.HomeworkMax,
      notes: (ev.Notes || '').slice(0, 200),
      recordedByUserId: ev.RecordedByUserId,
      recordedByName: ev.RecordedByName,
      submittedAt: ev.SubmittedAt,
      isLocked: ev.IsLocked,
    };
  }
  const id = buildDailyBatchId(
    params.licenseId,
    'continuous_eval',
    params.classSectionId,
    params.date,
  );
  return {
    id,
    licenseId: params.licenseId,
    kind: 'continuous_eval',
    schoolYearId: params.schoolYearId,
    classSectionId: params.classSectionId,
    date: params.date,
    recordCount: Object.keys(entries).length,
    entries,
    updatedBy: (params.updatedBy || 'admin').slice(0, 64),
    clientUpdatedAt: params.clientUpdatedAt,
  };
}

export function groupAllStudentAttendanceBatches(params: {
  db: AppDatabase;
  licenseId: string;
  updatedBy: string;
  clientUpdatedAt: string;
}): DailyRecordBatchInput[] {
  const groups = new Map<string, { schoolYearId: string; classSectionId: string; date: string }>();
  for (const rec of params.db.studentAttendance) {
    if (!rec.ClassSectionId || !rec.Date) continue;
    const key = `${rec.SchoolYearId}::${rec.ClassSectionId}::${rec.Date}`;
    if (!groups.has(key)) {
      groups.set(key, {
        schoolYearId: rec.SchoolYearId,
        classSectionId: rec.ClassSectionId,
        date: rec.Date,
      });
    }
  }
  return Array.from(groups.values()).map((g) =>
    buildStudentAttendanceBatch({
      db: params.db,
      licenseId: params.licenseId,
      schoolYearId: g.schoolYearId,
      classSectionId: g.classSectionId,
      date: g.date,
      updatedBy: params.updatedBy,
      clientUpdatedAt: params.clientUpdatedAt,
    }),
  );
}

const VALID_ATTENDANCE_STATUSES = new Set<AttendanceStatus>([
  'Present',
  'Absent',
  'Sick',
  'Excused',
  'Late',
]);

function normalizeStatus(raw: unknown): AttendanceStatus {
  return typeof raw === 'string' && VALID_ATTENDANCE_STATUSES.has(raw as AttendanceStatus)
    ? (raw as AttendanceStatus)
    : 'Present';
}

export function mergeDailyBatchIntoDatabase(
  db: AppDatabase,
  batch: RemoteDailyRecordBatch,
): AppDatabase {
  if (!batch || !batch.entries || typeof batch.entries !== 'object') {
    return db;
  }

  if (batch.kind === 'student_attendance') {
    const nextList: StudentAttendance[] = [...db.studentAttendance];
    for (const [studentId, rawEntry] of Object.entries(batch.entries)) {
      const entry = rawEntry as Partial<StudentAttendanceBatchEntry>;
      const status = normalizeStatus(entry.status);
      const notes = typeof entry.notes === 'string' ? entry.notes : '';
      const idx = nextList.findIndex(
        (a) =>
          a.StudentId === studentId &&
          a.SchoolYearId === batch.schoolYearId &&
          a.ClassSectionId === batch.classSectionId &&
          a.Date === batch.date,
      );
      if (idx >= 0) {
        nextList[idx] = { ...nextList[idx], Status: status, Notes: notes };
      } else {
        nextList.push({
          Id:
            typeof entry.recordId === 'string' && entry.recordId
              ? entry.recordId
              : `satt-${batch.classSectionId}-${studentId}-${batch.date}`,
          StudentId: studentId,
          SchoolYearId: batch.schoolYearId,
          ClassSectionId: batch.classSectionId,
          Date: batch.date,
          Status: status,
          Notes: notes,
        });
      }
    }
    return { ...db, studentAttendance: nextList };
  }

  if (batch.kind === 'personnel_attendance') {
    const nextList: PersonnelAttendance[] = [...db.personnelAttendance];
    for (const [personnelId, rawEntry] of Object.entries(batch.entries)) {
      const entry = rawEntry as Partial<PersonnelAttendanceBatchEntry>;
      const status = normalizeStatus(entry.status);
      const notes = typeof entry.notes === 'string' ? entry.notes : '';
      const idx = nextList.findIndex(
        (a) => a.PersonnelId === personnelId && a.Date === batch.date,
      );
      if (idx >= 0) {
        nextList[idx] = { ...nextList[idx], Status: status, Notes: notes };
      } else {
        nextList.push({
          Id:
            typeof entry.recordId === 'string' && entry.recordId
              ? entry.recordId
              : `patt-${personnelId}-${batch.date}`,
          PersonnelId: personnelId,
          Date: batch.date,
          Status: status,
          Notes: notes,
        });
      }
    }
    return { ...db, personnelAttendance: nextList };
  }

  if (batch.kind === 'continuous_eval') {
    const nextList: StudentEvaluationRecord[] = [...(db.studentEvaluations || [])];
    for (const rawEntry of Object.values(batch.entries)) {
      const entry = rawEntry as Partial<ContinuousEvalBatchEntry>;
      if (!entry.studentId || !entry.subjectId || !entry.title) continue;
      const aScore = Number(entry.assessmentScore || 0);
      const actScore = Number(entry.classActivityScore || 0);
      const hwScore = Number(entry.homeworkScore || 0);
      const aMax = Number(entry.assessmentMax || 20);
      const actMax = Number(entry.classActivityMax || 5);
      const hwMax = Number(entry.homeworkMax || 5);
      const rec: StudentEvaluationRecord = {
        Id:
          typeof entry.recordId === 'string' && entry.recordId
            ? entry.recordId
            : `ev-${batch.classSectionId}-${entry.studentId}-${batch.date}`,
        SchoolYearId: batch.schoolYearId,
        ClassSectionId: batch.classSectionId,
        SubjectId: entry.subjectId,
        StudentId: entry.studentId,
        Date: batch.date,
        Title: entry.title,
        AssessmentScore: aScore,
        AssessmentMax: aMax,
        ClassActivityScore: actScore,
        ClassActivityMax: actMax,
        HomeworkScore: hwScore,
        HomeworkMax: hwMax,
        TotalScore: aScore + actScore + hwScore,
        MaxTotalScore: aMax + actMax + hwMax,
        Notes: typeof entry.notes === 'string' ? entry.notes : '',
        RecordedByUserId: typeof entry.recordedByUserId === 'string' ? entry.recordedByUserId : '',
        RecordedByName: typeof entry.recordedByName === 'string' ? entry.recordedByName : 'admin',
        SubmittedAt: typeof entry.submittedAt === 'string' ? entry.submittedAt : batch.clientUpdatedAt,
        IsLocked: Boolean(entry.isLocked ?? true),
      };
      const idx = nextList.findIndex(
        (ev) =>
          ev.Id === rec.Id ||
          (ev.SchoolYearId === rec.SchoolYearId &&
            ev.ClassSectionId === rec.ClassSectionId &&
            ev.SubjectId === rec.SubjectId &&
            ev.StudentId === rec.StudentId &&
            ev.Date === rec.Date &&
            ev.Title === rec.Title),
      );
      if (idx >= 0) {
        nextList[idx] = rec;
      } else {
        nextList.push(rec);
      }
    }
    return { ...db, studentEvaluations: nextList };
  }

  return db;
}

export function mergeDailyBatchesIntoDatabase(
  db: AppDatabase,
  batches: RemoteDailyRecordBatch[],
): AppDatabase {
  const sorted = [...batches].sort((a, b) =>
    (a.clientUpdatedAt || '').localeCompare(b.clientUpdatedAt || ''),
  );
  return sorted.reduce((acc, batch) => mergeDailyBatchIntoDatabase(acc, batch), db);
}
