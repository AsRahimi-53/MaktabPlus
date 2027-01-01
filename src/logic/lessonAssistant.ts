import type {
  AiQuotaBucketState,
  AiQuotaSnapshot,
  GeneratedQuestion,
  Language,
  LessonPlanInput,
  LessonPlanPeriod,
  QuestionGenInput,
  QuestionType,
} from '../types/schema';

export const LESSON_PLAN_DAILY_LIMIT = 6;
export const QUESTION_GEN_DAILY_LIMIT = 5;
export const QUOTA_WINDOW_HOURS = 23;
export const QUOTA_WINDOW_MS = QUOTA_WINDOW_HOURS * 60 * 60 * 1000;

export const ALL_QUESTION_TYPES: QuestionType[] = [
  'mcq',
  'true_false',
  'descriptive',
  'short_answer',
  'fill_blank',
  'applied',
];

export const QUESTION_TYPE_LABELS: Record<QuestionType, { ps: string; fa: string; en: string }> = {
  mcq: { ps: 'څو انتخابي (MCQ)', fa: 'چهارگزینه‌ای (MCQ)', en: 'Multiple Choice (MCQ)' },
  true_false: { ps: 'سم او ناسم', fa: 'درست و نادرست', en: 'True / False' },
  descriptive: { ps: 'تشریحي', fa: 'تشریحی', en: 'Descriptive / Essay' },
  short_answer: { ps: 'لنډ ځواب', fa: 'پاسخ کوتاه', en: 'Short Answer' },
  fill_blank: { ps: 'تش ځای ډکول', fa: 'خانه‌خالی', en: 'Fill in the Blank' },
  applied: { ps: 'تطبیقي پوښتنې', fa: 'سوالات تطبیقی', en: 'Applied Questions' },
};

export interface RawQuotaBucket {
  used: number;
  windowStartedAtMs: number | null;
}

export interface RawTeacherQuotaRecord {
  uid: string;
  lessonPlans: RawQuotaBucket;
  questions: RawQuotaBucket;
  updatedAt: string;
}

export function createEmptyRawQuotaRecord(uid: string, nowIso = new Date().toISOString()): RawTeacherQuotaRecord {
  return {
    uid,
    lessonPlans: { used: 0, windowStartedAtMs: null },
    questions: { used: 0, windowStartedAtMs: null },
    updatedAt: nowIso,
  };
}

export function normalizeQuotaBucket(
  raw: Partial<RawQuotaBucket> | undefined,
  limit: number,
  nowMs: number,
): RawQuotaBucket {
  const started = typeof raw?.windowStartedAtMs === 'number' && Number.isFinite(raw.windowStartedAtMs)
    ? raw.windowStartedAtMs
    : null;
  const used = typeof raw?.used === 'number' && Number.isFinite(raw.used) && raw.used > 0
    ? Math.min(limit, Math.floor(raw.used))
    : 0;

  if (started === null || used === 0) {
    return { used: 0, windowStartedAtMs: null };
  }
  if (nowMs - started >= QUOTA_WINDOW_MS) {
    return { used: 0, windowStartedAtMs: null };
  }
  return { used, windowStartedAtMs: started };
}

export function computeQuotaBucketState(
  raw: Partial<RawQuotaBucket> | undefined,
  limit: number,
  nowMs: number,
): AiQuotaBucketState {
  const normalized = normalizeQuotaBucket(raw, limit, nowMs);
  if (normalized.windowStartedAtMs === null || normalized.used === 0) {
    return {
      limit,
      used: 0,
      remaining: limit,
      windowStartedAt: null,
      resetAt: null,
      resetRemainingMs: 0,
    };
  }
  const resetAtMs = normalized.windowStartedAtMs + QUOTA_WINDOW_MS;
  const resetRemainingMs = Math.max(0, resetAtMs - nowMs);
  return {
    limit,
    used: normalized.used,
    remaining: Math.max(0, limit - normalized.used),
    windowStartedAt: new Date(normalized.windowStartedAtMs).toISOString(),
    resetAt: new Date(resetAtMs).toISOString(),
    resetRemainingMs,
  };
}

export function computeQuotaSnapshot(
  record: RawTeacherQuotaRecord | undefined,
  uid: string,
  nowMs = Date.now(),
): AiQuotaSnapshot {
  return {
    uid,
    windowHours: QUOTA_WINDOW_HOURS,
    serverTime: new Date(nowMs).toISOString(),
    lessonPlans: computeQuotaBucketState(record?.lessonPlans, LESSON_PLAN_DAILY_LIMIT, nowMs),
    questions: computeQuotaBucketState(record?.questions, QUESTION_GEN_DAILY_LIMIT, nowMs),
  };
}

