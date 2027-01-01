import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileDown,
  FileQuestion,
  FileText,
  KeyRound,
  Loader2,
  LogOut,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { Field, inputClassName, selectClassName } from '../components/common/FormField';
import { ConfirmModal, Modal } from '../components/common/Modal';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import {
  LessonPlanPrintPortal,
  QuestionPrintPortal,
} from '../components/lessons/LessonPrintPortals';
import {
  ALL_QUESTION_TYPES,
  computeTotalMarks,
  formatResetCountdown,
  generateSafeDocId,
  getQuestionTypeLabel,
  LESSON_PLAN_DAILY_LIMIT,
  QUESTION_GEN_DAILY_LIMIT,
  validateLessonPlanInput,
  validateQuestionGenInput,
} from '../logic/lessonAssistant';
import {
  deleteTeacherLessonPlan,
  deleteTeacherQuestionSet,
  fetchServerAiQuota,
  listTeacherLessonPlans,
  listTeacherQuestionSets,
  requestGenerateLessonPlan,
  requestGenerateQuestions,
  saveTeacherLessonPlan,
  saveTeacherQuestionSet,
  signInTeacherWithGoogle,
  signOutTeacherFirebase,
  subscribeFirebaseTeacherUser,
} from '../firebase/lessonAssistantClient';
import { todayShamsiISO } from '../utils/date';
import {
  downloadLessonPlanWord,
  downloadQuestionSetWord,
} from '../utils/lessonWordExport';
import type {
  AiQuotaSnapshot,
  LessonPlanRecord,
  QuestionSetRecord,
  QuestionType,
} from '../types/schema';

type SubTabKey = 'lessonPlan' | 'questions' | 'archive';

