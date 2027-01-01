import { createEmptyDatabase } from '../db/emptyDatabase';
import type { AppDatabase, LocalActivationCertificate } from '../types/schema';
import { repairClassSectionsData } from './classLabels';
import { sanitizeUsersForPersistence } from './passwordSecurity';
import { ensureAdminRoleHasLatestModules } from './permissions';

export const WORKSPACE_SCHEMA_VERSION = 1;
export const FIRESTORE_SAFE_BYTE_LIMIT = 900_000;
// Base64 length for ~25 KB binary WebP/JPEG data URL is ~34,500 chars
export const MAX_INLINE_PHOTO_LEN = 36_000;
export const AUTO_SERVER_CHECK_COOLDOWN_MS = 15 * 60 * 1000; // 15 min cache-first window

export const WORKSPACE_COLLECTION_KEYS: (keyof AppDatabase)[] = [
  'schools',
  'schoolYears',
  'systemSettings',
  'positions',
  'personnel',
  'personnelEducation',
  'personnelWorkHistory',
  'personnelStatusHistory',
  'personnelSubjects',
  'students',
  'studentGuardians',
  'studentRelatives',
  'studentAdmissions',
  'studentEnrollments',
  'studentStatusHistory',
  'studentExitHistory',
  'classes',
  'sections',
  'classSections',
  'subjects',
  'classSubjects',
  'timetableSettings',
  'timetablePeriods',
  'teacherUnavailablePeriods',
  'classUnavailablePeriods',
  'subjectUnavailablePeriods',
  'timetable',
  'timetableVersions',
  'studentAttendance',
  'personnelAttendance',
  'attendanceRules',
  'exams',
  'examSubjects',
  'grades',
  'gradeChanges',
  'gradeRules',
  'studentEvaluations',
  'financeCategories',
  'income',
  'expenses',
  'inventoryItems',
  'inventoryReceipts',
  'inventoryIssues',
  'inventoryConsumption',
  'inventoryDepreciation',
  'libraryBooks',
  'libraryTransactions',
  'textbooks',
  'textbookDistribution',
  'textbookReturns',
  'stationeryItems',
  'stationeryDistribution',
  'stationeryReturns',
  'plans',
  'planProgress',
  'tasks',
  'taskFollowUps',
  'correspondence',
  'roles',
  'permissions',
  'rolePermissions',
  'users',
  'activityLogs',
  'backups',
  'attachments',
];

export interface SchoolWorkspaceDocumentInput {
  id: string;
  licenseId: string;
  schoolName: string;
  province: string;
  district: string;
  schoolCode: string;
  schemaVersion: number;
  clientUpdatedAt: string;
  workspace: AppDatabase;
}

export interface RemoteSchoolWorkspaceRecord extends SchoolWorkspaceDocumentInput {
  createdAt?: string;
  updatedAt?: string;
}

export interface SyncMetadata {
  lastSyncedCloudUpdatedAt: string;
  lastLocalMutationAt: string;
  hasPendingPush: boolean;
  lastServerCheckAt?: string;
}

export function shouldFetchRemoteWorkspaceOnBoot(params: {
  localHasSchools: boolean;
  hasPendingPush: boolean;
  lastServerCheckAt?: string;
  nowMs?: number;
  cooldownMs?: number;
}): boolean {
  if (!params.localHasSchools) return true;
  if (params.hasPendingPush) return false;
  const lastMs = params.lastServerCheckAt ? Date.parse(params.lastServerCheckAt) : 0;
  if (!Number.isFinite(lastMs) || lastMs <= 0) return true;
  const nowMs = params.nowMs ?? Date.now();
  const cooldownMs = params.cooldownMs ?? AUTO_SERVER_CHECK_COOLDOWN_MS;
  return nowMs - lastMs >= cooldownMs;
}

export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as T;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)) as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = sanitizeForFirestore(v);
    }
  }
  return out as T;
}

