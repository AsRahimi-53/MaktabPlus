import type {
  ClassSection,
  ClassSubject,
  ClassUnavailablePeriod,
  Personnel,
  PersonnelSubject,
  SubjectUnavailablePeriod,
  TeacherUnavailablePeriod,
  TimetableEntry,
  TimetablePeriod,
  TimetableSetting,
} from '../types/schema';

export type TimetableConflictType =
  | 'TEACHER_DOUBLE_BOOKED'
  | 'CLASS_DOUBLE_BOOKED'
  | 'TEACHER_UNAVAILABLE'
  | 'CLASS_UNAVAILABLE'
  | 'SUBJECT_UNAVAILABLE'
  | 'EXCEEDS_TEACHER_DAILY_MAX'
  | 'EXCEEDS_CLASS_DAILY_MAX'
  | 'EXCEEDS_SUBJECT_DAILY_MAX';

export interface TimetableConflict {
  type: TimetableConflictType;
  details: string;
}

export function checkTimetableConflicts(
  candidate: Omit<TimetableEntry, 'Id'>,
  existingEntries: TimetableEntry[],
  options: {
    ignoreEntryId?: string;
    settings?: TimetableSetting;
    teacherUnavailable?: TeacherUnavailablePeriod[];
    classUnavailable?: ClassUnavailablePeriod[];
    subjectUnavailable?: SubjectUnavailablePeriod[];
    classSubjects?: ClassSubject[];
  },
): TimetableConflict[] {
  const conflicts: TimetableConflict[] = [];
  const activeEntries = existingEntries.filter(
    (e) => e.SchoolYearId === candidate.SchoolYearId && e.Id !== options.ignoreEntryId,
  );

  // 1. Teacher double-booked at same Day + PeriodNumber
  const teacherConflict = activeEntries.find(
    (e) =>
      e.PersonnelId === candidate.PersonnelId &&
      e.Day === candidate.Day &&
      e.PeriodNumber === candidate.PeriodNumber,
  );
  if (teacherConflict) {
    conflicts.push({
      type: 'TEACHER_DOUBLE_BOOKED',
      details: teacherConflict.ClassSectionId,
    });
  }

  // 2. ClassSection double-booked at same Day + PeriodNumber
  const classConflict = activeEntries.find(
    (e) =>
      e.ClassSectionId === candidate.ClassSectionId &&
      e.Day === candidate.Day &&
      e.PeriodNumber === candidate.PeriodNumber,
  );
  if (classConflict) {
    conflicts.push({
      type: 'CLASS_DOUBLE_BOOKED',
      details: classConflict.SubjectId,
    });
  }

  // 3. Teacher unavailable period
  const tUnavail = (options.teacherUnavailable || []).find(
    (u) =>
      u.PersonnelId === candidate.PersonnelId &&
      u.SchoolYearId === candidate.SchoolYearId &&
      u.Day === candidate.Day &&
      u.PeriodNumber === candidate.PeriodNumber,
  );
  if (tUnavail) {
    conflicts.push({
      type: 'TEACHER_UNAVAILABLE',
      details: tUnavail.Reason || 'Unavailable',
    });
  }

  // 4. Class unavailable period
  const cUnavail = (options.classUnavailable || []).find(
    (u) =>
      u.ClassSectionId === candidate.ClassSectionId &&
      u.Day === candidate.Day &&
      u.PeriodNumber === candidate.PeriodNumber,
  );
  if (cUnavail) {
    conflicts.push({
      type: 'CLASS_UNAVAILABLE',
      details: cUnavail.Reason || 'Unavailable',
    });
  }

  // 5. Subject unavailable period
  const sUnavail = (options.subjectUnavailable || []).find(
    (u) =>
      u.SubjectId === candidate.SubjectId &&
      u.SchoolYearId === candidate.SchoolYearId &&
      u.Day === candidate.Day &&
      u.PeriodNumber === candidate.PeriodNumber,
  );
  if (sUnavail) {
    conflicts.push({
      type: 'SUBJECT_UNAVAILABLE',
      details: sUnavail.Reason || 'Unavailable',
    });
  }

  // 6. MaxTeacherDailyPeriods
  if (options.settings && options.settings.MaxTeacherDailyPeriods > 0) {
    const teacherDailyCount = activeEntries.filter(
      (e) => e.PersonnelId === candidate.PersonnelId && e.Day === candidate.Day,
    ).length;
    if (teacherDailyCount + 1 > options.settings.MaxTeacherDailyPeriods) {
      conflicts.push({
        type: 'EXCEEDS_TEACHER_DAILY_MAX',
        details: `${teacherDailyCount + 1}/${options.settings.MaxTeacherDailyPeriods}`,
      });
    }
  }

  // 7. MaxClassDailyPeriods
  if (options.settings && options.settings.MaxClassDailyPeriods > 0) {
    const classDailyCount = activeEntries.filter(
      (e) => e.ClassSectionId === candidate.ClassSectionId && e.Day === candidate.Day,
    ).length;
    if (classDailyCount + 1 > options.settings.MaxClassDailyPeriods) {
      conflicts.push({
        type: 'EXCEEDS_CLASS_DAILY_MAX',
        details: `${classDailyCount + 1}/${options.settings.MaxClassDailyPeriods}`,
      });
    }
  }

  // 8. Subject MaxDailyPeriods for ClassSection
  const classSubjectRule = (options.classSubjects || []).find(
    (cs) =>
      cs.ClassSectionId === candidate.ClassSectionId &&
      cs.SubjectId === candidate.SubjectId,
  );
  if (classSubjectRule && classSubjectRule.MaxDailyPeriods > 0) {
    const subjectDailyCount = activeEntries.filter(
      (e) =>
        e.ClassSectionId === candidate.ClassSectionId &&
        e.SubjectId === candidate.SubjectId &&
        e.Day === candidate.Day,
    ).length;
    if (subjectDailyCount + 1 > classSubjectRule.MaxDailyPeriods) {
      conflicts.push({
        type: 'EXCEEDS_SUBJECT_DAILY_MAX',
        details: `${subjectDailyCount + 1}/${classSubjectRule.MaxDailyPeriods}`,
      });
    }
  }

  return conflicts;
}

