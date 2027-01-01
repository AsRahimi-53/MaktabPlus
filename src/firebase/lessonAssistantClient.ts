import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  handleFirestoreError,
  isOfflineOrUnavailableError,
  OperationType,
} from './client';
import {
  ALL_QUESTION_TYPES,
  clampInt,
  clampText,
  computeTotalMarks,
  sanitizeGeneratedQuestions,
  sanitizeLessonPeriods,
} from '../logic/lessonAssistant';
import type {
  AiQuotaSnapshot,
  LessonPlanInput,
  LessonPlanRecord,
  QuestionGenInput,
  QuestionSetRecord,
  QuestionType,
} from '../types/schema';

function formatTs(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function subscribeFirebaseTeacherUser(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(firebaseAuth, cb);
}

export async function signInTeacherWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(firebaseAuth, provider);
  return cred.user;
}

export async function signOutTeacherFirebase(): Promise<void> {
  await signOut(firebaseAuth);
}

export async function getTeacherIdToken(forceRefresh = false): Promise<string> {
  const user = firebaseAuth.currentUser;
  if (!user) throw new Error('UNAUTHENTICATED');
  return await user.getIdToken(forceRefresh);
}

export interface AiApiError {
  code: string;
  message: string;
  status: number;
  quota?: AiQuotaSnapshot;
}

async function callProtectedAiEndpoint<T>(
  path: string,
  options: { method: 'GET' | 'POST'; body?: unknown },
): Promise<{ ok: true; data: T } | { ok: false; error: AiApiError }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: {
        code: 'OFFLINE',
        status: 0,
        message: 'انټرنېټ بند دی. د نوي منځپانګې د جوړولو لپاره انټرنېټ وصل کړئ؛ خوندي شوي پلانونه او پوښتنې آفلاین کتلی او چاپولی شئ.',
      },
    };
  }

  let token = '';
  try {
    token = await getTeacherIdToken(false);
  } catch {
    return {
      ok: false,
      error: {
        code: 'UNAUTHENTICATED',
        status: 401,
        message: 'د هوښیار مرستیال کارولو لپاره مهرباني وکړئ لومړی خپل ګوګل حساب وصل کړئ.',
      },
    };
  }

  try {
    const resp = await fetch(path, {
      method: options.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined,
    });

    const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      return {
        ok: false,
        error: {
          code: String(json.error || 'REQUEST_FAILED'),
          status: resp.status,
          message:
            typeof json.message === 'string' && json.message
              ? json.message
              : 'د سرور غوښتنه ناکامه شوه. مهرباني وکړئ بیا هڅه وکړئ.',
          quota: json.quota as AiQuotaSnapshot | undefined,
        },
      };
    }

    return { ok: true, data: json as T };
  } catch {
    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        status: 0,
        message: 'د سرور سره اړیکه ونه شوه. انټرنېټ یا سرور وګورئ او بیا هڅه وکړئ.',
      },
    };
  }
}

export async function fetchServerAiQuota(): Promise<
  { ok: true; quota: AiQuotaSnapshot } | { ok: false; error: AiApiError }
> {
  const res = await callProtectedAiEndpoint<{ ok: boolean; quota: AiQuotaSnapshot }>(
    '/api/ai/quota',
    { method: 'GET' },
  );
  if (!res.ok) return res;
  void mirrorUsageSnapshotToFirestore(res.data.quota);
  return { ok: true, quota: res.data.quota };
}

export async function requestGenerateLessonPlan(input: LessonPlanInput): Promise<
  | {
      ok: true;
      plan: Omit<LessonPlanRecord, 'id' | 'ownerUid' | 'schoolId' | 'archived' | 'createdAt' | 'updatedAt'>;
      quota: AiQuotaSnapshot;
    }
  | { ok: false; error: AiApiError }
> {
  const res = await callProtectedAiEndpoint<{
    ok: boolean;
    plan: Omit<LessonPlanRecord, 'id' | 'ownerUid' | 'schoolId' | 'archived' | 'createdAt' | 'updatedAt'>;
    quota: AiQuotaSnapshot;
  }>('/api/ai/lesson-plan', { method: 'POST', body: input });
  if (!res.ok) {
    if (res.error.quota) void mirrorUsageSnapshotToFirestore(res.error.quota);
    return res;
  }
  void mirrorUsageSnapshotToFirestore(res.data.quota);
  return { ok: true, plan: res.data.plan, quota: res.data.quota };
}