export function tryConsumeQuotaBucket(
  raw: RawQuotaBucket,
  limit: number,
  nowMs: number,
): { allowed: boolean; next: RawQuotaBucket; snapshot: AiQuotaBucketState } {
  const current = normalizeQuotaBucket(raw, limit, nowMs);
  if (current.used >= limit) {
    return {
      allowed: false,
      next: current,
      snapshot: computeQuotaBucketState(current, limit, nowMs),
    };
  }
  const next: RawQuotaBucket = {
    used: current.used + 1,
    windowStartedAtMs: current.windowStartedAtMs ?? nowMs,
  };
  return {
    allowed: true,
    next,
    snapshot: computeQuotaBucketState(next, limit, nowMs),
  };
}

export function refundQuotaBucket(
  raw: RawQuotaBucket,
  reservedWindowStartedAtMs: number | null,
  limit: number,
  nowMs: number,
): RawQuotaBucket {
  const current = normalizeQuotaBucket(raw, limit, nowMs);
  if (current.used <= 0) {
    return { used: 0, windowStartedAtMs: null };
  }
  const nextUsed = Math.max(0, current.used - 1);
  if (nextUsed === 0) {
    return { used: 0, windowStartedAtMs: null };
  }
  return {
    used: nextUsed,
    windowStartedAtMs: current.windowStartedAtMs ?? reservedWindowStartedAtMs,
  };
}

