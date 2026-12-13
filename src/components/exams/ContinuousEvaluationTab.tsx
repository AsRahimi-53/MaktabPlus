import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Edit2,
  ListChecks,
  Lock,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { uid, useDatabase } from '../../context/DatabaseContext';
import { useI18n } from '../../context/I18nContext';
import {
  Field,
  inputClassName,
  selectInlineClassName,
} from '../common/FormField';
import { ShamsiDateInput } from '../common/ShamsiDateInput';
import { ConfirmModal, Modal } from '../common/Modal';
import { EmptyState, StatusText } from '../common/StatusText';
import { ExportButtons } from '../common/ExportButtons';
import { EvaluationReportPrintPortal } from './EvaluationReportPrintPortal';
import {
  applyEvaluationChecklistBatch,
  buildEvaluationChecklistReport,
  deleteStudentEvaluationByManager,
  getEvaluationChecklistCounts,
  updateStudentEvaluationByManager,
  type EvaluationChecklistDraftInput,
} from '../../logic/evaluations';
import { formatClassSectionLabel } from '../../logic/classLabels';
import { canMutateModule, isClassSectionAllowedForUser } from '../../logic/permissions';
import {
  formatShamsiDate,
  getShamsiMonths,
  parseDateParts,
  todayShamsiDateTimeISO,
  todayShamsiISO,
  toLocalDigits,
} from '../../utils/date';
import type { StudentEvaluationRecord } from '../../types/schema';

type EvalSubTab = 'entry' | 'report' | 'archive';

interface ChecklistRowDraft {
  assessmentDone: boolean;
  classActivityDone: boolean;
  homeworkDone: boolean;
  notes: string;
}

