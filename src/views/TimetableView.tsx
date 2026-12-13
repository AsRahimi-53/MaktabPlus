import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coffee,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { formatClassSectionLabel } from '../logic/classLabels';
import {
  Field,
  inputClassName,
  selectClassName,
  selectInlineClassName,
} from '../components/common/FormField';
import { ConfirmModal, Modal } from '../components/common/Modal';
import { ExportButtons } from '../components/common/ExportButtons';
import { TimetableBulkPrintPortal } from '../components/common/TimetableBulkPrintPortal';
import { TimetableSinglePagePrintPortal } from '../components/common/TimetableSinglePagePrintPortal';
import {
  auditFullTimetable,
  checkTimetableConflicts,
  checkTimetableFeasibility,
  computePeriodScheduleTimes,
  computeTeacherScheduleStats,
  countWeeklySubjectPeriods,
  generateTimetableSchedule,
  getDayPeriodsCount,
  getMaxPeriodsPerDay,
  getSubjectAccentColor,
  resolveClassSubjectTeacher,
  type FeasibilityIssue,
  type TimetableAuditIssue,
  type TimetableConflict,
} from '../logic/timetable';
import { formatShamsiDate, todayShamsiISO } from '../utils/date';
import { canAccessSubTab } from '../logic/permissions';
import type { TimetableSetting } from '../types/schema';

type TimetableTab =
  | 'master'
  | 'class'
  | 'teacher'
  | 'assignments'
  | 'conflicts'
  | 'settings'
  | 'constraints'
  | 'versions';

const MASTER_DAY_BG = [
  'bg-[#F2F8F6]',
  'bg-[#EEF6FA]',
  'bg-[#FBF7EE]',
  'bg-[#F5F3FA]',
  'bg-[#F0F9F9]',
  'bg-[#FDF4F6]',
];