export function countWeeklySubjectPeriods(
  entries: TimetableEntry[],
  schoolYearId: string,
  classSectionId: string,
  subjectId: string,
): number {
  return entries.filter(
    (e) =>
      e.SchoolYearId === schoolYearId &&
      e.ClassSectionId === classSectionId &&
      e.SubjectId === subjectId,
  ).length;
}

export function getDayPeriodsCount(settings: TimetableSetting, dayIdx: number): number {
  const mapped = settings.PeriodsPerDayMap?.[dayIdx];
  if (typeof mapped === 'number' && mapped > 0) return mapped;
  return Math.max(1, settings.PeriodsPerDay || 6);
}

export function getMaxPeriodsPerDay(settings: TimetableSetting): number {
  const days = Math.max(1, settings.DaysPerWeek || 6);
  let maxP = Math.max(1, settings.PeriodsPerDay || 6);
  for (let d = 0; d < days; d += 1) {
    maxP = Math.max(maxP, getDayPeriodsCount(settings, d));
  }
  return maxP;
}

function formatMinutesHHMM(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = Math.floor(normalized / 60);
  const mm = normalized % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function computePeriodScheduleTimes(options: {
  settingsId: string;
  startTime?: string;
  periodDuration?: number;
  count: number;
  breakAfterPeriod?: number;
  breakDuration?: number;
}): TimetablePeriod[] {
  const rawStart = (options.startTime || '08:00').trim();
  const [hStr, mStr] = rawStart.split(':');
  const startH = Number(hStr);
  const startM = Number(mStr);
  let cursor =
    Number.isFinite(startH) && Number.isFinite(startM)
      ? startH * 60 + startM
      : 8 * 60;
  const dur = Math.max(15, Math.min(120, options.periodDuration || 45));
  const breakAfter = options.breakAfterPeriod ?? 3;
  const breakDur = Math.max(0, options.breakDuration ?? 15);
  const total = Math.max(1, Math.min(12, options.count || 6));

  const result: TimetablePeriod[] = [];
  for (let p = 1; p <= total; p += 1) {
    const start = formatMinutesHHMM(cursor);
    cursor += dur;
    const end = formatMinutesHHMM(cursor);
    const hasBreak = p === breakAfter && p < total && breakDur > 0;
    if (hasBreak) {
      cursor += breakDur;
    }
    result.push({
      Id: `ttp-${p}`,
      TimetableSettingsId: options.settingsId,
      PeriodNumber: p,
      StartTime: start,
      EndTime: end,
      BreakAfter: hasBreak ? breakDur : 0,
    });
  }
  return result;
}

export function resolveClassSubjectTeacher(
  cs: ClassSubject,
  personnelSubjects: PersonnelSubject[],
  personnel: Personnel[],
  schoolYearId: string,
): string {
  if (cs.PersonnelId && personnel.some((p) => p.Id === cs.PersonnelId)) {
    return cs.PersonnelId;
  }
  const exactYear = personnelSubjects.find(
    (ps) => ps.SubjectId === cs.SubjectId && ps.SchoolYearId === schoolYearId,
  );
  if (exactYear) return exactYear.PersonnelId;
  const anyYear = personnelSubjects.find((ps) => ps.SubjectId === cs.SubjectId);
  if (anyYear) return anyYear.PersonnelId;
  const teachingStaff = personnel.find(
    (p) => p.Status === 'Active' && (p.PersonnelType === 'Teacher' || p.PersonnelType === 'Mudarris'),
  );
  return teachingStaff?.Id || personnel[0]?.Id || '';
}

export interface FeasibilityIssue {
  kind: 'NO_ASSIGNMENTS' | 'TEACHER_OVERLOAD' | 'CLASS_OVERLOAD';
  entityId?: string;
  required?: number;
  capacity?: number;
}

export interface TimetableSolverInput {
  schoolYearId: string;
  settings: TimetableSetting;
  classSections: ClassSection[];
  classSubjects: ClassSubject[];
  personnel: Personnel[];
  personnelSubjects: PersonnelSubject[];
  teacherUnavailable: TeacherUnavailablePeriod[];
  classUnavailable: ClassUnavailablePeriod[];
  subjectUnavailable?: SubjectUnavailablePeriod[];
}

interface ResolvedAssignment {
  id: string;
  classSectionId: string;
  subjectId: string;
  personnelId: string;
  weeklyPeriods: number;
  maxDailyPeriods: number;
}

function buildResolvedAssignments(input: TimetableSolverInput): ResolvedAssignment[] {
  const csIdSet = new Set(
    input.classSections
      .filter((cs) => cs.SchoolYearId === input.schoolYearId && cs.Status === 'Active')
      .map((cs) => cs.Id),
  );
  const resolved: ResolvedAssignment[] = [];
  for (const csub of input.classSubjects) {
    if (!csIdSet.has(csub.ClassSectionId)) continue;
    if (!csub.WeeklyPeriods || csub.WeeklyPeriods <= 0) continue;
    const personnelId = resolveClassSubjectTeacher(
      csub,
      input.personnelSubjects,
      input.personnel,
      input.schoolYearId,
    );
    if (!personnelId) continue;
    resolved.push({
      id: csub.Id,
      classSectionId: csub.ClassSectionId,
      subjectId: csub.SubjectId,
      personnelId,
      weeklyPeriods: csub.WeeklyPeriods,
      maxDailyPeriods: csub.MaxDailyPeriods > 0 ? csub.MaxDailyPeriods : 2,
    });
  }
  return resolved;
}

export function checkTimetableFeasibility(input: TimetableSolverInput): FeasibilityIssue[] {
  const assignments = buildResolvedAssignments(input);
  if (assignments.length === 0) {
    return [{ kind: 'NO_ASSIGNMENTS' }];
  }

  const issues: FeasibilityIssue[] = [];
  const days = Math.max(1, input.settings.DaysPerWeek || 6);
  const maxTeacherDaily =
    input.settings.MaxTeacherDailyPeriods > 0 ? input.settings.MaxTeacherDailyPeriods : 99;
  const maxClassDaily =
    input.settings.MaxClassDailyPeriods > 0 ? input.settings.MaxClassDailyPeriods : 99;

  // Per-teacher load vs capacity
  const teacherIds = Array.from(new Set(assignments.map((a) => a.personnelId)));
  for (const tid of teacherIds) {
    const load = assignments
      .filter((a) => a.personnelId === tid)
      .reduce((sum, a) => sum + a.weeklyPeriods, 0);
    if (!load) continue;

    let capacity = 0;
    for (let d = 0; d < days; d += 1) {
      const dp = getDayPeriodsCount(input.settings, d);
      const unavail = input.teacherUnavailable.filter(
        (u) =>
          u.PersonnelId === tid &&
          u.SchoolYearId === input.schoolYearId &&
          u.Day === d &&
          u.PeriodNumber >= 1 &&
          u.PeriodNumber <= dp,
      );
      const uniquePeriods = new Set(unavail.map((u) => u.PeriodNumber)).size;
      const freeToday = Math.max(0, dp - uniquePeriods);
      capacity += Math.min(freeToday, maxTeacherDaily);
    }

    const teacher = input.personnel.find((p) => p.Id === tid);
    if (teacher && teacher.WeeklyTeachingHours > 0) {
      capacity = Math.min(capacity, teacher.WeeklyTeachingHours);
    }

    if (load > capacity) {
      issues.push({
        kind: 'TEACHER_OVERLOAD',
        entityId: tid,
        required: load,
        capacity,
      });
    }
  }

  // Per-class load vs capacity
  const activeCs = input.classSections.filter(
    (cs) => cs.SchoolYearId === input.schoolYearId && cs.Status === 'Active',
  );
  for (const cs of activeCs) {
    const load = assignments
      .filter((a) => a.classSectionId === cs.Id)
      .reduce((sum, a) => sum + a.weeklyPeriods, 0);
    if (!load) continue;

    let capacity = 0;
    for (let d = 0; d < days; d += 1) {
      const dp = getDayPeriodsCount(input.settings, d);
      const unavail = input.classUnavailable.filter(
        (u) =>
          u.ClassSectionId === cs.Id &&
          u.Day === d &&
          u.PeriodNumber >= 1 &&
          u.PeriodNumber <= dp,
      );
      const uniquePeriods = new Set(unavail.map((u) => u.PeriodNumber)).size;
      const freeToday = Math.max(0, dp - uniquePeriods);
      capacity += Math.min(freeToday, maxClassDaily);
    }

    if (load > capacity) {
      issues.push({
        kind: 'CLASS_OVERLOAD',
        entityId: cs.Id,
        required: load,
        capacity,
      });
    }
  }

  return issues;
}

export interface UnscheduledLesson {
  classSectionId: string;
  subjectId: string;
  personnelId: string;
}

export interface TimetableGenerationResult {
  entries: TimetableEntry[];
  unscheduled: UnscheduledLesson[];
  scheduledCount: number;
  totalRequired: number;
}

interface LessonNode {
  idx: number;
  assignmentId: string;
  classSectionId: string;
  subjectId: string;
  personnelId: string;
  maxDailyPeriods: number;
  assigned: boolean;
  day: number;
  period: number;
  lockUntil: number;
}

export function generateTimetableSchedule(
  input: TimetableSolverInput & {
    idPrefix?: string;
    repairBudgetMs?: number;
    maxAttempts?: number;
  },
): TimetableGenerationResult {
  const assignments = buildResolvedAssignments(input);
  if (assignments.length === 0) {
    return { entries: [], unscheduled: [], scheduledCount: 0, totalRequired: 0 };
  }

  const daysCount = Math.max(1, input.settings.DaysPerWeek || 6);
  const maxTeacherDaily =
    input.settings.MaxTeacherDailyPeriods > 0 ? input.settings.MaxTeacherDailyPeriods : 99;
  const maxClassDaily =
    input.settings.MaxClassDailyPeriods > 0 ? input.settings.MaxClassDailyPeriods : 99;
  const subjectUnavail = input.subjectUnavailable || [];

  const slots: { day: number; period: number }[] = [];
  for (let d = 0; d < daysCount; d += 1) {
    const dp = getDayPeriodsCount(input.settings, d);
    for (let p = 1; p <= dp; p += 1) {
      slots.push({ day: d, period: p });
    }
  }

  // Precompute fast unavailability sets
  const tUnavailSet = new Set(
    input.teacherUnavailable
      .filter((u) => u.SchoolYearId === input.schoolYearId)
      .map((u) => `${u.PersonnelId}|${u.Day}|${u.PeriodNumber}`),
  );
  const cUnavailSet = new Set(
    input.classUnavailable.map((u) => `${u.ClassSectionId}|${u.Day}|${u.PeriodNumber}`),
  );
  const sUnavailSet = new Set(
    subjectUnavail
      .filter((u) => u.SchoolYearId === input.schoolYearId)
      .map((u) => `${u.SubjectId}|${u.Day}|${u.PeriodNumber}`),
  );

  const teacherWeeklyMax = new Map<string, number>();
  for (const p of input.personnel) {
    if (p.WeeklyTeachingHours > 0) {
      teacherWeeklyMax.set(p.Id, p.WeeklyTeachingHours);
    }
  }

  const lessons: LessonNode[] = [];
  let nodeIdx = 0;
  for (const a of assignments) {
    for (let i = 0; i < a.weeklyPeriods; i += 1) {
      lessons.push({
        idx: nodeIdx++,
        assignmentId: a.id,
        classSectionId: a.classSectionId,
        subjectId: a.subjectId,
        personnelId: a.personnelId,
        maxDailyPeriods: a.maxDailyPeriods,
        assigned: false,
        day: -1,
        period: -1,
        lockUntil: 0,
      });
    }
  }

  const teacherTotalLessons = new Map<string, number>();
  for (const l of lessons) {
    teacherTotalLessons.set(l.personnelId, (teacherTotalLessons.get(l.personnelId) || 0) + 1);
  }
  const teacherUnavailCount = new Map<string, number>();
  for (const u of input.teacherUnavailable) {
    if (u.SchoolYearId === input.schoolYearId) {
      teacherUnavailCount.set(u.PersonnelId, (teacherUnavailCount.get(u.PersonnelId) || 0) + 1);
    }
  }

  // Solver working structures
  const cOcc = new Map<string, LessonNode>();
  const tOcc = new Map<string, LessonNode>();
  const tDayCount = new Map<string, number>();
  const tWeekCount = new Map<string, number>();
  const cDayCount = new Map<string, number>();
  const subDayCount = new Map<string, number>();

  const resetState = () => {
    cOcc.clear();
    tOcc.clear();
    tDayCount.clear();
    tWeekCount.clear();
    cDayCount.clear();
    subDayCount.clear();
    for (const l of lessons) {
      l.assigned = false;
      l.day = -1;
      l.period = -1;
      l.lockUntil = 0;
    }
  };

  const unavailOK = (l: LessonNode, day: number, period: number): boolean => {
    if (tUnavailSet.has(`${l.personnelId}|${day}|${period}`)) return false;
    if (cUnavailSet.has(`${l.classSectionId}|${day}|${period}`)) return false;
    if (sUnavailSet.has(`${l.subjectId}|${day}|${period}`)) return false;
    return true;
  };

  const canAssign = (l: LessonNode, day: number, period: number): boolean => {
    if (!unavailOK(l, day, period)) return false;
    if (cOcc.has(`${l.classSectionId}|${day}|${period}`)) return false;
    if (tOcc.has(`${l.personnelId}|${day}|${period}`)) return false;
    if ((tDayCount.get(`${l.personnelId}|${day}`) || 0) >= maxTeacherDaily) return false;
    if ((cDayCount.get(`${l.classSectionId}|${day}`) || 0) >= maxClassDaily) return false;
    const tWeekMax = teacherWeeklyMax.get(l.personnelId);
    if (tWeekMax && (tWeekCount.get(l.personnelId) || 0) >= tWeekMax) return false;
    if (
      l.maxDailyPeriods > 0 &&
      (subDayCount.get(`${l.classSectionId}|${l.subjectId}|${day}`) || 0) >= l.maxDailyPeriods
    ) {
      return false;
    }
    return true;
  };

  const assignNode = (l: LessonNode, day: number, period: number) => {
    l.assigned = true;
    l.day = day;
    l.period = period;
    cOcc.set(`${l.classSectionId}|${day}|${period}`, l);
    tOcc.set(`${l.personnelId}|${day}|${period}`, l);
    tDayCount.set(`${l.personnelId}|${day}`, (tDayCount.get(`${l.personnelId}|${day}`) || 0) + 1);
    tWeekCount.set(l.personnelId, (tWeekCount.get(l.personnelId) || 0) + 1);
    cDayCount.set(`${l.classSectionId}|${day}`, (cDayCount.get(`${l.classSectionId}|${day}`) || 0) + 1);
    subDayCount.set(
      `${l.classSectionId}|${l.subjectId}|${day}`,
      (subDayCount.get(`${l.classSectionId}|${l.subjectId}|${day}`) || 0) + 1,
    );
  };

  const unassignNode = (l: LessonNode) => {
    if (!l.assigned) return;
    const { day, period } = l;
    cOcc.delete(`${l.classSectionId}|${day}|${period}`);
    tOcc.delete(`${l.personnelId}|${day}|${period}`);
    tDayCount.set(`${l.personnelId}|${day}`, Math.max(0, (tDayCount.get(`${l.personnelId}|${day}`) || 1) - 1));
    tWeekCount.set(l.personnelId, Math.max(0, (tWeekCount.get(l.personnelId) || 1) - 1));
    cDayCount.set(
      `${l.classSectionId}|${day}`,
      Math.max(0, (cDayCount.get(`${l.classSectionId}|${day}`) || 1) - 1),
    );
    subDayCount.set(
      `${l.classSectionId}|${l.subjectId}|${day}`,
      Math.max(0, (subDayCount.get(`${l.classSectionId}|${l.subjectId}|${day}`) || 1) - 1),
    );
    l.assigned = false;
    l.day = -1;
    l.period = -1;
  };

  const scoreSlot = (l: LessonNode, day: number, period: number): number => {
    let s = 0;
    s -= (cDayCount.get(`${l.classSectionId}|${day}`) || 0) * 3;
    s -= (subDayCount.get(`${l.classSectionId}|${l.subjectId}|${day}`) || 0) * 6;
    s -= period * 0.25; // slight preference for earlier periods on sparse days
    s += Math.random() * 2;
    return s;
  };

  const priority = (l: LessonNode): number => {
    // Most constrained first (more unavailability, more total lessons, lower daily max)
    const unavail = teacherUnavailCount.get(l.personnelId) || 0;
    const tTotal = teacherTotalLessons.get(l.personnelId) || 0;
    return -(unavail * 2 + tTotal) + l.maxDailyPeriods * 3;
  };

  const snapshotAssigned = (): { idx: number; day: number; period: number }[] =>
    lessons.filter((l) => l.assigned).map((l) => ({ idx: l.idx, day: l.day, period: l.period }));

  const restoreSnapshot = (snap: { idx: number; day: number; period: number }[]) => {
    resetState();
    for (const item of snap) {
      assignNode(lessons[item.idx], item.day, item.period);
    }
  };

  const shuffleInPlace = <T,>(arr: T[]): T[] => {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const evictionPlan = (l: LessonNode, day: number, period: number): LessonNode[] | null => {
    if (!unavailOK(l, day, period)) return null;
    const ev: LessonNode[] = [];
    const add = (node?: LessonNode) => {
      if (node && node !== l && !ev.includes(node)) ev.push(node);
    };

    add(cOcc.get(`${l.classSectionId}|${day}|${period}`));
    add(tOcc.get(`${l.personnelId}|${day}|${period}`));

    // Enforce maxTeacherDaily
    const teacherDayNodes = lessons.filter(
      (n) => n.assigned && n.personnelId === l.personnelId && n.day === day && !ev.includes(n),
    );
    while (teacherDayNodes.length >= maxTeacherDaily && teacherDayNodes.length > 0) {
      const pickIdx = Math.floor(Math.random() * teacherDayNodes.length);
      add(teacherDayNodes.splice(pickIdx, 1)[0]);
    }

    // Enforce teacherWeeklyMax
    const tWeekMax = teacherWeeklyMax.get(l.personnelId);
    if (tWeekMax) {
      const teacherWeekNodes = lessons.filter(
        (n) => n.assigned && n.personnelId === l.personnelId && !ev.includes(n),
      );
      while (teacherWeekNodes.length >= tWeekMax && teacherWeekNodes.length > 0) {
        const pickIdx = Math.floor(Math.random() * teacherWeekNodes.length);
        add(teacherWeekNodes.splice(pickIdx, 1)[0]);
      }
    }

    // Enforce maxClassDaily
    const classDayNodes = lessons.filter(
      (n) => n.assigned && n.classSectionId === l.classSectionId && n.day === day && !ev.includes(n),
    );
    while (classDayNodes.length >= maxClassDaily && classDayNodes.length > 0) {
      const pickIdx = Math.floor(Math.random() * classDayNodes.length);
      add(classDayNodes.splice(pickIdx, 1)[0]);
    }

    // Enforce subject maxDailyPeriods
    if (l.maxDailyPeriods > 0) {
      const subDayNodes = lessons.filter(
        (n) =>
          n.assigned &&
          n.classSectionId === l.classSectionId &&
          n.subjectId === l.subjectId &&
          n.day === day &&
          !ev.includes(n),
      );
      while (subDayNodes.length >= l.maxDailyPeriods && subDayNodes.length > 0) {
        const pickIdx = Math.floor(Math.random() * subDayNodes.length);
        add(subDayNodes.splice(pickIdx, 1)[0]);
      }
    }

    return ev;
  };

  const repair = (msLimit: number) => {
    const start = Date.now();
    let iter = 0;
    let bestCount = lessons.filter((l) => l.assigned).length;
    let bestSnap = snapshotAssigned();

    while (Date.now() - start < msLimit && iter < 4000) {
      const unplaced = lessons.filter((l) => !l.assigned);
      if (unplaced.length === 0) break;
      iter += 1;
      const target = unplaced[Math.floor(Math.random() * unplaced.length)];

      let bestCost = Number.POSITIVE_INFINITY;
      let ties: { day: number; period: number; ev: LessonNode[] }[] = [];

      for (const sl of slots) {
        const ev = evictionPlan(target, sl.day, sl.period);
        if (!ev) continue;
        if (ev.some((x) => x.lockUntil > iter)) continue;
        const cost = ev.length + Math.random() * 0.4;
        if (cost < bestCost - 1e-9) {
          bestCost = cost;
          ties = [{ day: sl.day, period: sl.period, ev }];
        } else if (Math.abs(cost - bestCost) <= 0.45) {
          ties.push({ day: sl.day, period: sl.period, ev });
        }
      }

      if (ties.length === 0) continue;
      const pick =
        Math.random() < 0.15
          ? ties[Math.floor(Math.random() * ties.length)]
          : ties.reduce((a, b) => (a.ev.length <= b.ev.length ? a : b));

      for (const evicted of pick.ev) {
        unassignNode(evicted);
      }
      assignNode(target, pick.day, pick.period);
      target.lockUntil = iter + 4 + Math.floor(Math.random() * 6);

      const countNow = lessons.filter((l) => l.assigned).length;
      if (countNow > bestCount) {
        bestCount = countNow;
        bestSnap = snapshotAssigned();
      }
    }
    restoreSnapshot(bestSnap);
  };

  const maxAttempts = input.maxAttempts ?? 8;
  let bestCount = -1;
  let bestSnap: { idx: number; day: number; period: number }[] = [];

  for (let att = 0; att < maxAttempts; att += 1) {
    resetState();
    const ordered = [...lessons].sort((a, b) => priority(a) - priority(b));
    if (att > 0) shuffleInPlace(ordered);

    for (const l of ordered) {
      const avail = slots.filter((sl) => canAssign(l, sl.day, sl.period));
      if (avail.length === 0) continue;
      avail.sort((a, b) => scoreSlot(l, b.day, b.period) - scoreSlot(l, a.day, a.period));
      assignNode(l, avail[0].day, avail[0].period);
    }

    const sc = lessons.filter((l) => l.assigned).length;
    if (sc > bestCount) {
      bestCount = sc;
      bestSnap = snapshotAssigned();
    }
    if (sc === lessons.length) break;
  }

  if (bestCount < lessons.length) {
    restoreSnapshot(bestSnap);
    repair(input.repairBudgetMs ?? 1500);
    bestSnap = snapshotAssigned();
    bestCount = bestSnap.length;
  } else {
    restoreSnapshot(bestSnap);
  }

  const prefix = input.idPrefix || 'tt-auto';
  const entries: TimetableEntry[] = lessons
    .filter((l) => l.assigned)
    .sort((a, b) => a.day - b.day || a.period - b.period)
    .map((l, idx) => ({
      Id: `${prefix}-${idx + 1}`,
      SchoolYearId: input.schoolYearId,
      ClassSectionId: l.classSectionId,
      SubjectId: l.subjectId,
      PersonnelId: l.personnelId,
      Day: l.day,
      PeriodNumber: l.period,
      Status: 'Active' as const,
    }));

  const unscheduled: UnscheduledLesson[] = lessons
    .filter((l) => !l.assigned)
    .map((l) => ({
      classSectionId: l.classSectionId,
      subjectId: l.subjectId,
      personnelId: l.personnelId,
    }));

  return {
    entries,
    unscheduled,
    scheduledCount: entries.length,
    totalRequired: lessons.length,
  };
}

export type TimetableAuditType =
  | 'TEACHER_DOUBLE_BOOKED'
  | 'CLASS_DOUBLE_BOOKED'
  | 'TEACHER_UNAVAILABLE'
  | 'CLASS_UNAVAILABLE'
  | 'SUBJECT_UNAVAILABLE'
  | 'EXCEEDS_TEACHER_DAILY_MAX'
  | 'EXCEEDS_CLASS_DAILY_MAX'
  | 'MISSING_PERIODS'
  | 'EXCESS_PERIODS';

export interface TimetableAuditIssue {
  id: string;
  type: TimetableAuditType;
  severity: 'error' | 'warning';
  day?: number;
  periodNumber?: number;
  personnelId?: string;
  classSectionId?: string;
  subjectId?: string;
  details: string;
}

export function auditFullTimetable(input: {
  schoolYearId: string;
  entries: TimetableEntry[];
  settings: TimetableSetting;
  classSections: ClassSection[];
  classSubjects: ClassSubject[];
  teacherUnavailable: TeacherUnavailablePeriod[];
  classUnavailable: ClassUnavailablePeriod[];
  subjectUnavailable?: SubjectUnavailablePeriod[];
}): TimetableAuditIssue[] {
  const yearEntries = input.entries.filter((e) => e.SchoolYearId === input.schoolYearId);
  const issues: TimetableAuditIssue[] = [];
  let seq = 1;

  // 1. Pairwise double-bookings
  for (let i = 0; i < yearEntries.length; i += 1) {
    for (let j = i + 1; j < yearEntries.length; j += 1) {
      const a = yearEntries[i];
      const b = yearEntries[j];
      if (a.Day === b.Day && a.PeriodNumber === b.PeriodNumber) {
        if (a.PersonnelId === b.PersonnelId) {
          issues.push({
            id: `aud-${seq++}`,
            type: 'TEACHER_DOUBLE_BOOKED',
            severity: 'error',
            day: a.Day,
            periodNumber: a.PeriodNumber,
            personnelId: a.PersonnelId,
            classSectionId: a.ClassSectionId,
            details: `${a.ClassSectionId} & ${b.ClassSectionId}`,
          });
        }
        if (a.ClassSectionId === b.ClassSectionId) {
          issues.push({
            id: `aud-${seq++}`,
            type: 'CLASS_DOUBLE_BOOKED',
            severity: 'error',
            day: a.Day,
            periodNumber: a.PeriodNumber,
            classSectionId: a.ClassSectionId,
            subjectId: a.SubjectId,
            details: `${a.SubjectId} & ${b.SubjectId}`,
          });
        }
      }
    }
  }

  // 2. Unavailability checks
  const subjectUnavail = input.subjectUnavailable || [];
  for (const e of yearEntries) {
    if (
      input.teacherUnavailable.some(
        (u) =>
          u.SchoolYearId === input.schoolYearId &&
          u.PersonnelId === e.PersonnelId &&
          u.Day === e.Day &&
          u.PeriodNumber === e.PeriodNumber,
      )
    ) {
      issues.push({
        id: `aud-${seq++}`,
        type: 'TEACHER_UNAVAILABLE',
        severity: 'error',
        day: e.Day,
        periodNumber: e.PeriodNumber,
        personnelId: e.PersonnelId,
        classSectionId: e.ClassSectionId,
        details: `D${e.Day + 1} P${e.PeriodNumber}`,
      });
    }
    if (
      input.classUnavailable.some(
        (u) =>
          u.ClassSectionId === e.ClassSectionId &&
          u.Day === e.Day &&
          u.PeriodNumber === e.PeriodNumber,
      )
    ) {
      issues.push({
        id: `aud-${seq++}`,
        type: 'CLASS_UNAVAILABLE',
        severity: 'error',
        day: e.Day,
        periodNumber: e.PeriodNumber,
        classSectionId: e.ClassSectionId,
        details: `D${e.Day + 1} P${e.PeriodNumber}`,
      });
    }
    if (
      subjectUnavail.some(
        (u) =>
          u.SchoolYearId === input.schoolYearId &&
          u.SubjectId === e.SubjectId &&
          u.Day === e.Day &&
          u.PeriodNumber === e.PeriodNumber,
      )
    ) {
      issues.push({
        id: `aud-${seq++}`,
        type: 'SUBJECT_UNAVAILABLE',
        severity: 'error',
        day: e.Day,
        periodNumber: e.PeriodNumber,
        subjectId: e.SubjectId,
        classSectionId: e.ClassSectionId,
        details: `D${e.Day + 1} P${e.PeriodNumber}`,
      });
    }
  }

  // 3. Daily max limits
  if (input.settings.MaxTeacherDailyPeriods > 0) {
    const tDaily = new Map<string, number>();
    for (const e of yearEntries) {
      const key = `${e.PersonnelId}|${e.Day}`;
      tDaily.set(key, (tDaily.get(key) || 0) + 1);
    }
    for (const [key, count] of tDaily.entries()) {
      if (count > input.settings.MaxTeacherDailyPeriods) {
        const [personnelId, dayStr] = key.split('|');
        issues.push({
          id: `aud-${seq++}`,
          type: 'EXCEEDS_TEACHER_DAILY_MAX',
          severity: 'error',
          day: Number(dayStr),
          personnelId,
          details: `${count}/${input.settings.MaxTeacherDailyPeriods}`,
        });
      }
    }
  }

  if (input.settings.MaxClassDailyPeriods > 0) {
    const cDaily = new Map<string, number>();
    for (const e of yearEntries) {
      const key = `${e.ClassSectionId}|${e.Day}`;
      cDaily.set(key, (cDaily.get(key) || 0) + 1);
    }
    for (const [key, count] of cDaily.entries()) {
      if (count > input.settings.MaxClassDailyPeriods) {
        const [classSectionId, dayStr] = key.split('|');
        issues.push({
          id: `aud-${seq++}`,
          type: 'EXCEEDS_CLASS_DAILY_MAX',
          severity: 'error',
          day: Number(dayStr),
          classSectionId,
          details: `${count}/${input.settings.MaxClassDailyPeriods}`,
        });
      }
    }
  }

  // 4. Required vs Scheduled weekly periods check
  const activeCsIds = new Set(
    input.classSections
      .filter((cs) => cs.SchoolYearId === input.schoolYearId && cs.Status === 'Active')
      .map((cs) => cs.Id),
  );
  for (const csub of input.classSubjects) {
    if (!activeCsIds.has(csub.ClassSectionId)) continue;
    const scheduled = countWeeklySubjectPeriods(
      yearEntries,
      input.schoolYearId,
      csub.ClassSectionId,
      csub.SubjectId,
    );
    if (scheduled < csub.WeeklyPeriods) {
      issues.push({
        id: `aud-${seq++}`,
        type: 'MISSING_PERIODS',
        severity: 'warning',
        classSectionId: csub.ClassSectionId,
        subjectId: csub.SubjectId,
        details: `${scheduled}/${csub.WeeklyPeriods}`,
      });
    } else if (scheduled > csub.WeeklyPeriods) {
      issues.push({
        id: `aud-${seq++}`,
        type: 'EXCESS_PERIODS',
        severity: 'warning',
        classSectionId: csub.ClassSectionId,
        subjectId: csub.SubjectId,
        details: `${scheduled}/${csub.WeeklyPeriods}`,
      });
    }
  }

  return issues;
}

export function computeTeacherScheduleStats(
  entries: TimetableEntry[],
  settings: TimetableSetting,
  schoolYearId: string,
  personnelId: string,
): { teachingPeriods: number; freePeriods: number; totalSlots: number } {
  const days = Math.max(1, settings.DaysPerWeek || 6);
  let totalSlots = 0;
  for (let d = 0; d < days; d += 1) {
    totalSlots += getDayPeriodsCount(settings, d);
  }
  const teachingPeriods = entries.filter(
    (e) => e.SchoolYearId === schoolYearId && e.PersonnelId === personnelId,
  ).length;
  return {
    teachingPeriods,
    freePeriods: Math.max(0, totalSlots - teachingPeriods),
    totalSlots,
  };
}

const SUBJECT_COLOR_PALETTE: Record<string, string> = {
  'sub-math': '#0F766E',
  'sub-quran': '#047857',
  'sub-fiqh': '#6D4C41',
  'sub-pashto': '#7C3AED',
  'sub-dari': '#C2410C',
  'sub-eng': '#1D4ED8',
};

const COLOR_SWATCHES = [
  '#0F766E',
  '#1D4ED8',
  '#7C3AED',
  '#B45309',
  '#047857',
  '#BE185D',
  '#0369A1',
  '#6D4C41',
];

export function getSubjectAccentColor(subjectId: string, subjectName = ''): string {
  if (SUBJECT_COLOR_PALETTE[subjectId]) return SUBJECT_COLOR_PALETTE[subjectId];
  const key = subjectId || subjectName || 'default';
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = key.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COLOR_SWATCHES[Math.abs(hash) % COLOR_SWATCHES.length];
}