export const ContinuousEvaluationTab: React.FC = () => {
  const { db, activeYearId, currentUser, userAccess, updateDb } = useDatabase();
  const { lang, t, tri } = useI18n();

  const isManager = userAccess.isFullAdmin;
  const canSubmitNew = canMutateModule(userAccess, 'exams', 'create');

  const [subTab, setSubTab] = useState<EvalSubTab>('entry');

  // Entry state
  const [selectedCsId, setSelectedCsId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [evalDate, setEvalDate] = useState(todayShamsiISO());
  const [evalTitle, setEvalTitle] = useState(
    tri('ورځنۍ ارزونه', 'ارزیابی روزانه', 'Daily Assessment'),
  );
  const [drafts, setDrafts] = useState<Record<string, ChecklistRowDraft>>({});
  const [saveBanner, setSaveBanner] = useState<string | null>(null);

  // Report state
  const initialParts = parseDateParts(evalDate) || { year: 1405, month: 1, day: 1 };
  const [reportPeriod, setReportPeriod] = useState<'month' | 'year'>('month');
  const [reportYearNum, setReportYearNum] = useState<number>(initialParts.year);
  const [reportMonthNum, setReportMonthNum] = useState<number>(initialParts.month);
  const [reportCsFilter, setReportCsFilter] = useState<string>('ALL');
  const [reportSubFilter, setReportSubFilter] = useState<string>('ALL');
  const [printingReportOpen, setPrintingReportOpen] = useState(false);

  // Archive filters
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveCsFilter, setArchiveCsFilter] = useState('ALL');
  const [archiveSubFilter, setArchiveSubFilter] = useState('ALL');

  // Manager-only edit & delete modal state
  const [editingRecord, setEditingRecord] = useState<StudentEvaluationRecord | null>(null);
  const [editForm, setEditForm] = useState({
    date: '',
    title: '',
    assessmentDone: false,
    classActivityDone: false,
    homeworkDone: false,
    notes: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<StudentEvaluationRecord | null>(null);

  useEffect(() => {
    if (!printingReportOpen || typeof window === 'undefined') return;
    document.body.dataset.printEvalReport = 'true';
    const clear = () => {
      delete document.body.dataset.printEvalReport;
      setPrintingReportOpen(false);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (typeof window.print === 'function') window.print();
        timer = setTimeout(clear, 1400);
      });
    });
    window.addEventListener('afterprint', clear);
    return () => {
      window.cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      window.removeEventListener('afterprint', clear);
      delete document.body.dataset.printEvalReport;
    };
  }, [printingReportOpen]);

  const yearClassSections = useMemo(
    () =>
      (db?.classSections.filter((cs) => cs.SchoolYearId === activeYearId) || []).filter((cs) =>
        isClassSectionAllowedForUser(userAccess, cs.Id),
      ),
    [db?.classSections, activeYearId, userAccess],
  );

  const effectiveCsId = yearClassSections.some((cs) => cs.Id === selectedCsId) ? selectedCsId : '';

  const classSubjects = useMemo(() => {
    if (!db || !effectiveCsId) return [];
    const subIds = new Set<string>();
    for (const cs of db.classSubjects) {
      if (cs.ClassSectionId === effectiveCsId) subIds.add(cs.SubjectId);
    }
    const matched = db.subjects.filter((s) => subIds.has(s.Id));
    return matched.length > 0 ? matched : db.subjects.filter((s) => s.IsActive);
  }, [db, effectiveCsId]);

  const effectiveSubjectId =
    effectiveCsId && classSubjects.some((s) => s.Id === selectedSubjectId)
      ? selectedSubjectId
      : '';

  const reportMonthPrefix = `${String(reportYearNum).padStart(4, '0')}-${String(
    reportMonthNum,
  ).padStart(2, '0')}`;

  const checklistReport = useMemo(() => {
    if (!db) return null;
    return buildEvaluationChecklistReport(db, activeYearId, {
      period: reportPeriod,
      monthPrefix: reportPeriod === 'month' ? reportMonthPrefix : undefined,
      classSectionId: reportCsFilter,
      subjectId: reportSubFilter,
      access: userAccess,
    });
  }, [db, activeYearId, reportPeriod, reportMonthPrefix, reportCsFilter, reportSubFilter, userAccess]);

  if (!db) return null;

  const school = db.schools[0];
  const activeYearName = db.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '';
  const monthsList = getShamsiMonths(lang);

  const getCsLabel = (csId: string) => {
    const cs = db.classSections.find((c) => c.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections);
  };

  const enrolledIds = effectiveCsId
    ? new Set(
        db.studentEnrollments
          .filter(
            (e) =>
              e.SchoolYearId === activeYearId &&
              e.ClassSectionId === effectiveCsId &&
              e.Status !== 'Withdrawn',
          )
          .map((e) => e.StudentId),
      )
    : new Set<string>();

  const targetStudents = db.students
    .filter((st) => enrolledIds.has(st.Id))
    .sort((a, b) => a.StudentCode.localeCompare(b.StudentCode));

  const allEvaluations = db.studentEvaluations || [];
  const normTitleKey = evalTitle.trim().toLowerCase();

  const findExistingRowForEntry = (studentId: string) => {
    if (!effectiveCsId || !effectiveSubjectId || !normTitleKey) return undefined;
    return allEvaluations.find(
      (rec) =>
        rec.SchoolYearId === activeYearId &&
        rec.ClassSectionId === effectiveCsId &&
        rec.SubjectId === effectiveSubjectId &&
        rec.StudentId === studentId &&
        rec.Date === evalDate &&
        rec.Title.trim().toLowerCase() === normTitleKey,
    );
  };

  const makeDraftKey = (studentId: string) =>
    `${effectiveCsId}::${effectiveSubjectId}::${evalDate}::${normTitleKey}::${studentId}`;

  const getRowState = (studentId: string) => {
    const existing = findExistingRowForEntry(studentId);
    const lockedForUser = Boolean(existing?.IsLocked && !isManager);
    const edit = drafts[makeDraftKey(studentId)];
    const existingCounts = existing ? getEvaluationChecklistCounts(existing) : null;

    const assessmentDone = lockedForUser
      ? existingCounts!.assessmentDone
      : edit
        ? edit.assessmentDone
        : existingCounts
          ? existingCounts.assessmentDone
          : false;
    const classActivityDone = lockedForUser
      ? existingCounts!.classActivityDone
      : edit
        ? edit.classActivityDone
        : existingCounts
          ? existingCounts.classActivityDone
          : false;
    const homeworkDone = lockedForUser
      ? existingCounts!.homeworkDone
      : edit
        ? edit.homeworkDone
        : existingCounts
          ? existingCounts.homeworkDone
          : false;
    const notes = lockedForUser
      ? existing!.Notes
      : edit
        ? edit.notes
        : existing
          ? existing.Notes
          : '';

    const checksDone =
      (assessmentDone ? 1 : 0) + (classActivityDone ? 1 : 0) + (homeworkDone ? 1 : 0);
    const percentage = Math.round((checksDone / 3) * 1000) / 10;

    return {
      existing,
      lockedForUser,
      assessmentDone,
      classActivityDone,
      homeworkDone,
      notes,
      checksDone,
      percentage,
    };
  };

  const toggleRowCheck = (
    studentId: string,
    field: 'assessmentDone' | 'classActivityDone' | 'homeworkDone',
    checked: boolean,
  ) => {
    if (!effectiveCsId || !effectiveSubjectId || !canSubmitNew) return;
    setSaveBanner(null);
    const cur = getRowState(studentId);
    if (cur.lockedForUser) return;

    setDrafts((prev) => ({
      ...prev,
      [makeDraftKey(studentId)]: {
        assessmentDone: field === 'assessmentDone' ? checked : cur.assessmentDone,
        classActivityDone: field === 'classActivityDone' ? checked : cur.classActivityDone,
        homeworkDone: field === 'homeworkDone' ? checked : cur.homeworkDone,
        notes: cur.notes,
      },
    }));
  };

  const updateRowNotes = (studentId: string, notesVal: string) => {
    if (!effectiveCsId || !effectiveSubjectId || !canSubmitNew) return;
    setSaveBanner(null);
    const cur = getRowState(studentId);
    if (cur.lockedForUser) return;

    setDrafts((prev) => ({
      ...prev,
      [makeDraftKey(studentId)]: {
        assessmentDone: cur.assessmentDone,
        classActivityDone: cur.classActivityDone,
        homeworkDone: cur.homeworkDone,
        notes: notesVal,
      },
    }));
  };

  const toggleAllColumn = (field: 'assessmentDone' | 'classActivityDone' | 'homeworkDone') => {
    if (!effectiveCsId || !effectiveSubjectId || !canSubmitNew) return;
    setSaveBanner(null);
    const unlockedStudents = targetStudents.filter((st) => !getRowState(st.Id).lockedForUser);
    if (unlockedStudents.length === 0) return;

    const allCurrentlyChecked = unlockedStudents.every((st) => getRowState(st.Id)[field]);
    const nextVal = !allCurrentlyChecked;

    setDrafts((prev) => {
      const next = { ...prev };
      for (const st of unlockedStudents) {
        const cur = getRowState(st.Id);
        next[makeDraftKey(st.Id)] = {
          assessmentDone: field === 'assessmentDone' ? nextVal : cur.assessmentDone,
          classActivityDone: field === 'classActivityDone' ? nextVal : cur.classActivityDone,
          homeworkDone: field === 'homeworkDone' ? nextVal : cur.homeworkDone,
          notes: cur.notes,
        };
      }
      return next;
    });
  };

  const readyDrafts: Record<string, EvaluationChecklistDraftInput> = {};
  if (effectiveCsId && effectiveSubjectId && normTitleKey) {
    for (const st of targetStudents) {
      const stRow = getRowState(st.Id);
      if (!stRow.lockedForUser) {
        readyDrafts[st.Id] = {
          assessmentDone: stRow.assessmentDone,
          classActivityDone: stRow.classActivityDone,
          homeworkDone: stRow.homeworkDone,
          notes: stRow.notes,
        };
      }
    }
  }
  const readyCount = Object.keys(readyDrafts).length;

  const handleBatchSubmit = () => {
    if (!canSubmitNew || !effectiveCsId || !effectiveSubjectId || !evalTitle.trim() || readyCount === 0) {
      return;
    }
    const now = todayShamsiDateTimeISO();
    const subjectName = db.subjects.find((s) => s.Id === effectiveSubjectId)?.Name || '';
    const classLabel = getCsLabel(effectiveCsId);

    const ok = updateDb(
      (prev) =>
        applyEvaluationChecklistBatch(prev, {
          schoolYearId: activeYearId,
          classSectionId: effectiveCsId,
          subjectId: effectiveSubjectId,
          date: evalDate,
          title: evalTitle,
          studentDrafts: readyDrafts,
          recordedByUserId: currentUser?.Id || 'usr-1',
          recordedByName: currentUser?.Username || 'admin',
          submittedAt: now,
          isManager,
          idFactory: uid,
        }).nextDb,
      {
        action: 'EVALUATION_CREATE',
        module: 'Evaluations',
        recordId: `${effectiveCsId}:${effectiveSubjectId}:${evalDate}`,
        details: `Submitted checklist evaluation "${evalTitle.trim()}" for ${classLabel} — ${subjectName} (${readyCount} students)`,
        batchScope: {
          kind: 'continuous_eval',
          schoolYearId: activeYearId,
          classSectionId: effectiveCsId,
          date: evalDate,
        },
      },
    );

    if (ok) {
      const prefix = `${effectiveCsId}::${effectiveSubjectId}::${evalDate}::${normTitleKey}::`;
      setDrafts((prev) => {
        const next: Record<string, ChecklistRowDraft> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (!k.startsWith(prefix)) next[k] = v;
        }
        return next;
      });
      setSaveBanner(
        tri(
          `د «${evalTitle.trim()}» ارزونه، صنفي فعالیت او کورنۍ دندې ټک مارک ثبت او قلف شو (${readyCount} زده‌کوونکي).`,
          `تیک مارک ارزیابی، فعالیت صنفی و کارخانگی «${evalTitle.trim()}» ثبت و قفل گردید (${readyCount} شاگرد).`,
          `Saved and locked "${evalTitle.trim()}" checklist for ${readyCount} students.`,
        ),
      );
    }
  };

  const openManagerEdit = (rec: StudentEvaluationRecord) => {
    if (!isManager) return;
    const counts = getEvaluationChecklistCounts(rec);
    setEditingRecord(rec);
    setEditForm({
      date: rec.Date,
      title: rec.Title,
      assessmentDone: counts.assessmentDone,
      classActivityDone: counts.classActivityDone,
      homeworkDone: counts.homeworkDone,
      notes: rec.Notes || '',
    });
  };

  const handleSaveManagerEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !isManager) return;
    const now = todayShamsiDateTimeISO();
    const ok = updateDb(
      (prev) => {
        const res = updateStudentEvaluationByManager(prev, {
          recordId: editingRecord.Id,
          isManager,
          managerName: currentUser?.Username || 'admin',
          updatedAt: now,
          patch: {
            date: editForm.date,
            title: editForm.title,
            assessmentDone: editForm.assessmentDone,
            classActivityDone: editForm.classActivityDone,
            homeworkDone: editForm.homeworkDone,
            notes: editForm.notes,
          },
        });
        return res.ok ? res.nextDb : prev;
      },
      {
        action: 'EVALUATION_UPDATE',
        module: 'Evaluations',
        recordId: editingRecord.Id,
        details: `Manager updated checklist evaluation ${editingRecord.Id} (${editForm.title})`,
      },
    );
    if (ok) {
      setEditingRecord(null);
    }
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget || !isManager) return;
    updateDb(
      (prev) => {
        const res = deleteStudentEvaluationByManager(prev, {
          recordId: deleteTarget.Id,
          isManager,
        });
        return res.ok ? res.nextDb : prev;
      },
      {
        action: 'EVALUATION_DELETE',
        module: 'Evaluations',
        recordId: deleteTarget.Id,
        details: `Manager deleted evaluation ${deleteTarget.Title} for student ${deleteTarget.StudentId}`,
      },
    );
    setDeleteTarget(null);
  };

  const yearEvaluations = allEvaluations.filter(
    (rec) => !rec.SchoolYearId || rec.SchoolYearId === activeYearId,
  );
  const q = archiveSearch.trim().toLowerCase();
  const filteredArchive = yearEvaluations
    .filter((rec) => {
      if (!isClassSectionAllowedForUser(userAccess, rec.ClassSectionId)) return false;
      if (archiveCsFilter !== 'ALL' && rec.ClassSectionId !== archiveCsFilter) return false;
      if (archiveSubFilter !== 'ALL' && rec.SubjectId !== archiveSubFilter) return false;
      if (!q) return true;
      const stu = db.students.find((s) => s.Id === rec.StudentId);
      const sub = db.subjects.find((s) => s.Id === rec.SubjectId);
      return (
        rec.Title.toLowerCase().includes(q) ||
        (stu && `${stu.FirstName} ${stu.FatherName} ${stu.StudentCode}`.toLowerCase().includes(q)) ||
        (sub && sub.Name.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (a.Date !== b.Date) return b.Date.localeCompare(a.Date);
      return b.SubmittedAt.localeCompare(a.SubmittedAt);
    });

  const archiveExportHeaders = [
    t.date,
    tri('عنوان / موضوع', 'عنوان / موضوع', 'Title'),
    t.code,
    t.name,
    tri('ټولګی', 'صنف', 'Class'),
    tri('مضمون', 'مضمون', 'Subject'),
    tri('ارزونه', 'ارزیابی', 'Assessment'),
    tri('صنفي فعالیت', 'فعالیت صنفی', 'Class Activity'),
    tri('کورنۍ دنده', 'کارخانگی', 'Homework'),
    tri('مجموع ✓', 'مجموع ✓', 'Ticks'),
    tri('ثبت کوونکی', 'ثبت‌کننده', 'Recorded By'),
  ];

  const archiveExportRows = filteredArchive.map((rec) => {
    const stu = db.students.find((s) => s.Id === rec.StudentId);
    const sub = db.subjects.find((s) => s.Id === rec.SubjectId);
    const counts = getEvaluationChecklistCounts(rec);
    return [
      formatShamsiDate(rec.Date, lang),
      rec.Title,
      stu?.StudentCode || '',
      stu ? `${stu.FirstName} ${stu.FatherName}` : rec.StudentId,
      getCsLabel(rec.ClassSectionId),
      sub?.Name || rec.SubjectId,
      counts.assessmentDone ? '✓' : '—',
      counts.classActivityDone ? '✓' : '—',
      counts.homeworkDone ? '✓' : '—',
      `${counts.checksDone}/3 (${counts.percentage}%)`,
      rec.RecordedByName,
    ];
  });

  const reportPeriodLabel =
    reportPeriod === 'year'
      ? tri(`ټول کال (${activeYearName || reportYearNum})`, `کل سال (${activeYearName || reportYearNum})`, `Full Year (${activeYearName || reportYearNum})`)
      : `${monthsList[reportMonthNum - 1] || reportMonthNum} ${
          lang === 'en' ? reportYearNum : toLocalDigits(reportYearNum, lang)
        }`;
  const reportScopeLabel =
    reportCsFilter === 'ALL'
      ? tri('ټول ټولګي', 'همه صنوف', 'All Classes')
      : getCsLabel(reportCsFilter);
  const reportSubjectLabel =
    reportSubFilter === 'ALL'
      ? tri('ټول مضامین', 'همه مضامین', 'All Subjects')
      : db.subjects.find((s) => s.Id === reportSubFilter)?.Name || reportSubFilter;

  const reportExportHeaders = [
    t.code,
    t.name,
    tri('ټولګی', 'صنف', 'Class'),
    tri('د انتخاب شمېر', 'تعداد انتخاب', 'Sessions'),
    tri('ارزونه ✓', 'ارزیابی ✓', 'Assess ✓'),
    tri('صنفي فعالیت ✓', 'فعالیت صنفی ✓', 'Activity ✓'),
    tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'Homework ✓'),
    tri('مجموع ✓', 'مجموع ✓', 'Total ✓'),
    tri('اوسط٪', 'اوسط٪', 'Average %'),
  ];

  const reportExportRows = (checklistReport?.studentRows || []).map((r) => [
    r.studentCode,
    r.fullName,
    r.classLabel,
    r.sessionsCount,
    r.assessmentsDone,
    r.activitiesDone,
    r.homeworkDone,
    `${r.totalTicks}/${r.maxPossibleTicks}`,
    `${r.averagePercentage}%`,
  ]);

  return (
    <div className="space-y-4" data-testid="continuous-evaluation-tab">
      {/* Governance / Lock Rule Notice */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
          isManager
            ? 'border-teal-200 bg-teal-50/70 text-teal-950'
            : 'border-amber-200 bg-amber-50/70 text-amber-950'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {isManager ? (
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
          ) : (
            <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="font-semibold">
              {isManager
                ? tri(
                    'د ارزونې، صنفي فعالیت او کورنۍ دندې ټک مارک مدیریت (د مدیر بشپړ صلاحیت)',
                    'مدیریت تیک مارک ارزیابی، فعالیت صنفی و کارخانگی (صلاحیت کامل مدیر)',
                    'Checklist Evaluation Management (Manager Full Control)',
                  )
                : tri(
                    'د ټک مارک ثبت او قلف قانون (د ښوونکي حالت)',
                    'قانون ثبت تیک مارک و قفل (حالت استاد)',
                    'Checklist Submit-Lock Rule (Teacher Mode)',
                  )}
            </div>
            <p className="mt-0.5 text-[11px] opacity-90">
              {isManager
                ? tri(
                    'د ټولګي او مضمون له انتخاب وروسته د زده‌کوونکو په لیست کې ارزونه، صنفي فعالیت او کورنۍ دنده ټک مارک (✓) کړئ. ثبت شوې پایلې هم قلف کیږي او یوازې مدیر پکې بدلون راوستلی شي.',
                    'پس از انتخاب صنف و مضمون، ارزیابی، فعالیت صنفی و کارخانگی را برای شاگردان تیک مارک (✓) کنید. موارد ثبت‌شده قفل می‌شود و فقط مدیر می‌تواند ویرایش یا حذف کند.',
                    'Select a class and subject to tick Assessment, Class Activity, and Homework (✓) for students. Saved records lock automatically and only the Manager can edit or delete them.',
                  )
                : tri(
                    'ښوونکي کولی شي د هر ټولګي او مضمون لپاره ارزونه، صنفي فعالیت او کورنۍ دنده ټک مارک (✓) کړي، خو له ثبت وروسته سمدستي قلف کیږي او یوازې مدیر پکې بدلون راوستلی شي.',
                    'استادان می‌توانند ارزیابی، فعالیت صنفی و کارخانگی را تیک مارک (✓) کنند، اما پس از ثبت فوراً قفل می‌شود و فقط مدیر می‌تواند تغییر بدهد.',
                    'Teachers can tick checklists per class and subject, but saved rows lock immediately and can only be modified by the Manager.',
                  )}
            </p>
          </div>
        </div>

        {/* Sub-Tabs Switcher */}
        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 text-xs">
          <button
            type="button"
            data-testid="eval-subtab-entry"
            onClick={() => setSubTab('entry')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
              subTab === 'entry'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>{tri('ټک مارک ثبت', 'ثبت تیک مارک', 'Checklist Entry')}</span>
          </button>
          <button
            type="button"
            data-testid="eval-subtab-report"
            onClick={() => setSubTab('report')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
              subTab === 'report'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{tri('میاشتنی او کلنی راپور', 'گزارش ماهانه و سالانه', 'Monthly & Annual Report')}</span>
          </button>
          <button
            type="button"
            data-testid="eval-subtab-archive"
            onClick={() => setSubTab('archive')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
              subTab === 'archive'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>
              {tri('ثبت شوي ریکارډونه', 'سوابق ثبت‌شده', 'Saved Records')} ({yearEvaluations.length})
            </span>
          </button>
        </div>
      </div>

      {saveBanner && (
        <div
          role="status"
          data-testid="continuous-eval-save-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950"
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{saveBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveBanner(null)}
            className="text-[11px] font-medium text-emerald-800 hover:underline cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      )}

      {/* SUB-TAB 1: TICK-MARK CHECKLIST ENTRY */}
      {subTab === 'entry' && (
        <div
          className="rounded-xl border border-slate-200 bg-white p-4 space-y-4"
          data-testid="continuous-eval-entry-card"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="eval-class-section" className="text-[11px] font-semibold text-slate-700">
                {tri('۱. ټولګی او شعبه', '۱. صنف و شعبه', '1. Class Section')}
              </label>
              <select
                id="eval-class-section"
                data-testid="eval-class-select"
                value={effectiveCsId}
                onChange={(e) => {
                  setSaveBanner(null);
                  setSelectedCsId(e.target.value);
                  setSelectedSubjectId('');
                }}
                className={`${selectInlineClassName} w-full`}
              >
                <option value="">
                  {tri('— ټولګی انتخاب کړئ —', '— صنف را انتخاب کنید —', '— Select Class —')}
                </option>
                {yearClassSections.map((cs) => (
                  <option key={cs.Id} value={cs.Id}>
                    {getCsLabel(cs.Id)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="eval-subject" className="text-[11px] font-semibold text-slate-700">
                {tri('۲. مضمون', '۲. مضمون', '2. Subject')}
              </label>
              <select
                id="eval-subject"
                data-testid="eval-subject-select"
                disabled={!effectiveCsId}
                value={effectiveSubjectId}
                onChange={(e) => {
                  setSaveBanner(null);
                  setSelectedSubjectId(e.target.value);
                }}
                className={`${selectInlineClassName} w-full disabled:bg-slate-100 disabled:text-slate-400`}
              >
                <option value="">
                  {tri('— مضمون انتخاب کړئ —', '— مضمون را انتخاب کنید —', '— Select Subject —')}
                </option>
                {classSubjects.map((sub) => (
                  <option key={sub.Id} value={sub.Id}>
                    {sub.Name} ({sub.Code})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="eval-date" className="text-[11px] font-semibold text-slate-700">
                {tri('۳. نېټه', '۳. تاریخ', '3. Date')}
              </label>
              <ShamsiDateInput
                id="eval-date"
                value={evalDate}
                onChange={(val) => {
                  setSaveBanner(null);
                  setEvalDate(val);
                }}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="eval-title" className="text-[11px] font-semibold text-slate-700">
                {tri('۴. د جلسې / موضوع عنوان', '۴. عنوان جلسه / موضوع', '4. Session Title')}
              </label>
              <input
                id="eval-title"
                data-testid="eval-title-input"
                type="text"
                value={evalTitle}
                onChange={(e) => {
                  setSaveBanner(null);
                  setEvalTitle(e.target.value);
                }}
                className={inputClassName}
                placeholder={tri('د بېلګې په توګه: لومړۍ جلسه', 'مثلاً: جلسه اول', 'e.g. Lesson 1')}
              />
            </div>
          </div>

          {!effectiveCsId || !effectiveSubjectId ? (
            <EmptyState
              title={tri(
                'د زده‌کوونکو د لیست د راوستلو او ټک مارک ورکولو لپاره پورته ټولګی او مضمون انتخاب کړئ.',
                'برای نمایش لست شاگردان و ثبت تیک مارک، صنف و مضمون را از بالا انتخاب کنید.',
                'Select a class section and subject above to display students and tick checklists.',
              )}
            />
          ) : targetStudents.length === 0 ? (
            <EmptyState
              title={tri(
                'په دې ټولګي کې هیڅ زده‌کوونکی نشته.',
                'هیچ شاگردی در این صنف شامل نیست.',
                'No students enrolled in this class section.',
              )}
            />
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-2.5 text-start font-semibold">{t.code}</th>
                      <th className="px-2.5 py-2.5 text-start font-semibold">{t.name}</th>
                      <th className="px-2 py-2 text-center font-semibold">
                        <div className="flex flex-col items-center gap-1">
                          <span>{tri('ارزونه', 'ارزیابی', 'Assessment')}</span>
                          {canSubmitNew && (
                            <button
                              type="button"
                              data-testid="eval-toggle-all-assessment"
                              onClick={() => toggleAllColumn('assessmentDone')}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-teal-800 hover:bg-teal-50 cursor-pointer"
                            >
                              <Check className="w-2.5 h-2.5" />
                              <span>{tri('ټول', 'همه', 'All')}</span>
                            </button>
                          )}
                        </div>
                      </th>
                      <th className="px-2 py-2 text-center font-semibold">
                        <div className="flex flex-col items-center gap-1">
                          <span>{tri('صنفي فعالیت', 'فعالیت صنفی', 'Class Activity')}</span>
                          {canSubmitNew && (
                            <button
                              type="button"
                              data-testid="eval-toggle-all-activity"
                              onClick={() => toggleAllColumn('classActivityDone')}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-teal-800 hover:bg-teal-50 cursor-pointer"
                            >
                              <Check className="w-2.5 h-2.5" />
                              <span>{tri('ټول', 'همه', 'All')}</span>
                            </button>
                          )}
                        </div>
                      </th>
                      <th className="px-2 py-2 text-center font-semibold">
                        <div className="flex flex-col items-center gap-1">
                          <span>{tri('کورنۍ دنده', 'کارخانگی', 'Homework')}</span>
                          {canSubmitNew && (
                            <button
                              type="button"
                              data-testid="eval-toggle-all-homework"
                              onClick={() => toggleAllColumn('homeworkDone')}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-teal-800 hover:bg-teal-50 cursor-pointer"
                            >
                              <Check className="w-2.5 h-2.5" />
                              <span>{tri('ټول', 'همه', 'All')}</span>
                            </button>
                          )}
                        </div>
                      </th>
                      <th className="px-2 py-2.5 text-start font-semibold">
                        {tri('یادونه / ملاحظات', 'ملاحظات', 'Notes')}
                      </th>
                      <th className="px-2.5 py-2.5 text-center font-semibold">
                        {tri('مجموع ✓', 'مجموع ✓', 'Ticks')}
                      </th>
                      <th className="px-2.5 py-2.5 text-start font-semibold">{t.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {targetStudents.map((st) => {
                      const row = getRowState(st.Id);
                      const fullName = `${st.FirstName} ${st.FatherName}`;
                      return (
                        <tr
                          key={st.Id}
                          data-testid={`eval-entry-row-${st.Id}`}
                          className={row.lockedForUser ? 'bg-slate-50/80' : 'hover:bg-slate-50/50'}
                        >
                          <td className="px-2.5 py-2 font-mono-num text-slate-600 tabular-nums">
                            {st.StudentCode}
                          </td>
                          <td className="px-2.5 py-2 font-medium text-slate-900 whitespace-nowrap">
                            {fullName}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <label className="inline-flex items-center justify-center p-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={row.assessmentDone}
                                disabled={row.lockedForUser || !canSubmitNew}
                                data-testid={`eval-check-assessment-${st.Id}`}
                                aria-label={`${fullName} - ${tri('ارزونه', 'ارزیابی', 'Assessment')}`}
                                onChange={(e) =>
                                  toggleRowCheck(st.Id, 'assessmentDone', e.target.checked)
                                }
                                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 accent-teal-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                              />
                            </label>
                          </td>
                          <td className="px-2 py-2 text-center">
                            <label className="inline-flex items-center justify-center p-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={row.classActivityDone}
                                disabled={row.lockedForUser || !canSubmitNew}
                                data-testid={`eval-check-activity-${st.Id}`}
                                aria-label={`${fullName} - ${tri('صنفي فعالیت', 'فعالیت صنفی', 'Class Activity')}`}
                                onChange={(e) =>
                                  toggleRowCheck(st.Id, 'classActivityDone', e.target.checked)
                                }
                                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 accent-teal-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                              />
                            </label>
                          </td>
                          <td className="px-2 py-2 text-center">
                            <label className="inline-flex items-center justify-center p-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={row.homeworkDone}
                                disabled={row.lockedForUser || !canSubmitNew}
                                data-testid={`eval-check-homework-${st.Id}`}
                                aria-label={`${fullName} - ${tri('کورنۍ دنده', 'کارخانگی', 'Homework')}`}
                                onChange={(e) =>
                                  toggleRowCheck(st.Id, 'homeworkDone', e.target.checked)
                                }
                                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 accent-teal-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                              />
                            </label>
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="text"
                              disabled={row.lockedForUser || !canSubmitNew}
                              data-testid={`eval-input-notes-${st.Id}`}
                              value={row.notes}
                              onChange={(e) => updateRowNotes(st.Id, e.target.value)}
                              placeholder="—"
                              className="w-36 rounded border border-slate-200 px-2 py-1 text-xs disabled:bg-slate-100 disabled:text-slate-500"
                            />
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-num font-bold text-slate-900 tabular-nums">
                            {row.checksDone}/3 ({row.percentage}%)
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            {row.lockedForUser ? (
                              <span className="inline-flex items-center gap-1 rounded bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                <Lock className="w-3 h-3 text-slate-600" />
                                {tri('قلف شوی', 'قفل‌شده', 'Locked')}
                              </span>
                            ) : row.existing ? (
                              <StatusText
                                label={tri('ثبت شوی (مدیر سمولی شي)', 'ثبت‌شده (قابل ویرایش مدیر)', 'Saved (Manager Editable)')}
                                tone="success"
                              />
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {tri('د ثبت لپاره چمتو', 'آماده ثبت', 'Ready')}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {canSubmitNew && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500">
                    {tri(
                      `چمتو زده‌کوونکي: ${readyCount} (د مضمون دا جلسه به په راپور کې حساب شي)`,
                      `شاگردان آماده ثبت: ${readyCount} (این جلسه در گزارش مضمون محاسبه می‌شود)`,
                      `Ready students: ${readyCount} (this subject session counts in reports)`,
                    )}
                  </span>
                  <button
                    type="button"
                    data-testid="save-continuous-eval-btn"
                    disabled={readyCount === 0 || !evalTitle.trim()}
                    onClick={handleBatchSubmit}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {tri(
                        'ټک مارک ثبت او قلف کړئ',
                        'ثبت و قفل تیک مارک',
                        'Save & Lock Checklist',
                      )}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: MONTHLY & ANNUAL REPORT BY CLASS & SUBJECT */}
      {subTab === 'report' && checklistReport && (
        <div className="space-y-4" data-testid="continuous-eval-report-view">
          {/* Filters + Export Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  data-testid="eval-report-period-month"
                  onClick={() => setReportPeriod('month')}
                  className={`rounded-md px-3 py-1 font-medium cursor-pointer transition-colors ${
                    reportPeriod === 'month'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tri('د میاشتې راپور', 'گزارش ماهانه', 'Monthly Report')}
                </button>
                <button
                  type="button"
                  data-testid="eval-report-period-year"
                  onClick={() => setReportPeriod('year')}
                  className={`rounded-md px-3 py-1 font-medium cursor-pointer transition-colors ${
                    reportPeriod === 'year'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tri('د کال راپور', 'گزارش سالانه', 'Annual Report')}
                </button>
              </div>

              {reportPeriod === 'month' && (
                <div className="inline-flex items-center gap-1.5">
                  <select
                    aria-label={tri('کال', 'سال', 'Year')}
                    data-testid="eval-report-year-select"
                    value={reportYearNum}
                    onChange={(e) => setReportYearNum(Number(e.target.value))}
                    className={selectInlineClassName}
                  >
                    {Array.from({ length: 16 }, (_, idx) => 1395 + idx).map((yr) => (
                      <option key={yr} value={yr}>
                        {lang === 'en' ? String(yr) : toLocalDigits(yr, lang)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={tri('میاشت', 'ماه', 'Month')}
                    data-testid="eval-report-month-select"
                    value={reportMonthNum}
                    onChange={(e) => setReportMonthNum(Number(e.target.value))}
                    className={selectInlineClassName}
                  >
                    {monthsList.map((mName, idx) => {
                      const mNum = idx + 1;
                      const numLabel =
                        lang === 'en'
                          ? String(mNum).padStart(2, '0')
                          : toLocalDigits(String(mNum).padStart(2, '0'), lang);
                      return (
                        <option key={mNum} value={mNum}>
                          {numLabel} - {mName}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <select
                aria-label={tri('ټولګی', 'صنف', 'Class')}
                data-testid="eval-report-class-filter"
                value={reportCsFilter}
                onChange={(e) => setReportCsFilter(e.target.value)}
                className={selectInlineClassName}
              >
                <option value="ALL">{tri('ټول ټولګي', 'همه صنوف', 'All Classes')}</option>
                {yearClassSections.map((cs) => (
                  <option key={cs.Id} value={cs.Id}>
                    {getCsLabel(cs.Id)}
                  </option>
                ))}
              </select>

              <select
                aria-label={tri('مضمون', 'مضمون', 'Subject')}
                data-testid="eval-report-subject-filter"
                value={reportSubFilter}
                onChange={(e) => setReportSubFilter(e.target.value)}
                className={selectInlineClassName}
              >
                <option value="ALL">{tri('ټول مضامین', 'همه مضامین', 'All Subjects')}</option>
                {db.subjects.map((sub) => (
                  <option key={sub.Id} value={sub.Id}>
                    {sub.Name}
                  </option>
                ))}
              </select>
            </div>

            <ExportButtons
              title={tri(
                'د ارزونې، صنفي فعالیت او کورنۍ دندې راپور',
                'گزارش ارزیابی، فعالیت صنفی و کارخانگی',
                'Checklist Evaluation Report',
              )}
              subtitle={`${reportScopeLabel} · ${reportSubjectLabel} · ${reportPeriodLabel}`}
              filename={`evaluation-checklist-report-${reportPeriod}`}
              headers={reportExportHeaders}
              rows={reportExportRows}
              onPrint={() => setPrintingReportOpen(true)}
            />
          </div>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">
                {tri('د مضمون د انتخاب شمېر', 'تعداد انتخاب مضمون', 'Subject Sessions Selected')}
              </div>
              <div
                data-testid="eval-report-sessions-kpi"
                className="mt-1 text-xl font-bold font-mono-num text-slate-900 tabular-nums"
              >
                {checklistReport.sessionsSelected}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">
                {tri('ترسره شوې ارزونې ✓', 'ارزیابی‌های انجام‌شده ✓', 'Assessments ✓')}
              </div>
              <div className="mt-1 text-xl font-bold font-mono-num text-emerald-700 tabular-nums">
                {checklistReport.totalAssessmentsDone}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">
                {tri('صنفي فعالیتونه ✓', 'فعالیت‌های صنفی ✓', 'Class Activities ✓')}
              </div>
              <div className="mt-1 text-xl font-bold font-mono-num text-emerald-700 tabular-nums">
                {checklistReport.totalActivitiesDone}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">
                {tri('کورنۍ دندې ✓', 'کارهای خانگی ✓', 'Homework ✓')}
              </div>
              <div className="mt-1 text-xl font-bold font-mono-num text-emerald-700 tabular-nums">
                {checklistReport.totalHomeworkDone}
              </div>
            </div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5">
              <div className="text-[11px] text-teal-800">
                {tri('عمومي اوسط٪', 'اوسط عمومی٪', 'Overall Average %')}
              </div>
              <div
                data-testid="eval-report-average-kpi"
                className="mt-1 text-xl font-bold font-mono-num text-teal-900 tabular-nums"
              >
                {checklistReport.overallAveragePercentage}%
              </div>
            </div>
          </div>

          {/* Per-Student Report Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">
                {tri(
                  'د زده‌کوونکو په کچه د ارزونې، صنفي فعالیت او کورنۍ دندې خلاصه',
                  'خلاصه ارزیابی، فعالیت صنفی و کارخانگی به تفکیک شاگرد',
                  'Per-Student Checklist Summary',
                )}
              </span>
              <span className="font-mono-num text-slate-600">
                {checklistReport.studentRows.length} {tri('زده‌کوونکي', 'شاگرد', 'students')}
              </span>
            </div>

            {checklistReport.studentRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">{t.noRecords}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 text-start font-semibold">{t.code}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{t.name}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                      <th className="px-3 py-2.5 text-center font-semibold">{tri('جلسې', 'جلسات', 'Sessions')}</th>
                      <th className="px-3 py-2.5 text-center font-semibold">{tri('ارزونه ✓', 'ارزیابی ✓', 'Assess ✓')}</th>
                      <th className="px-3 py-2.5 text-center font-semibold">{tri('صنفي فعالیت ✓', 'فعالیت صنفی ✓', 'Activity ✓')}</th>
                      <th className="px-3 py-2.5 text-center font-semibold">{tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'Homework ✓')}</th>
                      <th className="px-3 py-2.5 text-center font-semibold">{tri('مجموع ✓', 'مجموع ✓', 'Total ✓')}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{tri('اوسط٪', 'اوسط٪', 'Avg %')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {checklistReport.studentRows.map((row) => (
                      <tr
                        key={`${row.classSectionId}-${row.studentId}`}
                        data-testid={`eval-report-student-row-${row.studentId}`}
                        className="hover:bg-slate-50"
                      >
                        <td className="px-3 py-2 font-mono-num text-slate-600 tabular-nums">
                          {row.studentCode}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">
                          {row.fullName}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{row.classLabel}</td>
                        <td className="px-3 py-2 text-center font-mono-num tabular-nums">
                          {row.sessionsCount}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num font-semibold text-emerald-700 tabular-nums">
                          {row.assessmentsDone}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num font-semibold text-emerald-700 tabular-nums">
                          {row.activitiesDone}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num font-semibold text-emerald-700 tabular-nums">
                          {row.homeworkDone}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num font-bold text-slate-900 tabular-nums">
                          {row.totalTicks}/{row.maxPossibleTicks}
                        </td>
                        <td className="px-3 py-2 text-end font-mono-num font-bold text-teal-800 tabular-nums">
                          {row.averagePercentage}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Class & Subject Breakdown Table */}
          {checklistReport.subjectBreakdown.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs font-semibold text-slate-900">
                {tri(
                  'د ټولګي او مضمون په اساس تفصیلي راپور',
                  'گزارش تفصیلی بر اساس صنف و مضمون',
                  'Breakdown by Class & Subject',
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                      <th className="px-3 py-2 text-start font-semibold">{tri('مضمون', 'مضمون', 'Subject')}</th>
                      <th className="px-3 py-2 text-center font-semibold">
                        {tri('د مضمون د انتخاب شمېر', 'تعداد انتخاب مضمون', 'Times Selected')}
                      </th>
                      <th className="px-3 py-2 text-center font-semibold">{tri('ارزونه ✓', 'ارزیابی ✓', 'Assess ✓')}</th>
                      <th className="px-3 py-2 text-center font-semibold">{tri('فعالیت ✓', 'فعالیت ✓', 'Activity ✓')}</th>
                      <th className="px-3 py-2 text-center font-semibold">{tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'HW ✓')}</th>
                      <th className="px-3 py-2 text-end font-semibold">{tri('اوسط٪', 'اوسط٪', 'Avg %')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {checklistReport.subjectBreakdown.map((sb) => (
                      <tr key={`${sb.classSectionId}-${sb.subjectId}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 text-slate-700">{sb.classLabel}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{sb.subjectName}</td>
                        <td className="px-3 py-2 text-center font-mono-num font-bold text-teal-800 tabular-nums">
                          {sb.sessionsSelected}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num tabular-nums">
                          {sb.assessmentsDone}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num tabular-nums">
                          {sb.activitiesDone}
                        </td>
                        <td className="px-3 py-2 text-center font-mono-num tabular-nums">
                          {sb.homeworkDone}
                        </td>
                        <td className="px-3 py-2 text-end font-mono-num font-bold text-slate-900 tabular-nums">
                          {sb.averagePercentage}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <EvaluationReportPrintPortal
            open={printingReportOpen}
            schoolName={school?.Name || t.appName}
            yearName={activeYearName}
            periodLabel={reportPeriodLabel}
            scopeLabel={reportScopeLabel}
            subjectLabel={reportSubjectLabel}
            report={checklistReport}
          />
        </div>
      )}

      {/* SUB-TAB 3: SAVED RECORDS ARCHIVE */}
      {subTab === 'archive' && (
        <div
          className="rounded-xl border border-slate-200 bg-white overflow-hidden"
          data-testid="continuous-eval-records-table"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                {tri(
                  'ثبت شوې ارزونې، صنفي فعالیتونه او کورنۍ دندې',
                  'سوابق ثبت‌شده ارزیابی، فعالیت صنفی و کارخانگی',
                  'Saved Checklist Evaluation Records',
                )}
              </h3>
              <span className="rounded bg-slate-200/80 px-2 py-0.5 text-[11px] font-mono-num text-slate-700">
                {filteredArchive.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                <input
                  type="search"
                  value={archiveSearch}
                  onChange={(e) => setArchiveSearch(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="rounded-lg border border-slate-200 bg-white ps-8 pe-3 py-1 text-xs focus:border-teal-600 focus:outline-none"
                />
              </div>

              <select
                value={archiveCsFilter}
                onChange={(e) => setArchiveCsFilter(e.target.value)}
                className={selectInlineClassName}
                aria-label={tri('ټولګی فلټر', 'فیلتر صنف', 'Filter by class')}
              >
                <option value="ALL">{t.all}</option>
                {yearClassSections.map((cs) => (
                  <option key={cs.Id} value={cs.Id}>
                    {getCsLabel(cs.Id)}
                  </option>
                ))}
              </select>

              <select
                value={archiveSubFilter}
                onChange={(e) => setArchiveSubFilter(e.target.value)}
                className={selectInlineClassName}
                aria-label={tri('مضمون فلټر', 'فیلتر مضمون', 'Filter by subject')}
              >
                <option value="ALL">{t.all}</option>
                {db.subjects.map((sub) => (
                  <option key={sub.Id} value={sub.Id}>
                    {sub.Name}
                  </option>
                ))}
              </select>

              <ExportButtons
                title={tri(
                  'د زده‌کوونکو د ارزونې، صنفي فعالیت او کورنۍ دندې ریکارډونه',
                  'سوابق ارزیابی، فعالیت صنفی و کارخانگی شاگردان',
                  'Saved Checklist Evaluation Records',
                )}
                filename="continuous-evaluations"
                headers={archiveExportHeaders}
                rows={archiveExportRows}
              />
            </div>
          </div>

          {filteredArchive.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">{t.noRecords}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 text-start font-semibold">{t.date}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{tri('عنوان', 'عنوان', 'Title')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{tri('زده‌کوونکی', 'شاگرد', 'Student')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{tri('ټولګی / مضمون', 'صنف / مضمون', 'Class / Subject')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{tri('ارزونه', 'ارزیابی', 'Assessment')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{tri('فعالیت', 'فعالیت', 'Activity')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{tri('کورنۍ دنده', 'کارخانگی', 'HW')}</th>
                    <th className="px-3 py-2.5 text-center font-semibold">{tri('مجموع ✓', 'مجموع ✓', 'Ticks')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{tri('ثبت / حالت', 'ثبت / وضعیت', 'Recorded / Lock')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{t.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredArchive.map((rec) => {
                    const stu = db.students.find((s) => s.Id === rec.StudentId);
                    const sub = db.subjects.find((s) => s.Id === rec.SubjectId);
                    const counts = getEvaluationChecklistCounts(rec);
                    return (
                      <tr key={rec.Id} data-testid={`eval-archive-row-${rec.Id}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono-num text-slate-600 tabular-nums whitespace-nowrap">
                          {formatShamsiDate(rec.Date, lang)}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">
                          <div>{rec.Title}</div>
                          {rec.Notes && <div className="text-[11px] text-slate-500">{rec.Notes}</div>}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">
                            {stu ? `${stu.FirstName} ${stu.FatherName}` : rec.StudentId}
                          </div>
                          <div className="text-[11px] font-mono-num text-slate-500">{stu?.StudentCode}</div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          <div>{getCsLabel(rec.ClassSectionId)}</div>
                          <div className="text-[11px] text-teal-800 font-medium">{sub?.Name || rec.SubjectId}</div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`font-bold ${
                              counts.assessmentDone ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          >
                            {counts.assessmentDone ? '✓' : '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`font-bold ${
                              counts.classActivityDone ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          >
                            {counts.classActivityDone ? '✓' : '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`font-bold ${
                              counts.homeworkDone ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          >
                            {counts.homeworkDone ? '✓' : '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono-num font-bold text-slate-900 tabular-nums">
                          {counts.checksDone}/3 ({counts.percentage}%)
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                          <div className="flex items-center gap-1">
                            <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                            <span>{rec.RecordedByName}</span>
                          </div>
                          {rec.UpdatedByManagerName && (
                            <div className="text-[10px] text-teal-700">
                              {tri('مدیر سمون:', 'ویرایش مدیر:', 'Manager edit:')} {rec.UpdatedByManagerName}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-end whitespace-nowrap">
                          {isManager ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                data-testid={`eval-manager-edit-${rec.Id}`}
                                onClick={() => openManagerEdit(rec)}
                                className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <span>{t.edit}</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`eval-manager-delete-${rec.Id}`}
                                onClick={() => setDeleteTarget(rec)}
                                className="inline-flex items-center gap-1 text-rose-600 hover:underline cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t.delete}</span>
                              </button>
                            </div>
                          ) : (
                            <span
                              data-testid={`eval-locked-badge-${rec.Id}`}
                              className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600"
                            >
                              <Lock className="w-3 h-3" />
                              <span>{tri('یوازې مدیر', 'فقط مدیر', 'Manager Only')}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Manager-Only Edit Modal (Checkbox-based) */}
      <Modal
        open={Boolean(editingRecord)}
        onClose={() => setEditingRecord(null)}
        title={tri(
          'د ثبت شوي ټک مارک سمون (د مدیر صلاحیت)',
          'ویرایش تیک مارک ثبت‌شده (صلاحیت مدیر)',
          'Edit Locked Checklist Record (Manager Only)',
        )}
      >
        <form onSubmit={handleSaveManagerEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t.date} required>
              {() => (
                <ShamsiDateInput
                  value={editForm.date}
                  onChange={(val) => setEditForm((f) => ({ ...f, date: val }))}
                />
              )}
            </Field>
            <Field label={tri('عنوان / موضوع', 'عنوان', 'Title')} required>
              {(id) => (
                <input
                  id={id}
                  type="text"
                  className={inputClassName}
                  value={editForm.title}
                  onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                  required
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.assessmentDone}
                data-testid="manager-edit-check-assessment"
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, assessmentDone: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700 accent-teal-700"
              />
              <span>{tri('ارزونه ✓', 'ارزیابی ✓', 'Assessment ✓')}</span>
            </label>
            <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.classActivityDone}
                data-testid="manager-edit-check-activity"
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, classActivityDone: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700 accent-teal-700"
              />
              <span>{tri('صنفي فعالیت ✓', 'فعالیت صنفی ✓', 'Class Activity ✓')}</span>
            </label>
            <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.homeworkDone}
                data-testid="manager-edit-check-homework"
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, homeworkDone: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-teal-700 accent-teal-700"
              />
              <span>{tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'Homework ✓')}</span>
            </label>
          </div>

          <Field label={tri('یادونه / ملاحظات', 'ملاحظات', 'Notes')}>
            {(id) => (
              <input
                id={id}
                type="text"
                className={inputClassName}
                value={editForm.notes}
                onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
              />
            )}
          </Field>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setEditingRecord(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="save-manager-eval-edit-btn"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manager-Only Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        title={tri('د ارزونې ریکارډ ړنګول', 'حذف ریکورد ارزیابی', 'Delete Evaluation Record')}
        message={tri(
          'ایا ډاډه یاست چې د دې زده‌کوونکي ثبت شوې ارزونه ړنګه کړئ؟',
          'آیا مطمئن هستید که این ریکورد ارزیابی را حذف کنید؟',
          'Are you sure you want to delete this evaluation record?',
        )}
      />
    </div>
  );
};