export const TimetableView: React.FC = () => {
  const { db, activeYearId, updateDb, userAccess } = useDatabase();
  const { lang, t, tri } = useI18n();

  const [tab, setTab] = useModuleSubTab<TimetableTab>('timetable', 'master');
  const [masterZoom, setMasterZoom] = useState(1);

  const [selectedCsId, setSelectedCsId] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');

  const [slotModal, setSlotModal] = useState<{
    classSectionId: string;
    day: number;
    period: number;
  } | null>(null);
  const [slotForm, setSlotForm] = useState({ SubjectId: '', PersonnelId: '' });
  const [slotConflicts, setSlotConflicts] = useState<TimetableConflict[]>([]);

  const [statusBanner, setStatusBanner] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const [auditIssues, setAuditIssues] = useState<TimetableAuditIssue[] | null>(null);

  const [generateModal, setGenerateModal] = useState<{
    open: boolean;
    issues: FeasibilityIssue[];
  }>({ open: false, issues: [] });
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const [assignFilterCs, setAssignFilterCs] = useState('');
  const [assignForm, setAssignForm] = useState({
    ClassSectionId: '',
    SubjectId: '',
    PersonnelId: '',
    WeeklyPeriods: 4,
    MaxDailyPeriods: 1,
  });

  const [constraintKind, setConstraintKind] = useState<'teacher' | 'class' | 'subject'>('teacher');
  const [constraintTargetId, setConstraintTargetId] = useState('');
  const [constraintReason, setConstraintReason] = useState('');

  const [versionName, setVersionName] = useState('');

  const [bulkPrintState, setBulkPrintState] = useState<{
    open: boolean;
    mode: 'class' | 'teacher';
    perPage: 2 | 4 | 6;
  }>({ open: false, mode: 'class', perPage: 4 });
  const [singlePagePrintOpen, setSinglePagePrintOpen] = useState(false);
  const [classBulkPerPage, setClassBulkPerPage] = useState<2 | 4 | 6>(4);
  const [teacherBulkPerPage, setTeacherBulkPerPage] = useState<2 | 4 | 6>(4);

  const [settingsDraft, setSettingsDraft] = useState<TimetableSetting | null>(null);

  useEffect(() => {
    if (!bulkPrintState.open) return;
    document.body.setAttribute('data-print-bulk', 'true');
    const onAfterPrint = () => {
      document.body.removeAttribute('data-print-bulk');
      setBulkPrintState((prev) => ({ ...prev, open: false }));
    };
    window.addEventListener('afterprint', onAfterPrint);
    const timer = window.setTimeout(() => {
      if (typeof window.print === 'function') window.print();
    }, 80);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.removeAttribute('data-print-bulk');
    };
  }, [bulkPrintState.open]);

  useEffect(() => {
    if (!singlePagePrintOpen) return;
    document.body.setAttribute('data-print-single-timetable', 'true');
    const onAfterPrint = () => {
      document.body.removeAttribute('data-print-single-timetable');
      setSinglePagePrintOpen(false);
    };
    window.addEventListener('afterprint', onAfterPrint);
    const timer = window.setTimeout(() => {
      if (typeof window.print === 'function') window.print();
    }, 80);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.removeAttribute('data-print-single-timetable');
    };
  }, [singlePagePrintOpen]);

  const settings = useMemo<TimetableSetting>(() => {
    const found = db?.timetableSettings.find((s) => s.SchoolYearId === activeYearId);
    if (found) {
      return {
        ...found,
        StartTime: found.StartTime || '08:00',
        PeriodDuration: found.PeriodDuration || 45,
        BreakAfterPeriod: found.BreakAfterPeriod ?? 3,
        BreakDuration: found.BreakDuration ?? 15,
        PeriodsPerDayMap: found.PeriodsPerDayMap || {
          0: found.PeriodsPerDay || 6,
          1: found.PeriodsPerDay || 6,
          2: found.PeriodsPerDay || 6,
          3: found.PeriodsPerDay || 6,
          4: found.PeriodsPerDay || 6,
          5: found.PeriodsPerDay || 6,
        },
      };
    }
    return {
      Id: `tts-${activeYearId}`,
      SchoolYearId: activeYearId,
      DaysPerWeek: 6,
      PeriodsPerDay: 6,
      MaxClassDailyPeriods: 6,
      MaxTeacherDailyPeriods: 5,
      StartTime: '08:00',
      PeriodDuration: 45,
      BreakAfterPeriod: 3,
      BreakDuration: 15,
      PeriodsPerDayMap: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6 },
      Notes: '',
    };
  }, [db?.timetableSettings, activeYearId]);

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  if (!db) return null;

  const yearClassSections = db.classSections.filter(
    (cs) => cs.SchoolYearId === activeYearId && cs.Status === 'Active',
  );
  const yearClassSectionIds = new Set(yearClassSections.map((cs) => cs.Id));
  const yearAssignments = db.classSubjects.filter((cs) => yearClassSectionIds.has(cs.ClassSectionId));
  const yearEntries = db.timetable.filter((e) => e.SchoolYearId === activeYearId);
  const subjectUnavailable = db.subjectUnavailablePeriods || [];

  const teachingStaff = db.personnel.filter(
    (p) =>
      p.Status === 'Active' &&
      (p.PersonnelType === 'Teacher' ||
        p.PersonnelType === 'Mudarris' ||
        yearEntries.some((e) => e.PersonnelId === p.Id)),
  );
  const effectiveStaff = teachingStaff.length > 0 ? teachingStaff : db.personnel;

  const currentCsId =
    selectedCsId && yearClassSections.some((c) => c.Id === selectedCsId)
      ? selectedCsId
      : yearClassSections[0]?.Id || '';

  const currentTeacherId =
    selectedTeacherId && effectiveStaff.some((p) => p.Id === selectedTeacherId)
      ? selectedTeacherId
      : effectiveStaff[0]?.Id || '';

  const maxPeriods = getMaxPeriodsPerDay(settings);
  const savedPeriods = db.timetablePeriods
    .filter((p) => p.TimetableSettingsId === settings.Id)
    .sort((a, b) => a.PeriodNumber - b.PeriodNumber);

  const periodList =
    savedPeriods.length >= maxPeriods
      ? savedPeriods.slice(0, maxPeriods)
      : computePeriodScheduleTimes({
          settingsId: settings.Id,
          startTime: settings.StartTime,
          periodDuration: settings.PeriodDuration,
          count: maxPeriods,
          breakAfterPeriod: settings.BreakAfterPeriod,
          breakDuration: settings.BreakDuration,
        });

  const getCsName = (csId: string) => {
    const cs = db.classSections.find((x) => x.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections, csId || '—');
  };

  const getTeacherName = (pid: string) => {
    const p = db.personnel.find((x) => x.Id === pid);
    return p ? `${p.FirstName} ${p.FatherName}`.trim() : pid;
  };

  const getTeacherShortName = (pid: string) => {
    const p = db.personnel.find((x) => x.Id === pid);
    return p ? p.FirstName : pid;
  };

  const getSubjectName = (sid: string) =>
    db.subjects.find((s) => s.Id === sid)?.Name || sid;

  const totalRequiredPeriods = yearAssignments.reduce((s, a) => s + (a.WeeklyPeriods || 0), 0);
  const totalWeeklyCapacity =
    yearClassSections.length *
    Array.from({ length: settings.DaysPerWeek }, (_, d) => getDayPeriodsCount(settings, d)).reduce(
      (a, b) => a + b,
      0,
    );
  const denom = totalRequiredPeriods > 0 ? totalRequiredPeriods : totalWeeklyCapacity;
  const scheduledCount = yearEntries.length;
  const unscheduledCount = Math.max(0, denom - scheduledCount);
  const completionPct = denom > 0 ? Math.min(100, Math.round((scheduledCount / denom) * 100)) : 0;

  const activeAudit =
    auditIssues ??
    auditFullTimetable({
      schoolYearId: activeYearId,
      entries: db.timetable,
      settings,
      classSections: db.classSections,
      classSubjects: db.classSubjects,
      teacherUnavailable: db.teacherUnavailablePeriods,
      classUnavailable: db.classUnavailablePeriods,
      subjectUnavailable,
    });

  const hardConflictCount = activeAudit.filter((i) => i.severity === 'error').length;

  const openSlot = (csId: string, day: number, period: number) => {
    const existing = yearEntries.find(
      (e) => e.ClassSectionId === csId && e.Day === day && e.PeriodNumber === period,
    );
    const defaultSub = existing?.SubjectId || db.subjects[0]?.Id || '';
    const matchingAssign = yearAssignments.find(
      (a) => a.ClassSectionId === csId && a.SubjectId === defaultSub,
    );
    const defaultTeacher =
      existing?.PersonnelId ||
      (matchingAssign
        ? resolveClassSubjectTeacher(
            matchingAssign,
            db.personnelSubjects,
            db.personnel,
            activeYearId,
          )
        : effectiveStaff[0]?.Id || '');
    setSlotForm({ SubjectId: defaultSub, PersonnelId: defaultTeacher });
    setSlotConflicts([]);
    setSlotModal({ classSectionId: csId, day, period });
  };

  const saveSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotModal || !slotForm.SubjectId || !slotForm.PersonnelId) return;

    const existing = yearEntries.find(
      (x) =>
        x.ClassSectionId === slotModal.classSectionId &&
        x.Day === slotModal.day &&
        x.PeriodNumber === slotModal.period,
    );

    const foundConflicts = checkTimetableConflicts(
      {
        SchoolYearId: activeYearId,
        ClassSectionId: slotModal.classSectionId,
        SubjectId: slotForm.SubjectId,
        PersonnelId: slotForm.PersonnelId,
        Day: slotModal.day,
        PeriodNumber: slotModal.period,
        Status: 'Active',
      },
      db.timetable,
      {
        ignoreEntryId: existing?.Id,
        settings,
        teacherUnavailable: db.teacherUnavailablePeriods,
        classUnavailable: db.classUnavailablePeriods,
        subjectUnavailable,
        classSubjects: db.classSubjects,
      },
    );

    if (foundConflicts.length > 0) {
      setSlotConflicts(foundConflicts);
      return;
    }

    updateDb(
      (prev) => {
        const filtered = existing
          ? prev.timetable.filter((x) => x.Id !== existing.Id)
          : prev.timetable;
        return {
          ...prev,
          timetable: [
            ...filtered,
            {
              Id: existing?.Id || uid('tt'),
              SchoolYearId: activeYearId,
              ClassSectionId: slotModal.classSectionId,
              SubjectId: slotForm.SubjectId,
              PersonnelId: slotForm.PersonnelId,
              Day: slotModal.day,
              PeriodNumber: slotModal.period,
              Status: 'Active',
            },
          ],
        };
      },
      {
        action: 'TIMETABLE_UPDATE',
        module: 'Timetable',
        recordId: slotModal.classSectionId,
        details: `Updated slot D${slotModal.day + 1} P${slotModal.period}`,
      },
    );
    setAuditIssues(null);
    setSlotModal(null);
  };

  const clearSlot = () => {
    if (!slotModal) return;
    updateDb((prev) => ({
      ...prev,
      timetable: prev.timetable.filter(
        (x) =>
          !(
            x.SchoolYearId === activeYearId &&
            x.ClassSectionId === slotModal.classSectionId &&
            x.Day === slotModal.day &&
            x.PeriodNumber === slotModal.period
          ),
      ),
    }));
    setAuditIssues(null);
    setSlotModal(null);
  };

  const handleRequestGenerate = () => {
    const issues = checkTimetableFeasibility({
      schoolYearId: activeYearId,
      settings,
      classSections: db.classSections,
      classSubjects: db.classSubjects,
      personnel: db.personnel,
      personnelSubjects: db.personnelSubjects,
      teacherUnavailable: db.teacherUnavailablePeriods,
      classUnavailable: db.classUnavailablePeriods,
      subjectUnavailable,
    });
    if (issues.some((i) => i.kind === 'NO_ASSIGNMENTS')) {
      setStatusBanner({
        tone: 'error',
        text: tri(
          'لومړی د «درسي ساعتونه / تخصیص» برخه کې مضامین او ښوونکي وټاکئ.',
          'ابتدا در بخش «ساعات درسی / تخصیص» مضامین و اساتید را تعیین کنید.',
          'Please configure subject-teacher assignments before generating.',
        ),
      });
      setTab('assignments');
      return;
    }
    setGenerateModal({ open: true, issues });
  };

  const runGenerateSchedule = () => {
    const result = generateTimetableSchedule({
      schoolYearId: activeYearId,
      settings,
      classSections: db.classSections,
      classSubjects: db.classSubjects,
      personnel: db.personnel,
      personnelSubjects: db.personnelSubjects,
      teacherUnavailable: db.teacherUnavailablePeriods,
      classUnavailable: db.classUnavailablePeriods,
      subjectUnavailable,
      idPrefix: `tt-${activeYearId}`,
    });

    updateDb(
      (prev) => ({
        ...prev,
        timetable: [
          ...prev.timetable.filter((e) => e.SchoolYearId !== activeYearId),
          ...result.entries,
        ],
      }),
      {
        action: 'TIMETABLE_AUTO_GENERATE',
        module: 'Timetable',
        recordId: activeYearId,
        details: `Generated ${result.scheduledCount}/${result.totalRequired} timetable lessons`,
      },
    );

    const postAudit = auditFullTimetable({
      schoolYearId: activeYearId,
      entries: result.entries,
      settings,
      classSections: db.classSections,
      classSubjects: db.classSubjects,
      teacherUnavailable: db.teacherUnavailablePeriods,
      classUnavailable: db.classUnavailablePeriods,
      subjectUnavailable,
    });
    setAuditIssues(postAudit);
    setGenerateModal({ open: false, issues: [] });
    setStatusBanner({
      tone: result.scheduledCount === result.totalRequired ? 'success' : 'warning',
      text: tri(
        `مهالوېش جوړ شو: ${result.scheduledCount} له ${result.totalRequired} ساعتونو تنظیم شول.`,
        `تقسیم اوقات ساخته شد: ${result.scheduledCount} از ${result.totalRequired} ساعت تنظیم گردید.`,
        `Schedule generated: ${result.scheduledCount}/${result.totalRequired} periods placed.`,
      ),
    });
  };

  const handleRunConflictCheck = () => {
    const issues = auditFullTimetable({
      schoolYearId: activeYearId,
      entries: db.timetable,
      settings,
      classSections: db.classSections,
      classSubjects: db.classSubjects,
      teacherUnavailable: db.teacherUnavailablePeriods,
      classUnavailable: db.classUnavailablePeriods,
      subjectUnavailable,
    });
    setAuditIssues(issues);
    setTab('conflicts');
    setStatusBanner({
      tone: issues.length === 0 ? 'success' : 'warning',
      text:
        issues.length === 0
          ? tri('هیڅ ټکر یا نیمګړتیا ونه موندل شوه!', 'هیچ تداخل یا مشکلی یافت نشد!', 'No conflicts found!')
          : tri(
              `${issues.length} ستونزې / خبرداري وموندل شول.`,
              `${issues.length} تداخل / هشدار یافت شد.`,
              `${issues.length} conflict(s) / warning(s) detected.`,
            ),
    });
  };

  const handleClearTimetable = () => {
    updateDb(
      (prev) => ({
        ...prev,
        timetable: prev.timetable.filter((e) => e.SchoolYearId !== activeYearId),
      }),
      {
        action: 'TIMETABLE_CLEAR',
        module: 'Timetable',
        recordId: activeYearId,
        details: 'Cleared school year timetable',
      },
    );
    setAuditIssues(null);
    setClearModalOpen(false);
    setStatusBanner({
      tone: 'warning',
      text: tri('مهالوېش پاک شو.', 'تقسیم اوقات پاک شد.', 'Timetable cleared.'),
    });
  };

  const formatFeasibilityMessage = (issue: FeasibilityIssue): string => {
    if (issue.kind === 'TEACHER_OVERLOAD') {
      const name = getTeacherName(issue.entityId || '');
      return tri(
        `استاد ${name}: ${issue.required} ساعتونه غوښتل شوي، خو ظرفيت ${issue.capacity} دی.`,
        `استاد ${name}: ${issue.required} ساعت درخواست شده، اما ظرفیت ${issue.capacity} است.`,
        `Teacher ${name}: requires ${issue.required} periods, capacity is ${issue.capacity}.`,
      );
    }
    if (issue.kind === 'CLASS_OVERLOAD') {
      const name = getCsName(issue.entityId || '');
      return tri(
        `ټولګی ${name}: ${issue.required} ساعتونه غوښتل شوي، خو د اونۍ ظرفیت ${issue.capacity} دی.`,
        `صنف ${name}: ${issue.required} ساعت درخواست شده، اما ظرفیت هفته‌وار ${issue.capacity} است.`,
        `Class ${name}: requires ${issue.required} periods, capacity is ${issue.capacity}.`,
      );
    }
    return '';
  };

  const formatConflictTitle = (type: TimetableAuditIssue['type'] | TimetableConflict['type']) => {
    switch (type) {
      case 'TEACHER_DOUBLE_BOOKED':
        return tri('د استاد هممهاله دوه ټولګي', 'تداخل زمانی استاد', 'Teacher Double-Booked');
      case 'CLASS_DOUBLE_BOOKED':
        return tri('د ټولګي هممهاله دوه درسونه', 'تداخل زمانی صنف', 'Class Double-Booked');
      case 'TEACHER_UNAVAILABLE':
        return tri('د استاد ناشونی ساعت', 'ساعت غیرممکن استاد', 'Teacher Unavailable');
      case 'CLASS_UNAVAILABLE':
        return tri('د ټولګي ناشونی ساعت', 'ساعت غیرممکن صنف', 'Class Unavailable');
      case 'SUBJECT_UNAVAILABLE':
        return tri('د مضمون ناشونی ساعت', 'ساعت غیرممکن مضمون', 'Subject Unavailable');
      case 'EXCEEDS_TEACHER_DAILY_MAX':
        return tri('د استاد ورځني حد نه زیات', 'بیشتر از حد روزانه استاد', 'Exceeds Teacher Daily Max');
      case 'EXCEEDS_CLASS_DAILY_MAX':
        return tri('د ټولګي ورځني حد نه زیات', 'بیشتر از حد روزانه صنف', 'Exceeds Class Daily Max');
      case 'EXCEEDS_SUBJECT_DAILY_MAX':
        return tri('د مضمون ورځني حد نه زیات', 'بیشتر از حد روزانه مضمون', 'Exceeds Subject Daily Max');
      case 'MISSING_PERIODS':
        return tri('کم مقرر شوي ساعتونه', 'ساعات کمبود', 'Unscheduled / Missing Periods');
      case 'EXCESS_PERIODS':
        return tri('اضافي مقرر شوي ساعتونه', 'ساعات اضافی', 'Excess Scheduled Periods');
      default:
        return String(type);
    }
  };

  const formatAuditDescription = (issue: TimetableAuditIssue) => {
    const parts: string[] = [];
    if (issue.day !== undefined) parts.push(t.days[issue.day] || `D${issue.day + 1}`);
    if (issue.periodNumber !== undefined) parts.push(`P${issue.periodNumber}`);
    if (issue.classSectionId) parts.push(getCsName(issue.classSectionId));
    if (issue.subjectId) parts.push(getSubjectName(issue.subjectId));
    if (issue.personnelId) parts.push(getTeacherName(issue.personnelId));
    if (issue.details && !issue.details.includes('&')) parts.push(`(${issue.details})`);
    return parts.join(' · ');
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    const maxP = getMaxPeriodsPerDay(settingsDraft);
    const computedPeriods = computePeriodScheduleTimes({
      settingsId: settingsDraft.Id,
      startTime: settingsDraft.StartTime,
      periodDuration: settingsDraft.PeriodDuration,
      count: maxP,
      breakAfterPeriod: settingsDraft.BreakAfterPeriod,
      breakDuration: settingsDraft.BreakDuration,
    });

    updateDb(
      (prev) => {
        const exists = prev.timetableSettings.some((s) => s.Id === settingsDraft.Id);
        const nextSettings = exists
          ? prev.timetableSettings.map((s) => (s.Id === settingsDraft.Id ? settingsDraft : s))
          : [...prev.timetableSettings, settingsDraft];
        const otherPeriods = prev.timetablePeriods.filter(
          (p) => p.TimetableSettingsId !== settingsDraft.Id,
        );
        return {
          ...prev,
          timetableSettings: nextSettings,
          timetablePeriods: [
            ...otherPeriods,
            ...computedPeriods.map((p) => ({ ...p, Id: uid('ttp') })),
          ],
        };
      },
      {
        action: 'TIMETABLE_SETTINGS_SAVE',
        module: 'Timetable',
        recordId: settingsDraft.Id,
        details: 'Saved timetable timing & per-day periods',
      },
    );
    setStatusBanner({
      tone: 'success',
      text: tri(
        'د مهالوېش تنظیمات او د تفریح وختونه خوندي شول.',
        'تنظیمات و اوقات تفریح ذخیره شد.',
        'Timetable settings and period timings saved.',
      ),
    });
  };

  const activeConstraintTarget =
    constraintTargetId ||
    (constraintKind === 'teacher'
      ? effectiveStaff[0]?.Id
      : constraintKind === 'class'
        ? yearClassSections[0]?.Id
        : db.subjects[0]?.Id) ||
    '';

  const isSlotUnavailable = (day: number, periodNumber: number) => {
    if (!activeConstraintTarget) return false;
    if (constraintKind === 'teacher') {
      return db.teacherUnavailablePeriods.some(
        (u) =>
          u.SchoolYearId === activeYearId &&
          u.PersonnelId === activeConstraintTarget &&
          u.Day === day &&
          u.PeriodNumber === periodNumber,
      );
    }
    if (constraintKind === 'class') {
      return db.classUnavailablePeriods.some(
        (u) =>
          u.ClassSectionId === activeConstraintTarget &&
          u.Day === day &&
          u.PeriodNumber === periodNumber,
      );
    }
    return subjectUnavailable.some(
      (u) =>
        u.SchoolYearId === activeYearId &&
        u.SubjectId === activeConstraintTarget &&
        u.Day === day &&
        u.PeriodNumber === periodNumber,
    );
  };

  const toggleConstraintCell = (day: number, periodNumber: number) => {
    if (!activeConstraintTarget) return;
    const blocked = isSlotUnavailable(day, periodNumber);
    const reasonText = constraintReason.trim() || tri('ناشونی ساعت', 'ساعت غیرممکن', 'Unavailable');

    updateDb((prev) => {
      if (constraintKind === 'teacher') {
        return {
          ...prev,
          teacherUnavailablePeriods: blocked
            ? prev.teacherUnavailablePeriods.filter(
                (u) =>
                  !(
                    u.SchoolYearId === activeYearId &&
                    u.PersonnelId === activeConstraintTarget &&
                    u.Day === day &&
                    u.PeriodNumber === periodNumber
                  ),
              )
            : [
                ...prev.teacherUnavailablePeriods,
                {
                  Id: uid('tup'),
                  PersonnelId: activeConstraintTarget,
                  SchoolYearId: activeYearId,
                  Day: day,
                  PeriodNumber: periodNumber,
                  Reason: reasonText,
                },
              ],
        };
      }
      if (constraintKind === 'class') {
        return {
          ...prev,
          classUnavailablePeriods: blocked
            ? prev.classUnavailablePeriods.filter(
                (u) =>
                  !(
                    u.ClassSectionId === activeConstraintTarget &&
                    u.Day === day &&
                    u.PeriodNumber === periodNumber
                  ),
              )
            : [
                ...prev.classUnavailablePeriods,
                {
                  Id: uid('cup'),
                  ClassSectionId: activeConstraintTarget,
                  Day: day,
                  PeriodNumber: periodNumber,
                  Reason: reasonText,
                },
              ],
        };
      }
      const existingSub = prev.subjectUnavailablePeriods || [];
      return {
        ...prev,
        subjectUnavailablePeriods: blocked
          ? existingSub.filter(
              (u) =>
                !(
                  u.SchoolYearId === activeYearId &&
                  u.SubjectId === activeConstraintTarget &&
                  u.Day === day &&
                  u.PeriodNumber === periodNumber
                ),
            )
          : [
              ...existingSub,
              {
                Id: uid('sup'),
                SubjectId: activeConstraintTarget,
                SchoolYearId: activeYearId,
                Day: day,
                PeriodNumber: periodNumber,
                Reason: reasonText,
              },
            ],
      };
    });
  };

  const handleAddAssignment = (e: React.FormEvent) => {
    e.preventDefault();
    const csId = assignForm.ClassSectionId || yearClassSections[0]?.Id || '';
    const subId = assignForm.SubjectId || db.subjects[0]?.Id || '';
    const perId = assignForm.PersonnelId || effectiveStaff[0]?.Id || '';
    if (!csId || !subId || !perId) return;

    const duplicate = yearAssignments.find(
      (a) => a.ClassSectionId === csId && a.SubjectId === subId,
    );
    updateDb(
      (prev) => ({
        ...prev,
        classSubjects: duplicate
          ? prev.classSubjects.map((a) =>
              a.Id === duplicate.Id
                ? {
                    ...a,
                    PersonnelId: perId,
                    WeeklyPeriods: Math.max(1, assignForm.WeeklyPeriods),
                    MaxDailyPeriods: Math.max(1, assignForm.MaxDailyPeriods),
                  }
                : a,
            )
          : [
              ...prev.classSubjects,
              {
                Id: uid('csub'),
                ClassSectionId: csId,
                SubjectId: subId,
                PersonnelId: perId,
                WeeklyPeriods: Math.max(1, assignForm.WeeklyPeriods),
                MaxDailyPeriods: Math.max(1, assignForm.MaxDailyPeriods),
                IsRequired: true,
              },
            ],
      }),
      {
        action: 'CLASS_SUBJECT_ASSIGN',
        module: 'Timetable',
        recordId: csId,
        details: `Assigned subject ${subId} (${assignForm.WeeklyPeriods}/week)`,
      },
    );
    setStatusBanner({
      tone: 'success',
      text: tri('درسي تخصیص ثبت شو.', 'تخصیص درسی ثبت شد.', 'Subject assignment saved.'),
    });
  };

  const exportConfig = (() => {
    if (tab === 'master') {
      const headers = [
        tri('ورځ', 'روز', 'Day'),
        tri('ساعت', 'ساعت', 'Period'),
        ...yearClassSections.map((cs) => getCsName(cs.Id)),
      ];
      const rows: (string | number)[][] = [];
      for (let d = 0; d < settings.DaysPerWeek; d += 1) {
        const dp = getDayPeriodsCount(settings, d);
        for (let p = 1; p <= dp; p += 1) {
          if (p === (settings.BreakAfterPeriod ?? 3) + 1 && (settings.BreakDuration ?? 0) > 0) {
            rows.push([
              t.days[d] || '',
              `${tri('تفریح', 'تفریح', 'Break')} (${settings.BreakDuration}m)`,
              ...yearClassSections.map(() => '—'),
            ]);
          }
          rows.push([
            t.days[d] || '',
            `P${p}`,
            ...yearClassSections.map((cs) => {
              const en = yearEntries.find(
                (x) => x.ClassSectionId === cs.Id && x.Day === d && x.PeriodNumber === p,
              );
              return en ? `${getSubjectName(en.SubjectId)} (${getTeacherShortName(en.PersonnelId)})` : '—';
            }),
          ]);
        }
      }
      return {
        title: tri('عمومي درسي مهالوېش', 'تقسیم اوقات عمومی', 'Master Timetable'),
        headers,
        rows,
      };
    }

    if (tab === 'class') {
      return {
        title: `${tri('د ټولګي مهالوېش', 'تقسیم اوقات صنف', 'Class Timetable')} — ${getCsName(currentCsId)}`,
        headers: [
          tri('ساعت / وخت', 'ساعت / وقت', 'Period / Time'),
          ...t.days.slice(0, settings.DaysPerWeek),
        ],
        rows: periodList.map((p) => [
          `P${p.PeriodNumber} (${p.StartTime}-${p.EndTime})`,
          ...t.days.slice(0, settings.DaysPerWeek).map((_, d) => {
            if (p.PeriodNumber > getDayPeriodsCount(settings, d)) return '';
            const en = yearEntries.find(
              (x) => x.ClassSectionId === currentCsId && x.Day === d && x.PeriodNumber === p.PeriodNumber,
            );
            return en ? `${getSubjectName(en.SubjectId)} (${getTeacherShortName(en.PersonnelId)})` : '—';
          }),
        ]),
      };
    }

    if (tab === 'teacher') {
      return {
        title: `${tri('د استاد مهالوېش', 'تقسیم اوقات استاد', 'Teacher Timetable')} — ${getTeacherName(currentTeacherId)}`,
        headers: [
          tri('ساعت / وخت', 'ساعت / وقت', 'Period / Time'),
          ...t.days.slice(0, settings.DaysPerWeek),
        ],
        rows: periodList.map((p) => [
          `P${p.PeriodNumber} (${p.StartTime}-${p.EndTime})`,
          ...t.days.slice(0, settings.DaysPerWeek).map((_, d) => {
            if (p.PeriodNumber > getDayPeriodsCount(settings, d)) return '';
            const en = yearEntries.find(
              (x) => x.PersonnelId === currentTeacherId && x.Day === d && x.PeriodNumber === p.PeriodNumber,
            );
            return en ? `${getSubjectName(en.SubjectId)} · ${getCsName(en.ClassSectionId)}` : '—';
          }),
        ]),
      };
    }

    if (tab === 'assignments') {
      return {
        title: tri('درسي ساعتونه او تخصیص', 'تخصیص ساعات درسی', 'Subject-Teacher Assignments'),
        headers: [
          tri('ټولګی', 'صنف', 'Class'),
          tri('مضمون', 'مضمون', 'Subject'),
          tri('استاد', 'استاد', 'Teacher'),
          tri('اونیزې دورې', 'ساعات هفته‌وار', 'Weekly'),
          tri('مقرر', 'تنظیم‌شده', 'Scheduled'),
        ],
        rows: yearAssignments.map((a) => {
          const tid = resolveClassSubjectTeacher(a, db.personnelSubjects, db.personnel, activeYearId);
          const sc = countWeeklySubjectPeriods(yearEntries, activeYearId, a.ClassSectionId, a.SubjectId);
          return [
            getCsName(a.ClassSectionId),
            getSubjectName(a.SubjectId),
            getTeacherName(tid),
            a.WeeklyPeriods,
            `${sc}/${a.WeeklyPeriods}`,
          ];
        }),
      };
    }

    if (tab === 'conflicts') {
      return {
        title: tri('د ټکرونو راپور', 'گزارش تداخل‌ها', 'Conflict Audit Report'),
        headers: [
          tri('کچه', 'سطح', 'Severity'),
          tri('ډول', 'نوع', 'Type'),
          tri('تفصیل', 'تفصیل', 'Details'),
        ],
        rows: activeAudit.map((i) => [
          i.severity === 'error' ? tri('جدي', 'جدی', 'Error') : tri('خبرداری', 'هشدار', 'Warning'),
          formatConflictTitle(i.type),
          formatAuditDescription(i),
        ]),
      };
    }

    if (tab === 'settings') {
      return {
        title: tri('د مهالوېش تنظیمات', 'تنظیمات تقسیم اوقات', 'Timetable Settings'),
        headers: [tri('تنظیم', 'تنظیم', 'Setting'), tri('ارزښت', 'مقدار', 'Value')],
        rows: [
          [tri('د پیل وخت', 'وقت شروع', 'Start Time'), settings.StartTime || '08:00'],
          [tri('د ساعت موده', 'مدت ساعت', 'Period Duration'), `${settings.PeriodDuration || 45}m`],
          [tri('تفریح وروسته له', 'تفریح بعد از', 'Break After'), `P${settings.BreakAfterPeriod ?? 3}`],
          [tri('د تفریح موده', 'مدت تفریح', 'Break Duration'), `${settings.BreakDuration ?? 15}m`],
          [tri('د استاد ورځنی حد', 'حداکثر روزانه استاد', 'Max Teacher Daily'), settings.MaxTeacherDailyPeriods],
          [tri('د ټولګي ورځنی حد', 'حداکثر روزانه صنف', 'Max Class Daily'), settings.MaxClassDailyPeriods],
        ],
      };
    }

    if (tab === 'constraints') {
      return {
        title: tri('ناشوني ساعتونه', 'ساعات غیرممکن', 'Unavailable Slots'),
        headers: [
          tri('ډول', 'نوع', 'Kind'),
          tri('هدف', 'هدف', 'Target'),
          tri('ورځ', 'روز', 'Day'),
          tri('ساعت', 'ساعت', 'Period'),
          tri('علت', 'دلیل', 'Reason'),
        ],
        rows: [
          ...db.teacherUnavailablePeriods
            .filter((u) => u.SchoolYearId === activeYearId)
            .map((u) => [
              tri('استاد', 'استاد', 'Teacher'),
              getTeacherName(u.PersonnelId),
              t.days[u.Day] || u.Day,
              `P${u.PeriodNumber}`,
              u.Reason || '—',
            ]),
          ...db.classUnavailablePeriods.map((u) => [
            tri('ټولګی', 'صنف', 'Class'),
            getCsName(u.ClassSectionId),
            t.days[u.Day] || u.Day,
            `P${u.PeriodNumber}`,
            u.Reason || '—',
          ]),
          ...subjectUnavailable
            .filter((u) => u.SchoolYearId === activeYearId)
            .map((u) => [
              tri('مضمون', 'مضمون', 'Subject'),
              getSubjectName(u.SubjectId),
              t.days[u.Day] || u.Day,
              `P${u.PeriodNumber}`,
              u.Reason || '—',
            ]),
        ],
      };
    }

    return {
      title: tri('د مهالوېش نسخې', 'نسخه‌های تقسیم اوقات', 'Timetable Versions'),
      headers: [tri('نسخه', 'نسخه', 'Version'), t.date, t.status],
      rows: db.timetableVersions.map((v) => [
        v.VersionName,
        formatShamsiDate(v.CreatedAt, lang),
        v.IsCurrent ? t.common.active : '—',
      ]),
    };
  })();

  const teacherStats = computeTeacherScheduleStats(
    db.timetable,
    settings,
    activeYearId,
    currentTeacherId,
  );

  const filteredAssignments = assignFilterCs
    ? yearAssignments.filter((a) => a.ClassSectionId === assignFilterCs)
    : yearAssignments;

  const breakAfter = settings.BreakAfterPeriod ?? 3;
  const breakDur = settings.BreakDuration ?? 15;

  const tabs: { id: TimetableTab; label: string; badge?: number | string }[] = [
    { id: 'master', label: tri('ټول مهالوېش', 'جدول عمومی', 'Full Timetable') },
    { id: 'class', label: tri('د ټولګي مهالوېش', 'جدول صنف', 'Class Timetable') },
    { id: 'teacher', label: tri('د استاد مهالوېش', 'جدول استاد', 'Teacher Timetable') },
    {
      id: 'assignments',
      label: tri('درسي ساعتونه', 'ساعات درسی', 'Assignments'),
      badge: yearAssignments.length,
    },
    {
      id: 'conflicts',
      label: tri('د ټکرونو راپور', 'گزارش تداخل', 'Conflicts'),
      badge: activeAudit.length > 0 ? activeAudit.length : undefined,
    },
    { id: 'settings', label: tri('تنظیمات او ساعتونه', 'تنظیمات و اوقات', 'Settings & Timing') },
    { id: 'constraints', label: tri('ناشوني ساعتونه', 'ساعات غیرممکن', 'Unavailable Grid') },
    { id: 'versions', label: tri('نسخې', 'نسخه‌ها', 'Versions') },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Scheduling Overview KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 no-print">
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {tri('ټول ټولګي', 'صنف‌های فعال', 'Active Classes')}
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 font-mono-num">
            {yearClassSections.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {tri('اړین ساعتونه', 'ساعات مورد نیاز', 'Required Lessons')}
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 font-mono-num">{denom}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {tri('مقرر شوي', 'تنظیم‌شده', 'Scheduled')}
          </div>
          <div className="mt-1 text-lg font-bold text-teal-700 font-mono-num">
            {scheduledCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {tri('پاتې / نامقرر', 'باقی‌مانده', 'Unscheduled')}
          </div>
          <div
            className={`mt-1 text-lg font-bold font-mono-num ${
              unscheduledCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {unscheduledCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {tri('جدي ټکرونه', 'تداخل‌های جدی', 'Hard Conflicts')}
          </div>
          <div
            className={`mt-1 text-lg font-bold font-mono-num ${
              hardConflictCount > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {hardConflictCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {tri('بشپړتیا', 'تکمیل', 'Completion')}
          </div>
          <div className="mt-1 text-lg font-bold text-teal-800 font-mono-num">
            {completionPct}%
          </div>
        </div>
      </div>

      {/* Navigation Tabs & Global Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div
          role="tablist"
          aria-label={t.modules.timetable}
          className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 overflow-x-auto max-w-full"
        >
          {tabs
            .filter((item) => canAccessSubTab(userAccess, 'timetable', item.id))
            .map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] rounded font-mono-num ${
                    tab === item.id
                      ? 'bg-teal-800 text-teal-50'
                      : item.id === 'conflicts'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <ExportButtons
          title={exportConfig.title}
          filename={`timetable-${tab}`}
          headers={exportConfig.headers}
          rows={exportConfig.rows}
          onPrint={tab === 'master' ? () => setSinglePagePrintOpen(true) : undefined}
        />
      </div>

      {statusBanner && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs no-print ${
            statusBanner.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : statusBanner.tone === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {statusBanner.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* TAB 1: MASTER FULL TIMETABLE */}
      {tab === 'master' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 no-print">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRequestGenerate}
                data-testid="tt-generate-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{tri('اتومات مهالوېش جوړول', 'ساخت خودکار جدول', 'Auto-Generate Timetable')}</span>
              </button>

              <button
                type="button"
                onClick={handleRunConflictCheck}
                data-testid="tt-check-conflicts-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{tri('د ټکرونو چک', 'بررسی تداخل‌ها', 'Check Conflicts')}</span>
              </button>

              <button
                type="button"
                onClick={() => setClearModalOpen(true)}
                data-testid="tt-clear-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tri('پاکول', 'پاک کردن', 'Clear')}</span>
              </button>

              {yearClassSections.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSinglePagePrintOpen(true)}
                  data-testid="tt-single-page-print-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{tri('چاپ په یوه پاڼه', 'چاپ در یک صفحه', 'Print Full (1 Page)')}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5" aria-label={tri('لوی والی', 'زوم', 'Zoom')}>
              <button
                type="button"
                onClick={() => setMasterZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
                aria-label={tri('کوچنی کول', 'کوچک کردن', 'Zoom out')}
                className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span
                data-testid="master-zoom-label"
                className="min-w-[44px] text-center text-xs font-semibold text-slate-700 font-mono-num"
              >
                {Math.round(masterZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setMasterZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 10) / 10))}
                aria-label={tri('لوی کول', 'بزرگ کردن', 'Zoom in')}
                className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMasterZoom(1)}
                aria-label={tri('اصلي اندازه', 'اندازه اصلی', 'Reset zoom')}
                className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {yearClassSections.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              {tri(
                'په دې تعلیمي کال کې فعال ټولګي نشته.',
                'در این سال تعلیمی صنف فعالی وجود ندارد.',
                'No active class sections found for this school year.',
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-auto max-h-[72vh] print:max-h-none print:overflow-visible">
              <div style={{ zoom: masterZoom }} data-testid="master-timetable-grid">
                <table className="w-full border-collapse text-xs min-w-max">
                  <thead className="sticky top-0 z-10 bg-teal-800 text-white">
                    <tr>
                      <th className="px-3 py-2.5 text-center font-semibold border border-teal-700 w-24">
                        {tri('ورځ', 'روز', 'Day')}
                      </th>
                      <th className="px-2.5 py-2.5 text-center font-semibold border border-teal-700 w-20">
                        {tri('ساعت', 'ساعت', 'Period')}
                      </th>
                      {yearClassSections.map((cs) => (
                        <th
                          key={cs.Id}
                          className="px-3 py-2.5 text-center font-semibold border border-teal-700 min-w-[135px]"
                        >
                          {getCsName(cs.Id)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {t.days.slice(0, settings.DaysPerWeek).map((dayName, dayIdx) => {
                      const dp = getDayPeriodsCount(settings, dayIdx);
                      const hasBreak = breakAfter >= 1 && breakAfter < dp && breakDur > 0;
                      const rowspan = dp + (hasBreak ? 1 : 0);
                      const dayBg = MASTER_DAY_BG[dayIdx % MASTER_DAY_BG.length];

                      return Array.from({ length: dp }, (_, i) => i + 1).map((pNum) => {
                        const pInfo = periodList.find((x) => x.PeriodNumber === pNum);
                        return (
                          <React.Fragment key={`${dayIdx}-${pNum}`}>
                            <tr>
                              {pNum === 1 && (
                                <td
                                  rowSpan={rowspan}
                                  className={`px-3 py-2 text-center font-bold text-slate-800 border border-slate-200 align-middle ${dayBg}`}
                                >
                                  {dayName}
                                </td>
                              )}
                              <td
                                className={`px-2 py-1.5 text-center font-semibold text-slate-700 border border-slate-200 ${dayBg}`}
                              >
                                <div className="font-mono-num">P{pNum}</div>
                                {pInfo && (
                                  <div className="text-[10px] font-normal text-slate-500 font-mono-num">
                                    {pInfo.StartTime}
                                  </div>
                                )}
                              </td>
                              {yearClassSections.map((cs) => {
                                const entry = yearEntries.find(
                                  (e) =>
                                    e.ClassSectionId === cs.Id &&
                                    e.Day === dayIdx &&
                                    e.PeriodNumber === pNum,
                                );
                                const color = entry
                                  ? getSubjectAccentColor(entry.SubjectId, getSubjectName(entry.SubjectId))
                                  : undefined;
                                return (
                                  <td
                                    key={cs.Id}
                                    className={`p-1 border border-slate-200 align-middle ${dayBg}`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openSlot(cs.Id, dayIdx, pNum)}
                                      aria-label={`${getCsName(cs.Id)} ${dayName} P${pNum}`}
                                      className={`w-full rounded-md px-2 py-1.5 text-center transition-colors cursor-pointer ${
                                        entry
                                          ? 'bg-white hover:bg-teal-50/70 border border-slate-200/80 shadow-2xs'
                                          : 'border border-dashed border-slate-300/70 text-slate-400 hover:bg-white/80'
                                      }`}
                                      style={
                                        entry && color
                                          ? { borderInlineStart: `3px solid ${color}` }
                                          : undefined
                                      }
                                    >
                                      {entry ? (
                                        <>
                                          <div
                                            className="font-bold truncate text-[11px]"
                                            style={{ color }}
                                          >
                                            {getSubjectName(entry.SubjectId)}
                                          </div>
                                          <div className="text-[10px] text-slate-600 truncate mt-0.5">
                                            {getTeacherShortName(entry.PersonnelId)}
                                          </div>
                                        </>
                                      ) : (
                                        <span className="text-[11px]">+</span>
                                      )}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                            {hasBreak && pNum === breakAfter && (
                              <tr className="bg-amber-50/90 text-amber-900">
                                <td
                                  colSpan={1 + yearClassSections.length}
                                  className="px-3 py-1 text-center text-[11px] font-semibold border border-slate-200"
                                >
                                  <span className="inline-flex items-center gap-1.5">
                                    <Coffee className="w-3.5 h-3.5 text-amber-700" />
                                    {tri('تفریح', 'تفریح', 'Break')} ({breakDur}{' '}
                                    {tri('دقیقې', 'دقیقه', 'min')})
                                  </span>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CLASS TIMETABLE + BULK PRINT */}
      {tab === 'class' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 no-print">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="classttSelect" className="text-xs font-semibold text-slate-700">
                {tri('ټولګی انتخاب کړئ:', 'انتخاب صنف:', 'Select Class Section:')}
              </label>
              <select
                id="classttSelect"
                value={currentCsId}
                onChange={(e) => setSelectedCsId(e.target.value)}
                className={`${selectInlineClassName} min-w-[210px]`}
              >
                {yearClassSections.map((cs) => (
                  <option key={cs.Id} value={cs.Id}>
                    {getCsName(cs.Id)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="classBulkPerPage" className="text-xs text-slate-600">
                {tri('په یوه پاڼه کې:', 'در هر صفحه:', 'Per page:')}
              </label>
              <select
                id="classBulkPerPage"
                value={classBulkPerPage}
                onChange={(e) => setClassBulkPerPage(Number(e.target.value) as 2 | 4 | 6)}
                className={selectInlineClassName}
              >
                <option value={2}>2</option>
                <option value={4}>4</option>
                <option value={6}>6</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  setBulkPrintState({ open: true, mode: 'class', perPage: classBulkPerPage })
                }
                data-testid="class-bulk-print-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{tri('ډله‌ییز چاپ', 'چاپ گروهی', 'Bulk Print All')}</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-teal-800 text-white">
                <tr>
                  <th className="px-4 py-3 text-center font-semibold border border-teal-700 w-32">
                    {tri('ساعت / ورځ', 'ساعت / روز', 'Period / Day')}
                  </th>
                  {t.days.slice(0, settings.DaysPerWeek).map((dayName, di) => (
                    <th
                      key={di}
                      className="px-3 py-3 text-center font-semibold border border-teal-700 min-w-[130px]"
                    >
                      {dayName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {periodList.map((p) => (
                  <React.Fragment key={p.PeriodNumber}>
                    {p.PeriodNumber === breakAfter + 1 && breakDur > 0 && (
                      <tr className="bg-amber-50 text-amber-900">
                        <td
                          colSpan={1 + settings.DaysPerWeek}
                          className="px-3 py-1.5 text-center font-semibold border border-slate-200"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Coffee className="w-3.5 h-3.5 text-amber-700" />
                            {tri('تفریح', 'تفریح', 'Break')} ({breakDur}{' '}
                            {tri('دقیقې', 'دقیقه', 'min')})
                          </span>
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td className="px-3 py-2.5 text-center font-semibold text-slate-800 bg-slate-50 border border-slate-200">
                        <div>{tri(`ساعت ${p.PeriodNumber}`, `ساعت ${p.PeriodNumber}`, `Period ${p.PeriodNumber}`)}</div>
                        <div
                          dir="ltr"
                          className="text-[11px] font-normal font-mono-num text-slate-500 inline-block"
                        >
                          {p.StartTime} - {p.EndTime}
                        </div>
                      </td>
                      {t.days.slice(0, settings.DaysPerWeek).map((dayName, dayIdx) => {
                        const dayMax = getDayPeriodsCount(settings, dayIdx);
                        if (p.PeriodNumber > dayMax) {
                          return (
                            <td
                              key={dayIdx}
                              className="bg-slate-100 border border-slate-200 text-center text-slate-400"
                            />
                          );
                        }
                        const entry = yearEntries.find(
                          (e) =>
                            e.ClassSectionId === currentCsId &&
                            e.Day === dayIdx &&
                            e.PeriodNumber === p.PeriodNumber,
                        );
                        const color = entry
                          ? getSubjectAccentColor(entry.SubjectId, getSubjectName(entry.SubjectId))
                          : undefined;
                        return (
                          <td key={dayIdx} className="p-1.5 border border-slate-200 align-top">
                            <button
                              type="button"
                              onClick={() => openSlot(currentCsId, dayIdx, p.PeriodNumber)}
                              aria-label={`${dayName} P${p.PeriodNumber}`}
                              className={`w-full min-h-[58px] rounded-lg p-2 text-center transition-colors cursor-pointer ${
                                entry
                                  ? 'bg-[#F3F8F6] hover:bg-teal-50 border border-slate-200'
                                  : 'bg-slate-50/70 hover:bg-slate-100 border border-dashed border-slate-200 text-slate-400'
                              }`}
                              style={
                                entry && color
                                  ? { borderInlineStart: `3px solid ${color}` }
                                  : undefined
                              }
                            >
                              {entry ? (
                                <>
                                  <div className="font-bold truncate" style={{ color }}>
                                    {getSubjectName(entry.SubjectId)}
                                  </div>
                                  <div className="mt-1 text-[11px] text-slate-600 truncate">
                                    {getTeacherShortName(entry.PersonnelId)}
                                  </div>
                                </>
                              ) : (
                                <span className="text-[11px]">+</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: TEACHER TIMETABLE + LOAD STATS + BULK PRINT */}
      {tab === 'teacher' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 no-print">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="teacherttSelect" className="text-xs font-semibold text-slate-700">
                {tri('استاد / مدرس انتخاب کړئ:', 'انتخاب استاد:', 'Select Teacher:')}
              </label>
              <select
                id="teacherttSelect"
                value={currentTeacherId}
                onChange={(e) => setSelectedTeacherId(e.target.value)}
                className={`${selectInlineClassName} min-w-[230px]`}
              >
                {effectiveStaff.map((p) => (
                  <option key={p.Id} value={p.Id}>
                    {p.FirstName} {p.FatherName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="teacherBulkPerPage" className="text-xs text-slate-600">
                {tri('په یوه پاڼه کې:', 'در هر صفحه:', 'Per page:')}
              </label>
              <select
                id="teacherBulkPerPage"
                value={teacherBulkPerPage}
                onChange={(e) => setTeacherBulkPerPage(Number(e.target.value) as 2 | 4 | 6)}
                className={selectInlineClassName}
              >
                <option value={2}>2</option>
                <option value={4}>4</option>
                <option value={6}>6</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  setBulkPrintState({ open: true, mode: 'teacher', perPage: teacherBulkPerPage })
                }
                data-testid="teacher-bulk-print-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{tri('ډله‌ییز چاپ', 'چاپ گروهی', 'Bulk Print All')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center gap-3">
              <UserCheck className="w-5 h-5 text-teal-700 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-500">
                  {tri('د تدریس ساعتونه', 'ساعات تدریس', 'Teaching Periods')}
                </div>
                <div
                  data-testid="teacher-stat-teaching"
                  className="text-base font-bold text-teal-800 font-mono-num"
                >
                  {teacherStats.teachingPeriods}
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center gap-3">
              <Clock className="w-5 h-5 text-emerald-700 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-500">
                  {tri('آزاد / خالي ساعتونه', 'ساعات آزاد', 'Free Periods')}
                </div>
                <div
                  data-testid="teacher-stat-free"
                  className="text-base font-bold text-emerald-800 font-mono-num"
                >
                  {teacherStats.freePeriods}
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center gap-3">
              <CalendarDays className="w-5 h-5 text-slate-600 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-500">
                  {tri('اونیز ټول ساعتونه', 'کل ساعات هفته', 'Total Weekly Slots')}
                </div>
                <div className="text-base font-bold text-slate-900 font-mono-num">
                  {teacherStats.totalSlots}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-teal-800 text-white">
                <tr>
                  <th className="px-4 py-3 text-center font-semibold border border-teal-700 w-32">
                    {tri('ساعت / ورځ', 'ساعت / روز', 'Period / Day')}
                  </th>
                  {t.days.slice(0, settings.DaysPerWeek).map((dayName, di) => (
                    <th
                      key={di}
                      className="px-3 py-3 text-center font-semibold border border-teal-700 min-w-[130px]"
                    >
                      {dayName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {periodList.map((p) => (
                  <React.Fragment key={p.PeriodNumber}>
                    {p.PeriodNumber === breakAfter + 1 && breakDur > 0 && (
                      <tr className="bg-amber-50 text-amber-900">
                        <td
                          colSpan={1 + settings.DaysPerWeek}
                          className="px-3 py-1.5 text-center font-semibold border border-slate-200"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Coffee className="w-3.5 h-3.5 text-amber-700" />
                            {tri('تفریح', 'تفریح', 'Break')} ({breakDur}{' '}
                            {tri('دقیقې', 'دقیقه', 'min')})
                          </span>
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td className="px-3 py-2.5 text-center font-semibold text-slate-800 bg-slate-50 border border-slate-200">
                        <div>{tri(`ساعت ${p.PeriodNumber}`, `ساعت ${p.PeriodNumber}`, `Period ${p.PeriodNumber}`)}</div>
                        <div
                          dir="ltr"
                          className="text-[11px] font-normal font-mono-num text-slate-500 inline-block"
                        >
                          {p.StartTime} - {p.EndTime}
                        </div>
                      </td>
                      {t.days.slice(0, settings.DaysPerWeek).map((_, dayIdx) => {
                        const dayMax = getDayPeriodsCount(settings, dayIdx);
                        if (p.PeriodNumber > dayMax) {
                          return (
                            <td
                              key={dayIdx}
                              className="bg-slate-100 border border-slate-200 text-center"
                            />
                          );
                        }
                        const entry = yearEntries.find(
                          (e) =>
                            e.PersonnelId === currentTeacherId &&
                            e.Day === dayIdx &&
                            e.PeriodNumber === p.PeriodNumber,
                        );
                        const color = entry
                          ? getSubjectAccentColor(entry.SubjectId, getSubjectName(entry.SubjectId))
                          : undefined;
                        return (
                          <td key={dayIdx} className="p-2 border border-slate-200 text-center align-middle">
                            {entry ? (
                              <div
                                className="rounded-lg bg-[#F3F8F6] border border-slate-200 px-2 py-2"
                                style={{ borderInlineStart: `3px solid ${color}` }}
                              >
                                <div className="font-bold truncate" style={{ color }}>
                                  {getSubjectName(entry.SubjectId)}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-600 truncate">
                                  {getCsName(entry.ClassSectionId)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: SUBJECT-TEACHER ASSIGNMENTS */}
      {tab === 'assignments' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {tri('د مضامینو او ښوونکو درسي تخصیص', 'تخصیص ساعات درسی', 'Subject–Teacher Assignments')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tri(
                    'د اتومات مهالوېش لپاره هر ټولګي ته مضمون، استاد او اونیز ساعتونه وټاکئ.',
                    'برای تنظیم خودکار جدول، مضمون، استاد و ساعات هفته‌وار هر صنف را مشخص کنید.',
                    'Assign subjects, teachers, and weekly periods per class before generating the timetable.',
                  )}
                </p>
              </div>
              <select
                value={assignFilterCs}
                onChange={(e) => setAssignFilterCs(e.target.value)}
                aria-label={tri('د ټولګي فلټر', 'فیلتر صنف', 'Filter by class')}
                className={selectInlineClassName}
              >
                <option value="">{tri('ټول ټولګي', 'همه صنف‌ها', 'All Class Sections')}</option>
                {yearClassSections.map((cs) => (
                  <option key={cs.Id} value={cs.Id}>
                    {getCsName(cs.Id)}
                  </option>
                ))}
              </select>
            </div>

            <form
              onSubmit={handleAddAssignment}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 items-end"
            >
              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {tri('ټولګی', 'صنف', 'Class')}
                </label>
                <select
                  className={selectClassName}
                  value={assignForm.ClassSectionId || yearClassSections[0]?.Id || ''}
                  onChange={(e) => setAssignForm({ ...assignForm, ClassSectionId: e.target.value })}
                >
                  {yearClassSections.map((cs) => (
                    <option key={cs.Id} value={cs.Id}>
                      {getCsName(cs.Id)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {tri('مضمون', 'مضمون', 'Subject')}
                </label>
                <select
                  className={selectClassName}
                  value={assignForm.SubjectId || db.subjects[0]?.Id || ''}
                  onChange={(e) => setAssignForm({ ...assignForm, SubjectId: e.target.value })}
                >
                  {db.subjects.map((s) => (
                    <option key={s.Id} value={s.Id}>
                      {s.Name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {tri('استاد / مدرس', 'استاد / مدرس', 'Teacher')}
                </label>
                <select
                  className={selectClassName}
                  value={assignForm.PersonnelId || effectiveStaff[0]?.Id || ''}
                  onChange={(e) => setAssignForm({ ...assignForm, PersonnelId: e.target.value })}
                >
                  {effectiveStaff.map((p) => (
                    <option key={p.Id} value={p.Id}>
                      {p.FirstName} {p.FatherName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-1">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {tri('اونیز', 'هفته‌وار', 'Weekly')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={18}
                  className={inputClassName}
                  value={assignForm.WeeklyPeriods}
                  onChange={(e) =>
                    setAssignForm({ ...assignForm, WeeklyPeriods: Number(e.target.value) || 1 })
                  }
                />
              </div>
              <div className="lg:col-span-1">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {tri('ورځنی', 'روزانه', 'Max/Day')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  className={inputClassName}
                  value={assignForm.MaxDailyPeriods}
                  onChange={(e) =>
                    setAssignForm({ ...assignForm, MaxDailyPeriods: Number(e.target.value) || 1 })
                  }
                />
              </div>
              <div className="lg:col-span-2">
                <button
                  type="submit"
                  data-testid="add-assignment-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer h-[38px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.add}</span>
                </button>
              </div>
            </form>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {tri('ټولګی', 'صنف', 'Class Section')}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {tri('مضمون', 'مضمون', 'Subject')}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {tri('استاد', 'استاد', 'Teacher')}
                    </th>
                    <th className="px-3 py-2.5 text-center font-semibold">
                      {tri('اونیزې دورې', 'ساعات هفته‌وار', 'Weekly')}
                    </th>
                    <th className="px-3 py-2.5 text-center font-semibold">
                      {tri('ورځنی حد', 'حداکثر روزانه', 'Max/Day')}
                    </th>
                    <th className="px-3 py-2.5 text-center font-semibold">
                      {tri('مقرر شوي', 'تنظیم‌شده', 'Scheduled')}
                    </th>
                    <th className="px-3 py-2.5 text-center font-semibold">{t.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssignments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        {tri('هیڅ تخصیص نشته', 'هیچ تخصیصی ثبت نشده است', 'No assignments configured yet.')}
                      </td>
                    </tr>
                  ) : (
                    filteredAssignments.map((a) => {
                      const assignedTeacher = resolveClassSubjectTeacher(
                        a,
                        db.personnelSubjects,
                        db.personnel,
                        activeYearId,
                      );
                      const scheduled = countWeeklySubjectPeriods(
                        yearEntries,
                        activeYearId,
                        a.ClassSectionId,
                        a.SubjectId,
                      );
                      const subColor = getSubjectAccentColor(a.SubjectId, getSubjectName(a.SubjectId));
                      const ratioOk = scheduled >= a.WeeklyPeriods;
                      return (
                        <tr key={a.Id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {getCsName(a.ClassSectionId)}
                          </td>
                          <td className="px-3 py-2 font-semibold" style={{ color: subColor }}>
                            {getSubjectName(a.SubjectId)}
                          </td>
                          <td className="px-3 py-2">
                            <select
                              aria-label={`${getCsName(a.ClassSectionId)} ${getSubjectName(a.SubjectId)} teacher`}
                              className={`${selectInlineClassName} min-w-[160px]`}
                              value={assignedTeacher}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateDb((prev) => ({
                                  ...prev,
                                  classSubjects: prev.classSubjects.map((x) =>
                                    x.Id === a.Id ? { ...x, PersonnelId: val } : x,
                                  ),
                                }));
                              }}
                            >
                              {effectiveStaff.map((p) => (
                                <option key={p.Id} value={p.Id}>
                                  {p.FirstName} {p.FatherName}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="number"
                              min={1}
                              max={18}
                              aria-label={`${getSubjectName(a.SubjectId)} weekly periods`}
                              className="w-16 rounded border border-slate-300 px-2 py-1 text-center font-mono-num"
                              value={a.WeeklyPeriods}
                              onChange={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                updateDb((prev) => ({
                                  ...prev,
                                  classSubjects: prev.classSubjects.map((x) =>
                                    x.Id === a.Id ? { ...x, WeeklyPeriods: val } : x,
                                  ),
                                }));
                              }}
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="number"
                              min={1}
                              max={6}
                              aria-label={`${getSubjectName(a.SubjectId)} daily max`}
                              className="w-14 rounded border border-slate-300 px-2 py-1 text-center font-mono-num"
                              value={a.MaxDailyPeriods}
                              onChange={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                updateDb((prev) => ({
                                  ...prev,
                                  classSubjects: prev.classSubjects.map((x) =>
                                    x.Id === a.Id ? { ...x, MaxDailyPeriods: val } : x,
                                  ),
                                }));
                              }}
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold font-mono-num ${
                                ratioOk
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {scheduled}/{a.WeeklyPeriods}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                updateDb((prev) => ({
                                  ...prev,
                                  classSubjects: prev.classSubjects.filter((x) => x.Id !== a.Id),
                                }))
                              }
                              aria-label={`${t.delete} ${getSubjectName(a.SubjectId)}`}
                              className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: CONFLICTS REPORT */}
      {tab === 'conflicts' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {tri('د مهالوېش د ټکرونو او نیمګړتیاوو راپور', 'گزارش تداخل‌های تقسیم اوقات', 'Timetable Conflicts & Audit Report')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tri(
                  'د استادانو هممهاله تدریس، ناشوني ساعتونه، ورځني حدود او پاتې ساعتونه چک کوي.',
                  'تداخل زمانی اساتید، ساعات غیرممکن، حدود روزانه و ساعات کمبود را بررسی می‌کند.',
                  'Audits teacher/class double-bookings, unavailability constraints, daily limits, and unscheduled periods.',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunConflictCheck}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tri('بیا کتنه', 'بررسی مجدد', 'Re-Check')}</span>
            </button>
          </div>

          {activeAudit.length === 0 ? (
            <div
              data-testid="conflicts-empty-ok"
              className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-8 text-center"
            >
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
              <div className="text-sm font-bold text-emerald-900">
                {tri('هیڅ ټکر یا ستونزه نشته!', 'هیچ تداخل یا مشکلی وجود ندارد!', 'Zero conflicts detected!')}
              </div>
              <div className="text-xs text-emerald-700 mt-1">
                {tri(
                  'ټول مهالوېش د استادانو، ټولګیو او محدودیتونو له مخې سم دی.',
                  'تمام تقسیم اوقات مطابق محدودیت‌ها تنظیم است.',
                  'All scheduled periods comply with teacher, class, and subject rules.',
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5" data-testid="conflicts-list">
              {activeAudit.map((issue) => (
                <div
                  key={issue.id}
                  className={`flex items-start gap-3 rounded-lg border p-3.5 text-xs ${
                    issue.severity === 'error'
                      ? 'border-rose-200 bg-rose-50/70 border-s-4 border-s-rose-600'
                      : 'border-amber-200 bg-amber-50/70 border-s-4 border-s-amber-500'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      issue.severity === 'error' ? 'text-rose-600' : 'text-amber-600'
                    }`}
                  />
                  <div>
                    <div className="font-bold text-slate-900">{formatConflictTitle(issue.type)}</div>
                    <div className="text-slate-700 mt-0.5">{formatAuditDescription(issue)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: SETTINGS & PERIOD TIMINGS */}
      {tab === 'settings' && settingsDraft && (
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
            <h3 className="text-sm font-semibold text-slate-900">
              {tri('د مهالوېش عمومي او وخت تنظیمات', 'تنظیمات عمومی و اوقات ساعات', 'General & Timing Settings')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Field label={tri('د پیل وخت', 'وقت شروع', 'School Start Time')}>
                {(id) => (
                  <input
                    id={id}
                    type="time"
                    className={`${inputClassName} font-mono-num`}
                    value={settingsDraft.StartTime || '08:00'}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, StartTime: e.target.value })
                    }
                  />
                )}
              </Field>
              <Field label={tri('د هر ساعت موده (دقیقې)', 'مدت هر ساعت (دقیقه)', 'Period Duration (min)')}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={20}
                    max={120}
                    className={`${inputClassName} font-mono-num`}
                    value={settingsDraft.PeriodDuration || 45}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        PeriodDuration: Number(e.target.value) || 45,
                      })
                    }
                  />
                )}
              </Field>
              <Field label={tri('تفریح له کوم ساعت وروسته', 'تفریح بعد از کدام ساعت', 'Break After Period #')}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={0}
                    max={8}
                    className={`${inputClassName} font-mono-num`}
                    value={settingsDraft.BreakAfterPeriod ?? 3}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        BreakAfterPeriod: Number(e.target.value) || 0,
                      })
                    }
                  />
                )}
              </Field>
              <Field label={tri('د تفریح موده (دقیقې)', 'مدت تفریح (دقیقه)', 'Break Duration (min)')}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={0}
                    max={60}
                    className={`${inputClassName} font-mono-num`}
                    value={settingsDraft.BreakDuration ?? 15}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        BreakDuration: Number(e.target.value) || 0,
                      })
                    }
                  />
                )}
              </Field>
              <Field label={tri('د اونۍ تعلیمي ورځې', 'روزهای هفته', 'Days Per Week')}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={1}
                    max={6}
                    className={`${inputClassName} font-mono-num`}
                    value={settingsDraft.DaysPerWeek}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        DaysPerWeek: Math.min(6, Math.max(1, Number(e.target.value) || 6)),
                      })
                    }
                  />
                )}
              </Field>
              <Field label={tri('د ورځې عمومي ساعتونه', 'ساعات پیش‌فرض روزانه', 'Default Periods/Day')}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={1}
                    max={10}
                    className={`${inputClassName} font-mono-num`}
                    value={settingsDraft.PeriodsPerDay}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        PeriodsPerDay: Math.min(10, Math.max(1, Number(e.target.value) || 6)),
                      })
                    }
                  />
                )}
              </Field>
              <Field label={tri('د استاد ورځنی حد', 'حداکثر روزانه استاد', 'Max Teacher Daily')}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={1}
                    max={10}
                    className={`${inputClassName} font-mono-num`}
                    value={settingsDraft.MaxTeacherDailyPeriods}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        MaxTeacherDailyPeriods: Number(e.target.value) || 5,
                      })
                    }
                  />
                )}
              </Field>
              <Field label={tri('د ټولګي ورځنی حد', 'حداکثر روزانه صنف', 'Max Class Daily')}>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={1}
                    max={10}
                    className={`${inputClassName} font-mono-num`}
                    value={settingsDraft.MaxClassDailyPeriods}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        MaxClassDailyPeriods: Number(e.target.value) || 6,
                      })
                    }
                  />
                )}
              </Field>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              {tri('د هرې ورځې درسي ساعتونه', 'تعداد ساعات هر روز', 'Periods Count Per Day')}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {t.days.slice(0, settingsDraft.DaysPerWeek).map((dayName, dayIdx) => (
                <div
                  key={dayIdx}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-center space-y-2"
                >
                  <div className="text-xs font-bold text-teal-800">{dayName}</div>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    aria-label={`${dayName} periods`}
                    className={`${inputClassName} text-center font-mono-num`}
                    value={
                      settingsDraft.PeriodsPerDayMap?.[dayIdx] ?? settingsDraft.PeriodsPerDay
                    }
                    onChange={(e) => {
                      const val = Math.min(10, Math.max(1, Number(e.target.value) || 1));
                      setSettingsDraft({
                        ...settingsDraft,
                        PeriodsPerDayMap: {
                          ...(settingsDraft.PeriodsPerDayMap || {}),
                          [dayIdx]: val,
                        },
                      });
                    }}
                  />
                </div>
              ))}
            </div>

            <div className="pt-2">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                {tri('د ساعتونو او تفریح مهالوېش:', 'تقسیم‌بندی اوقات و تفریح:', 'Calculated Period Schedule:')}
              </div>
              <div className="flex flex-wrap gap-2">
                {computePeriodScheduleTimes({
                  settingsId: settingsDraft.Id,
                  startTime: settingsDraft.StartTime,
                  periodDuration: settingsDraft.PeriodDuration,
                  count: getMaxPeriodsPerDay(settingsDraft),
                  breakAfterPeriod: settingsDraft.BreakAfterPeriod,
                  breakDuration: settingsDraft.BreakDuration,
                }).map((p) => (
                  <React.Fragment key={p.PeriodNumber}>
                    <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
                      <span className="font-bold text-teal-800">P{p.PeriodNumber}</span>{' '}
                      <span dir="ltr" className="font-mono-num text-slate-600 inline-block">
                        {p.StartTime}–{p.EndTime}
                      </span>
                    </div>
                    {p.BreakAfter > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
                        ☕ {tri('تفریح', 'تفریح', 'Break')} {p.BreakAfter}m
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                data-testid="save-tt-settings-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{tri('تنظیمات خوندي کول', 'ذخیره تنظیمات', 'Save Settings')}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 7: VISUAL UNAVAILABLE MATRIX (TEACHER / CLASS / SUBJECT) */}
      {tab === 'constraints' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {tri('ناشوني ساعتونه (په جدول کلیک وکړئ)', 'ساعات غیرممکن (روی خانه کلیک کنید)', 'Unavailable Slots Matrix (Click to Toggle)')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tri(
                  'د استاد، ټولګي یا مضمون لپاره پر هر ساعت کلیک وکړئ ترڅو فعال (✅) یا ناشونی (❌) شي.',
                  'برای استاد، صنف یا مضمون روی هر ساعت کلیک کنید تا موجود (✅) یا غیرممکن (❌) شود.',
                  'Click any period cell for a teacher, class section, or subject to mark it available or unavailable.',
                )}
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
              {(
                [
                  { id: 'teacher', label: tri('استاد', 'استاد', 'Teacher') },
                  { id: 'class', label: tri('ټولګی', 'صنف', 'Class') },
                  { id: 'subject', label: tri('مضمون', 'مضمون', 'Subject') },
                ] as const
              ).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => {
                    setConstraintKind(k.id);
                    setConstraintTargetId('');
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    constraintKind === k.id
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="constraint-target-select" className="block text-[11px] font-semibold text-slate-600 mb-1">
                {constraintKind === 'teacher'
                  ? tri('استاد غوره کړئ', 'انتخاب استاد', 'Select Teacher')
                  : constraintKind === 'class'
                    ? tri('ټولګی غوره کړئ', 'انتخاب صنف', 'Select Class Section')
                    : tri('مضمون غوره کړئ', 'انتخاب مضمون', 'Select Subject')}
              </label>
              <select
                id="constraint-target-select"
                className={selectClassName}
                value={activeConstraintTarget}
                onChange={(e) => setConstraintTargetId(e.target.value)}
              >
                {constraintKind === 'teacher'
                  ? effectiveStaff.map((p) => (
                      <option key={p.Id} value={p.Id}>
                        {p.FirstName} {p.FatherName}
                      </option>
                    ))
                  : constraintKind === 'class'
                    ? yearClassSections.map((cs) => (
                        <option key={cs.Id} value={cs.Id}>
                          {getCsName(cs.Id)}
                        </option>
                      ))
                    : db.subjects.map((s) => (
                        <option key={s.Id} value={s.Id}>
                          {s.Name}
                        </option>
                      ))}
              </select>
            </div>
            <div>
              <label htmlFor="constraint-reason-input" className="block text-[11px] font-semibold text-slate-600 mb-1">
                {tri('علت / یادښت (اختیاري)', 'دلیل / یادداشت (اختیاری)', 'Reason (optional)')}
              </label>
              <input
                id="constraint-reason-input"
                type="text"
                placeholder={tri('لکه: اداري ناسته یا لابراتوار', 'مثلاً: جلسه اداری', 'e.g., Admin meeting')}
                className={inputClassName}
                value={constraintReason}
                onChange={(e) => setConstraintReason(e.target.value)}
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs border-collapse" data-testid="unavailable-matrix">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-3 py-2.5 text-start font-semibold border-e border-slate-200 w-32">
                    {tri('ورځ / ساعت', 'روز / ساعت', 'Day / Period')}
                  </th>
                  {periodList.map((p) => (
                    <th key={p.PeriodNumber} className="px-3 py-2.5 text-center font-semibold border-e border-slate-200">
                      P{p.PeriodNumber}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {t.days.slice(0, settings.DaysPerWeek).map((dayName, dayIdx) => {
                  const dp = getDayPeriodsCount(settings, dayIdx);
                  return (
                    <tr key={dayIdx}>
                      <td className="px-3 py-2.5 font-semibold text-slate-800 bg-slate-50 border-e border-slate-200">
                        {dayName}
                      </td>
                      {periodList.map((p) => {
                        if (p.PeriodNumber > dp) {
                          return (
                            <td
                              key={p.PeriodNumber}
                              className="bg-slate-100 border-e border-slate-200"
                            />
                          );
                        }
                        const blocked = isSlotUnavailable(dayIdx, p.PeriodNumber);
                        return (
                          <td key={p.PeriodNumber} className="p-1 border-e border-slate-200 text-center">
                            <button
                              type="button"
                              onClick={() => toggleConstraintCell(dayIdx, p.PeriodNumber)}
                              aria-label={`${dayName} P${p.PeriodNumber} ${
                                blocked ? 'unavailable' : 'available'
                              }`}
                              className={`w-full rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                                blocked
                                  ? 'bg-rose-100 text-rose-800 border border-rose-300 hover:bg-rose-200'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {blocked ? '❌' : '✅'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span>✅ = {tri('موجود (درسي ساعت امکان لري)', 'موجود (ممکن)', 'Available')}</span>
            <span>❌ = {tri('ناشونی (بند ساعت)', 'غیرممکن', 'Unavailable')}</span>
          </div>
        </div>
      )}

      {/* TAB 8: VERSIONS */}
      {tab === 'versions' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!versionName.trim()) return;
              updateDb((prev) => ({
                ...prev,
                timetableVersions: [
                  ...prev.timetableVersions.map((v) => ({ ...v, IsCurrent: false })),
                  {
                    Id: uid('ttv'),
                    SchoolYearId: activeYearId,
                    VersionName: versionName.trim(),
                    CreatedAt: todayShamsiISO(),
                    CreatedBy: 'admin',
                    IsCurrent: true,
                  },
                ],
              }));
              setVersionName('');
            }}
            className="flex flex-wrap gap-2 max-w-md"
          >
            <input
              placeholder={tri('د نسخې نوم', 'نام نسخه', 'Version Name')}
              className={`${inputClassName} flex-1 min-w-[200px]`}
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              required
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{t.save}</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 text-xs">
            {db.timetableVersions.map((v) => (
              <div key={v.Id} className="py-2.5 flex items-center justify-between gap-2">
                <span className="font-medium text-slate-900">
                  {v.VersionName}{' '}
                  {v.IsCurrent ? (
                    <span className="ms-1.5 rounded bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                      {t.common.active}
                    </span>
                  ) : null}
                </span>
                <span className="font-mono-num text-slate-500">
                  {formatShamsiDate(v.CreatedAt, lang)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SLOT EDIT MODAL */}
      <Modal
        open={!!slotModal}
        onClose={() => setSlotModal(null)}
        title={
          slotModal
            ? `${getCsName(slotModal.classSectionId)} · ${t.days[slotModal.day]} — ${tri('ساعت', 'ساعت', 'Period')} ${slotModal.period}`
            : ''
        }
        size="md"
      >
        <form onSubmit={saveSlot} className="space-y-4">
          {slotConflicts.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="w-4 h-4" />
                <span>{tri('تضاد وموندل شو!', 'تداخل یافت شد!', 'Timetable Conflict Detected')}</span>
              </div>
              {slotConflicts.map((c, idx) => (
                <div key={idx}>
                  {formatConflictTitle(c.type)} ({c.details})
                </div>
              ))}
            </div>
          )}

          <Field label={tri('مضمون', 'مضمون', 'Subject')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={slotForm.SubjectId}
                onChange={(e) => setSlotForm({ ...slotForm, SubjectId: e.target.value })}
              >
                {db.subjects.map((s) => (
                  <option key={s.Id} value={s.Id}>
                    {s.Name}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field label={tri('استاد / مدرس', 'استاد / مدرس', 'Teacher / Mudarris')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={slotForm.PersonnelId}
                onChange={(e) => setSlotForm({ ...slotForm, PersonnelId: e.target.value })}
              >
                {db.personnel.map((p) => (
                  <option key={p.Id} value={p.Id}>
                    {p.FirstName} {p.FatherName}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={clearSlot}
              className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              {t.delete}
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSlotModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
              >
                {t.save}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* FEASIBILITY & GENERATE CONFIRM MODAL */}
      <ConfirmModal
        open={generateModal.open}
        onClose={() => setGenerateModal({ open: false, issues: [] })}
        onConfirm={runGenerateSchedule}
        title={tri('د اتومات مهالوېش جوړول', 'ساخت خودکار تقسیم اوقات', 'Generate Automated Timetable')}
        tone={generateModal.issues.length > 0 ? 'warning' : 'primary'}
        confirmLabel={
          generateModal.issues.length > 0
            ? tri('بیا هم جوړول', 'با این حال بساز', 'Generate Anyway')
            : tri('هو، جوړ یې کړه', 'بله، بساز', 'Generate Now')
        }
        cancelLabel={t.cancel}
        message={
          generateModal.issues.length > 0 ? (
            <div className="space-y-2">
              <div className="font-semibold text-amber-900">
                {tri(
                  'د مهالوېش له جوړولو مخکې لاندې ستونزې وموندل شوې:',
                  'پیش از ساخت تقسیم اوقات مشکلات ذیل یافت شد:',
                  'Potential capacity issues detected before generating:',
                )}
              </div>
              <ul className="list-disc ps-5 space-y-1 text-amber-800">
                {generateModal.issues.map((iss, idx) => (
                  <li key={idx}>{formatFeasibilityMessage(iss)}</li>
                ))}
              </ul>
              <div>
                {tri('آیا غواړئ بیا هم مهالوېش ترتیب شي؟', 'آیا باز هم می‌خواهید ساخته شود؟', 'Do you still want to generate?')}
              </div>
            </div>
          ) : (
            <div>
              {tri(
                `د ${yearClassSections.length} ټولګیو لپاره به ${totalRequiredPeriods} درسي ساعتونه په اتومات ډول پرته له ټکر څخه ترتیب شي. اوسني ساعتونه به نوي شي.`,
                `برای ${yearClassSections.length} صنف تعداد ${totalRequiredPeriods} ساعت درسی بدون تداخل تنظیم خواهد شد.`,
                `${totalRequiredPeriods} lessons across ${yearClassSections.length} classes will be scheduled automatically without conflicts.`,
              )}
            </div>
          )
        }
      />

      {/* CLEAR CONFIRM MODAL */}
      <ConfirmModal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        onConfirm={handleClearTimetable}
        title={tri('د مهالوېش پاکول', 'پاک کردن تقسیم اوقات', 'Clear Timetable')}
        tone="danger"
        confirmLabel={tri('هو، پاک یې کړه', 'بله، پاک کن', 'Clear Timetable')}
        cancelLabel={t.cancel}
        message={tri(
          'آیا ډاډه یاست چې د دې تعلیمي کال ټول مهالوېش پاک کړئ؟',
          'آیا مطمئن هستید که تمام تقسیم اوقات این سال را پاک کنید؟',
          'Are you sure you want to clear all timetable entries for this school year?',
        )}
      />

      {/* LANDSCAPE BULK PRINT PORTAL */}
      <TimetableBulkPrintPortal
        open={bulkPrintState.open}
        mode={bulkPrintState.mode}
        perPage={bulkPrintState.perPage}
        schoolName={db.schools[0]?.Name || t.appName}
        yearName={db.schoolYears.find((y) => y.Id === activeYearId)?.YearName || ''}
        settings={settings}
        periods={periodList}
        entries={yearEntries}
        classSections={yearClassSections}
        classes={db.classes}
        sections={db.sections}
        subjects={db.subjects}
        personnel={db.personnel}
      />

      {/* SINGLE-PAGE MASTER TIMETABLE PRINT PORTAL */}
      <TimetableSinglePagePrintPortal
        open={singlePagePrintOpen}
        schoolName={db.schools[0]?.Name || t.appName}
        yearName={db.schoolYears.find((y) => y.Id === activeYearId)?.YearName || ''}
        settings={settings}
        periods={periodList}
        entries={yearEntries}
        classSections={yearClassSections}
        classes={db.classes}
        sections={db.sections}
        subjects={db.subjects}
        personnel={db.personnel}
      />
    </div>
  );
};
