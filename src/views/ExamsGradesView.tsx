import React, { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Save } from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { selectInlineClassName } from '../components/common/FormField';
import { EmptyState, StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { FinalResultsTab } from '../components/exams/FinalResultsTab';
import { ExamStatisticsTab } from '../components/exams/ExamStatisticsTab';
import { ContinuousEvaluationTab } from '../components/exams/ContinuousEvaluationTab';
import {
  applySubjectGradesBatch,
  calculateGradeMetrics,
  clampScore,
  evaluateCombinedSubject,
  getExamComponentRule,
  inferSubjectHasOral,
  type DraftStudentScore,
} from '../logic/grades';
import {
  applyYearPromotion,
  computeProjectedClassStats,
  evaluateYearPromotionCandidates,
  findOrBuildNextSchoolYear,
  formatClassSectionLabel,
  type PromotionAction,
  type PromotionDecisionInput,
} from '../logic/promotion';
import { formatShamsiDate, formatShamsiDateTime, todayShamsiISO } from '../utils/date';
import { getExamResultLabel, getExamTypeLabel } from '../utils/labels';
import { canAccessSubTab } from '../logic/permissions';
import type { ExamType } from '../types/schema';

interface DraftScoreStrings {
  Written: string;
  Oral: string;
  ClassActivity: string;
  Homework: string;
}

type ExamsTab =
  | 'midterm'
  | 'final'
  | 'continuousEval'
  | 'finalResult'
  | 'stats'
  | 'promotion'
  | 'exams'
  | 'rules'
  | 'audit';

export const ExamsGradesView: React.FC = () => {
  const { db, activeYearId, setActiveYearId, currentUser, userAccess, updateDb } = useDatabase();
  const { lang, t, tri } = useI18n();
  const [tab, setTab] = useModuleSubTab<ExamsTab>('exams', 'midterm');

  const activeExamType: ExamType = tab === 'final' ? 'Final' : 'Midterm';

  const yearExams = db?.exams.filter((e) => e.SchoolYearId === activeYearId) || [];
  const typeExams = yearExams.filter((e) => e.ExamType === activeExamType);
  const [selectedExamByType, setSelectedExamByType] = useState<Record<'Midterm' | 'Final', string>>({
    Midterm: '',
    Final: '',
  });

  const yearClassSections = db?.classSections.filter((cs) => cs.SchoolYearId === activeYearId) || [];
  const [selectedClassSectionId, setSelectedClassSectionId] = useState('');

  const effectiveClassSectionId = yearClassSections.some(
    (cs) => cs.Id === selectedClassSectionId,
  )
    ? selectedClassSectionId
    : '';

  // Subjects belonging to the selected class (from classSubjects and examSubjects), falling back to active subjects
  const classSpecificSubjects = useMemo(() => {
    if (!db || !effectiveClassSectionId) return [];
    const subIds = new Set<string>();
    for (const csub of db.classSubjects) {
      if (csub.ClassSectionId === effectiveClassSectionId) {
        subIds.add(csub.SubjectId);
      }
    }
    for (const exs of db.examSubjects) {
      if (exs.ClassSectionId === effectiveClassSectionId) {
        subIds.add(exs.SubjectId);
      }
    }
    const matched = db.subjects.filter((s) => subIds.has(s.Id));
    return matched.length > 0 ? matched : db.subjects.filter((s) => s.IsActive);
  }, [db, effectiveClassSectionId]);

  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const effectiveSubjectId =
    effectiveClassSectionId &&
    classSpecificSubjects.some((s) => s.Id === selectedSubjectId)
      ? selectedSubjectId
      : '';

  const currentSubject = classSpecificSubjects.find((s) => s.Id === effectiveSubjectId);

  const selectedExamIdForType =
    activeExamType === 'Final' ? selectedExamByType.Final : selectedExamByType.Midterm;
  const currentExam =
    typeExams.find((e) => e.Id === selectedExamIdForType) || typeExams[0] || null;

  const currentExamSubject =
    db && currentExam && effectiveClassSectionId && effectiveSubjectId
      ? db.examSubjects.find(
          (es) =>
            es.ExamId === currentExam.Id &&
            es.ClassSectionId === effectiveClassSectionId &&
            es.SubjectId === effectiveSubjectId,
        ) || null
      : null;

  // For Final tab: find matching Midterm examSubject to show combined 40 + 60 = 100 live
  const midtermExamIds = useMemo(
    () =>
      new Set(
        yearExams.filter((e) => e.ExamType === 'Midterm').map((e) => e.Id),
      ),
    [yearExams],
  );
  const matchingMidtermEsIds = useMemo(() => {
    if (!db || !effectiveClassSectionId || !effectiveSubjectId) return [];
    return db.examSubjects
      .filter(
        (es) =>
          midtermExamIds.has(es.ExamId) &&
          es.ClassSectionId === effectiveClassSectionId &&
          es.SubjectId === effectiveSubjectId,
      )
      .map((es) => es.Id);
  }, [db, midtermExamIds, effectiveClassSectionId, effectiveSubjectId]);

  const hasOral =
    typeof currentExamSubject?.HasOral === 'boolean'
      ? currentExamSubject.HasOral
      : inferSubjectHasOral(currentSubject);

  const activeRule = getExamComponentRule(activeExamType, hasOral);

  const [draftEdits, setDraftEdits] = useState<Record<string, DraftScoreStrings>>({});
  const [saveBanner, setSaveBanner] = useState<string | null>(null);

  // Promotion overrides keyed by studentId so users can fine-tune recommended higher classes
  const [decisionOverrides, setDecisionOverrides] = useState<
    Record<string, { action?: PromotionAction; targetClassId?: string; targetSectionId?: string }>
  >({});
  const [promotionBanner, setPromotionBanner] = useState<{
    targetYearId: string;
    targetYearName: string;
    promotedCount: number;
    repeatedCount: number;
    graduatedCount: number;
  } | null>(null);

  const candidates = useMemo(
    () => (db ? evaluateYearPromotionCandidates(db, activeYearId) : []),
    [db, activeYearId],
  );

  if (!db) return null;

  const getCsLabel = (csId: string) => {
    const cs = db.classSections.find((c) => c.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections);
  };

  const sourceYear = db.schoolYears.find((y) => y.Id === activeYearId);
  const nextYearPreview = findOrBuildNextSchoolYear(sourceYear, db.schoolYears);

  const decisions: PromotionDecisionInput[] = candidates.map((c) => {
    const ov = decisionOverrides[c.studentId];
    return {
      studentId: c.studentId,
      sourceClassSectionId: c.currentClassSectionId,
      sourceSectionId: c.currentSectionId,
      action: ov?.action ?? c.recommendedAction,
      targetClassId: ov?.targetClassId ?? c.targetClassId,
      targetSectionId: ov?.targetSectionId ?? c.targetSectionId,
    };
  });

  const projectedNextYearStats = computeProjectedClassStats(
    decisions,
    db,
    nextYearPreview.isNew ? undefined : nextYearPreview.year.Id,
  );

  const enrolledIds = effectiveClassSectionId
    ? db.studentEnrollments
        .filter(
          (se) =>
            se.SchoolYearId === activeYearId &&
            se.ClassSectionId === effectiveClassSectionId &&
            se.Status !== 'Withdrawn',
        )
        .map((se) => se.StudentId)
    : [];

  const targetStudents = db.students
    .filter((st) => enrolledIds.includes(st.Id))
    .sort((a, b) => a.StudentCode.localeCompare(b.StudentCode));

  const toggleSubjectOralMode = (nextHasOral: boolean) => {
    if (!currentSubject) return;
    const nextRule = getExamComponentRule(activeExamType, nextHasOral);
    updateDb(
      (prev) => {
        const updatedSubjects = prev.subjects.map((s) =>
          s.Id === currentSubject.Id ? { ...s, HasOral: nextHasOral } : s,
        );
        const updatedExamSubjects = currentExamSubject
          ? prev.examSubjects.map((es) =>
              es.Id === currentExamSubject.Id
                ? { ...es, HasOral: nextHasOral, MaxMarks: nextRule.TotalMax }
                : es,
            )
          : prev.examSubjects;
        const updatedGrades = currentExamSubject
          ? prev.grades.map((g) => {
              if (g.ExamSubjectId !== currentExamSubject.Id) return g;
              const nextWritten = clampScore(g.Written, nextRule.WrittenMax);
              const nextOral = clampScore(g.Oral, nextRule.OralMax);
              const nextAct = clampScore(g.ClassActivity, nextRule.ActivityMax);
              const nextHw = clampScore(g.Homework, nextRule.HomeworkMax);
              const calc = calculateGradeMetrics(
                {
                  written: nextWritten,
                  oral: nextOral,
                  classActivity: nextAct,
                  homework: nextHw,
                },
                nextRule,
              );
              return {
                ...g,
                Written: nextWritten,
                Oral: nextOral,
                ClassActivity: nextAct,
                Homework: nextHw,
                Total: calc.total,
                Percentage: calc.percentage,
                Result: calc.result,
              };
            })
          : prev.grades;

        return {
          ...prev,
          subjects: updatedSubjects,
          examSubjects: updatedExamSubjects,
          grades: updatedGrades,
        };
      },
      {
        action: 'SUBJECT_ORAL_MODE',
        module: 'Exams',
        recordId: currentSubject.Id,
        details: `Set ${currentSubject.Name} oral exam mode to ${nextHasOral ? 'with-oral' : 'written-only'}`,
      },
    );
    // Clamp any active draft edits for the current context
    const ctxPrefix = `${activeExamType}::${effectiveClassSectionId}::${effectiveSubjectId}::`;
    setDraftEdits((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [key, val] of Object.entries(prev)) {
        if (!key.startsWith(ctxPrefix)) continue;
        changed = true;
        next[key] = {
          Written:
            val.Written === ''
              ? ''
              : String(clampScore(Number(val.Written), nextRule.WrittenMax)),
          Oral:
            nextRule.OralMax <= 0
              ? ''
              : val.Oral === ''
                ? ''
                : String(clampScore(Number(val.Oral), nextRule.OralMax)),
          ClassActivity:
            val.ClassActivity === ''
              ? ''
              : String(clampScore(Number(val.ClassActivity), nextRule.ActivityMax)),
          Homework:
            val.Homework === ''
              ? ''
              : String(clampScore(Number(val.Homework), nextRule.HomeworkMax)),
        };
      }
      return changed ? next : prev;
    });
  };

  const makeDraftKey = (studentId: string) =>
    `${activeExamType}::${effectiveClassSectionId}::${effectiveSubjectId}::${studentId}`;

  const getStudentDraftState = (studentId: string) => {
    const savedGrade = currentExamSubject
      ? db.grades.find(
          (g) => g.ExamSubjectId === currentExamSubject.Id && g.StudentId === studentId,
        )
      : undefined;
    const edit = draftEdits[makeDraftKey(studentId)];

    const writtenStr = edit
      ? edit.Written
      : savedGrade
        ? String(clampScore(savedGrade.Written, activeRule.WrittenMax))
        : '';
    const oralStr =
      activeRule.OralMax <= 0
        ? ''
        : edit
          ? edit.Oral
          : savedGrade
            ? String(clampScore(savedGrade.Oral, activeRule.OralMax))
            : '';
    const activityStr = edit
      ? edit.ClassActivity
      : savedGrade
        ? String(clampScore(savedGrade.ClassActivity, activeRule.ActivityMax))
        : '';
    const homeworkStr = edit
      ? edit.Homework
      : savedGrade
        ? String(clampScore(savedGrade.Homework, activeRule.HomeworkMax))
        : '';

    const writtenNum =
      writtenStr === '' ? 0 : clampScore(Number(writtenStr), activeRule.WrittenMax);
    const oralNum =
      activeRule.OralMax <= 0 || oralStr === ''
        ? 0
        : clampScore(Number(oralStr), activeRule.OralMax);
    const activityNum =
      activityStr === '' ? 0 : clampScore(Number(activityStr), activeRule.ActivityMax);
    const homeworkNum =
      homeworkStr === '' ? 0 : clampScore(Number(homeworkStr), activeRule.HomeworkMax);

    const hasInput =
      Boolean(savedGrade) ||
      writtenStr !== '' ||
      oralStr !== '' ||
      activityStr !== '' ||
      homeworkStr !== '';

    const calc = calculateGradeMetrics(
      {
        written: writtenNum,
        oral: oralNum,
        classActivity: activityNum,
        homework: homeworkNum,
      },
      activeRule,
    );

    return {
      savedGrade,
      writtenStr,
      oralStr,
      activityStr,
      homeworkStr,
      writtenNum,
      oralNum,
      activityNum,
      homeworkNum,
      hasInput,
      total: calc.total,
      percentage: calc.percentage,
    };
  };

  const setStudentDraftField = (
    studentId: string,
    field: keyof DraftScoreStrings,
    rawText: string,
  ) => {
    if (!effectiveClassSectionId || !effectiveSubjectId) return;
    setSaveBanner(null);

    const maxForField =
      field === 'Written'
        ? activeRule.WrittenMax
        : field === 'Oral'
          ? activeRule.OralMax
          : field === 'ClassActivity'
            ? activeRule.ActivityMax
            : activeRule.HomeworkMax;

    const formatted =
      rawText.trim() === ''
        ? ''
        : String(clampScore(Number(rawText), maxForField));

    const current = getStudentDraftState(studentId);
    const key = makeDraftKey(studentId);

    setDraftEdits((prev) => ({
      ...prev,
      [key]: {
        Written: field === 'Written' ? formatted : current.writtenStr,
        Oral: field === 'Oral' ? formatted : current.oralStr,
        ClassActivity: field === 'ClassActivity' ? formatted : current.activityStr,
        Homework: field === 'Homework' ? formatted : current.homeworkStr,
      },
    }));
  };

  const readyStudentDrafts: Record<string, DraftStudentScore> = {};
  if (effectiveClassSectionId && effectiveSubjectId) {
    for (const st of targetStudents) {
      const state = getStudentDraftState(st.Id);
      if (state.hasInput) {
        readyStudentDrafts[st.Id] = {
          Written: state.writtenNum,
          Oral: state.oralNum,
          ClassActivity: state.activityNum,
          Homework: state.homeworkNum,
        };
      }
    }
  }
  const readyCount = Object.keys(readyStudentDrafts).length;

  const handleSaveSubjectGrades = () => {
    if (!effectiveClassSectionId || !effectiveSubjectId || readyCount === 0) return;
    const now = `${todayShamsiISO()}T${new Date().toTimeString().slice(0, 8)}`;
    const today = todayShamsiISO();
    const classLabel = getCsLabel(effectiveClassSectionId);
    const subjectLabel = currentSubject?.Name || '';

    updateDb(
      (prev) =>
        applySubjectGradesBatch(prev, {
          schoolYearId: activeYearId,
          examType: activeExamType,
          examId: currentExam?.Id,
          classSectionId: effectiveClassSectionId,
          subjectId: effectiveSubjectId,
          hasOral,
          studentDrafts: readyStudentDrafts,
          changedBy: currentUser?.Username || 'admin',
          nowIso: now,
          todayIso: today,
          idFactory: uid,
        }).nextDb,
      {
        action: 'GRADE_BATCH_SAVE',
        module: 'Exams',
        recordId: `${effectiveClassSectionId}:${effectiveSubjectId}`,
        details: `Saved ${activeExamType} grades for ${classLabel} - ${subjectLabel} (${readyCount} students)`,
      },
    );

    const ctxPrefix = `${activeExamType}::${effectiveClassSectionId}::${effectiveSubjectId}::`;
    setDraftEdits((prev) => {
      const next: Record<string, DraftScoreStrings> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(ctxPrefix)) next[k] = v;
      }
      return next;
    });

    // Clear class & subject selection so the page empties for the next class/subject
    setSelectedClassSectionId('');
    setSelectedSubjectId('');
    setSaveBanner(
      tri(
        `د ${classLabel} — ${subjectLabel} نمرې ثبت شوې (${readyCount} زده کوونکي). اوس بل ټولګی او مضمون انتخاب کړئ.`,
        `نمرات ${classLabel} — ${subjectLabel} ثبت گردید (${readyCount} شاگرد). اکنون صنف و مضمون بعدی را انتخاب کنید.`,
        `Saved ${classLabel} — ${subjectLabel} grades (${readyCount} students). Select the next class & subject.`,
      ),
    );
  };

  const handleApplyPromotion = () => {
    const actionable = decisions.filter((d) => d.action !== 'Pending');
    if (actionable.length === 0) return;

    const outcome = applyYearPromotion(db, {
      sourceYearId: activeYearId,
      decisions,
      promotionDate: todayShamsiISO(),
      activateTargetYear: false,
      idFactory: uid,
    });

    updateDb(
      () => outcome.nextDb,
      {
        action: 'YEAR_PROMOTION',
        module: 'Exams',
        recordId: outcome.targetYear.Id,
        details: `Promoted ${outcome.promotedCount} students to ${outcome.targetYear.YearName}`,
      },
    );

    setDecisionOverrides({});
    setPromotionBanner({
      targetYearId: outcome.targetYear.Id,
      targetYearName: outcome.targetYear.YearName,
      promotedCount: outcome.promotedCount,
      repeatedCount: outcome.repeatedCount,
      graduatedCount: outcome.graduatedCount,
    });
  };

  const actionLabel = (act: PromotionAction) => {
    if (act === 'Promote') return tri('لوړ ټولګي ته ارتقا', 'ارتقا به صنف بالاتر', 'Promote Higher');
    if (act === 'Repeat') return tri('تکرار (هماغه ټولګی)', 'تکرار صنف', 'Repeat Same Class');
    if (act === 'Graduate') return tri('فراغت', 'فراغت', 'Graduate');
    if (act === 'KeepSame') return tri('دوام (هماغه حلقه)', 'ادامه در حلقه', 'Keep Same');
    return tri('نمرې پاتې دي', 'در انتظار نمره', 'Pending Grades');
  };

  const isGradeEntryTab = tab === 'midterm' || tab === 'final';

  const gradebookExportHeaders =
    activeExamType === 'Midterm'
      ? [
          t.code,
          t.name,
          `${tri('تحریري', 'تحریری', 'Written')} (${activeRule.WrittenMax})`,
          `${tri('تقریري', 'تقریری', 'Oral')} (${activeRule.OralMax})`,
          `${tri('صنفي فعالیت', 'فعالیت صنفی', 'Activity')} (${activeRule.ActivityMax})`,
          `${tri('کورنۍ دنده', 'کارخانگی', 'Homework')} (${activeRule.HomeworkMax})`,
          `${t.total} (40)`,
          '%',
          tri('نتیجه', 'نتیجه', 'Result'),
        ]
      : [
          t.code,
          t.name,
          `${tri('تحریري', 'تحریری', 'Written')} (${activeRule.WrittenMax})`,
          `${tri('تقریري', 'تقریری', 'Oral')} (${activeRule.OralMax})`,
          `${tri('صنفي فعالیت', 'فعالیت صنفی', 'Activity')} (${activeRule.ActivityMax})`,
          `${tri('کورنۍ دنده', 'کارخانگی', 'Homework')} (${activeRule.HomeworkMax})`,
          `${tri('کلنۍ مجموعه', 'مجموع سالانه', 'Final Total')} (60)`,
          `${tri('څلورنیم', 'چهارونیم', 'Midterm')} (40)`,
          `${tri('عمومي مجموعه', 'مجموع عمومی', 'Combined')} (100)`,
          tri('نتیجه', 'نتیجه', 'Result'),
        ];

  const gradebookExportRows = targetStudents.map((st) => {
    const grade = currentExamSubject
      ? db.grades.find((g) => g.ExamSubjectId === currentExamSubject.Id && g.StudentId === st.Id)
      : undefined;
    if (activeExamType === 'Midterm') {
      const total = grade?.Total ?? 0;
      const status = grade ? (total >= 16 ? 'Pass' : 'Fail') : 'Fail';
      return [
        st.StudentCode,
        `${st.FirstName} ${st.FatherName}`,
        grade?.Written ?? 0,
        activeRule.OralMax > 0 ? grade?.Oral ?? 0 : 0,
        grade?.ClassActivity ?? 0,
        grade?.Homework ?? 0,
        total,
        `${grade?.Percentage ?? 0}%`,
        getExamResultLabel(status, lang),
      ];
    }
    const midGrade = db.grades.find(
      (g) => g.StudentId === st.Id && matchingMidtermEsIds.includes(g.ExamSubjectId),
    );
    const midTotal = midGrade ? clampScore(midGrade.Total, 40) : 0;
    const finTotal = grade ? clampScore(grade.Total, 60) : 0;
    const comb = evaluateCombinedSubject(midTotal, finTotal, Boolean(midGrade), Boolean(grade));
    return [
      st.StudentCode,
      `${st.FirstName} ${st.FatherName}`,
      grade?.Written ?? 0,
      activeRule.OralMax > 0 ? grade?.Oral ?? 0 : 0,
      grade?.ClassActivity ?? 0,
      grade?.Homework ?? 0,
      finTotal,
      midGrade ? midTotal : '—',
      comb.status === 'Pending' ? '—' : comb.combinedTotal,
      comb.status === 'Pending'
        ? tri('بې نمرې', 'بدون نمره', 'Pending')
        : getExamResultLabel(comb.status, lang),
    ];
  });

  const tabsList: { id: ExamsTab; label: string }[] = [
    { id: 'midterm', label: tri('څلورنیم میاشتنۍ (۴۰)', 'چهارونیم ماهه (۴۰)', 'Midterm (40)') },
    { id: 'final', label: tri('کلنۍ ازموینه (۶۰)', 'امتحان سالانه (۶۰)', 'Final Exam (60)') },
    {
      id: 'continuousEval',
      label: tri(
        'ارزونه، صنفي فعالیت او کورنۍ دنده',
        'ارزیابی، فعالیت صنفی و کارخانگی',
        'Assessment, Activity & Homework',
      ),
    },
    { id: 'finalResult', label: tri('وروستۍ پایله (۱۰۰)', 'نتیجه نهایی (۱۰۰)', 'Final Result (100)') },
    { id: 'stats', label: tri('عمومي احصایه او انفوګرافیک', 'احصائیه و اینفوگرافیک', 'Statistics & Infographics') },
    { id: 'promotion', label: tri('ارتقا او راتلونکی کال', 'ارتقا و سال آینده', 'Promotion') },
    { id: 'exams', label: tri('ازموینې او مهالویش', 'امتحانات', 'Exams Schedule') },
    { id: 'rules', label: tri('د نمرو قوانین', 'قوانین نمرات', 'Grade Rules') },
    { id: 'audit', label: tri('د بدلونونو تاریخچه', 'تاریخچه تغییرات', 'Grade Changes') },
  ];

  const officialRulesMatrix = [
    {
      name: tri('څلورنیم میاشتنۍ — بې له تقریري', 'چهارونیم ماهه — بدون تقریری', 'Midterm — Written Only'),
      written: 36,
      oral: 0,
      activity: 2,
      homework: 2,
      total: 40,
      passNote: tri('۱۶ او پورته کامیاب · تر ۱۶ کم ناکام', '۱۶ و بالاتر کامیاب · زیر ۱۶ ناکام', '>= 16 Pass · < 16 Fail'),
    },
    {
      name: tri('څلورنیم میاشتنۍ — له تقریري سره', 'چهارونیم ماهه — با تقریری', 'Midterm — With Oral'),
      written: 24,
      oral: 12,
      activity: 2,
      homework: 2,
      total: 40,
      passNote: tri('۱۶ او پورته کامیاب · تر ۱۶ کم ناکام', '۱۶ و بالاتر کامیاب · زیر ۱۶ ناکام', '>= 16 Pass · < 16 Fail'),
    },
    {
      name: tri('کلنۍ ازموینه — بې له تقریري', 'امتحان سالانه — بدون تقریری', 'Final — Written Only'),
      written: 54,
      oral: 0,
      activity: 3,
      homework: 3,
      total: 60,
      passNote: tri('له څلورنیم سره جمع (۱۰۰)', 'جمع با چهارونیم ماهه (۱۰۰)', 'Combined with Midterm (100)'),
    },
    {
      name: tri('کلنۍ ازموینه — له تقریري سره', 'امتحان سالانه — با تقریری', 'Final — With Oral'),
      written: 36,
      oral: 18,
      activity: 3,
      homework: 3,
      total: 60,
      passNote: tri('له څلورنیم سره جمع (۱۰۰)', 'جمع با چهارونیم ماهه (۱۰۰)', 'Combined with Midterm (100)'),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Section Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={tri('د ازموینو برخې', 'بخش‌های امتحانات', 'Exam Sections')}
          className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1"
        >
          {tabsList
            .filter((item) => canAccessSubTab(userAccess, 'exams', item.id))
            .map((item) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={tab === item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab !== 'finalResult' && tab !== 'stats' && tab !== 'continuousEval' && (
            <ExportButtons
              title={
                isGradeEntryTab
                  ? `${getExamTypeLabel(activeExamType, lang)} — ${getCsLabel(effectiveClassSectionId)} — ${currentSubject?.Name || ''}`
                  : tab === 'promotion'
                    ? `${tri('د راتلونکي کال د ټولګیو احصایه', 'احصائیه صنوف سال آینده', 'Next-Year Class Statistics')} (${nextYearPreview.year.YearName})`
                    : tab === 'exams'
                      ? tri('ازموینې', 'امتحانات', 'Exams')
                      : tab === 'rules'
                        ? tri('د نمرو قوانین', 'قوانین نمرات', 'Grade Rules')
                        : tri('د بدلونونو تاریخچه', 'تاریخچه تغییرات', 'Grade Changes')
              }
              filename={`exams-${tab}`}
              headers={
                isGradeEntryTab
                  ? gradebookExportHeaders
                  : tab === 'promotion'
                    ? [
                        tri('راتلونکی ټولګی', 'صنف سال آینده', 'Next-Year Class'),
                        tri('ارتقا شوي', 'ارتقایافته', 'Promoted In'),
                        tri('تکرار', 'تکرار', 'Repeated'),
                        tri('مجموع شاګردان', 'مجموع شاگردان', 'Total Students'),
                      ]
                    : tab === 'exams'
                      ? [t.name, tri('ډول', 'نوعیت', 'Type'), tri('نېټې', 'تاریخ', 'Dates'), t.status]
                      : tab === 'rules'
                        ? [
                            tri('بڼه', 'نوع', 'Format'),
                            tri('تحریري', 'تحریری', 'Written'),
                            tri('تقریري', 'تقریری', 'Oral'),
                            tri('صنفي فعالیت', 'فعالیت', 'Activity'),
                            tri('کورنۍ دنده', 'کارخانگی', 'Homework'),
                            t.total,
                            tri('شرط', 'شرط', 'Rule'),
                          ]
                        : ['GradeId', 'Old -> New', 'Reason', 'ChangedBy', 'ChangedAt']
              }
              rows={
                isGradeEntryTab
                  ? gradebookExportRows
                  : tab === 'promotion'
                    ? projectedNextYearStats.map((s) => [
                        s.label,
                        s.promotedInCount,
                        s.repeatedCount,
                        s.totalCount,
                      ])
                    : tab === 'exams'
                      ? yearExams.map((ex) => [
                          ex.Name,
                          getExamTypeLabel(ex.ExamType, lang),
                          `${formatShamsiDate(ex.StartDate, lang)} -> ${formatShamsiDate(ex.EndDate, lang)}`,
                          ex.Status,
                        ])
                      : tab === 'rules'
                        ? officialRulesMatrix.map((r) => [
                            r.name,
                            r.written,
                            r.oral,
                            r.activity,
                            r.homework,
                            r.total,
                            r.passNote,
                          ])
                        : db.gradeChanges.map((gc) => [
                            gc.GradeId,
                            `${gc.OldValue} -> ${gc.NewValue}`,
                            gc.Reason,
                            gc.ChangedBy,
                            formatShamsiDateTime(gc.ChangedAt, lang),
                          ])
              }
            />
          )}
        </div>
      </div>

      {/* CONTINUOUS ASSESSMENT, CLASS ACTIVITY & HOMEWORK */}
      {tab === 'continuousEval' && <ContinuousEvaluationTab />}

      {/* SEPARATE MIDTERM (40) AND FINAL (60) GRADE ENTRY SECTIONS */}
      {isGradeEntryTab && (
        <div className="space-y-4" data-testid={`grade-entry-${tab}`}>
          {saveBanner && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950"
            >
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{saveBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setSaveBanner(null)}
                className="text-[11px] font-medium text-emerald-800 hover:text-emerald-950 cursor-pointer"
              >
                {t.close}
              </button>
            </div>
          )}

          {/* 3-Step Cascading Selection Toolbar: 1. Exam Type -> 2. Class -> 3. Subject of Class */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Step 1: Exam Type */}
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="step-exam-type"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  {tri('۱. د ازموینې ډول', '۱. نوع امتحان', '1. Exam Type')}
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="step-exam-type"
                    value={activeExamType}
                    onChange={(e) => {
                      setSaveBanner(null);
                      setTab(e.target.value === 'Final' ? 'final' : 'midterm');
                    }}
                    className={`${selectInlineClassName} w-full`}
                  >
                    <option value="Midterm">
                      {tri('څلورنیم میاشتنۍ ازموینه (مجموعه ۴۰)', 'امتحان چهارونیم ماهه (مجموع ۴۰)', 'Midterm Exam (Max 40)')}
                    </option>
                    <option value="Final">
                      {tri('کلنۍ ازموینه (مجموعه ۶۰)', 'امتحان سالانه (مجموع ۶۰)', 'Final / Annual Exam (Max 60)')}
                    </option>
                  </select>
                </div>
                {typeExams.length > 1 && (
                  <select
                    aria-label={tri('ټاکل شوې ازموینه', 'امتحان انتخاب‌شده', 'Specific Exam')}
                    value={currentExam?.Id || ''}
                    onChange={(e) =>
                      setSelectedExamByType((prev) => ({
                        ...prev,
                        [activeExamType]: e.target.value,
                      }))
                    }
                    className={`${selectInlineClassName} w-full mt-1 text-[11px]`}
                  >
                    {typeExams.map((ex) => (
                      <option key={ex.Id} value={ex.Id}>
                        {ex.Name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Step 2: Class Section */}
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="step-class-section"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  {tri('۲. ټولګی او شعبه', '۲. صنف و شعبه', '2. Class Section')}
                </label>
                <select
                  id="step-class-section"
                  value={effectiveClassSectionId}
                  onChange={(e) => {
                    setSaveBanner(null);
                    setSelectedClassSectionId(e.target.value);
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

              {/* Step 3: Subject belonging to the selected Class */}
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="step-class-subject"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  {tri('۳. د ټولګي اړوند مضمون', '۳. مضمون مربوط صنف', '3. Class Subject')}
                </label>
                <select
                  id="step-class-subject"
                  disabled={!effectiveClassSectionId}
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
                  {classSpecificSubjects.map((sub) => (
                    <option key={sub.Id} value={sub.Id}>
                      {sub.Name} ({sub.Code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Active Scoring Breakdown & Oral Mode Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span className="font-semibold text-slate-900">
                  {activeExamType === 'Midterm'
                    ? tri('د څلورنیم میاشتنۍ نمرې (۴۰):', 'نمره‌دهی چهارونیم ماهه (۴۰):', 'Midterm Breakdown (40):')
                    : tri('د کلنۍ ازموینې نمرې (۶۰):', 'نمره‌دهی سالانه (۶۰):', 'Final Breakdown (60):')}
                </span>
                <span className="font-mono-num tabular-nums">
                  {tri('تحریري', 'تحریری', 'Written')}: <strong>{activeRule.WrittenMax}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num tabular-nums">
                  {tri('تقریري', 'تقریری', 'Oral')}:{' '}
                  <strong>{activeRule.OralMax > 0 ? activeRule.OralMax : '—'}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num tabular-nums">
                  {tri('صنفي فعالیت', 'فعالیت صنفی', 'Activity')}: <strong>{activeRule.ActivityMax}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num tabular-nums">
                  {tri('کورنۍ دنده', 'کارخانگی', 'Homework')}: <strong>{activeRule.HomeworkMax}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num tabular-nums text-teal-800 font-semibold">
                  {tri('مجموعه', 'مجموع', 'Max Total')}: {activeRule.TotalMax}
                </span>
                {activeExamType === 'Midterm' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-700">
                      {tri('کامیابي: ۱۶ او پورته (تر ۱۶ کم ناکام)', 'کامیابی: ۱۶ و بالاتر (زیر ۱۶ ناکام)', 'Pass >= 16 (< 16 Fail)')}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {currentSubject && (
                  <div
                    role="group"
                    aria-label={tri('د مضمون د ازموینې بڼه', 'حالت امتحان مضمون', 'Subject Oral Format')}
                    className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSubjectOralMode(false)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        !hasOral
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {activeExamType === 'Midterm'
                        ? tri('بې له تقریري (۳۶/۲/۲)', 'بدون تقریری (۳۶/۲/۲)', 'Written Only (36/2/2)')
                        : tri('بې له تقریري (۵۴/۳/۳)', 'بدون تقریری (۵۴/۳/۳)', 'Written Only (54/3/3)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSubjectOralMode(true)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        hasOral
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {activeExamType === 'Midterm'
                        ? tri('له تقریري سره (۲۴/۱۲/۲/۲)', 'با تقریری (۲۴/۱۲/۲/۲)', 'With Oral (24/12/2/2)')
                        : tri('له تقریري سره (۳۶/۱۸/۳/۳)', 'با تقریری (۳۶/۱۸/۳/۳)', 'With Oral (36/18/3/3)')}
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setTab('finalResult')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50/70 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100 whitespace-nowrap cursor-pointer"
                >
                  <span>{tri('وروستۍ پایله (۱۰۰)', 'نتیجه نهایی (۱۰۰)', 'View Final Results')}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Class Students Grade Entry Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {!effectiveClassSectionId ? (
              <EmptyState
                title={tri(
                  'د نمرو ورکولو لپاره لومړی ټولګی او بیا اړوند مضمون انتخاب کړئ.',
                  'برای ثبت نمرات ابتدا صنف و سپس مضمون مربوطه را انتخاب کنید.',
                  'Select a class section and then its subject to enter marks.',
                )}
              />
            ) : targetStudents.length === 0 ? (
              <EmptyState
                title={tri(
                  'په دې ټولګي کې هیڅ زده کوونکی شامل نه دی.',
                  'هیچ شاگردی در این صنف شامل نیست.',
                  'No students enrolled in this class section.',
                )}
              />
            ) : (
              <>
                {!effectiveSubjectId && (
                  <div className="border-b border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs font-medium text-amber-900">
                    {tri(
                      'د دې ټولګي زده کوونکي راغلل؛ اوس د نمرو ورکولو لپاره د پورته لېست څخه اړوند مضمون انتخاب کړئ.',
                      'شاگردان این صنف نمایش داده شدند؛ اکنون مضمون مربوط را از بالا انتخاب کنید تا نمرات وارد شود.',
                      'Class students loaded; select a subject above to enable score inputs.',
                    )}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-2.5 text-start font-semibold whitespace-nowrap">{t.code}</th>
                        <th className="px-2.5 py-2.5 text-start font-semibold whitespace-nowrap">{t.name}</th>
                        <th className="px-2 py-2.5 text-start font-semibold leading-tight">
                          {tri('تحریري', 'تحریری', 'Written')} ({activeRule.WrittenMax})
                        </th>
                        <th className="px-2 py-2.5 text-start font-semibold leading-tight">
                          {tri('تقریري', 'تقریری', 'Oral')} ({activeRule.OralMax > 0 ? activeRule.OralMax : '—'})
                        </th>
                        <th className="px-2 py-2.5 text-start font-semibold leading-tight">
                          <div>{tri('صنفي فعالیت', 'فعالیت صنفی', 'Activity')}</div>
                          <div className="text-[10px] font-normal text-slate-400">({activeRule.ActivityMax})</div>
                        </th>
                        <th className="px-2 py-2.5 text-start font-semibold leading-tight">
                          <div>{tri('کورنۍ دنده', 'کارخانگی', 'Homework')}</div>
                          <div className="text-[10px] font-normal text-slate-400">({activeRule.HomeworkMax})</div>
                        </th>
                        <th className="px-2.5 py-2.5 text-end font-semibold leading-tight">
                          {activeExamType === 'Midterm' ? (
                            `${t.total} (40)`
                          ) : (
                            <>
                              <div>{tri('کلنۍ', 'سالانه', 'Final')}</div>
                              <div className="text-[10px] font-normal text-slate-400">(60)</div>
                            </>
                          )}
                        </th>
                        {activeExamType === 'Final' && (
                          <>
                            <th className="px-2 py-2.5 text-end font-semibold leading-tight">
                              <div>{tri('څلورنیم', 'چهارونیم', 'Midterm')}</div>
                              <div className="text-[10px] font-normal text-slate-400">(40)</div>
                            </th>
                            <th className="px-2 py-2.5 text-end font-semibold leading-tight">
                              <div>{tri('عمومي', 'عمومی', 'Combined')}</div>
                              <div className="text-[10px] font-normal text-slate-400">(100)</div>
                            </th>
                          </>
                        )}
                        <th className="px-2 py-2.5 text-end font-semibold whitespace-nowrap">%</th>
                        <th className="px-2.5 py-2.5 text-start font-semibold whitespace-nowrap">
                          {tri('نتیجه', 'نتیجه', 'Result')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {targetStudents.map((st) => {
                        const draft = getStudentDraftState(st.Id);
                        const subjectSelected = Boolean(effectiveSubjectId);

                        // For Midterm: >= 16 Pass, < 16 Fail
                        const midtermStatus =
                          !subjectSelected || !draft.hasInput
                            ? 'Pending'
                            : draft.total >= 16
                              ? 'Pass'
                              : 'Fail';

                        // For Final: combined Midterm (40) + Final (60) = 100
                        const midGrade =
                          activeExamType === 'Final' && subjectSelected
                            ? db.grades.find(
                                (g) =>
                                  g.StudentId === st.Id &&
                                  matchingMidtermEsIds.includes(g.ExamSubjectId),
                              )
                            : undefined;
                        const midTotal = midGrade ? clampScore(midGrade.Total, 40) : 0;
                        const combinedEval =
                          activeExamType === 'Final'
                            ? evaluateCombinedSubject(
                                midTotal,
                                draft.total,
                                Boolean(midGrade),
                                subjectSelected && draft.hasInput,
                              )
                            : null;

                        return (
                          <tr key={st.Id} className="hover:bg-slate-50/70">
                            <td className="px-2.5 py-2 font-mono-num text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                              {st.StudentCode}
                            </td>
                            <td className="px-2.5 py-2 font-medium text-slate-900 whitespace-nowrap">
                              {st.FirstName} {st.FatherName}
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min={0}
                                max={activeRule.WrittenMax}
                                step="0.5"
                                disabled={!subjectSelected}
                                placeholder="0"
                                aria-label={`${st.FirstName} Written`}
                                className="w-16 rounded border border-slate-300 px-2 py-1 font-mono-num text-xs tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                                value={subjectSelected ? draft.writtenStr : ''}
                                onChange={(e) =>
                                  setStudentDraftField(st.Id, 'Written', e.target.value)
                                }
                              />
                            </td>
                            <td className="px-2 py-2">
                              {activeRule.OralMax > 0 ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={activeRule.OralMax}
                                  step="0.5"
                                  disabled={!subjectSelected}
                                  placeholder="0"
                                  aria-label={`${st.FirstName} Oral`}
                                  className="w-16 rounded border border-slate-300 px-2 py-1 font-mono-num text-xs tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                                  value={subjectSelected ? draft.oralStr : ''}
                                  onChange={(e) =>
                                    setStudentDraftField(st.Id, 'Oral', e.target.value)
                                  }
                                />
                              ) : (
                                <span
                                  className="inline-block w-14 px-2 py-1 text-center font-mono-num text-xs text-slate-400"
                                  title={tri('دا مضمون تقریري نه لري', 'این مضمون تقریری ندارد', 'No oral component')}
                                >
                                  —
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min={0}
                                max={activeRule.ActivityMax}
                                step="0.5"
                                disabled={!subjectSelected}
                                placeholder="0"
                                aria-label={`${st.FirstName} Activity`}
                                className="w-16 rounded border border-slate-300 px-2 py-1 font-mono-num text-xs tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                                value={subjectSelected ? draft.activityStr : ''}
                                onChange={(e) =>
                                  setStudentDraftField(st.Id, 'ClassActivity', e.target.value)
                                }
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min={0}
                                max={activeRule.HomeworkMax}
                                step="0.5"
                                disabled={!subjectSelected}
                                placeholder="0"
                                aria-label={`${st.FirstName} Homework`}
                                className="w-16 rounded border border-slate-300 px-2 py-1 font-mono-num text-xs tabular-nums focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                                value={subjectSelected ? draft.homeworkStr : ''}
                                onChange={(e) =>
                                  setStudentDraftField(st.Id, 'Homework', e.target.value)
                                }
                              />
                            </td>
                            <td className="px-2.5 py-2 text-end font-mono-num font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              {subjectSelected && draft.hasInput
                                ? `${draft.total} / ${activeRule.TotalMax}`
                                : '—'}
                            </td>
                            {activeExamType === 'Final' && combinedEval && (
                              <>
                                <td className="px-2 py-2 text-end font-mono-num text-slate-600 tabular-nums whitespace-nowrap">
                                  {midGrade ? midTotal : '—'}
                                </td>
                                <td
                                  className={`px-2 py-2 text-end font-mono-num font-bold tabular-nums whitespace-nowrap ${
                                    combinedEval.status === 'Fail'
                                      ? 'text-red-700'
                                      : 'text-teal-800'
                                  }`}
                                >
                                  {combinedEval.status === 'Pending'
                                    ? '—'
                                    : combinedEval.combinedTotal}
                                </td>
                              </>
                            )}
                            <td className="px-2 py-2 text-end font-mono-num text-slate-700 tabular-nums whitespace-nowrap">
                              {subjectSelected && draft.hasInput ? `${draft.percentage}%` : '—'}
                            </td>
                            <td className="px-2.5 py-2 whitespace-nowrap">
                              {activeExamType === 'Midterm' ? (
                                <StatusText
                                  label={
                                    midtermStatus === 'Pending'
                                      ? tri('بې نمرې', 'بدون نمره', 'Pending')
                                      : getExamResultLabel(midtermStatus, lang)
                                  }
                                  tone={
                                    midtermStatus === 'Pass'
                                      ? 'success'
                                      : midtermStatus === 'Fail'
                                        ? 'danger'
                                        : 'neutral'
                                  }
                                />
                              ) : (
                                <StatusText
                                  label={
                                    combinedEval?.status === 'Pending'
                                      ? tri('بې نمرې', 'بدون نمره', 'Pending')
                                      : combinedEval?.status === 'Pass'
                                        ? getExamResultLabel('Pass', lang)
                                        : tri('تر ۴۰ کم', 'زیر ۴۰', 'Below 40')
                                  }
                                  tone={
                                    combinedEval?.status === 'Pass'
                                      ? 'success'
                                      : combinedEval?.status === 'Fail'
                                        ? 'danger'
                                        : 'neutral'
                                  }
                                />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Save Action Footer (ثبت) */}
                {effectiveSubjectId && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3">
                    <div className="text-xs text-slate-600">
                      {tri(
                        `د ${getCsLabel(effectiveClassSectionId)} — ${currentSubject?.Name || ''} (${readyCount} / ${targetStudents.length} زده کوونکي نمرې لري)`,
                        `${getCsLabel(effectiveClassSectionId)} — ${currentSubject?.Name || ''} (${readyCount} از ${targetStudents.length} شاگرد دارای نمره)`,
                        `${getCsLabel(effectiveClassSectionId)} — ${currentSubject?.Name || ''} (${readyCount} / ${targetStudents.length} students entered)`,
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClassSectionId('');
                          setSelectedSubjectId('');
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {tri('صفحه خالي کول', 'پاک کردن صفحه', 'Clear')}
                      </button>
                      <button
                        type="button"
                        disabled={readyCount === 0}
                        onClick={handleSaveSubjectGrades}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{tri('ثبت', 'ثبت', 'Save')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* FINAL RESULT (100 = 40 + 60) MATRIX TAB */}
      {tab === 'finalResult' && <FinalResultsTab />}

      {/* OVERALL EXAM STATISTICS & INFOGRAPHICS TAB */}
      {tab === 'stats' && <ExamStatisticsTab />}

      {/* PROMOTION & NEXT YEAR TAB */}
      {tab === 'promotion' && (
        <div className="space-y-5">
          {promotionBanner && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="text-emerald-950">
                  <strong>
                    {tri(
                      `د ${promotionBanner.targetYearName} تعلیمي کال لپاره ارتقا او د ټولګیو احصایه ثبت شوه!`,
                      `ارتقا و احصائیه صنوف سال ${promotionBanner.targetYearName} ثبت گردید!`,
                      `Promotion & class statistics saved for ${promotionBanner.targetYearName}!`,
                    )}
                  </strong>{' '}
                  ({tri('ارتقا', 'ارتقا', 'Promoted')}: {promotionBanner.promotedCount} ·{' '}
                  {tri('تکرار', 'تکرار', 'Repeated')}: {promotionBanner.repeatedCount} ·{' '}
                  {tri('فراغت', 'فراغت', 'Graduated')}: {promotionBanner.graduatedCount})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveYearId(promotionBanner.targetYearId)}
                className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
              >
                {tri(
                  `د ${promotionBanner.targetYearName} کال احصایه کتل`,
                  `مشاهده سال ${promotionBanner.targetYearName}`,
                  `Switch to ${promotionBanner.targetYearName}`,
                )}
              </button>
            </div>
          )}

          {/* Promotion Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">
                {tri('لوړ ټولګي ته ارتقا', 'قابل ارتقا به صنف بالاتر', 'Ready to Promote')}
              </div>
              <div className="mt-1 text-xl font-bold font-mono-num text-teal-800 tabular-nums">
                {decisions.filter((d) => d.action === 'Promote' || d.action === 'KeepSame').length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">
                {tri('تکرار / ناکام', 'تکرار صنف', 'Repeat Same Class')}
              </div>
              <div className="mt-1 text-xl font-bold font-mono-num text-amber-700 tabular-nums">
                {decisions.filter((d) => d.action === 'Repeat').length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">
                {tri('بې نمرې (انتظار)', 'در انتظار نمره', 'Pending Grades')}
              </div>
              <div className="mt-1 text-xl font-bold font-mono-num text-slate-700 tabular-nums">
                {decisions.filter((d) => d.action === 'Pending').length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">
                {tri('راتلونکی تعلیمي کال', 'سال تعلیمی آینده', 'Target Next Year')}
              </div>
              <div className="mt-1 text-xl font-bold font-mono-num text-slate-900 tabular-nums">
                {nextYearPreview.year.YearName}
              </div>
            </div>
          </div>

          {/* Student Exam Results -> Higher Class Selection Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  {tri(
                    'د ازموینو پایلې او لوړ ټولګي ته ارتقا',
                    'نتایج امتحانات و انتخاب صنف بالاتر',
                    'Exam Results & Higher Class Selection',
                  )}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {tri(
                    'بریالي او مشروط شاګردان (۰ تر ۳ مضامین تر ۴۰ کم) لوړ ټولګي ته او تر ۳ زیات کم مضامین تکرار ته ټاکل کېږي.',
                    'شاگردان کامیاب و مشروط (۰ تا ۳ مضمون زیر ۴۰) ارتقا و بیش از ۳ مضمون تکرار صنف می‌شوند.',
                    'Passed and Conditional students (0–3 failed subjects) promote; >3 failed subjects repeat.',
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={decisions.every((d) => d.action === 'Pending')}
                onClick={handleApplyPromotion}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {tri(
                    `د ${nextYearPreview.year.YearName} کال ارتقا او احصایه ثبتول`,
                    `اجرای ارتقا و ثبت احصائیه ${nextYearPreview.year.YearName}`,
                    `Promote & Generate ${nextYearPreview.year.YearName} Class Stats`,
                  )}
                </span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('اوسنی ټولګی', 'صنف فعلی', 'Current Class')}</th>
                    <th className="px-4 py-3 text-end font-semibold">{tri('اوسط٪', 'اوسط٪', 'Avg %')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('ازموینې پایله', 'نتیجه امتحان', 'Exam Result')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('پریکړه', 'تصمیم', 'Decision')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('راتلونکی لوړ ټولګی', 'صنف سال آینده', 'Target Next-Year Class')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {candidates.map((cand) => {
                    const dec = decisions.find((d) => d.studentId === cand.studentId)!;
                    return (
                      <tr key={cand.studentId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono-num text-slate-600 tabular-nums">{cand.studentCode}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{cand.fullName}</td>
                        <td className="px-4 py-2.5 text-slate-700">{cand.currentClassName}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num tabular-nums">
                          {cand.gradedSubjectsCount > 0 ? `${cand.averagePercentage}%` : '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusText
                            label={
                              cand.overallResult === 'Pending'
                                ? tri('بې نمرې', 'بدون نمره', 'Pending')
                                : cand.overallResult === 'Fail'
                                  ? tri('ټولګي تکرار', 'تکرار صنف', 'Repeat')
                                  : getExamResultLabel(cand.overallResult, lang)
                            }
                            tone={
                              cand.overallResult === 'Pass'
                                ? 'success'
                                : cand.overallResult === 'Conditional'
                                  ? 'warning'
                                  : cand.overallResult === 'Fail'
                                    ? 'danger'
                                    : 'neutral'
                            }
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            aria-label={`${cand.fullName} Promotion Decision`}
                            className={selectInlineClassName}
                            value={dec.action}
                            onChange={(e) => {
                              const nextAction = e.target.value as PromotionAction;
                              setDecisionOverrides((prev) => ({
                                ...prev,
                                [cand.studentId]: {
                                  ...prev[cand.studentId],
                                  action: nextAction,
                                  targetClassId:
                                    nextAction === 'Repeat' || nextAction === 'KeepSame'
                                      ? cand.currentClassId
                                      : prev[cand.studentId]?.targetClassId || cand.targetClassId,
                                },
                              }));
                            }}
                          >
                            <option value="Promote">{actionLabel('Promote')}</option>
                            <option value="Repeat">{actionLabel('Repeat')}</option>
                            <option value="KeepSame">{actionLabel('KeepSame')}</option>
                            <option value="Graduate">{actionLabel('Graduate')}</option>
                            <option value="Pending">{actionLabel('Pending')}</option>
                          </select>
                        </td>
                        <td className="px-4 py-2.5">
                          {dec.action === 'Graduate' || dec.action === 'Pending' ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label={`${cand.fullName} Target Class`}
                                className={selectInlineClassName}
                                value={dec.targetClassId}
                                onChange={(e) =>
                                  setDecisionOverrides((prev) => ({
                                    ...prev,
                                    [cand.studentId]: {
                                      ...prev[cand.studentId],
                                      targetClassId: e.target.value,
                                    },
                                  }))
                                }
                              >
                                {db.classes.map((c) => (
                                  <option key={c.Id} value={c.Id}>
                                    {c.Name}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label={`${cand.fullName} Target Section`}
                                className={selectInlineClassName}
                                value={dec.targetSectionId}
                                onChange={(e) =>
                                  setDecisionOverrides((prev) => ({
                                    ...prev,
                                    [cand.studentId]: {
                                      ...prev[cand.studentId],
                                      targetSectionId: e.target.value,
                                    },
                                  }))
                                }
                              >
                                {db.sections.map((s) => (
                                  <option key={s.Id} value={s.Id}>
                                    {s.Name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Automatic Next-Year Class Statistics Preview */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
              <h3 className="text-xs font-semibold text-slate-900">
                {tri(
                  `د راتلونکي تعلیمي کال (${nextYearPreview.year.YearName}) د ټولګیو اتومات احصایه`,
                  `احصائیه خودکار صنوف برای سال آینده (${nextYearPreview.year.YearName})`,
                  `Automatic Next-Year Class Statistics (${nextYearPreview.year.YearName})`,
                )}
              </h3>
            </div>
            {projectedNextYearStats.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-500">
                {tri(
                  'د راتلونکي کال احصایه به هغه مهال ترتیب شي کله چې شاګردان نمرې ولري.',
                  'احصائیه سال آینده پس از ثبت نمرات شاگردان ترتیب می‌شود.',
                  'Next-year class counts appear automatically once students have exam grades.',
                )}
              </div>
            ) : (
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold">
                      {tri('راتلونکی ټولګی او شعبه', 'صنف و شعبه سال آینده', 'Next-Year Class Section')}
                    </th>
                    <th className="px-4 py-3 text-end font-semibold">
                      {tri('له ښکته ټولګي ارتقا شوي', 'ارتقایافته از صنف پایین', 'Promoted Incoming')}
                    </th>
                    <th className="px-4 py-3 text-end font-semibold">
                      {tri('تکرار شاګردان', 'شاگردان تکراری', 'Repeated')}
                    </th>
                    <th className="px-4 py-3 text-end font-semibold">
                      {tri('مخکیني ثبت شوي', 'ثبت قبلی', 'Already Enrolled')}
                    </th>
                    <th className="px-4 py-3 text-end font-semibold">
                      {tri('اتومات مجموع شمېر', 'تعداد مجموعی خودکار', 'Automatic Total')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {projectedNextYearStats.map((stat) => (
                    <tr key={`${stat.classId}-${stat.sectionId}`} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{stat.label}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-emerald-700 tabular-nums">
                        +{stat.promotedInCount}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num text-amber-700 tabular-nums">
                        {stat.repeatedCount}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-600 tabular-nums">
                        {stat.existingTargetCount}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num font-bold text-teal-800 tabular-nums">
                        {stat.totalCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* EXAMS SCHEDULE TAB */}
      {tab === 'exams' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('ډول', 'نوعیت', 'Type')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('نېټې', 'تاریخ', 'Dates')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {yearExams.map((ex) => (
                <tr key={ex.Id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{ex.Name}</td>
                  <td className="px-4 py-3 text-slate-600">{getExamTypeLabel(ex.ExamType, lang)}</td>
                  <td className="px-4 py-3 font-mono-num text-slate-600 tabular-nums">
                    {formatShamsiDate(ex.StartDate, lang)} → {formatShamsiDate(ex.EndDate, lang)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusText
                      label={ex.Status}
                      tone={ex.Status === 'Completed' ? 'success' : 'warning'}
                    />
                  </td>
                  <td className="px-4 py-3 text-end">
                    {(ex.ExamType === 'Midterm' || ex.ExamType === 'Final') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedExamByType((prev) => ({
                            ...prev,
                            [ex.ExamType]: ex.Id,
                          }));
                          setTab(ex.ExamType === 'Final' ? 'final' : 'midterm');
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50 cursor-pointer"
                      >
                        {tri('نمرې ورکول', 'ثبت نمرات', 'Enter Grades')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* GRADE RULES TAB */}
      {tab === 'rules' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
              <h3 className="text-xs font-semibold text-slate-900">
                {tri(
                  'د څلورنیم میاشتنۍ (۴۰) او کلنۍ (۶۰) ازموینو د نمرو وېش',
                  'تقسیم‌بندی نمرات امتحانات چهارونیم ماهه (۴۰) و سالانه (۶۰)',
                  'Midterm (40) & Final (60) Official Component Breakdown',
                )}
              </h3>
            </div>
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د ازموینې بڼه', 'نوع امتحان', 'Exam Format')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('تحریري', 'تحریری', 'Written')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('تقریري', 'تقریری', 'Oral')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('صنفي فعالیت', 'فعالیت صنفی', 'Activity')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('کورنۍ دنده', 'کارخانگی', 'Homework')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.total}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د کامیابۍ معیار', 'معیار کامیابی', 'Passing Rule')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {officialRulesMatrix.map((r) => (
                  <tr key={r.name} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{r.name}</td>
                    <td className="px-4 py-3 text-end font-mono-num tabular-nums text-slate-700">{r.written}</td>
                    <td className="px-4 py-3 text-end font-mono-num tabular-nums text-slate-700">
                      {r.oral > 0 ? r.oral : '—'}
                    </td>
                    <td className="px-4 py-3 text-end font-mono-num tabular-nums text-slate-700">{r.activity}</td>
                    <td className="px-4 py-3 text-end font-mono-num tabular-nums text-slate-700">{r.homework}</td>
                    <td className="px-4 py-3 text-end font-mono-num tabular-nums font-bold text-teal-800">{r.total}</td>
                    <td className="px-4 py-3 text-slate-700">{r.passNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
            <h4 className="font-semibold text-slate-900">
              {tri(
                'د عمومي مجموعې (۱۰۰) او وروستۍ پایلې اصول',
                'اصول مجموع عمومی (۱۰۰) و نتیجه نهایی',
                'Combined Total (100) & Final Verdict Rules',
              )}
            </h4>
            <ul className="space-y-1 text-slate-600 list-disc list-inside">
              <li>
                {tri(
                  'څلورنیم میاشتنۍ (۴۰) + کلنۍ (۶۰) = عمومي مجموعه (۱۰۰ نمرې).',
                  'چهارونیم ماهه (۴۰) + سالانه (۶۰) = مجموع عمومی (۱۰۰ نمره).',
                  'Midterm (40) + Final (60) = Combined Subject Total (100 Marks).',
                )}
              </li>
              <li>
                {tri(
                  'که په ټولو مضامینو کې نمرې ۴۰ او له دې پورته وي: زده کوونکی بریالی دی.',
                  'اگر در تمام مضامین نمره ۴۰ و بالاتر باشد: شاگرد کامیاب است.',
                  'All subjects >= 40: Passed (بریالی).',
                )}
              </li>
              <li>
                {tri(
                  'که په ۱ تر ۳ مضامینو کې له ۴۰ کمې نمرې ولري: زده کوونکی مشروط بلل کیږي.',
                  'اگر در ۱ تا ۳ مضمون نمره کمتر از ۴۰ باشد: شاگرد مشروط است.',
                  '1 to 3 subjects < 40: Conditional (مشروط).',
                )}
              </li>
              <li>
                {tri(
                  'که تر ۳ زیات مضامینو کې له ۴۰ کمې نمرې ولري: زده کوونکی ټولګي تکرار بلل کیږي.',
                  'اگر در بیش از ۳ مضمون نمره کمتر از ۴۰ باشد: شاگرد تکرار صنف محسوب می‌شود.',
                  'More than 3 subjects < 40: Repeat Class (ټولګي تکرار).',
                )}
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* GRADE CHANGE AUDIT LOG TAB */}
      {tab === 'audit' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">GradeId</th>
                <th className="px-4 py-3 text-start font-semibold">Old → New</th>
                <th className="px-4 py-3 text-start font-semibold">Reason</th>
                <th className="px-4 py-3 text-start font-semibold">ChangedBy</th>
                <th className="px-4 py-3 text-start font-semibold">ChangedAt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.gradeChanges.map((gc) => (
                <tr key={gc.Id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono-num text-slate-600 tabular-nums">{gc.GradeId}</td>
                  <td className="px-4 py-3 font-mono-num font-semibold text-slate-900 tabular-nums">
                    {gc.OldValue} → {gc.NewValue}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{gc.Reason}</td>
                  <td className="px-4 py-3 text-slate-600">{gc.ChangedBy}</td>
                  <td className="px-4 py-3 font-mono-num text-slate-500 tabular-nums">{formatShamsiDateTime(gc.ChangedAt, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