function clampStr(val: string | undefined, maxLen: number, fallback = ''): string {
  const clean = (val || fallback).trim();
  return clean.slice(0, maxLen);
}

export function prepareWorkspacePayload(
  db: AppDatabase,
  cert: Pick<
    LocalActivationCertificate,
    'licenseId' | 'province' | 'district' | 'schoolName' | 'uniqueCode'
  >,
  clientUpdatedAt: string,
): {
  ok: true;
  document: SchoolWorkspaceDocumentInput;
  serializedBytes: number;
  fitsFirestoreLimit: boolean;
} | {
  ok: false;
  reason: 'noSchool' | 'tooLarge';
  serializedBytes?: number;
} {
  if (!db.schools || db.schools.length === 0) {
    return { ok: false, reason: 'noSchool' };
  }

  const baseEmpty = createEmptyDatabase();
  const cleanWorkspace: Record<string, unknown> = {};

  for (const key of WORKSPACE_COLLECTION_KEYS) {
    const rawVal = db[key];
    const arr = Array.isArray(rawVal) ? rawVal : (baseEmpty[key] as unknown[]);
    cleanWorkspace[key] = arr;
  }

  // Ensure user passwords are always salted & hashed before leaving the device
  cleanWorkspace.users = sanitizeUsersForPersistence(db.users || []);

  // Keep workspace lean so it fits well inside Firestore's 1 MiB document limit
  cleanWorkspace.attachments = (db.attachments || []).slice(0, 100).map((att) => ({
    ...att,
    DataUrl: '',
  }));
  cleanWorkspace.backups = (db.backups || []).slice(0, 30);
  cleanWorkspace.activityLogs = (db.activityLogs || []).slice(0, 100);
  cleanWorkspace.students = (db.students || []).map((st) => ({
    ...st,
    PhotoPath:
      st.PhotoPath && st.PhotoPath.length > MAX_INLINE_PHOTO_LEN ? '' : st.PhotoPath || '',
  }));
  cleanWorkspace.personnel = (db.personnel || []).map((p) => ({
    ...p,
    PhotoPath:
      p.PhotoPath && p.PhotoPath.length > MAX_INLINE_PHOTO_LEN ? '' : p.PhotoPath || '',
  }));
  cleanWorkspace.correspondence = (db.correspondence || []).map((rec) => ({
    ...rec,
    AttachmentDataUrl:
      rec.AttachmentDataUrl && rec.AttachmentDataUrl.length > MAX_INLINE_PHOTO_LEN
        ? ''
        : rec.AttachmentDataUrl || '',
  }));

  const sanitizedWorkspace = sanitizeForFirestore(cleanWorkspace) as unknown as AppDatabase;
  const primarySchool = sanitizedWorkspace.schools[0];
  const docInput: SchoolWorkspaceDocumentInput = {
    id: cert.licenseId,
    licenseId: cert.licenseId,
    schoolName: clampStr(primarySchool?.Name || cert.schoolName, 200, 'School'),
    province: clampStr(primarySchool?.Province || cert.province, 120),
    district: clampStr(primarySchool?.District || cert.district, 120),
    schoolCode: clampStr(primarySchool?.Code || cert.uniqueCode, 64, 'SCH-001'),
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    clientUpdatedAt: clampStr(clientUpdatedAt, 64, new Date().toISOString()),
    workspace: sanitizedWorkspace,
  };

  const serializedBytes = new TextEncoder().encode(JSON.stringify(docInput)).length;
  const fitsFirestoreLimit = serializedBytes <= FIRESTORE_SAFE_BYTE_LIMIT;

  if (!fitsFirestoreLimit) {
    // Second pass: drop non-critical logs/backups if workspace is very large
    docInput.workspace = {
      ...docInput.workspace,
      activityLogs: [],
      backups: [],
      attachments: [],
    };
    const compactedBytes = new TextEncoder().encode(JSON.stringify(docInput)).length;
    if (compactedBytes > FIRESTORE_SAFE_BYTE_LIMIT) {
      return { ok: false, reason: 'tooLarge', serializedBytes: compactedBytes };
    }
    return {
      ok: true,
      document: docInput,
      serializedBytes: compactedBytes,
      fitsFirestoreLimit: true,
    };
  }

  return {
    ok: true,
    document: docInput,
    serializedBytes,
    fitsFirestoreLimit: true,
  };
}