export const LessonAssistantView: React.FC = () => {
  const {
    db,
    activeYearId,
    activeSubTabs,
    setModuleSubTab,
    currentUser,
    isDemoMode,
  } = useDatabase();
  const { lang, tri } = useI18n();
  const isOnline = useOnlineStatus();

  const activeTab = ((activeSubTabs.lessons as SubTabKey) || 'lessonPlan') as SubTabKey;
  const setActiveTab = (tab: SubTabKey) => setModuleSubTab('lessons', tab);

  const school = db?.schools[0];
  const schoolName = school?.Name || '';
  const schoolId = school?.Id || '';
  const activeYearLabel =
    db?.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '';
  const defaultTeacherName = currentUser?.Username || '';

  const classOptions = useMemo(() => {
    const names = (db?.classes || []).map((c) => c.Name).filter(Boolean);
    return Array.from(new Set(names));
  }, [db?.classes]);

  const subjectOptions = useMemo(() => {
    const names = (db?.subjects || []).map((s) => s.Name).filter(Boolean);
    return Array.from(new Set(names));
  }, [db?.subjects]);

  // Firebase Auth state (teacher Google account bound to UID)
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Authoritative server quota state
  const [quota, setQuota] = useState<AiQuotaSnapshot | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [tickNow, setTickNow] = useState(() => Date.now());

  // Archive records (strictly owned by fbUser.uid in Firestore)
  const [savedPlans, setSavedPlans] = useState<LessonPlanRecord[]>([]);
  const [savedQuestions, setSavedQuestions] = useState<QuestionSetRecord[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);

  // Status feedback
  const [banner, setBanner] = useState<{ text: string; tone: 'success' | 'danger' | 'info' } | null>(null);

  // Lesson Plan Form state
  const [lpClassName, setLpClassName] = useState('');
  const [lpSubjectName, setLpSubjectName] = useState('');
  const [lpTopic, setLpTopic] = useState('');
  const [lpDate, setLpDate] = useState(() => todayShamsiISO());
  const [lpPeriodCount, setLpPeriodCount] = useState(1);
  const [lpPeriodDuration, setLpPeriodDuration] = useState(45);
  const [lpObjectives, setLpObjectives] = useState('');
  const [lpMethod, setLpMethod] = useState('');
  const [lpGenerating, setLpGenerating] = useState(false);
  const [lpSaving, setLpSaving] = useState(false);
  const [activePlan, setActivePlan] = useState<LessonPlanRecord | null>(null);
  const [editingPlan, setEditingPlan] = useState<LessonPlanRecord | null>(null);

  // Question Generator Form state
  const [qsClassName, setQsClassName] = useState('');
  const [qsSubjectName, setQsSubjectName] = useState('');
  const [qsChapter, setQsChapter] = useState('');
  const [qsTopic, setQsTopic] = useState('');
  const [qsDate, setQsDate] = useState(() => todayShamsiISO());
  const [qsCount, setQsCount] = useState(10);
  const [qsTypes, setQsTypes] = useState<QuestionType[]>(['mcq', 'true_false', 'short_answer']);
  const [qsGenerating, setQsGenerating] = useState(false);
  const [qsSaving, setQsSaving] = useState(false);
  const [activeQuestionSet, setActiveQuestionSet] = useState<QuestionSetRecord | null>(null);
  const [editingQuestionSet, setEditingQuestionSet] = useState<QuestionSetRecord | null>(null);
  const [showAnswerKey, setShowAnswerKey] = useState(true);

  // Archive filters
  const [archiveFilter, setArchiveFilter] = useState<'all' | 'plans' | 'questions'>('all');
  const [showArchivedOnly, setShowArchivedOnly] = useState(false);
  const [archiveQuery, setArchiveQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'plan' | 'question'; id: string; title: string } | null>(null);

  // Word export busy state
  const [wordBusyKey, setWordBusyKey] = useState<string | null>(null);

  // Live elapsed timers during AI generation
  const [lpElapsedSec, setLpElapsedSec] = useState(0);
  const [qsElapsedSec, setQsElapsedSec] = useState(0);

  // Print portal state
  const [printPlan, setPrintPlan] = useState<LessonPlanRecord | null>(null);
  const [printQuestion, setPrintQuestion] = useState<{
    record: QuestionSetRecord;
    mode: 'questions' | 'answers' | 'both';
  } | null>(null);

  // Auto-fill default class & subject from school data when inputs are still empty
  useEffect(() => {
    if (classOptions.length > 0) {
      setLpClassName((prev) => prev || classOptions[0]);
      setQsClassName((prev) => prev || classOptions[0]);
    }
  }, [classOptions]);

  useEffect(() => {
    if (subjectOptions.length > 0) {
      setLpSubjectName((prev) => prev || subjectOptions[0]);
      setQsSubjectName((prev) => prev || subjectOptions[0]);
    }
  }, [subjectOptions]);

  useEffect(() => {
    if (!lpGenerating) {
      setLpElapsedSec(0);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      setLpElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [lpGenerating]);

  useEffect(() => {
    if (!qsGenerating) {
      setQsElapsedSec(0);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      setQsElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [qsGenerating]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    return subscribeFirebaseTeacherUser((user) => {
      setFbUser(user);
    });
  }, []);

  // Update live countdown clock every 30s when any quota window is active
  useEffect(() => {
    const timer = setInterval(() => setTickNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const refreshQuotaAndArchive = useCallback(async (uid: string) => {
    setQuotaLoading(true);
    setArchiveLoading(true);
    try {
      const [quotaRes, plansRes, questionsRes] = await Promise.all([
        fetchServerAiQuota(),
        listTeacherLessonPlans(uid),
        listTeacherQuestionSets(uid),
      ]);
      if (quotaRes.ok) {
        setQuota(quotaRes.quota);
      }
      setSavedPlans(plansRes);
      setSavedQuestions(questionsRes);
    } catch {
      // Keep UI responsive even offline
    } finally {
      setQuotaLoading(false);
      setArchiveLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!fbUser?.uid) {
      setQuota(null);
      setSavedPlans([]);
      setSavedQuestions([]);
      return;
    }
    void refreshQuotaAndArchive(fbUser.uid);
  }, [fbUser?.uid, refreshQuotaAndArchive]);

  // Compute remaining countdown ms dynamically from server resetAt timestamps
  const lpRemainingMs = useMemo(() => {
    if (!quota?.lessonPlans.resetAt) return 0;
    return Math.max(0, Date.parse(quota.lessonPlans.resetAt) - tickNow);
  }, [quota?.lessonPlans.resetAt, tickNow]);

  const qsRemainingMs = useMemo(() => {
    if (!quota?.questions.resetAt) return 0;
    return Math.max(0, Date.parse(quota.questions.resetAt) - tickNow);
  }, [quota?.questions.resetAt, tickNow]);

  const lpRemaining = quota?.lessonPlans.remaining ?? LESSON_PLAN_DAILY_LIMIT;
  const qsRemaining = quota?.questions.remaining ?? QUESTION_GEN_DAILY_LIMIT;

  const triggerPrintPlan = (plan: LessonPlanRecord) => {
    setPrintPlan(plan);
    setTimeout(() => {
      document.body.dataset.printLessonPlan = 'true';
      window.print();
      setTimeout(() => {
        delete document.body.dataset.printLessonPlan;
      }, 300);
    }, 80);
  };

  const triggerPrintQuestions = (
    record: QuestionSetRecord,
    mode: 'questions' | 'answers' | 'both',
  ) => {
    setPrintQuestion({ record, mode });
    setTimeout(() => {
      document.body.dataset.printQuestionPaper = 'true';
      window.print();
      setTimeout(() => {
        delete document.body.dataset.printQuestionPaper;
      }, 300);
    }, 80);
  };

  const handleExportPlanWord = async (plan: LessonPlanRecord) => {
    const busyKey = `plan:${plan.id}`;
    setWordBusyKey(busyKey);
    try {
      await downloadLessonPlanWord(plan, {
        schoolNameFallback: schoolName,
        academicYearLabel: activeYearLabel,
        lang,
      });
      setBanner({
        text: 'درسي پلان په بریالیتوب د Word (.docx) فایل په توګه صادر شو.',
        tone: 'success',
      });
    } catch {
      setBanner({
        text: 'Word ته د درسي پلان په صادرولو کې ستونزه راغله.',
        tone: 'danger',
      });
    } finally {
      setWordBusyKey(null);
    }
  };

  const handleExportQuestionsWord = async (
    record: QuestionSetRecord,
    mode: 'questions' | 'answers' | 'both',
  ) => {
    const busyKey = `qs:${record.id}:${mode}`;
    setWordBusyKey(busyKey);
    try {
      await downloadQuestionSetWord(record, mode, {
        schoolNameFallback: schoolName,
        academicYearLabel: activeYearLabel,
        lang,
      });
      setBanner({
        text: 'پوښتنپاڼه په بریالیتوب د Word (.docx) فایل په توګه صادره شوه.',
        tone: 'success',
      });
    } catch {
      setBanner({
        text: 'Word ته د پوښتنپاڼې په صادرولو کې ستونزه راغله.',
        tone: 'danger',
      });
    } finally {
      setWordBusyKey(null);
    }
  };

  const handleGoogleConnect = async () => {
    if (isDemoMode) {
      setBanner({
        text: tri(
          'په Demo حالت کې د هوښیار مرستیال او ګوګل حساب نښلول بند دي.',
          'در حالت Demo اتصال حساب هوشمند غیرفعال است.',
          'Connecting a Google account is disabled in Demo mode.',
        ),
        tone: 'info',
      });
      return;
    }
    setAuthBusy(true);
    setBanner(null);
    try {
      await signInTeacherWithGoogle();
      setBanner({
        text: tri(
          'ستاسو د ګوګل حساب په بریالیتوب وصل شو.',
          'حساب گوگل شما با موفقیت متصل شد.',
          'Google account connected successfully.',
        ),
        tone: 'success',
      });
    } catch {
      setBanner({
        text: tri(
          'د ګوګل حساب په نښلولو کې ستونزه راغله یا لغوه شو.',
          'اتصال حساب گوگل لغو شد یا با خطا مواجه گردید.',
          'Google sign-in was cancelled or failed.',
        ),
        tone: 'danger',
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGenerateLessonPlan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBanner(null);
    if (isDemoMode) {
      setBanner({ text: 'په Demo حالت کې د هوښیار مرستیال توليد بند دی.', tone: 'info' });
      return;
    }
    let activeFbUser = fbUser;
    if (!activeFbUser) {
      setAuthBusy(true);
      try {
        activeFbUser = await signInTeacherWithGoogle();
      } catch {
        setBanner({
          text: 'د ګوګل حساب وصل نه شو. د چټک توليد لپاره مهرباني وکړئ خپل ګوګل حساب وصل کړئ.',
          tone: 'danger',
        });
        return;
      } finally {
        setAuthBusy(false);
      }
    }
    const validation = validateLessonPlanInput({
      className: lpClassName,
      subjectName: lpSubjectName,
      topic: lpTopic,
      teachingDate: lpDate,
      periodCount: lpPeriodCount,
      periodDurationMinutes: lpPeriodDuration,
      objectives: lpObjectives,
      teachingMethod: lpMethod,
      schoolName,
      teacherName: activeFbUser.displayName || defaultTeacherName,
    });
    if (!validation.ok) {
      setBanner({
        text:
          validation.errorKey === 'requiredFields'
            ? 'مهرباني وکړئ ټولګی، مضمون او د درس موضوع ولیکئ.'
            : validation.errorKey === 'invalidPeriodCount'
              ? 'د درسي ساعتونو شمېر باید له ۱ تر ۸ پورې وي.'
              : 'د هر ساعت موده باید له ۱۵ تر ۱۸۰ دقیقو پورې وي.',
        tone: 'danger',
      });
      return;
    }

    setLpGenerating(true);
    try {
      const res = await requestGenerateLessonPlan(validation.value);
      if (!res.ok) {
        if (res.error.quota) setQuota(res.error.quota);
        setBanner({ text: res.error.message, tone: 'danger' });
        return;
      }
      setQuota(res.quota);
      const nowIso = new Date().toISOString();
      const record: LessonPlanRecord = {
        id: generateSafeDocId('lp'),
        ownerUid: activeFbUser.uid,
        schoolId,
        ...res.plan,
        schoolName: res.plan.schoolName || schoolName,
        teacherName: res.plan.teacherName || activeFbUser.displayName || defaultTeacherName,
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setActivePlan(record);
      try {
        await saveTeacherLessonPlan(record, true);
        setSavedPlans((prev) => [record, ...prev.filter((p) => p.id !== record.id)]);
      } catch {
        // Still keep generated plan visible on screen if Firestore save fails
      }
      setBanner({
        text: 'ورځنی درسي پلان په بریالیتوب جوړ او په ستاسو آرشیف کې خوندي شو.',
        tone: 'success',
      });
    } finally {
      setLpGenerating(false);
    }
  };

  const handleSavePlanChanges = async (plan: LessonPlanRecord, isNew = false) => {
    if (!fbUser) return;
    setLpSaving(true);
    try {
      await saveTeacherLessonPlan(plan, isNew);
      setActivePlan(plan);
      setSavedPlans((prev) => {
        const exists = prev.some((p) => p.id === plan.id);
        return exists
          ? prev.map((p) => (p.id === plan.id ? plan : p))
          : [plan, ...prev];
      });
      setEditingPlan(null);
      setBanner({ text: 'بدلونونه په بریالیتوب خوندي شول.', tone: 'success' });
    } catch {
      setBanner({ text: 'د درسي پلان خوندي کولو کې ستونزه راغله.', tone: 'danger' });
    } finally {
      setLpSaving(false);
    }
  };

  const handleGenerateQuestions = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBanner(null);
    if (isDemoMode) {
      setBanner({ text: 'په Demo حالت کې د هوښیار مرستیال توليد بند دی.', tone: 'info' });
      return;
    }
    let activeFbUser = fbUser;
    if (!activeFbUser) {
      setAuthBusy(true);
      try {
        activeFbUser = await signInTeacherWithGoogle();
      } catch {
        setBanner({
          text: 'د ګوګل حساب وصل نه شو. د چټک توليد لپاره مهرباني وکړئ خپل ګوګل حساب وصل کړئ.',
          tone: 'danger',
        });
        return;
      } finally {
        setAuthBusy(false);
      }
    }
    const validation = validateQuestionGenInput({
      className: qsClassName,
      subjectName: qsSubjectName,
      chapter: qsChapter,
      topic: qsTopic,
      questionCount: qsCount,
      questionTypes: qsTypes,
      teachingDate: qsDate,
      schoolName,
      teacherName: activeFbUser.displayName || defaultTeacherName,
    });
    if (!validation.ok) {
      setBanner({
        text:
          validation.errorKey === 'requiredFields'
            ? 'مهرباني وکړئ ټولګی، مضمون او موضوع ولیکئ.'
            : validation.errorKey === 'invalidQuestionCount'
              ? 'د پوښتنو شمېر باید له ۱ تر ۳۰ پورې وي.'
              : 'لږ تر لږه یو د پوښتنو ډول وټاکئ.',
        tone: 'danger',
      });
      return;
    }

    setQsGenerating(true);
    try {
      const res = await requestGenerateQuestions(validation.value);
      if (!res.ok) {
        if (res.error.quota) setQuota(res.error.quota);
        setBanner({ text: res.error.message, tone: 'danger' });
        return;
      }
      setQuota(res.quota);
      const nowIso = new Date().toISOString();
      const record: QuestionSetRecord = {
        id: generateSafeDocId('qs'),
        ownerUid: activeFbUser.uid,
        schoolId,
        ...res.questionSet,
        schoolName: res.questionSet.schoolName || schoolName,
        teacherName: res.questionSet.teacherName || activeFbUser.displayName || defaultTeacherName,
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setActiveQuestionSet(record);
      try {
        await saveTeacherQuestionSet(record, true);
        setSavedQuestions((prev) => [record, ...prev.filter((q) => q.id !== record.id)]);
      } catch {
        // Keep generated output visible on screen even if archive write fails
      }
      setBanner({
        text: 'معیاري پوښتنې او د ځوابونو جلا کلید په بریالیتوب جوړ او خوندي شول.',
        tone: 'success',
      });
    } finally {
      setQsGenerating(false);
    }
  };

  const handleSaveQuestionChanges = async (qs: QuestionSetRecord, isNew = false) => {
    if (!fbUser) return;
    setQsSaving(true);
    try {
      const updated = {
        ...qs,
        totalMarks: computeTotalMarks(qs.questions),
      };
      await saveTeacherQuestionSet(updated, isNew);
      setActiveQuestionSet(updated);
      setSavedQuestions((prev) => {
        const exists = prev.some((q) => q.id === updated.id);
        return exists
          ? prev.map((q) => (q.id === updated.id ? updated : q))
          : [updated, ...prev];
      });
      setEditingQuestionSet(null);
      setBanner({ text: 'پوښتنې په بریالیتوب اصلاح او خوندي شوې.', tone: 'success' });
    } catch {
      setBanner({ text: 'د پوښتنو خوندي کولو کې ستونزه راغله.', tone: 'danger' });
    } finally {
      setQsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'plan') {
        await deleteTeacherLessonPlan(deleteTarget.id);
        setSavedPlans((prev) => prev.filter((p) => p.id !== deleteTarget.id));
        if (activePlan?.id === deleteTarget.id) setActivePlan(null);
      } else {
        await deleteTeacherQuestionSet(deleteTarget.id);
        setSavedQuestions((prev) => prev.filter((q) => q.id !== deleteTarget.id));
        if (activeQuestionSet?.id === deleteTarget.id) setActiveQuestionSet(null);
      }
      setBanner({ text: 'مورد په بریالیتوب حذف شو.', tone: 'success' });
    } catch {
      setBanner({ text: 'په حذف کولو کې ستونزه راغله.', tone: 'danger' });
    } finally {
      setDeleteTarget(null);
    }
  };

  const toggleQuestionType = (t: QuestionType) => {
    setQsTypes((prev) =>
      prev.includes(t)
        ? prev.length > 1
          ? prev.filter((x) => x !== t)
          : prev
        : [...prev, t],
    );
  };

  const filteredPlans = useMemo(() => {
    if (archiveFilter === 'questions') return [];
    const q = archiveQuery.trim().toLowerCase();
    return savedPlans.filter((p) => {
      if (showArchivedOnly !== p.archived) return false;
      if (!q) return true;
      return `${p.title} ${p.className} ${p.subjectName} ${p.topic}`.toLowerCase().includes(q);
    });
  }, [savedPlans, archiveFilter, showArchivedOnly, archiveQuery]);

  const filteredQuestions = useMemo(() => {
    if (archiveFilter === 'plans') return [];
    const q = archiveQuery.trim().toLowerCase();
    return savedQuestions.filter((item) => {
      if (showArchivedOnly !== item.archived) return false;
      if (!q) return true;
      return `${item.title} ${item.className} ${item.subjectName} ${item.chapter} ${item.topic}`
        .toLowerCase()
        .includes(q);
    });
  }, [savedQuestions, archiveFilter, showArchivedOnly, archiveQuery]);

  return (
    <div className="space-y-5" dir={lang === 'en' ? 'ltr' : 'rtl'}>
      {/* Header & Teacher Firebase Auth Connection */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-[#0B3B66] p-2.5 text-white shrink-0">
              <Sparkles className="w-5 h-5 text-[#DFB13E]" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                درسي پلان او پوښتنې (هوښیار ښوونیز مرستیال)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                د مسلکي ورځنیو درسي پلانونو او معیاري پوښتنو جوړول، د هر ښوونکي له خپل ځانګړي حساب سره خوندي تړلي دي.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800">
                <WifiOff className="w-3.5 h-3.5" />
                <span>افلاین</span>
              </span>
            )}
            {fbUser ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="text-xs min-w-0">
                  <div className="font-semibold text-emerald-950 truncate max-w-[180px]">
                    {fbUser.displayName || fbUser.email || 'ښوونکی'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshQuotaAndArchive(fbUser.uid)}
                  title="تازه کول"
                  className="rounded p-1 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${quotaLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => void signOutTeacherFirebase()}
                  title="وتل"
                  className="rounded p-1 text-slate-600 hover:bg-white cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={authBusy || isDemoMode}
                data-testid="lesson-google-signin-btn"
                onClick={() => void handleGoogleConnect()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082B4C] disabled:opacity-60 cursor-pointer"
              >
                {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4 text-[#DFB13E]" />}
                <span>د ګوګل حساب سره نښلول</span>
              </button>
            )}
          </div>
        </div>

        {/* Daily Server-Side Quota Summary (23-Hour Rolling Window) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <BookOpenCheck className="w-4 h-4 text-teal-700" />
                <span>درسي پلانونه:</span>
              </div>
              <span
                data-testid="quota-lesson-plans"
                className={`text-xs font-bold ${lpRemaining === 0 ? 'text-rose-700' : 'text-teal-800'}`}
              >
                {lpRemaining} له {LESSON_PLAN_DAILY_LIMIT} پاتې
              </span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${lpRemaining === 0 ? 'bg-rose-600' : 'bg-teal-600'}`}
                style={{ width: `${(lpRemaining / LESSON_PLAN_DAILY_LIMIT) * 100}%` }}
              />
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {lpRemainingMs > 0
                  ? `د بیا فعالېدو پاتې وخت: ${formatResetCountdown(lpRemainingMs, lang)}`
                  : 'محدودیت د لومړۍ کارونې وروسته په ۲۳ ساعتونو کې نوی کېږي'}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <FileQuestion className="w-4 h-4 text-[#0B3B66]" />
                <span>د پوښتنو جوړول:</span>
              </div>
              <span
                data-testid="quota-questions"
                className={`text-xs font-bold ${qsRemaining === 0 ? 'text-rose-700' : 'text-[#0B3B66]'}`}
              >
                {qsRemaining} له {QUESTION_GEN_DAILY_LIMIT} پاتې
              </span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${qsRemaining === 0 ? 'bg-rose-600' : 'bg-[#0B3B66]'}`}
                style={{ width: `${(qsRemaining / QUESTION_GEN_DAILY_LIMIT) * 100}%` }}
              />
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {qsRemainingMs > 0
                  ? `د بیا فعالېدو پاتې وخت: ${formatResetCountdown(qsRemainingMs, lang)}`
                  : 'محدودیت د لومړۍ کارونې وروسته په ۲۳ ساعتونو کې نوی کېږي'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'lessonPlan', label: 'ورځنی درسي پلان', icon: BookOpenCheck },
            { id: 'questions', label: 'معیاري پوښتنې', icon: FileQuestion },
            { id: 'archive', label: `آرشیف (${savedPlans.length + savedQuestions.length})`, icon: Archive },
          ] as { id: SubTabKey; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`lessons-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {banner && (
        <div
          role={banner.tone === 'danger' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-2 ${
            banner.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : banner.tone === 'danger'
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-sky-200 bg-sky-50 text-sky-900'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            بندول
          </button>
        </div>
      )}

      {/* TAB 1: DAILY LESSON PLAN GENERATOR */}
      {activeTab === 'lessonPlan' && (
        <div className="space-y-5">
          <form
            onSubmit={handleGenerateLessonPlan}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900">د ورځني درسي پلان معلومات</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Field label="ټولګی" required>
                {(id) => (
                  <>
                    <input
                      id={id}
                      list="lesson-class-options"
                      className={inputClassName}
                      placeholder="مثلاً: اوم ټولګی"
                      value={lpClassName}
                      onChange={(e) => setLpClassName(e.target.value)}
                    />
                    <datalist id="lesson-class-options">
                      {classOptions.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </>
                )}
              </Field>

              <Field label="مضمون" required>
                {(id) => (
                  <>
                    <input
                      id={id}
                      list="lesson-subject-options"
                      className={inputClassName}
                      placeholder="مثلاً: ریاضي / پښتو / فزیک"
                      value={lpSubjectName}
                      onChange={(e) => setLpSubjectName(e.target.value)}
                    />
                    <datalist id="lesson-subject-options">
                      {subjectOptions.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </>
                )}
              </Field>

              <Field label="د درس موضوع" required>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    placeholder="مثلاً: د مثلث ډولونه"
                    value={lpTopic}
                    onChange={(e) => setLpTopic(e.target.value)}
                  />
                )}
              </Field>

              <Field label="د تدریس نېټه">
                {(id) => (
                  <ShamsiDateInput id={id} value={lpDate} onChange={setLpDate} />
                )}
              </Field>

              <Field label="د درسي ساعتونو شمېر (۱–۸)" required>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={1}
                    max={8}
                    className={inputClassName}
                    value={lpPeriodCount}
                    onChange={(e) => setLpPeriodCount(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
                  />
                )}
              </Field>

              <Field label="د هر ساعت موده (دقیقې)" required>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={15}
                    max={180}
                    className={inputClassName}
                    value={lpPeriodDuration}
                    onChange={(e) => setLpPeriodDuration(Math.max(15, Math.min(180, Number(e.target.value) || 45)))}
                  />
                )}
              </Field>

              <div className="sm:col-span-2">
                <Field label="د زده کړې موخې (اختیاري)">
                  {(id) => (
                    <textarea
                      id={id}
                      rows={2}
                      className={inputClassName}
                      placeholder="که ځانګړې موخې لرئ دلته یې ولیکئ..."
                      value={lpObjectives}
                      onChange={(e) => setLpObjectives(e.target.value)}
                    />
                  )}
                </Field>
              </div>

              <Field label="د تدریس طریقه (اختیاري)">
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    placeholder="مثلاً: فعال، ډله‌ییز کار، پوښتنه او ځواب"
                    value={lpMethod}
                    onChange={(e) => setLpMethod(e.target.value)}
                  />
                )}
              </Field>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="text-[11px] text-slate-500">
                {isDemoMode
                  ? 'په Demo حالت کې د هوښیار مرستیال تولید بند دی — د کارولو لپاره خپل ښوونځی ثبت یا ننوځئ.'
                  : !fbUser
                    ? 'د بټن په کلیک سره ګوګل حساب وصل کېږي او درسي پلان په اتومات ډول جوړېږي.'
                    : lpGenerating
                      ? 'چټک هوښیار سیستم فعال دی، مهرباني وکړئ څو ثانیې انتظار وکړئ...'
                      : 'د تولید وروسته پلان په اتومات ډول ستاسو آرشیف کې خوندي کېږي.'}
              </span>
              <button
                type="submit"
                disabled={lpGenerating || authBusy || !isOnline || isDemoMode || (fbUser !== null && lpRemaining === 0)}
                data-testid="generate-lesson-plan-btn"
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
              >
                {lpGenerating || authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {lpGenerating
                    ? `درسي پلان جوړېږي... (${lpElapsedSec} ث)`
                    : 'چټک او اتومات درسي پلان'}
                </span>
              </button>
            </div>
          </form>

          {activePlan && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#0B3B66]">{activePlan.title}</h3>
                  <div className="text-xs text-slate-600 mt-1">
                    {activePlan.className} · {activePlan.subjectName} · {activePlan.teachingDate || '—'} · {activePlan.periodCount} ساعت ({activePlan.periodDurationMinutes} دقیقې)
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPlan(structuredClone(activePlan))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>اصلاح</span>
                  </button>
                  <button
                    type="button"
                    disabled={lpGenerating || lpRemaining === 0 || !isOnline}
                    onClick={() => void handleGenerateLessonPlan()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>بیا جوړول</span>
                  </button>
                  <button
                    type="button"
                    data-testid="export-lesson-plan-word-btn"
                    disabled={wordBusyKey === `plan:${activePlan.id}`}
                    onClick={() => void handleExportPlanWord(activePlan)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                  >
                    {wordBusyKey === `plan:${activePlan.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileText className="w-3.5 h-3.5" />
                    )}
                    <span>Word (.docx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPrintPlan(activePlan)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#082B4C] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>چاپ / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({ kind: 'plan', id: activePlan.id, title: activePlan.title })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {activePlan.summary && (
                <p className="text-xs leading-relaxed text-slate-700 bg-slate-50 rounded-lg p-3 border border-slate-100">
                  {activePlan.summary}
                </p>
              )}

              {activePlan.teachingAids.length > 0 && (
                <div className="text-xs">
                  <span className="font-bold text-slate-900">تدریسي وسایل: </span>
                  <span className="text-slate-700">{activePlan.teachingAids.join('، ')}</span>
                </div>
              )}

              <div className="space-y-4">
                {activePlan.periods.map((period) => (
                  <div
                    key={period.periodNumber}
                    className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <h4 className="text-sm font-bold text-[#0B3B66]">
                        {period.periodNumber} ساعت — {period.title}
                      </h4>
                      <span className="text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md px-2 py-0.5">
                        {period.durationMinutes} دقیقې
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
                      <div className="md:col-span-2">
                        <div className="font-bold text-slate-900 mb-1">د زده کړې موخې:</div>
                        <ul className="list-disc ps-5 space-y-0.5 text-slate-700">
                          {period.objectives.map((o, i) => (
                            <li key={i}>{o}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 mb-1">د تېر درس تکرار:</div>
                        <p className="text-slate-700">{period.previousLessonReview}</p>
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 mb-1">د نوي درس وړاندې کول:</div>
                        <p className="text-slate-700 whitespace-pre-line">{period.newLessonPresentation}</p>
                      </div>
                      <div className="rounded-lg bg-white border border-slate-200 p-3">
                        <div className="font-bold text-slate-900 mb-1">د ښوونکي فعالیتونه:</div>
                        <ul className="list-disc ps-4 space-y-0.5 text-slate-700">
                          {period.teacherActivities.map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg bg-white border border-slate-200 p-3">
                        <div className="font-bold text-slate-900 mb-1">د زده کوونکو فعالیتونه:</div>
                        <ul className="list-disc ps-4 space-y-0.5 text-slate-700">
                          {period.studentActivities.map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 mb-1">ارزونه:</div>
                        <p className="text-slate-700">{period.assessment}</p>
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 mb-1">کورنۍ دنده:</div>
                        <p className="text-slate-700">{period.homework}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: STANDARD QUESTION GENERATOR */}
      {activeTab === 'questions' && (
        <div className="space-y-5">
          <form
            onSubmit={handleGenerateQuestions}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900">د معیاري پوښتنو معلومات</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Field label="ټولګی" required>
                {(id) => (
                  <input
                    id={id}
                    list="qs-class-options"
                    className={inputClassName}
                    placeholder="مثلاً: اتم ټولګی"
                    value={qsClassName}
                    onChange={(e) => setQsClassName(e.target.value)}
                  />
                )}
              </Field>
              <datalist id="qs-class-options">
                {classOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>

              <Field label="مضمون" required>
                {(id) => (
                  <input
                    id={id}
                    list="qs-subject-options"
                    className={inputClassName}
                    placeholder="مثلاً: ساینس / ریاضي / تاریخ"
                    value={qsSubjectName}
                    onChange={(e) => setQsSubjectName(e.target.value)}
                  />
                )}
              </Field>
              <datalist id="qs-subject-options">
                {subjectOptions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>

              <Field label="د کتاب فصل">
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    placeholder="مثلاً: دوهم فصل"
                    value={qsChapter}
                    onChange={(e) => setQsChapter(e.target.value)}
                  />
                )}
              </Field>

              <Field label="موضوع" required>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    placeholder="مثلاً: د اوبو دوران"
                    value={qsTopic}
                    onChange={(e) => setQsTopic(e.target.value)}
                  />
                )}
              </Field>

              <Field label="د پوښتنو شمېر (۱–۳۰)" required>
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    min={1}
                    max={30}
                    className={inputClassName}
                    value={qsCount}
                    onChange={(e) => setQsCount(Math.max(1, Math.min(30, Number(e.target.value) || 5)))}
                  />
                )}
              </Field>

              <Field label="نېټه">
                {(id) => <ShamsiDateInput id={id} value={qsDate} onChange={setQsDate} />}
              </Field>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700">د پوښتنو ډولونه *</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {ALL_QUESTION_TYPES.map((tKey) => {
                  const checked = qsTypes.includes(tKey);
                  return (
                    <label
                      key={tKey}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                        checked
                          ? 'border-teal-600 bg-teal-50 text-teal-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleQuestionType(tKey)}
                        className="accent-teal-700"
                      />
                      <span>{getQuestionTypeLabel(tKey, lang)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="text-[11px] text-slate-500">
                {isDemoMode
                  ? 'په Demo حالت کې د هوښیار مرستیال تولید بند دی — د کارولو لپاره خپل ښوونځی ثبت یا ننوځئ.'
                  : !fbUser
                    ? 'د بټن په کلیک سره ګوګل حساب وصل کېږي او پوښتنې په اتومات ډول جوړېږي.'
                    : qsGenerating
                      ? 'چټک هوښیار سیستم فعال دی، مهرباني وکړئ څو ثانیې انتظار وکړئ...'
                      : 'د تولید وروسته پوښتنې او ځواب‌نامه په اتومات ډول خوندي کېږي.'}
              </span>
              <button
                type="submit"
                disabled={qsGenerating || authBusy || !isOnline || isDemoMode || (fbUser !== null && qsRemaining === 0)}
                data-testid="generate-questions-btn"
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B3B66] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#082B4C] disabled:opacity-55 cursor-pointer"
              >
                {qsGenerating || authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-[#DFB13E]" />
                )}
                <span>
                  {qsGenerating
                    ? `پوښتنې جوړېږي... (${qsElapsedSec} ث)`
                    : 'چټک او اتومات پوښتنې'}
                </span>
              </button>
            </div>
          </form>

          {activeQuestionSet && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-[#0B3B66]">{activeQuestionSet.title}</h3>
                    <div className="text-xs text-slate-600 mt-1">
                      {activeQuestionSet.className} · {activeQuestionSet.subjectName} · {activeQuestionSet.questions.length} پوښتنې · ټولې نمرې: <strong>{activeQuestionSet.totalMarks}</strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingQuestionSet(structuredClone(activeQuestionSet))}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>اصلاح</span>
                    </button>
                    <button
                      type="button"
                      disabled={qsGenerating || qsRemaining === 0 || !isOnline}
                      onClick={() => void handleGenerateQuestions()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>بیا جوړول</span>
                    </button>
                    <button
                      type="button"
                      data-testid="export-questions-word-paper-btn"
                      disabled={wordBusyKey === `qs:${activeQuestionSet.id}:questions`}
                      onClick={() => void handleExportQuestionsWord(activeQuestionSet, 'questions')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Word پوښتنپاڼه</span>
                    </button>
                    <button
                      type="button"
                      data-testid="export-questions-word-answers-btn"
                      disabled={wordBusyKey === `qs:${activeQuestionSet.id}:answers`}
                      onClick={() => void handleExportQuestionsWord(activeQuestionSet, 'answers')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Word ځواب‌نامه</span>
                    </button>
                    <button
                      type="button"
                      data-testid="export-questions-word-both-btn"
                      disabled={wordBusyKey === `qs:${activeQuestionSet.id}:both`}
                      onClick={() => void handleExportQuestionsWord(activeQuestionSet, 'both')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                    >
                      {wordBusyKey === `qs:${activeQuestionSet.id}:both` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileText className="w-3.5 h-3.5" />
                      )}
                      <span>Word دواړه (.docx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPrintQuestions(activeQuestionSet, 'questions')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B3B66]/25 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#0B3B66] hover:bg-sky-100 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>چاپ پوښتنپاڼه</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPrintQuestions(activeQuestionSet, 'answers')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>د ځوابونو جلا چاپ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPrintQuestions(activeQuestionSet, 'both')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#082B4C] cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>دواړه PDF / چاپ</span>
                    </button>
                  </div>
                </div>

                {activeQuestionSet.instructions && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg p-3">
                    <strong>لارښوونې:</strong> {activeQuestionSet.instructions}
                  </p>
                )}

                <div className="space-y-3">
                  {activeQuestionSet.questions.map((q) => (
                    <div
                      key={q.number}
                      className="rounded-lg border border-slate-200 p-3.5 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="font-semibold text-slate-900 leading-relaxed flex-1">
                          {q.number}. {q.prompt}
                        </div>
                        <span className="text-[11px] font-semibold rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 whitespace-nowrap">
                          {getQuestionTypeLabel(q.type, lang)} · {q.marks} نمرې
                        </span>
                      </div>
                      {q.type === 'mcq' && q.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 ps-4 text-slate-700">
                          {q.options.map((opt, idx) => (
                            <div key={idx}>
                              {String.fromCharCode(65 + idx)}) {opt}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Separate Answer Key Section */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-emerald-950">
                    د سمو ځوابونو جلا برخه (Answer Key)
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowAnswerKey((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-900 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{showAnswerKey ? 'پټول' : 'ښودل'}</span>
                  </button>
                </div>

                {showAnswerKey && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs bg-white rounded-lg overflow-hidden border border-emerald-200">
                      <thead className="bg-emerald-100/70 text-emerald-950">
                        <tr>
                          <th className="p-2.5 text-start w-10">#</th>
                          <th className="p-2.5 text-start">سم ځواب</th>
                          <th className="p-2.5 text-start">وضاحت</th>
                          <th className="p-2.5 text-center w-16">نمرې</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeQuestionSet.questions.map((q) => (
                          <tr key={q.number} className="border-t border-emerald-100">
                            <td className="p-2.5 font-bold">{q.number}</td>
                            <td className="p-2.5 font-semibold text-emerald-900">{q.correctAnswer}</td>
                            <td className="p-2.5 text-slate-700">{q.explanation || '—'}</td>
                            <td className="p-2.5 text-center font-semibold">{q.marks}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ARCHIVE & MANAGEMENT */}
      {activeTab === 'archive' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                className={`${inputClassName} ps-9`}
                placeholder="د موضوع، مضمون یا ټولګي لټون..."
                value={archiveQuery}
                onChange={(e) => setArchiveQuery(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                className={`${selectClassName} w-auto`}
                value={archiveFilter}
                onChange={(e) => setArchiveFilter(e.target.value as 'all' | 'plans' | 'questions')}
              >
                <option value="all">ټول</option>
                <option value="plans">یوازې درسي پلانونه</option>
                <option value="questions">یوازې پوښتنې</option>
              </select>

              <button
                type="button"
                onClick={() => setShowArchivedOnly((v) => !v)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                  showArchivedOnly
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {showArchivedOnly ? 'آرشیف شوي' : 'فعال'}
              </button>
            </div>
          </div>

          {!fbUser ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
              د خپل شخصي آرشیف لیدلو لپاره مهرباني وکړئ پورته خپل ګوګل حساب وصل کړئ.
            </div>
          ) : archiveLoading ? (
            <div className="py-10 text-center text-xs text-slate-500">معلومات راوړل کېږي...</div>
          ) : filteredPlans.length === 0 && filteredQuestions.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
              دلته لا کوم خوندي شوی پلان یا پوښتنپاڼه نشته.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPlans.map((plan) => (
                <div
                  key={plan.id}
                  className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                        درسي پلان
                      </span>
                      <span className="text-sm font-bold text-slate-900 truncate">{plan.title}</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      {plan.className} · {plan.subjectName} · {plan.teachingDate || '—'} · {plan.periodCount} ساعت
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePlan(plan);
                        setActiveTab('lessonPlan');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>لیدل</span>
                    </button>
                    <button
                      type="button"
                      disabled={wordBusyKey === `plan:${plan.id}`}
                      onClick={() => void handleExportPlanWord(plan)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Word</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPrintPlan(plan)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>چاپ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSavePlanChanges({ ...plan, archived: !plan.archived })}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>{plan.archived ? 'فعالول' : 'آرشیف'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: 'plan', id: plan.id, title: plan.title })}
                      className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              {filteredQuestions.map((qs) => (
                <div
                  key={qs.id}
                  className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-semibold text-[#0B3B66]">
                        پوښتنې ({qs.questions.length})
                      </span>
                      <span className="text-sm font-bold text-slate-900 truncate">{qs.title}</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      {qs.className} · {qs.subjectName} · {qs.teachingDate || '—'} · ټولې نمرې: {qs.totalMarks}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuestionSet(qs);
                        setActiveTab('questions');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>لیدل</span>
                    </button>
                    <button
                      type="button"
                      disabled={wordBusyKey === `qs:${qs.id}:both`}
                      onClick={() => void handleExportQuestionsWord(qs, 'both')}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Word</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPrintQuestions(qs, 'both')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>چاپ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveQuestionChanges({ ...qs, archived: !qs.archived })}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>{qs.archived ? 'فعالول' : 'آرشیف'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: 'question', id: qs.id, title: qs.title })}
                      className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Lesson Plan Modal */}
      <Modal
        open={editingPlan !== null}
        onClose={() => setEditingPlan(null)}
        title="د درسي پلان اصلاح"
        size="xl"
      >
        {editingPlan && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="سرلیک">
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={editingPlan.title}
                    onChange={(e) => setEditingPlan({ ...editingPlan, title: e.target.value })}
                  />
                )}
              </Field>
              <Field label="د تدریس نېټه">
                {(id) => (
                  <ShamsiDateInput
                    id={id}
                    value={editingPlan.teachingDate}
                    onChange={(val) => setEditingPlan({ ...editingPlan, teachingDate: val })}
                  />
                )}
              </Field>
            </div>
            <Field label="لنډیز">
              {(id) => (
                <textarea
                  id={id}
                  rows={2}
                  className={inputClassName}
                  value={editingPlan.summary}
                  onChange={(e) => setEditingPlan({ ...editingPlan, summary: e.target.value })}
                />
              )}
            </Field>
            {editingPlan.periods.map((period, idx) => (
              <div key={period.periodNumber} className="rounded-lg border border-slate-200 p-3 space-y-2.5">
                <div className="text-xs font-bold text-[#0B3B66]">{period.periodNumber} ساعت</div>
                <Field label="د نوي درس وړاندې کول">
                  {(id) => (
                    <textarea
                      id={id}
                      rows={3}
                      className={inputClassName}
                      value={period.newLessonPresentation}
                      onChange={(e) => {
                        const nextPeriods = [...editingPlan.periods];
                        nextPeriods[idx] = { ...period, newLessonPresentation: e.target.value };
                        setEditingPlan({ ...editingPlan, periods: nextPeriods });
                      }}
                    />
                  )}
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Field label="ارزونه">
                    {(id) => (
                      <input
                        id={id}
                        className={inputClassName}
                        value={period.assessment}
                        onChange={(e) => {
                          const nextPeriods = [...editingPlan.periods];
                          nextPeriods[idx] = { ...period, assessment: e.target.value };
                          setEditingPlan({ ...editingPlan, periods: nextPeriods });
                        }}
                      />
                    )}
                  </Field>
                  <Field label="کورنۍ دنده">
                    {(id) => (
                      <input
                        id={id}
                        className={inputClassName}
                        value={period.homework}
                        onChange={(e) => {
                          const nextPeriods = [...editingPlan.periods];
                          nextPeriods[idx] = { ...period, homework: e.target.value };
                          setEditingPlan({ ...editingPlan, periods: nextPeriods });
                        }}
                      />
                    )}
                  </Field>
                </div>
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                لغوه
              </button>
              <button
                type="button"
                disabled={lpSaving}
                onClick={() => void handleSavePlanChanges(editingPlan)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>خوندي کول</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Question Set Modal */}
      <Modal
        open={editingQuestionSet !== null}
        onClose={() => setEditingQuestionSet(null)}
        title="د پوښتنو او ځوابونو اصلاح"
        size="xl"
      >
        {editingQuestionSet && (
          <div className="space-y-4">
            <Field label="سرلیک">
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={editingQuestionSet.title}
                  onChange={(e) =>
                    setEditingQuestionSet({ ...editingQuestionSet, title: e.target.value })
                  }
                />
              )}
            </Field>
            {editingQuestionSet.questions.map((q, idx) => (
              <div key={q.number} className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#0B3B66]">
                  <span>پوښتنه {q.number}</span>
                  <span className="text-slate-500">{getQuestionTypeLabel(q.type, lang)}</span>
                </div>
                <textarea
                  rows={2}
                  className={inputClassName}
                  value={q.prompt}
                  onChange={(e) => {
                    const nextQ = [...editingQuestionSet.questions];
                    nextQ[idx] = { ...q, prompt: e.target.value };
                    setEditingQuestionSet({ ...editingQuestionSet, questions: nextQ });
                  }}
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2">
                    <Field label="سم ځواب">
                      {(id) => (
                        <input
                          id={id}
                          className={inputClassName}
                          value={q.correctAnswer}
                          onChange={(e) => {
                            const nextQ = [...editingQuestionSet.questions];
                            nextQ[idx] = { ...q, correctAnswer: e.target.value };
                            setEditingQuestionSet({ ...editingQuestionSet, questions: nextQ });
                          }}
                        />
                      )}
                    </Field>
                  </div>
                  <Field label="نمرې">
                    {(id) => (
                      <input
                        id={id}
                        type="number"
                        min={0.5}
                        step={0.5}
                        className={inputClassName}
                        value={q.marks}
                        onChange={(e) => {
                          const nextQ = [...editingQuestionSet.questions];
                          nextQ[idx] = { ...q, marks: Number(e.target.value) || 1 };
                          setEditingQuestionSet({ ...editingQuestionSet, questions: nextQ });
                        }}
                      />
                    )}
                  </Field>
                </div>
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingQuestionSet(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                لغوه
              </button>
              <button
                type="button"
                disabled={qsSaving}
                onClick={() => void handleSaveQuestionChanges(editingQuestionSet)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>خوندي کول</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="د حذف تایید"
        message={`ایا ډاډه یاست چې «${deleteTarget?.title || ''}» د تل لپاره حذف کړئ؟`}
        confirmLabel="هو، حذف یې کړه"
        cancelLabel="لغوه"
        tone="danger"
      />

      <LessonPlanPrintPortal
        plan={printPlan}
        schoolNameFallback={schoolName || 'مکتب پلس'}
        academicYearLabel={activeYearLabel}
        lang={lang}
      />

      <QuestionPrintPortal
        questionSet={printQuestion?.record || null}
        mode={printQuestion?.mode || 'both'}
        schoolNameFallback={schoolName || 'مکتب پلس'}
        academicYearLabel={activeYearLabel}
        lang={lang}
      />
    </div>
  );
};