export async function requestGenerateQuestions(input: QuestionGenInput): Promise<
  | {
      ok: true;
      questionSet: Omit<QuestionSetRecord, 'id' | 'ownerUid' | 'schoolId' | 'archived' | 'createdAt' | 'updatedAt'>;
      quota: AiQuotaSnapshot;
    }
  | { ok: false; error: AiApiError }
> {
  const res = await callProtectedAiEndpoint<{
    ok: boolean;
    questionSet: Omit<QuestionSetRecord, 'id' | 'ownerUid' | 'schoolId' | 'archived' | 'createdAt' | 'updatedAt'>;
    quota: AiQuotaSnapshot;
  }>('/api/ai/questions', { method: 'POST', body: input });
  if (!res.ok) {
    if (res.error.quota) void mirrorUsageSnapshotToFirestore(res.error.quota);
    return res;
  }
  void mirrorUsageSnapshotToFirestore(res.data.quota);
  return { ok: true, questionSet: res.data.questionSet, quota: res.data.quota };
}

export async function mirrorUsageSnapshotToFirestore(quota: AiQuotaSnapshot): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || user.uid !== quota.uid) return;
  try {
    const ref = doc(firestoreDb, 'ai_teacher_usage', user.uid);
    const payload = {
      uid: user.uid,
      lessonPlanUsed: clampInt(quota.lessonPlans.used, 0, 6, 0),
      lessonPlanWindowStartedAt: clampText(quota.lessonPlans.windowStartedAt || '', 64),
      lessonPlanResetAt: clampText(quota.lessonPlans.resetAt || '', 64),
      questionUsed: clampInt(quota.questions.used, 0, 5, 0),
      questionWindowStartedAt: clampText(quota.questions.windowStartedAt || '', 64),
      questionResetAt: clampText(quota.questions.resetAt || '', 64),
      updatedAt: serverTimestamp(),
    };
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch {
    // Non-fatal UI mirror; authoritative quota is enforced on the server
  }
}

function mapDocToLessonPlan(id: string, data: Record<string, unknown>): LessonPlanRecord {
  const periodCount = clampInt(data.periodCount, 1, 8, 1);
  const periodDurationMinutes = clampInt(data.periodDurationMinutes, 15, 180, 45);
  return {
    id: String(data.id || id),
    ownerUid: String(data.ownerUid || ''),
    schoolId: String(data.schoolId || ''),
    schoolName: String(data.schoolName || ''),
    teacherName: String(data.teacherName || ''),
    className: String(data.className || ''),
    subjectName: String(data.subjectName || ''),
    topic: String(data.topic || ''),
    teachingDate: String(data.teachingDate || ''),
    periodCount,
    periodDurationMinutes,
    objectives: String(data.objectives || ''),
    teachingMethod: String(data.teachingMethod || ''),
    title: String(data.title || ''),
    summary: String(data.summary || ''),
    teachingAids: Array.isArray(data.teachingAids) ? data.teachingAids.map(String) : [],
    periods: sanitizeLessonPeriods(data.periods, periodCount, periodDurationMinutes),
    archived: Boolean(data.archived),
    createdAt: formatTs(data.createdAt),
    updatedAt: formatTs(data.updatedAt),
  };
}

function mapDocToQuestionSet(id: string, data: Record<string, unknown>): QuestionSetRecord {
  const rawTypes = Array.isArray(data.questionTypes)
    ? data.questionTypes.map(String).filter((t): t is QuestionType => ALL_QUESTION_TYPES.includes(t as QuestionType))
    : [];
  const questionTypes: QuestionType[] = rawTypes.length > 0 ? rawTypes : ['mcq'];
  const questions = sanitizeGeneratedQuestions(data.questions, questionTypes);
  return {
    id: String(data.id || id),
    ownerUid: String(data.ownerUid || ''),
    schoolId: String(data.schoolId || ''),
    schoolName: String(data.schoolName || ''),
    teacherName: String(data.teacherName || ''),
    className: String(data.className || ''),
    subjectName: String(data.subjectName || ''),
    chapter: String(data.chapter || ''),
    topic: String(data.topic || ''),
    teachingDate: String(data.teachingDate || ''),
    questionTypes,
    title: String(data.title || ''),
    instructions: String(data.instructions || ''),
    totalMarks: typeof data.totalMarks === 'number' ? data.totalMarks : computeTotalMarks(questions),
    questions,
    archived: Boolean(data.archived),
    createdAt: formatTs(data.createdAt),
    updatedAt: formatTs(data.updatedAt),
  };
}