export function normalizeRemoteWorkspace(
  rawWorkspace: Partial<AppDatabase> | Record<string, unknown>,
  localDb?: AppDatabase | null,
): AppDatabase {
  const base = createEmptyDatabase();
  const raw = rawWorkspace as Partial<AppDatabase>;

  const merged: AppDatabase = {
    ...base,
    ...raw,
    schools: Array.isArray(raw.schools) ? raw.schools : base.schools,
    schoolYears: Array.isArray(raw.schoolYears) ? raw.schoolYears : base.schoolYears,
    systemSettings: Array.isArray(raw.systemSettings) ? raw.systemSettings : base.systemSettings,
    positions: Array.isArray(raw.positions) ? raw.positions : base.positions,
    personnel: Array.isArray(raw.personnel) ? raw.personnel : base.personnel,
    personnelEducation: Array.isArray(raw.personnelEducation) ? raw.personnelEducation : base.personnelEducation,
    personnelWorkHistory: Array.isArray(raw.personnelWorkHistory) ? raw.personnelWorkHistory : base.personnelWorkHistory,
    personnelStatusHistory: Array.isArray(raw.personnelStatusHistory) ? raw.personnelStatusHistory : base.personnelStatusHistory,
    personnelSubjects: Array.isArray(raw.personnelSubjects) ? raw.personnelSubjects : base.personnelSubjects,
    students: Array.isArray(raw.students) ? raw.students : base.students,
    studentGuardians: Array.isArray(raw.studentGuardians) ? raw.studentGuardians : base.studentGuardians,
    studentRelatives: Array.isArray(raw.studentRelatives) ? raw.studentRelatives : base.studentRelatives,
    studentAdmissions: Array.isArray(raw.studentAdmissions) ? raw.studentAdmissions : base.studentAdmissions,
    studentEnrollments: Array.isArray(raw.studentEnrollments) ? raw.studentEnrollments : base.studentEnrollments,
    studentStatusHistory: Array.isArray(raw.studentStatusHistory) ? raw.studentStatusHistory : base.studentStatusHistory,
    studentExitHistory: Array.isArray(raw.studentExitHistory) ? raw.studentExitHistory : base.studentExitHistory,
    classes: Array.isArray(raw.classes) ? raw.classes : base.classes,
    sections: Array.isArray(raw.sections) ? raw.sections : base.sections,
    classSections: Array.isArray(raw.classSections) ? raw.classSections : base.classSections,
    subjects: Array.isArray(raw.subjects) ? raw.subjects : base.subjects,
    classSubjects: Array.isArray(raw.classSubjects) ? raw.classSubjects : base.classSubjects,
    timetableSettings: Array.isArray(raw.timetableSettings) ? raw.timetableSettings : base.timetableSettings,
    timetablePeriods: Array.isArray(raw.timetablePeriods) ? raw.timetablePeriods : base.timetablePeriods,
    teacherUnavailablePeriods: Array.isArray(raw.teacherUnavailablePeriods) ? raw.teacherUnavailablePeriods : base.teacherUnavailablePeriods,
    classUnavailablePeriods: Array.isArray(raw.classUnavailablePeriods) ? raw.classUnavailablePeriods : base.classUnavailablePeriods,
    subjectUnavailablePeriods: Array.isArray(raw.subjectUnavailablePeriods) ? raw.subjectUnavailablePeriods : base.subjectUnavailablePeriods,
    timetable: Array.isArray(raw.timetable) ? raw.timetable : base.timetable,
    timetableVersions: Array.isArray(raw.timetableVersions) ? raw.timetableVersions : base.timetableVersions,
    studentAttendance: Array.isArray(raw.studentAttendance) ? raw.studentAttendance : base.studentAttendance,
    personnelAttendance: Array.isArray(raw.personnelAttendance) ? raw.personnelAttendance : base.personnelAttendance,
    attendanceRules: Array.isArray(raw.attendanceRules) ? raw.attendanceRules : base.attendanceRules,
    exams: Array.isArray(raw.exams) ? raw.exams : base.exams,
    examSubjects: Array.isArray(raw.examSubjects) ? raw.examSubjects : base.examSubjects,
    grades: Array.isArray(raw.grades) ? raw.grades : base.grades,
    gradeChanges: Array.isArray(raw.gradeChanges) ? raw.gradeChanges : base.gradeChanges,
    gradeRules: Array.isArray(raw.gradeRules) ? raw.gradeRules : base.gradeRules,
    studentEvaluations: Array.isArray(raw.studentEvaluations)
      ? raw.studentEvaluations
      : base.studentEvaluations,
    financeCategories: Array.isArray(raw.financeCategories) ? raw.financeCategories : base.financeCategories,
    income: Array.isArray(raw.income) ? raw.income : base.income,
    expenses: Array.isArray(raw.expenses) ? raw.expenses : base.expenses,
    inventoryItems: Array.isArray(raw.inventoryItems) ? raw.inventoryItems : base.inventoryItems,
    inventoryReceipts: Array.isArray(raw.inventoryReceipts) ? raw.inventoryReceipts : base.inventoryReceipts,
    inventoryIssues: Array.isArray(raw.inventoryIssues) ? raw.inventoryIssues : base.inventoryIssues,
    inventoryConsumption: Array.isArray(raw.inventoryConsumption) ? raw.inventoryConsumption : base.inventoryConsumption,
    inventoryDepreciation: Array.isArray(raw.inventoryDepreciation) ? raw.inventoryDepreciation : base.inventoryDepreciation,
    libraryBooks: Array.isArray(raw.libraryBooks) ? raw.libraryBooks : base.libraryBooks,
    libraryTransactions: Array.isArray(raw.libraryTransactions) ? raw.libraryTransactions : base.libraryTransactions,
    textbooks: Array.isArray(raw.textbooks) ? raw.textbooks : base.textbooks,
    textbookDistribution: Array.isArray(raw.textbookDistribution) ? raw.textbookDistribution : base.textbookDistribution,
    textbookReturns: Array.isArray(raw.textbookReturns) ? raw.textbookReturns : base.textbookReturns,
    stationeryItems: Array.isArray(raw.stationeryItems) ? raw.stationeryItems : base.stationeryItems,
    stationeryDistribution: Array.isArray(raw.stationeryDistribution) ? raw.stationeryDistribution : base.stationeryDistribution,
    stationeryReturns: Array.isArray(raw.stationeryReturns) ? raw.stationeryReturns : base.stationeryReturns,
    plans: Array.isArray(raw.plans) ? raw.plans : base.plans,
    planProgress: Array.isArray(raw.planProgress) ? raw.planProgress : base.planProgress,
    tasks: Array.isArray(raw.tasks) ? raw.tasks : base.tasks,
    taskFollowUps: Array.isArray(raw.taskFollowUps) ? raw.taskFollowUps : base.taskFollowUps,
    correspondence: Array.isArray(raw.correspondence) ? raw.correspondence : base.correspondence,
    roles: ensureAdminRoleHasLatestModules(
      Array.isArray(raw.roles) && raw.roles.length > 0 ? raw.roles : base.roles,
    ),
    permissions: Array.isArray(raw.permissions) && raw.permissions.length > 0 ? raw.permissions : base.permissions,
    rolePermissions: Array.isArray(raw.rolePermissions) && raw.rolePermissions.length > 0 ? raw.rolePermissions : base.rolePermissions,
    users: Array.isArray(raw.users) ? raw.users : base.users,
    activityLogs: Array.isArray(raw.activityLogs) ? raw.activityLogs : base.activityLogs,
    backups: Array.isArray(raw.backups) ? raw.backups : base.backups,
    attachments: Array.isArray(raw.attachments) ? raw.attachments : base.attachments,
  };

  const repairedMerged = repairClassSectionsData(merged);
  if (!localDb) return repairedMerged;

  // Preserve locally stored attachment blobs & high-res photo data URIs when cloud omitted them
  const localAttachmentById = new Map(localDb.attachments.map((a) => [a.Id, a.DataUrl || '']));
  const localStudentPhotoById = new Map(localDb.students.map((s) => [s.Id, s.PhotoPath || '']));
  const localPersonnelPhotoById = new Map(localDb.personnel.map((p) => [p.Id, p.PhotoPath || '']));
  const localCorrespondenceAttachmentById = new Map(
    (localDb.correspondence || []).map((c) => [c.Id, c.AttachmentDataUrl || '']),
  );

  return {
    ...repairedMerged,
    attachments: repairedMerged.attachments.map((att) => ({
      ...att,
      DataUrl: att.DataUrl || localAttachmentById.get(att.Id) || '',
    })),
    students: repairedMerged.students.map((st) => ({
      ...st,
      PhotoPath: st.PhotoPath || localStudentPhotoById.get(st.Id) || '',
    })),
    personnel: repairedMerged.personnel.map((p) => ({
      ...p,
      PhotoPath: p.PhotoPath || localPersonnelPhotoById.get(p.Id) || '',
    })),
    correspondence: (repairedMerged.correspondence || []).map((c) => ({
      ...c,
      AttachmentDataUrl: c.AttachmentDataUrl || localCorrespondenceAttachmentById.get(c.Id) || '',
    })),
  };
}