export function formatResetCountdown(remainingMs: number, lang: Language = 'ps'): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    if (lang === 'fa') return 'آماده';
    if (lang === 'en') return 'Ready';
    return 'چمتو دی';
  }
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (lang === 'en') {
    if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h`;
    return `${minutes}m`;
  }
  if (lang === 'fa') {
    if (hours > 0 && minutes > 0) return `${hours} ساعت و ${minutes} دقیقه`;
    if (hours > 0) return `${hours} ساعت`;
    return `${minutes} دقیقه`;
  }
  if (hours > 0 && minutes > 0) return `${hours} ساعته او ${minutes} دقیقې`;
  if (hours > 0) return `${hours} ساعته`;
  return `${minutes} دقیقې`;
}

export function getQuestionTypeLabel(type: QuestionType, lang: Language = 'ps'): string {
  const entry = QUESTION_TYPE_LABELS[type] || QUESTION_TYPE_LABELS.short_answer;
  return entry[lang] || entry.ps;
}

export function computeTotalMarks(questions: Pick<GeneratedQuestion, 'marks'>[]): number {
  const sum = questions.reduce((acc, q) => acc + (Number.isFinite(q.marks) && q.marks > 0 ? q.marks : 0), 0);
  return Math.round(sum * 100) / 100;
}

export function clampText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function validateLessonPlanInput(
  raw: Partial<LessonPlanInput> | null | undefined,
): { ok: true; value: Required<Pick<LessonPlanInput, 'className' | 'subjectName' | 'topic' | 'teachingDate' | 'periodCount' | 'periodDurationMinutes' | 'objectives' | 'teachingMethod' | 'schoolName' | 'teacherName'>> } | { ok: false; errorKey: 'requiredFields' | 'invalidPeriodCount' | 'invalidDuration' } {
  const className = clampText(raw?.className, 120);
  const subjectName = clampText(raw?.subjectName, 160);
  const topic = clampText(raw?.topic, 240);
  const teachingDate = clampText(raw?.teachingDate, 32);
  const objectives = clampText(raw?.objectives, 2000);
  const teachingMethod = clampText(raw?.teachingMethod, 500);
  const schoolName = clampText(raw?.schoolName, 200);
  const teacherName = clampText(raw?.teacherName, 160);

  if (!className || !subjectName || !topic) {
    return { ok: false, errorKey: 'requiredFields' };
  }
  const periodCount = Number(raw?.periodCount);
  if (!Number.isInteger(periodCount) || periodCount < 1 || periodCount > 8) {
    return { ok: false, errorKey: 'invalidPeriodCount' };
  }
  const periodDurationMinutes = Number(raw?.periodDurationMinutes);
  if (!Number.isFinite(periodDurationMinutes) || periodDurationMinutes < 15 || periodDurationMinutes > 180) {
    return { ok: false, errorKey: 'invalidDuration' };
  }

  return {
    ok: true,
    value: {
      className,
      subjectName,
      topic,
      teachingDate,
      periodCount,
      periodDurationMinutes: Math.round(periodDurationMinutes),
      objectives,
      teachingMethod,
      schoolName,
      teacherName,
    },
  };
}

export function validateQuestionGenInput(
  raw: Partial<QuestionGenInput> | null | undefined,
): { ok: true; value: Required<Pick<QuestionGenInput, 'className' | 'subjectName' | 'chapter' | 'topic' | 'questionCount' | 'questionTypes' | 'teachingDate' | 'schoolName' | 'teacherName'>> } | { ok: false; errorKey: 'requiredFields' | 'invalidQuestionCount' | 'invalidQuestionTypes' } {
  const className = clampText(raw?.className, 120);
  const subjectName = clampText(raw?.subjectName, 160);
  const chapter = clampText(raw?.chapter, 200);
  const topic = clampText(raw?.topic, 240);
  const teachingDate = clampText(raw?.teachingDate, 32);
  const schoolName = clampText(raw?.schoolName, 200);
  const teacherName = clampText(raw?.teacherName, 160);

  if (!className || !subjectName || !topic) {
    return { ok: false, errorKey: 'requiredFields' };
  }
  const questionCount = Number(raw?.questionCount);
  if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 30) {
    return { ok: false, errorKey: 'invalidQuestionCount' };
  }
  const typesRaw = Array.isArray(raw?.questionTypes) ? raw.questionTypes : [];
  const questionTypes = Array.from(
    new Set(typesRaw.filter((t): t is QuestionType => ALL_QUESTION_TYPES.includes(t as QuestionType))),
  );
  if (questionTypes.length === 0) {
    return { ok: false, errorKey: 'invalidQuestionTypes' };
  }

  return {
    ok: true,
    value: {
      className,
      subjectName,
      chapter,
      topic,
      questionCount,
      questionTypes,
      teachingDate,
      schoolName,
      teacherName,
    },
  };
}

export function sanitizeLessonPeriods(
  rawPeriods: unknown,
  expectedCount: number,
  defaultDuration: number,
): LessonPlanPeriod[] {
  const arr = Array.isArray(rawPeriods) ? rawPeriods : [];
  const sliced = arr.slice(0, 8);
  return sliced.map((p, idx) => {
    const obj = (typeof p === 'object' && p !== null ? p : {}) as Record<string, unknown>;
    const toStrList = (v: unknown) =>
      Array.isArray(v)
        ? v.map((x) => clampText(x, 400)).filter(Boolean).slice(0, 12)
        : [];
    return {
      periodNumber: clampInt(obj.periodNumber, 1, 8, idx + 1),
      durationMinutes: clampInt(obj.durationMinutes, 15, 180, defaultDuration),
      title: clampText(obj.title, 220) || `درسي ساعت ${idx + 1}`,
      objectives: toStrList(obj.objectives),
      previousLessonReview: clampText(obj.previousLessonReview, 1200),
      newLessonPresentation: clampText(obj.newLessonPresentation, 2500),
      teacherActivities: toStrList(obj.teacherActivities),
      studentActivities: toStrList(obj.studentActivities),
      assessment: clampText(obj.assessment, 1200),
      homework: clampText(obj.homework, 1000),
      notes: clampText(obj.notes, 800),
    };
  }).slice(0, Math.max(1, Math.min(8, expectedCount)));
}

export function sanitizeGeneratedQuestions(
  rawQuestions: unknown,
  fallbackTypes: QuestionType[],
): GeneratedQuestion[] {
  const arr = Array.isArray(rawQuestions) ? rawQuestions : [];
  return arr.slice(0, 40).map((q, idx) => {
    const obj = (typeof q === 'object' && q !== null ? q : {}) as Record<string, unknown>;
    const rawType = String(obj.type || '');
    const type: QuestionType = ALL_QUESTION_TYPES.includes(rawType as QuestionType)
      ? (rawType as QuestionType)
      : fallbackTypes[0] || 'short_answer';
    const options = Array.isArray(obj.options)
      ? obj.options.map((x) => clampText(x, 300)).filter(Boolean).slice(0, 6)
      : [];
    const marksRaw = Number(obj.marks);
    const marks = Number.isFinite(marksRaw) && marksRaw > 0 && marksRaw <= 100
      ? Math.round(marksRaw * 100) / 100
      : 1;
    return {
      number: idx + 1,
      type,
      prompt: clampText(obj.prompt, 1200),
      options: type === 'mcq' ? options : [],
      correctAnswer: clampText(obj.correctAnswer, 1500),
      marks,
      explanation: clampText(obj.explanation, 800),
    };
  }).filter((q) => q.prompt.length > 0);
}

export function generateSafeDocId(prefix: 'lp' | 'qs'): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