export async function listTeacherLessonPlans(uid: string): Promise<LessonPlanRecord[]> {
  if (!uid) return [];
  const path = 'lesson_plans';
  const q = query(collection(firestoreDb, path), where('ownerUid', '==', uid), limit(100));
  try {
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToLessonPlan(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cached = await getDocsFromCache(q);
        return cached.docs
          .map((d) => mapDocToLessonPlan(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      } catch {
        return [];
      }
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTeacherLessonPlan(
  record: LessonPlanRecord,
  isNew: boolean,
): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || user.uid !== record.ownerUid) {
    throw new Error('UNAUTHENTICATED');
  }
  const path = `lesson_plans/${record.id}`;
  const docRef = doc(firestoreDb, 'lesson_plans', record.id);
  const periodCount = clampInt(record.periodCount, 1, 8, Math.max(1, record.periods.length));
  const periodDurationMinutes = clampInt(record.periodDurationMinutes, 15, 180, 45);
  const payload = {
    id: record.id,
    ownerUid: user.uid,
    schoolId: clampText(record.schoolId, 128),
    schoolName: clampText(record.schoolName, 200),
    teacherName: clampText(record.teacherName, 160),
    className: clampText(record.className, 120) || '—',
    subjectName: clampText(record.subjectName, 160) || '—',
    topic: clampText(record.topic, 240) || '—',
    teachingDate: clampText(record.teachingDate, 32),
    periodCount,
    periodDurationMinutes,
    objectives: clampText(record.objectives, 2000),
    teachingMethod: clampText(record.teachingMethod, 500),
    title: clampText(record.title, 260) || 'درسي پلان',
    summary: clampText(record.summary, 2000),
    teachingAids: (record.teachingAids || []).map((x) => clampText(x, 200)).filter(Boolean).slice(0, 40),
    periods: sanitizeLessonPeriods(record.periods, periodCount, periodDurationMinutes),
    archived: Boolean(record.archived),
  };

  try {
    if (isNew) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteTeacherLessonPlan(planId: string): Promise<void> {
  const path = `lesson_plans/${planId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'lesson_plans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listTeacherQuestionSets(uid: string): Promise<QuestionSetRecord[]> {
  if (!uid) return [];
  const path = 'question_sets';
  const q = query(collection(firestoreDb, path), where('ownerUid', '==', uid), limit(100));
  try {
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToQuestionSet(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cached = await getDocsFromCache(q);
        return cached.docs
          .map((d) => mapDocToQuestionSet(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      } catch {
        return [];
      }
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTeacherQuestionSet(
  record: QuestionSetRecord,
  isNew: boolean,
): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || user.uid !== record.ownerUid) {
    throw new Error('UNAUTHENTICATED');
  }
  const path = `question_sets/${record.id}`;
  const docRef = doc(firestoreDb, 'question_sets', record.id);
  const questions = sanitizeGeneratedQuestions(record.questions, record.questionTypes);
  const payload = {
    id: record.id,
    ownerUid: user.uid,
    schoolId: clampText(record.schoolId, 128),
    schoolName: clampText(record.schoolName, 200),
    teacherName: clampText(record.teacherName, 160),
    className: clampText(record.className, 120) || '—',
    subjectName: clampText(record.subjectName, 160) || '—',
    chapter: clampText(record.chapter, 200),
    topic: clampText(record.topic, 240) || '—',
    teachingDate: clampText(record.teachingDate, 32),
    questionTypes: (record.questionTypes || []).slice(0, 10),
    title: clampText(record.title, 260) || 'پوښتنې',
    instructions: clampText(record.instructions, 2000),
    totalMarks: Math.min(1000, Math.max(0, computeTotalMarks(questions))),
    questions,
    archived: Boolean(record.archived),
  };

  try {
    if (isNew) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteTeacherQuestionSet(setId: string): Promise<void> {
  const path = `question_sets/${setId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'question_sets', setId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