export function hasMeaningfulLocalRecords(db: AppDatabase | null | undefined): boolean {
  if (!db) return false;
  return (
    db.students.length > 0 ||
    db.personnel.length > 0 ||
    db.classes.length > 0 ||
    db.income.length > 0 ||
    db.expenses.length > 0 ||
    db.exams.length > 0 ||
    db.grades.length > 0 ||
    db.libraryBooks.length > 0 ||
    db.plans.length > 0 ||
    db.tasks.length > 0 ||
    (db.correspondence?.length || 0) > 0
  );
}

export type SyncDecision = 'pull' | 'push' | 'noop';

export function decideBootSyncAction(params: {
  hasSchoolsLocal: boolean;
  hasUsersLocal: boolean;
  localHasMeaningfulData: boolean;
  hasPendingPush: boolean;
  lastSyncedCloudUpdatedAt: string;
  remoteHasSchools: boolean;
  remoteHasUsers: boolean;
  remoteClientUpdatedAt: string | null;
}): SyncDecision {
  if (params.remoteHasSchools) {
    if (!params.hasSchoolsLocal) {
      return 'pull';
    }
    if (!params.lastSyncedCloudUpdatedAt) {
      // Device has never synced with cloud before: avoid overwriting existing cloud school from an empty setup
      if (!params.localHasMeaningfulData && (params.remoteHasUsers || !params.hasUsersLocal)) {
        return 'pull';
      }
      if (params.hasUsersLocal || params.localHasMeaningfulData) {
        return params.remoteClientUpdatedAt && params.remoteHasUsers && !params.hasUsersLocal
          ? 'pull'
          : 'push';
      }
      return 'pull';
    }
    if (params.hasPendingPush) {
      return 'push';
    }
    if (
      params.remoteClientUpdatedAt &&
      params.remoteClientUpdatedAt > params.lastSyncedCloudUpdatedAt
    ) {
      return 'pull';
    }
    return 'noop';
  }

  if (params.hasSchoolsLocal) {
    return 'push';
  }
  return 'noop';
}
