import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import {
  Field,
  inputClassName,
  selectClassName,
  selectInlineClassName,
} from '../components/common/FormField';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import { ConfirmModal, Modal } from '../components/common/Modal';
import { StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { formatShamsiDate, getShamsiMonths, todayShamsiISO } from '../utils/date';
import {
  getPlanPeriodLabel,
  getPlanStatusLabel,
  getPriorityLabel,
  getShamsiMonthLabel,
  getTaskStatusLabel,
} from '../utils/labels';
import {
  computePlansReport,
  computeTasksReport,
  deriveTaskStateFromFollowUps,
  getEffectivePlanProgress,
  getEffectiveTaskStatus,
  getPlanFollowUpsSorted,
  getPlanPeriod,
  getTaskFollowUpsSorted,
  isPlanOverdue,
} from '../logic/plansTasks';
import { canAccessSubTab } from '../logic/permissions';
import type { Plan, PlanProgress, TaskFollowUp, TaskItem } from '../types/schema';

type MainTab = 'annual' | 'monthly' | 'tasks' | 'reports';
type ReportSubTab = 'plans' | 'tasks';

const EMPTY_PLAN_FORM = {
  PlanCode: '',
  PlanPeriod: 'Annual' as 'Annual' | 'Monthly',
  SchoolYearId: '',
  ShamsiMonth: 1,
  Title: '',
  Goal: '',
  Description: '',
  Indicators: '',
  RequiredResources: '',
  Collaborators: '',
  ApprovedBy: '',
  ApprovalDate: '',
  Department: 'علمي څانګه',
  ResponsibleId: '',
  Priority: 'Medium' as Plan['Priority'],
  Status: 'Planned' as Plan['Status'],
  Budget: 0,
  StartDate: '',
  EndDate: '',
  ExpectedOutcome: '',
  Notes: '',
};

const EMPTY_TASK_FORM = {
  TaskCode: '',
  PlanId: '',
  SchoolYearId: '',
  Category: 'اداري او تدريسي',
  AssignedBy: '',
  Title: '',
  Description: '',
  AssignedTo: '',
  AssignmentDate: '',
  StartDate: '',
  DueDate: '',
  Priority: 'Medium' as TaskItem['Priority'],
  Status: 'Pending' as TaskItem['Status'],
  ProgressPercent: 0,
  CompletionDate: '',
  CompletionReport: '',
  Notes: '',
};

function getPlanStatusTone(
  status: Plan['Status'],
  overdue: boolean,
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'Completed') return 'success';
  if (overdue) return 'danger';
  if (status === 'InProgress') return 'warning';
  return 'neutral';
}

function getTaskStatusTone(
  status: TaskItem['Status'],
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'Completed') return 'success';
  if (status === 'Overdue') return 'danger';
  if (status === 'InProgress') return 'warning';
  return 'neutral';
}

export const PlansTasksView: React.FC = () => {
  const { db, activeYearId, updateDb, userAccess } = useDatabase();
  const { lang, t, tri } = useI18n();

  const [tab, setTab] = useModuleSubTab<MainTab>('plans', 'annual');
  const [reportTab, setReportTab] = useState<ReportSubTab>('plans');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState('ALL');
  const [linkedPlanFilter, setLinkedPlanFilter] = useState('ALL');

  // Plan Add/Edit modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planForm, setPlanForm] = useState(EMPTY_PLAN_FORM);

  // Plan Follow-up modal
  const [followUpPlanId, setFollowUpPlanId] = useState<string | null>(null);
  const [editingPlanProgressId, setEditingPlanProgressId] = useState<string | null>(null);
  const [planFollowUpForm, setPlanFollowUpForm] = useState({
    Date: '',
    ProgressPercent: 0,
    Status: 'InProgress' as Plan['Status'],
    Actions: '',
    Issues: '',
    NextAction: '',
    ResponsibleId: '',
    Notes: '',
  });

  // Task Add/Edit modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskForm, setTaskForm] = useState(EMPTY_TASK_FORM);

  // Task Follow-up modal
  const [followUpTaskId, setFollowUpTaskId] = useState<string | null>(null);
  const [editingTaskFollowUpId, setEditingTaskFollowUpId] = useState<string | null>(null);
  const [taskFollowUpForm, setTaskFollowUpForm] = useState({
    Date: '',
    ProgressPercent: 0,
    Status: 'InProgress' as TaskItem['Status'],
    Actions: '',
    Obstacles: '',
    NextAction: '',
    FollowedBy: '',
    Notes: '',
  });

  // Delete confirmations
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'plan'; id: string; title: string }
    | { kind: 'planProgress'; id: string; title: string }
    | { kind: 'task'; id: string; title: string }
    | { kind: 'taskFollowUp'; id: string; taskId: string; title: string }
    | null
  >(null);

  const today = todayShamsiISO();
  const shamsiMonths = getShamsiMonths(lang);

  const plansReport = useMemo(() => {
    if (!db) return null;
    return computePlansReport(db.plans, db.planProgress, db.personnel, today, activeYearId);
  }, [db, today, activeYearId]);

  const tasksReport = useMemo(() => {
    if (!db) return null;
    return computeTasksReport(
      db.tasks,
      db.taskFollowUps || [],
      db.plans,
      db.personnel,
      today,
      activeYearId,
    );
  }, [db, today, activeYearId]);

  if (!db || !plansReport || !tasksReport) return null;

  const yearPlans = db.plans.filter(
    (p) => !activeYearId || !p.SchoolYearId || p.SchoolYearId === activeYearId,
  );
  const yearTasks = db.tasks.filter(
    (tk) => !activeYearId || !tk.SchoolYearId || tk.SchoolYearId === activeYearId,
  );
  const departments = Array.from(
    new Set(yearPlans.map((p) => p.Department?.trim()).filter(Boolean) as string[]),
  );

  const getPersonName = (id?: string) => {
    if (!id) return '—';
    const p = db.personnel.find((x) => x.Id === id);
    return p ? `${p.FirstName}${p.FatherName ? ` ${p.FatherName}` : ''}` : '—';
  };

  const getYearName = (yrId?: string) => {
    if (!yrId) return '—';
    return db.schoolYears.find((y) => y.Id === yrId)?.YearName || '—';
  };

  const q = search.trim().toLowerCase();

  // Filtered plans for Annual or Monthly tab
  const filteredPlans = yearPlans.filter((p) => {
    const period = getPlanPeriod(p);
    if (tab === 'annual' && period !== 'Annual') return false;
    if (tab === 'monthly' && period !== 'Monthly') return false;
    if (statusFilter !== 'ALL' && p.Status !== statusFilter) return false;
    if (priorityFilter !== 'ALL' && p.Priority !== priorityFilter) return false;
    if (deptFilter !== 'ALL' && p.Department !== deptFilter) return false;
    if (tab === 'monthly' && monthFilter !== 'ALL' && String(p.ShamsiMonth || '') !== monthFilter) {
      return false;
    }
    if (q) {
      const hay = [
        p.PlanCode,
        p.Title,
        p.Goal,
        p.Description,
        p.Department,
        p.Indicators,
        getPersonName(p.ResponsibleId),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Filtered tasks
  const filteredTasks = yearTasks.filter((tk) => {
    const effStatus = getEffectiveTaskStatus(tk, today);
    if (statusFilter !== 'ALL' && effStatus !== statusFilter) return false;
    if (priorityFilter !== 'ALL' && tk.Priority !== priorityFilter) return false;
    if (assigneeFilter !== 'ALL' && tk.AssignedTo !== assigneeFilter) return false;
    if (linkedPlanFilter !== 'ALL' && tk.PlanId !== linkedPlanFilter) return false;
    if (q) {
      const planTitle = db.plans.find((p) => p.Id === tk.PlanId)?.Title || '';
      const hay = [
        tk.TaskCode,
        tk.Title,
        tk.Description,
        tk.Category,
        planTitle,
        getPersonName(tk.AssignedTo),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const switchMainTab = (next: MainTab) => {
    setTab(next);
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
    setDeptFilter('ALL');
    setMonthFilter('ALL');
    setAssigneeFilter('ALL');
    setLinkedPlanFilter('ALL');
  };

  // Modal openers
  const openCreatePlanModal = (period: 'Annual' | 'Monthly') => {
    const count = yearPlans.filter((p) => getPlanPeriod(p) === period).length + 1;
    const prefix = period === 'Monthly' ? 'PLN-M' : 'PLN-Y';
    setEditingPlanId(null);
    setPlanForm({
      ...EMPTY_PLAN_FORM,
      PlanCode: `${prefix}-${String(count).padStart(2, '0')}`,
      PlanPeriod: period,
      SchoolYearId: activeYearId || db.schoolYears[0]?.Id || '',
      ShamsiMonth: 1,
      ResponsibleId: db.personnel[0]?.Id || '',
      ApprovedBy: db.personnel.find((p) => p.PersonnelType === 'Admin')?.FirstName || '',
      ApprovalDate: today,
      StartDate: today,
      EndDate: today,
    });
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (p: Plan) => {
    setEditingPlanId(p.Id);
    setPlanForm({
      PlanCode: p.PlanCode || '',
      PlanPeriod: getPlanPeriod(p),
      SchoolYearId: p.SchoolYearId || activeYearId || '',
      ShamsiMonth: p.ShamsiMonth || 1,
      Title: p.Title,
      Goal: p.Goal,
      Description: p.Description,
      Indicators: p.Indicators || '',
      RequiredResources: p.RequiredResources || '',
      Collaborators: p.Collaborators || '',
      ApprovedBy: p.ApprovedBy || '',
      ApprovalDate: p.ApprovalDate || '',
      Department: p.Department,
      ResponsibleId: p.ResponsibleId,
      Priority: p.Priority,
      Status: p.Status,
      Budget: p.Budget,
      StartDate: p.StartDate,
      EndDate: p.EndDate,
      ExpectedOutcome: p.ExpectedOutcome || '',
      Notes: p.Notes || '',
    });
    setPlanModalOpen(true);
  };

  const openPlanFollowUpModal = (p: Plan) => {
    const currentPct = getEffectivePlanProgress(p, db.planProgress);
    setFollowUpPlanId(p.Id);
    setEditingPlanProgressId(null);
    setPlanFollowUpForm({
      Date: today,
      ProgressPercent: currentPct,
      Status: p.Status,
      Actions: '',
      Issues: '',
      NextAction: '',
      ResponsibleId: p.ResponsibleId || db.personnel[0]?.Id || '',
      Notes: '',
    });
  };

  const startEditPlanFollowUp = (entry: PlanProgress) => {
    setEditingPlanProgressId(entry.Id);
    setPlanFollowUpForm({
      Date: entry.Date,
      ProgressPercent: entry.ProgressPercent,
      Status: (['Planned', 'InProgress', 'Completed', 'OnHold'].includes(entry.Status)
        ? entry.Status
        : 'InProgress') as Plan['Status'],
      Actions: entry.Actions,
      Issues: entry.Issues,
      NextAction: entry.NextAction,
      ResponsibleId: entry.ResponsibleId,
      Notes: entry.Notes,
    });
  };

  const openCreateTaskModal = () => {
    const count = yearTasks.length + 1;
    setEditingTaskId(null);
    setTaskForm({
      ...EMPTY_TASK_FORM,
      TaskCode: `TSK-${String(count).padStart(2, '0')}`,
      SchoolYearId: activeYearId || db.schoolYears[0]?.Id || '',
      AssignedTo: db.personnel[0]?.Id || '',
      AssignedBy: db.personnel.find((p) => p.PersonnelType === 'Admin')?.Id || db.personnel[0]?.Id || '',
      AssignmentDate: today,
      StartDate: today,
      DueDate: today,
    });
    setTaskModalOpen(true);
  };

  const openEditTaskModal = (tk: TaskItem) => {
    setEditingTaskId(tk.Id);
    setTaskForm({
      TaskCode: tk.TaskCode || '',
      PlanId: tk.PlanId || '',
      SchoolYearId: tk.SchoolYearId || activeYearId || '',
      Category: tk.Category || '',
      AssignedBy: tk.AssignedBy || '',
      Title: tk.Title,
      Description: tk.Description,
      AssignedTo: tk.AssignedTo,
      AssignmentDate: tk.AssignmentDate,
      StartDate: tk.StartDate,
      DueDate: tk.DueDate,
      Priority: tk.Priority,
      Status: tk.Status,
      ProgressPercent: tk.ProgressPercent,
      CompletionDate: tk.CompletionDate,
      CompletionReport: tk.CompletionReport,
      Notes: tk.Notes,
    });
    setTaskModalOpen(true);
  };

  const openTaskFollowUpModal = (tk: TaskItem) => {
    setFollowUpTaskId(tk.Id);
    setEditingTaskFollowUpId(null);
    setTaskFollowUpForm({
      Date: today,
      ProgressPercent: tk.ProgressPercent,
      Status: tk.Status,
      Actions: '',
      Obstacles: '',
      NextAction: '',
      FollowedBy: tk.AssignedBy || db.personnel[0]?.Id || '',
      Notes: '',
    });
  };

  const startEditTaskFollowUp = (entry: TaskFollowUp) => {
    setEditingTaskFollowUpId(entry.Id);
    setTaskFollowUpForm({
      Date: entry.Date,
      ProgressPercent: entry.ProgressPercent,
      Status: entry.Status,
      Actions: entry.Actions,
      Obstacles: entry.Obstacles,
      NextAction: entry.NextAction,
      FollowedBy: entry.FollowedBy,
      Notes: entry.Notes,
    });
  };

  // Save handlers
  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planForm.Title.trim()) return;
    const payload: Omit<Plan, 'Id'> = {
      PlanCode: planForm.PlanCode.trim(),
      PlanPeriod: planForm.PlanPeriod,
      SchoolYearId: planForm.SchoolYearId || activeYearId,
      ShamsiMonth: planForm.PlanPeriod === 'Monthly' ? Number(planForm.ShamsiMonth) || 1 : undefined,
      Title: planForm.Title.trim(),
      Goal: planForm.Goal.trim(),
      Description: planForm.Description.trim() || planForm.Goal.trim(),
      Indicators: planForm.Indicators.trim(),
      RequiredResources: planForm.RequiredResources.trim(),
      Collaborators: planForm.Collaborators.trim(),
      ApprovedBy: planForm.ApprovedBy.trim(),
      ApprovalDate: planForm.ApprovalDate,
      StartDate: planForm.StartDate || today,
      EndDate: planForm.EndDate || today,
      ResponsibleId: planForm.ResponsibleId,
      Department: planForm.Department.trim() || 'علمي څانګه',
      Priority: planForm.Priority,
      Status: planForm.Status,
      Budget: Math.max(0, Number(planForm.Budget) || 0),
      ExpectedOutcome: planForm.ExpectedOutcome.trim(),
      Notes: planForm.Notes.trim(),
    };

    if (editingPlanId) {
      updateDb((prev) => ({
        ...prev,
        plans: prev.plans.map((p) => (p.Id === editingPlanId ? { ...p, ...payload } : p)),
      }));
    } else {
      updateDb((prev) => ({
        ...prev,
        plans: [{ Id: uid('pln'), ...payload }, ...prev.plans],
      }));
    }
    setPlanModalOpen(false);
    setEditingPlanId(null);
  };

  const handleSavePlanFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpPlanId || !planFollowUpForm.Actions.trim()) return;
    const normalizedPct =
      planFollowUpForm.Status === 'Completed'
        ? 100
        : Math.max(0, Math.min(100, Number(planFollowUpForm.ProgressPercent) || 0));
    const finalStatus: Plan['Status'] =
      normalizedPct >= 100 ? 'Completed' : planFollowUpForm.Status;

    updateDb((prev) => {
      const nextProgress = editingPlanProgressId
        ? prev.planProgress.map((pp) =>
            pp.Id === editingPlanProgressId
              ? {
                  ...pp,
                  Date: planFollowUpForm.Date || today,
                  ProgressPercent: normalizedPct,
                  Status: finalStatus,
                  Actions: planFollowUpForm.Actions.trim(),
                  Issues: planFollowUpForm.Issues.trim(),
                  NextAction: planFollowUpForm.NextAction.trim(),
                  ResponsibleId: planFollowUpForm.ResponsibleId,
                  Notes: planFollowUpForm.Notes.trim(),
                }
              : pp,
          )
        : [
            ...prev.planProgress,
            {
              Id: uid('pp'),
              PlanId: followUpPlanId,
              Date: planFollowUpForm.Date || today,
              ProgressPercent: normalizedPct,
              Status: finalStatus,
              Actions: planFollowUpForm.Actions.trim(),
              Issues: planFollowUpForm.Issues.trim(),
              NextAction: planFollowUpForm.NextAction.trim(),
              ResponsibleId: planFollowUpForm.ResponsibleId,
              Notes: planFollowUpForm.Notes.trim(),
            },
          ];

      const nextPlans = prev.plans.map((p) =>
        p.Id === followUpPlanId ? { ...p, Status: finalStatus } : p,
      );

      return {
        ...prev,
        planProgress: nextProgress,
        plans: nextPlans,
      };
    });

    setEditingPlanProgressId(null);
    setPlanFollowUpForm({
      Date: today,
      ProgressPercent: normalizedPct,
      Status: finalStatus,
      Actions: '',
      Issues: '',
      NextAction: '',
      ResponsibleId: planFollowUpForm.ResponsibleId,
      Notes: '',
    });
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.Title.trim()) return;
    const pct =
      taskForm.Status === 'Completed'
        ? 100
        : Math.max(0, Math.min(100, Number(taskForm.ProgressPercent) || 0));
    const status: TaskItem['Status'] = pct >= 100 ? 'Completed' : taskForm.Status;
    const payload: Omit<TaskItem, 'Id'> = {
      TaskCode: taskForm.TaskCode.trim(),
      PlanId: taskForm.PlanId || undefined,
      SchoolYearId: taskForm.SchoolYearId || activeYearId,
      Category: taskForm.Category.trim(),
      AssignedBy: taskForm.AssignedBy || undefined,
      Title: taskForm.Title.trim(),
      Description: taskForm.Description.trim(),
      AssignedTo: taskForm.AssignedTo,
      AssignmentDate: taskForm.AssignmentDate || today,
      StartDate: taskForm.StartDate || taskForm.AssignmentDate || today,
      DueDate: taskForm.DueDate || today,
      Priority: taskForm.Priority,
      Status: status,
      ProgressPercent: pct,
      CompletionDate: status === 'Completed' ? taskForm.CompletionDate || today : '',
      CompletionReport: taskForm.CompletionReport.trim(),
      Notes: taskForm.Notes.trim(),
    };

    if (editingTaskId) {
      updateDb((prev) => ({
        ...prev,
        tasks: prev.tasks.map((tk) => (tk.Id === editingTaskId ? { ...tk, ...payload } : tk)),
      }));
    } else {
      updateDb((prev) => ({
        ...prev,
        tasks: [{ Id: uid('tsk'), ...payload }, ...prev.tasks],
      }));
    }
    setTaskModalOpen(false);
    setEditingTaskId(null);
  };

  const handleSaveTaskFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpTaskId || !taskFollowUpForm.Actions.trim()) return;
    const normalizedPct =
      taskFollowUpForm.Status === 'Completed'
        ? 100
        : Math.max(0, Math.min(100, Number(taskFollowUpForm.ProgressPercent) || 0));
    const finalStatus: TaskItem['Status'] =
      normalizedPct >= 100 ? 'Completed' : taskFollowUpForm.Status;

    updateDb((prev) => {
      const existingFollowUps = prev.taskFollowUps || [];
      const nextFollowUps: TaskFollowUp[] = editingTaskFollowUpId
        ? existingFollowUps.map((tf) =>
            tf.Id === editingTaskFollowUpId
              ? {
                  ...tf,
                  Date: taskFollowUpForm.Date || today,
                  ProgressPercent: normalizedPct,
                  Status: finalStatus,
                  Actions: taskFollowUpForm.Actions.trim(),
                  Obstacles: taskFollowUpForm.Obstacles.trim(),
                  NextAction: taskFollowUpForm.NextAction.trim(),
                  FollowedBy: taskFollowUpForm.FollowedBy,
                  Notes: taskFollowUpForm.Notes.trim(),
                }
              : tf,
          )
        : [
            ...existingFollowUps,
            {
              Id: uid('tf'),
              TaskId: followUpTaskId,
              Date: taskFollowUpForm.Date || today,
              ProgressPercent: normalizedPct,
              Status: finalStatus,
              Actions: taskFollowUpForm.Actions.trim(),
              Obstacles: taskFollowUpForm.Obstacles.trim(),
              NextAction: taskFollowUpForm.NextAction.trim(),
              FollowedBy: taskFollowUpForm.FollowedBy,
              Notes: taskFollowUpForm.Notes.trim(),
            },
          ];

      const nextTasks = prev.tasks.map((tk) => {
        if (tk.Id !== followUpTaskId) return tk;
        const derived = deriveTaskStateFromFollowUps(tk, nextFollowUps);
        return { ...tk, ...derived };
      });

      return {
        ...prev,
        taskFollowUps: nextFollowUps,
        tasks: nextTasks,
      };
    });

    setEditingTaskFollowUpId(null);
    setTaskFollowUpForm({
      Date: today,
      ProgressPercent: normalizedPct,
      Status: finalStatus,
      Actions: '',
      Obstacles: '',
      NextAction: '',
      FollowedBy: taskFollowUpForm.FollowedBy,
      Notes: '',
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'plan') {
      updateDb((prev) => ({
        ...prev,
        plans: prev.plans.filter((p) => p.Id !== deleteTarget.id),
        planProgress: prev.planProgress.filter((pp) => pp.PlanId !== deleteTarget.id),
        tasks: prev.tasks.map((tk) =>
          tk.PlanId === deleteTarget.id ? { ...tk, PlanId: undefined } : tk,
        ),
      }));
      if (followUpPlanId === deleteTarget.id) setFollowUpPlanId(null);
    } else if (deleteTarget.kind === 'planProgress') {
      updateDb((prev) => ({
        ...prev,
        planProgress: prev.planProgress.filter((pp) => pp.Id !== deleteTarget.id),
      }));
      if (editingPlanProgressId === deleteTarget.id) setEditingPlanProgressId(null);
    } else if (deleteTarget.kind === 'task') {
      updateDb((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((tk) => tk.Id !== deleteTarget.id),
        taskFollowUps: (prev.taskFollowUps || []).filter(
          (tf) => tf.TaskId !== deleteTarget.id,
        ),
      }));
      if (followUpTaskId === deleteTarget.id) setFollowUpTaskId(null);
    } else if (deleteTarget.kind === 'taskFollowUp') {
      updateDb((prev) => {
        const nextFollowUps = (prev.taskFollowUps || []).filter(
          (tf) => tf.Id !== deleteTarget.id,
        );
        const nextTasks = prev.tasks.map((tk) => {
          if (tk.Id !== deleteTarget.taskId) return tk;
          const remaining = getTaskFollowUpsSorted(tk.Id, nextFollowUps);
          if (remaining.length === 0) return tk;
          return { ...tk, ...deriveTaskStateFromFollowUps(tk, nextFollowUps) };
        });
        return { ...prev, taskFollowUps: nextFollowUps, tasks: nextTasks };
      });
      if (editingTaskFollowUpId === deleteTarget.id) setEditingTaskFollowUpId(null);
    }
    setDeleteTarget(null);
  };

  // Export configurations per active tab
  const exportConfig = (() => {
    if (tab === 'annual' || tab === 'monthly') {
      return {
        title:
          tab === 'annual'
            ? tri('کلني پلانونه', 'پلان‌های سالانه', 'Annual Plans')
            : tri('میاشتيني پلانونه', 'پلان‌های ماهوار', 'Monthly Plans'),
        filename: `plans-${tab}`,
        headers: [
          tri('کوډ', 'کود', 'Code'),
          tri('د پلان ډول', 'نوع پلان', 'Period'),
          tri('میاشت', 'ماه', 'Month'),
          tri('عنوان', 'عنوان', 'Title'),
          tri('موخه / هدف', 'هدف', 'Goal'),
          tri('څانګه', 'بخش', 'Department'),
          tri('مسوول', 'مسوول', 'Responsible'),
          tri('شاخصونه', 'شاخص‌ها', 'Indicators'),
          tri('لازم منابع', 'منابع لازم', 'Resources'),
          tri('منظور کوونکی', 'منظورکننده', 'Approved By'),
          tri('نېټې', 'تاریخ', 'Dates'),
          tri('بودیجه', 'بودجه', 'Budget'),
          tri('پرمختګ', 'پیشرفت', 'Progress'),
          t.status,
        ],
        rows: filteredPlans.map((p) => [
          p.PlanCode || '—',
          getPlanPeriodLabel(getPlanPeriod(p), lang),
          getPlanPeriod(p) === 'Monthly' ? getShamsiMonthLabel(p.ShamsiMonth, lang) : '—',
          p.Title,
          p.Goal,
          p.Department,
          getPersonName(p.ResponsibleId),
          p.Indicators || '—',
          p.RequiredResources || '—',
          p.ApprovedBy || '—',
          `${formatShamsiDate(p.StartDate, lang)} -> ${formatShamsiDate(p.EndDate, lang)}`,
          p.Budget,
          `${getEffectivePlanProgress(p, db.planProgress)}%`,
          getPlanStatusLabel(p.Status, lang),
        ]),
      };
    }

    if (tab === 'tasks') {
      return {
        title: tri('د دندو او تعقیب جدول', 'جدول وظایف و تعقیب', 'Tasks & Execution'),
        filename: 'tasks-list',
        headers: [
          tri('کوډ', 'کود', 'Code'),
          tri('دنده', 'وظیفه', 'Task'),
          tri('تړلی پلان', 'پلان مرتبط', 'Linked Plan'),
          tri('مسوول', 'مسوول', 'Assigned To'),
          tri('سپارونکی', 'سپارنده', 'Assigned By'),
          tri('سپارلو نېټه', 'تاریخ سپردن', 'Assigned Date'),
          tri('پای نېټه', 'موعد', 'Due Date'),
          tri('لومړیتوب', 'اولویت', 'Priority'),
          tri('پرمختګ', 'پیشرفت', 'Progress'),
          t.status,
        ],
        rows: filteredTasks.map((tk) => {
          const eff = getEffectiveTaskStatus(tk, today);
          const planTitle = db.plans.find((p) => p.Id === tk.PlanId)?.Title || '—';
          return [
            tk.TaskCode || '—',
            tk.Title,
            planTitle,
            getPersonName(tk.AssignedTo),
            getPersonName(tk.AssignedBy),
            formatShamsiDate(tk.AssignmentDate, lang),
            formatShamsiDate(tk.DueDate, lang),
            getPriorityLabel(tk.Priority, lang),
            `${eff === 'Completed' ? 100 : tk.ProgressPercent}%`,
            getTaskStatusLabel(eff, lang),
          ];
        }),
      };
    }

    if (reportTab === 'plans') {
      return {
        title: tri('د پلانونو جامع راپور', 'گزارش جامع پلان‌ها', 'Plans Report'),
        filename: 'plans-report',
        headers: [
          tri('کوډ', 'کود', 'Code'),
          tri('ډول / میاشت', 'نوع / ماه', 'Type / Month'),
          tri('عنوان', 'عنوان', 'Title'),
          tri('څانګه', 'بخش', 'Department'),
          tri('مسوول', 'مسوول', 'Responsible'),
          tri('تعقیبونه', 'تعقیب‌ها', 'Follow-ups'),
          tri('بودیجه', 'بودجه', 'Budget'),
          tri('پرمختګ', 'پیشرفت', 'Progress'),
          t.status,
        ],
        rows: plansReport.rows.map((r) => [
          r.plan.PlanCode || '—',
          r.period === 'Monthly'
            ? `${getPlanPeriodLabel('Monthly', lang)} (${getShamsiMonthLabel(r.plan.ShamsiMonth, lang)})`
            : getPlanPeriodLabel('Annual', lang),
          r.plan.Title,
          r.plan.Department,
          r.responsibleName,
          r.followUpCount,
          r.plan.Budget,
          `${r.progress}%`,
          r.isOverdue
            ? `${getPlanStatusLabel(r.plan.Status, lang)} (${tri('وخت تېر', 'تأخیر', 'Overdue')})`
            : getPlanStatusLabel(r.plan.Status, lang),
        ]),
        extraSheets: [
          {
            sheetName: tri('څانګو احصایه', 'احصائیه بخش‌ها', 'Departments'),
            headers: [
              tri('څانګه', 'بخش', 'Department'),
              tri('ټول پلانونه', 'کل پلان‌ها', 'Total'),
              tri('کلني', 'سالانه', 'Annual'),
              tri('میاشتيني', 'ماهوار', 'Monthly'),
              tri('بشپړ شوي', 'تکمیل‌شده', 'Completed'),
              tri('اوسط پرمختګ', 'اوسط پیشرفت', 'Avg %'),
              tri('بودیجه', 'بودجه', 'Budget'),
            ],
            rows: plansReport.byDepartment.map((d) => [
              d.department,
              d.total,
              d.annual,
              d.monthly,
              d.completed,
              `${d.avgProgress}%`,
              d.budget,
            ]),
          },
        ],
      };
    }

    return {
      title: tri('د دندو جامع راپور', 'گزارش جامع وظایف', 'Tasks Report'),
      filename: 'tasks-report',
      headers: [
        tri('کوډ', 'کود', 'Code'),
        tri('دنده', 'وظیفه', 'Task'),
        tri('تړلی پلان', 'پلان مرتبط', 'Linked Plan'),
        tri('مسوول', 'مسوول', 'Assignee'),
        tri('پای نېټه', 'موعد', 'Due Date'),
        tri('تعقیبونه', 'تعقیب‌ها', 'Follow-ups'),
        tri('پرمختګ', 'پیشرفت', 'Progress'),
        t.status,
        tri('وروستی اجراآت', 'آخرین اجراآت', 'Latest Action'),
      ],
      rows: tasksReport.rows.map((r) => [
        r.task.TaskCode || '—',
        r.task.Title,
        r.linkedPlanTitle,
        r.assigneeName,
        formatShamsiDate(r.task.DueDate, lang),
        r.followUpCount,
        `${r.effectiveStatus === 'Completed' ? 100 : r.task.ProgressPercent}%`,
        getTaskStatusLabel(r.effectiveStatus, lang),
        r.latestFollowUp?.Actions || r.task.CompletionReport || '—',
      ]),
      extraSheets: [
        {
          sheetName: tri('د پرسونل کاري بار', 'بار کاری پرسونل', 'Assignee Summary'),
          headers: [
            tri('مسوول', 'مسوول', 'Assignee'),
            tri('ټولې دندې', 'کل وظایف', 'Total'),
            tri('بشپړې شوې', 'تکمیل‌شده', 'Completed'),
            tri('په جریان کې', 'در حال اجرا', 'In Progress'),
            tri('پاتې', 'در انتظار', 'Pending'),
            tri('وخت تېر', 'تأخیرشده', 'Overdue'),
            tri('اوسط پرمختګ', 'اوسط پیشرفت', 'Avg %'),
          ],
          rows: tasksReport.byAssignee.map((a) => [
            a.name,
            a.total,
            a.completed,
            a.inProgress,
            a.pending,
            a.overdue,
            `${a.avgProgress}%`,
          ]),
        },
      ],
    };
  })();

  const activeFollowUpPlan = followUpPlanId
    ? db.plans.find((p) => p.Id === followUpPlanId) || null
    : null;
  const activePlanFollowUps = activeFollowUpPlan
    ? getPlanFollowUpsSorted(activeFollowUpPlan.Id, db.planProgress).slice().reverse()
    : [];

  const activeFollowUpTask = followUpTaskId
    ? db.tasks.find((tk) => tk.Id === followUpTaskId) || null
    : null;
  const activeTaskFollowUps = activeFollowUpTask
    ? getTaskFollowUpsSorted(activeFollowUpTask.Id, db.taskFollowUps || []).slice().reverse()
    : [];

  return (
    <div className="space-y-5">
      {/* Top 4-Card Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tri('کلني پلانونه', 'پلان‌های سالانه', 'Annual Plans')}</span>
            <CalendarDays className="w-4 h-4 text-teal-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-bold text-slate-900 font-mono-num">
              {plansReport.annualCount}
            </span>
            <span className="text-xs text-teal-700 font-medium">
              <span className="font-mono-num">{plansReport.annualAvgProgress}%</span>{' '}
              {tri('اوسط پرمختګ', 'اوسط پیشرفت', 'avg')}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tri('میاشتيني پلانونه', 'پلان‌های ماهوار', 'Monthly Plans')}</span>
            <ListChecks className="w-4 h-4 text-sky-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-bold text-slate-900 font-mono-num">
              {plansReport.monthlyCount}
            </span>
            <span className="text-xs text-sky-700 font-medium">
              <span className="font-mono-num">{plansReport.monthlyAvgProgress}%</span>{' '}
              {tri('اوسط پرمختګ', 'اوسط پیشرفت', 'avg')}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tri('ټوله بودیجه او تطبیق', 'مجموع بودجه و تطبیق', 'Budget & Execution')}</span>
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-bold text-slate-900 font-mono-num">
              {plansReport.totalBudget.toLocaleString()}
            </span>
            <span className="text-xs text-slate-600">{t.currency}</span>
            <span className="text-xs text-emerald-700 font-medium ms-auto font-mono-num">
              {plansReport.avgProgress}%
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tri('دندې او تعقیب', 'وظایف و تعقیب', 'Tasks & Tracking')}</span>
            <ClipboardCheck className="w-4 h-4 text-amber-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-bold text-slate-900 font-mono-num">
              {tasksReport.completedCount}/{tasksReport.totalTasks}
            </span>
            <span className="text-xs text-slate-600">{tri('بشپړې شوې', 'تکمیل', 'done')}</span>
            {tasksReport.overdueCount > 0 && (
              <span className="text-[11px] font-medium text-rose-700 ms-auto">
                <span className="font-mono-num">{tasksReport.overdueCount}</span>{' '}
                {tri('وخت تېر', 'تأخیر', 'overdue')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {canAccessSubTab(userAccess, 'plans', 'annual') && (
            <button
              type="button"
              onClick={() => switchMainTab('annual')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'annual' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('کلني پلانونه', 'پلان‌های سالانه', 'Annual Plans')} (
              <span className="font-mono-num">{plansReport.annualCount}</span>)
            </button>
          )}
          {canAccessSubTab(userAccess, 'plans', 'monthly') && (
            <button
              type="button"
              onClick={() => switchMainTab('monthly')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'monthly' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('میاشتيني پلانونه', 'پلان‌های ماهوار', 'Monthly Plans')} (
              <span className="font-mono-num">{plansReport.monthlyCount}</span>)
            </button>
          )}
          {canAccessSubTab(userAccess, 'plans', 'tasks') && (
            <button
              type="button"
              onClick={() => switchMainTab('tasks')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'tasks' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('دندې او اجراآت', 'وظایف و اجراآت', 'Tasks & Execution')} (
              <span className="font-mono-num">{tasksReport.totalTasks}</span>)
            </button>
          )}
          {canAccessSubTab(userAccess, 'plans', 'reports') && (
            <button
              type="button"
              onClick={() => switchMainTab('reports')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'reports' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{tri('راپورونه او احصایه', 'گزارش‌ها و احصائیه', 'Reports')}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <ExportButtons
            title={exportConfig.title}
            filename={exportConfig.filename}
            headers={exportConfig.headers}
            rows={exportConfig.rows}
            extraSheets={exportConfig.extraSheets}
          />
          {tab === 'annual' && (
            <button
              type="button"
              onClick={() => openCreatePlanModal('Annual')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tri('نوی کلنی پلان', 'پلان سالانه جدید', 'Add Annual Plan')}</span>
            </button>
          )}
          {tab === 'monthly' && (
            <button
              type="button"
              onClick={() => openCreatePlanModal('Monthly')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tri('نوی میاشتینی پلان', 'پلان ماهوار جدید', 'Add Monthly Plan')}</span>
            </button>
          )}
          {tab === 'tasks' && (
            <button
              type="button"
              onClick={openCreateTaskModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tri('نوې دنده', 'وظیفه جدید', 'Add Task')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Localized Filter Toolbar (Plans & Tasks tabs) */}
      {tab !== 'reports' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 no-print">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className={`${inputClassName} ps-9`}
            />
          </div>

          {(tab === 'annual' || tab === 'monthly') && (
            <>
              {tab === 'monthly' && (
                <select
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  aria-label={tri('میاشت', 'ماه', 'Month')}
                  className={selectInlineClassName}
                >
                  <option value="ALL">{tri('ټولې میاشتې', 'همه ماه‌ها', 'All Months')}</option>
                  {shamsiMonths.map((name, idx) => (
                    <option key={idx + 1} value={String(idx + 1)}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label={t.status}
                className={selectInlineClassName}
              >
                <option value="ALL">{t.all} ({t.status})</option>
                <option value="Planned">{getPlanStatusLabel('Planned', lang)}</option>
                <option value="InProgress">{getPlanStatusLabel('InProgress', lang)}</option>
                <option value="Completed">{getPlanStatusLabel('Completed', lang)}</option>
                <option value="OnHold">{getPlanStatusLabel('OnHold', lang)}</option>
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                aria-label={tri('لومړیتوب', 'اولویت', 'Priority')}
                className={selectInlineClassName}
              >
                <option value="ALL">{t.all} ({tri('لومړیتوب', 'اولویت', 'Priority')})</option>
                <option value="High">{getPriorityLabel('High', lang)}</option>
                <option value="Medium">{getPriorityLabel('Medium', lang)}</option>
                <option value="Low">{getPriorityLabel('Low', lang)}</option>
              </select>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label={tri('څانګه', 'بخش', 'Department')}
                className={selectInlineClassName}
              >
                <option value="ALL">{tri('ټولې څانګې', 'همه بخش‌ها', 'All Departments')}</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </>
          )}

          {tab === 'tasks' && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label={t.status}
                className={selectInlineClassName}
              >
                <option value="ALL">{t.all} ({t.status})</option>
                <option value="Pending">{getTaskStatusLabel('Pending', lang)}</option>
                <option value="InProgress">{getTaskStatusLabel('InProgress', lang)}</option>
                <option value="Completed">{getTaskStatusLabel('Completed', lang)}</option>
                <option value="Overdue">{getTaskStatusLabel('Overdue', lang)}</option>
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                aria-label={tri('لومړیتوب', 'اولویت', 'Priority')}
                className={selectInlineClassName}
              >
                <option value="ALL">{t.all} ({tri('لومړیتوب', 'اولویت', 'Priority')})</option>
                <option value="High">{getPriorityLabel('High', lang)}</option>
                <option value="Medium">{getPriorityLabel('Medium', lang)}</option>
                <option value="Low">{getPriorityLabel('Low', lang)}</option>
              </select>
              <select
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
                aria-label={tri('مسوول', 'مسوول', 'Assigned To')}
                className={selectInlineClassName}
              >
                <option value="ALL">{tri('ټول مسوولین', 'همه مسوولین', 'All Assignees')}</option>
                {db.personnel.map((p) => (
                  <option key={p.Id} value={p.Id}>
                    {p.FirstName} {p.FatherName}
                  </option>
                ))}
              </select>
              <select
                value={linkedPlanFilter}
                onChange={(e) => setLinkedPlanFilter(e.target.value)}
                aria-label={tri('تړلی پلان', 'پلان مرتبط', 'Linked Plan')}
                className={selectInlineClassName}
              >
                <option value="ALL">{tri('ټول پلانونه', 'همه پلان‌ها', 'All Plans')}</option>
                {yearPlans.map((p) => (
                  <option key={p.Id} value={p.Id}>
                    {p.Title}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      )}

      {/* Annual or Monthly Plans View */}
      {(tab === 'annual' || tab === 'monthly') && (
        <>
          {filteredPlans.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              {t.noRecords}
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {filteredPlans.map((p) => {
                const period = getPlanPeriod(p);
                const followUps = getPlanFollowUpsSorted(p.Id, db.planProgress);
                const latestPct = getEffectivePlanProgress(p, db.planProgress);
                const latestLog =
                  followUps.length > 0 ? followUps[followUps.length - 1] : undefined;
                const overdue = isPlanOverdue(p, today);

                return (
                  <article
                    key={p.Id}
                    className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      {/* Header Meta & Status */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            {p.PlanCode && (
                              <span className="font-mono-num font-semibold text-slate-600 bg-slate-100 rounded px-2 py-0.5">
                                {p.PlanCode}
                              </span>
                            )}
                            <span className="font-medium text-teal-800 bg-teal-50 border border-teal-200/70 rounded px-2 py-0.5">
                              {getPlanPeriodLabel(period, lang)}
                              {period === 'Monthly' && p.ShamsiMonth
                                ? ` · ${getShamsiMonthLabel(p.ShamsiMonth, lang)}`
                                : ''}
                            </span>
                            <span className="text-slate-600 bg-slate-50 border border-slate-200/70 rounded px-2 py-0.5">
                              {getPriorityLabel(p.Priority, lang)}
                            </span>
                            {overdue && (
                              <span className="font-medium text-rose-700 bg-rose-50 border border-rose-200/80 rounded px-2 py-0.5">
                                {tri('وخت تېر', 'تأخیرشده', 'Overdue')}
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 pt-0.5">{p.Title}</h3>
                        </div>

                        <StatusText
                          label={getPlanStatusLabel(p.Status, lang)}
                          tone={getPlanStatusTone(p.Status, overdue)}
                        />
                      </div>

                      {/* Goal & Description */}
                      <div className="rounded-lg bg-slate-50/80 border border-slate-200/60 p-3 space-y-1.5 text-xs">
                        <div>
                          <span className="font-semibold text-slate-700">
                            {tri('موخه / هدف', 'هدف', 'Goal')}:{' '}
                          </span>
                          <span className="text-slate-800">{p.Goal || '—'}</span>
                        </div>
                        {p.Description && p.Description !== p.Goal && (
                          <div className="text-slate-600 leading-relaxed">{p.Description}</div>
                        )}
                      </div>

                      {/* Official Plan Details Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        <div>
                          <span className="text-slate-500">{tri('څانګه', 'بخش', 'Department')}: </span>
                          <span className="font-medium text-slate-800">{p.Department}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">{tri('مسوول', 'مسوول', 'Responsible')}: </span>
                          <span className="font-medium text-slate-800">
                            {getPersonName(p.ResponsibleId)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">
                            {tri('پیل او پای', 'شروع و ختم', 'Timeline')}:{' '}
                          </span>
                          <span className="font-mono-num text-slate-800">
                            {formatShamsiDate(p.StartDate, lang)} ← {formatShamsiDate(p.EndDate, lang)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">
                            {tri('تعلیمي کال', 'سال تعلیمی', 'Academic Year')}:{' '}
                          </span>
                          <span className="font-mono-num text-slate-800">
                            {getYearName(p.SchoolYearId)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">
                            {tri('منظوري', 'منظوری', 'Approval')}:{' '}
                          </span>
                          <span className="text-slate-800">
                            {p.ApprovedBy || '—'}
                            {p.ApprovalDate ? (
                              <span className="font-mono-num text-slate-500">
                                {' '}
                                ({formatShamsiDate(p.ApprovalDate, lang)})
                              </span>
                            ) : (
                              ''
                            )}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">
                            {tri('تخمیني بودیجه', 'بودجه تخمینی', 'Budget')}:{' '}
                          </span>
                          <span className="font-mono-num font-semibold text-slate-900">
                            {p.Budget.toLocaleString()}
                          </span>{' '}
                          <span className="text-slate-600">{t.currency}</span>
                        </div>
                        {p.Indicators && (
                          <div className="sm:col-span-2">
                            <span className="text-slate-500">
                              {tri('د ارزونې شاخصونه', 'شاخص‌های ارزیابی', 'Indicators')}:{' '}
                            </span>
                            <span className="text-slate-800">{p.Indicators}</span>
                          </div>
                        )}
                        {p.RequiredResources && (
                          <div className="sm:col-span-2">
                            <span className="text-slate-500">
                              {tri('لازم منابع او وسایل', 'منابع و وسایل لازم', 'Required Resources')}:{' '}
                            </span>
                            <span className="text-slate-800">{p.RequiredResources}</span>
                          </div>
                        )}
                        {p.Collaborators && (
                          <div>
                            <span className="text-slate-500">
                              {tri('همکاران', 'همکاران', 'Collaborators')}:{' '}
                            </span>
                            <span className="text-slate-800">{p.Collaborators}</span>
                          </div>
                        )}
                        {p.ExpectedOutcome && (
                          <div>
                            <span className="text-slate-500">
                              {tri('متوقعه پایله', 'نتیجه متوقعه', 'Expected Outcome')}:{' '}
                            </span>
                            <span className="text-slate-800">{p.ExpectedOutcome}</span>
                          </div>
                        )}
                      </div>

                      {/* Progress Bar & Latest Follow-up */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600">
                            {tri('د تطبیق پرمختګ', 'پیشرفت تطبیق', 'Execution Progress')} (
                            <span className="font-mono-num">{followUps.length}</span>{' '}
                            {tri('تعقیبونه', 'تعقیب', 'logs')})
                          </span>
                          <span className="font-mono-num font-bold text-teal-700">{latestPct}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              latestPct >= 100
                                ? 'bg-emerald-600'
                                : overdue
                                  ? 'bg-rose-600'
                                  : 'bg-teal-600'
                            }`}
                            style={{ width: `${latestPct}%` }}
                          />
                        </div>
                        {latestLog && (
                          <div className="text-[11px] text-slate-600 pt-0.5">
                            <span className="font-medium text-slate-700">
                              {tri('وروستی تعقیب', 'آخرین تعقیب', 'Latest Follow-up')} (
                              <span className="font-mono-num">
                                {formatShamsiDate(latestLog.Date, lang)}
                              </span>
                              ):{' '}
                            </span>
                            <span>{latestLog.Actions}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons: Follow-up, Edit, Delete */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100 no-print">
                      <button
                        type="button"
                        onClick={() => openPlanFollowUpModal(p)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 hover:bg-teal-100 px-3 py-1.5 text-xs font-medium text-teal-800 whitespace-nowrap cursor-pointer"
                      >
                        <ListChecks className="w-3.5 h-3.5" />
                        <span>{tri('تعقیب', 'تعقیب', 'Follow-up')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditPlanModal(p)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{t.edit}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({ kind: 'plan', id: p.Id, title: p.Title })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/60 hover:bg-rose-100 px-3 py-1.5 text-xs font-medium text-rose-700 whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.delete}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Tasks & Execution View */}
      {tab === 'tasks' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">
                  {tri('کوډ / دنده', 'کود / وظیفه', 'Code / Task')}
                </th>
                <th className="px-4 py-3 text-start font-semibold">
                  {tri('تړلی پلان / څانګه', 'پلان مرتبط / بخش', 'Plan / Category')}
                </th>
                <th className="px-4 py-3 text-start font-semibold">
                  {tri('مسوول / سپارونکی', 'مسوول / سپارنده', 'Assignee / By')}
                </th>
                <th className="px-4 py-3 text-start font-semibold">
                  {tri('نېټې', 'تاریخ‌ها', 'Dates')}
                </th>
                <th className="px-4 py-3 text-start font-semibold">
                  {tri('لومړیتوب', 'اولویت', 'Priority')}
                </th>
                <th className="px-4 py-3 text-start font-semibold">
                  {tri('پرمختګ', 'پیشرفت', 'Progress')}
                </th>
                <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                <th className="px-4 py-3 text-end font-semibold no-print">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredTasks.map((tk) => {
                  const effStatus = getEffectiveTaskStatus(tk, today);
                  const followUpCount = getTaskFollowUpsSorted(
                    tk.Id,
                    db.taskFollowUps || [],
                  ).length;
                  const linkedPlan = tk.PlanId
                    ? db.plans.find((p) => p.Id === tk.PlanId)
                    : undefined;
                  const pct = effStatus === 'Completed' ? 100 : tk.ProgressPercent;

                  return (
                    <tr key={tk.Id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center gap-1.5">
                          {tk.TaskCode && (
                            <span className="font-mono-num text-[11px] bg-slate-100 text-slate-600 rounded px-1.5 py-0.5 whitespace-nowrap shrink-0">
                              {tk.TaskCode}
                            </span>
                          )}
                          <span className="font-semibold text-slate-900">{tk.Title}</span>
                        </div>
                        {tk.Description && (
                          <div className="text-[11px] text-slate-500 mt-0.5 max-w-xs">
                            {tk.Description}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-slate-700">
                        <div>{linkedPlan?.Title || '—'}</div>
                        {tk.Category && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{tk.Category}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-slate-700">
                        <div className="font-medium text-slate-900">
                          {getPersonName(tk.AssignedTo)}
                        </div>
                        {tk.AssignedBy && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {tri('سپارونکی', 'سپارنده', 'By')}: {getPersonName(tk.AssignedBy)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-slate-600 whitespace-nowrap">
                        <div>
                          <span className="text-slate-400">
                            {tri('پای', 'موعد', 'Due')}:{' '}
                          </span>
                          <span className="font-mono-num text-slate-800 font-medium">
                            {formatShamsiDate(tk.DueDate, lang)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {tri('سپارل', 'ابلاغ', 'Assigned')}:{' '}
                          <span className="font-mono-num">
                            {formatShamsiDate(tk.AssignmentDate, lang)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap text-slate-700">
                        {getPriorityLabel(tk.Priority, lang)}
                      </td>
                      <td className="px-4 py-3 align-top min-w-[120px]">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-mono-num font-semibold text-teal-800">{pct}%</span>
                          <span className="text-slate-500">
                            <span className="font-mono-num">{followUpCount}</span>{' '}
                            {tri('تعقیب', 'تعقیب', 'logs')}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              effStatus === 'Completed'
                                ? 'bg-emerald-600'
                                : effStatus === 'Overdue'
                                  ? 'bg-rose-600'
                                  : 'bg-teal-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <StatusText
                          label={getTaskStatusLabel(effStatus, lang)}
                          tone={getTaskStatusTone(effStatus)}
                        />
                      </td>
                      <td className="px-4 py-3 align-top text-end no-print">
                        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openTaskFollowUpModal(tk)}
                            className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50/70 hover:bg-teal-100 px-2.5 py-1 text-[11px] font-medium text-teal-800 whitespace-nowrap cursor-pointer"
                          >
                            <ListChecks className="w-3 h-3" />
                            <span>{tri('تعقیب', 'تعقیب', 'Follow-up')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditTaskModal(tk)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 whitespace-nowrap cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ kind: 'task', id: tk.Id, title: tk.Title })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50/60 hover:bg-rose-100 px-2.5 py-1 text-[11px] font-medium text-rose-700 whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Reports & Analytics Tab */}
      {tab === 'reports' && (
        <div className="space-y-5">
          {/* Report Type Switcher: Plans Report vs Tasks Report */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 no-print">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReportTab('plans')}
                className={`rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                  reportTab === 'plans'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tri('د پلانونو راپور', 'گزارش پلان‌ها', 'Plans Report')}
              </button>
              <button
                type="button"
                onClick={() => setReportTab('tasks')}
                className={`rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                  reportTab === 'tasks'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tri('د دندو راپور', 'گزارش وظایف', 'Tasks Report')}
              </button>
            </div>
            <div className="text-xs text-slate-500">
              {tri('د چاپ، PDF او Excel راپور پورته چمتو دی', 'چاپ، PDF و اکسل در بالا آماده است', 'Print, PDF & Excel available above')}
            </div>
          </div>

          {reportTab === 'plans' && (
            <div className="space-y-5">
              {/* Plans Report Summary Metrics */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{tri('ټول پلانونه', 'کل پلان‌ها', 'Total Plans')}</div>
                  <div className="mt-1 text-lg font-bold text-slate-900 font-mono-num">{plansReport.totalPlans}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{tri('کلني / میاشتيني', 'سالانه / ماهوار', 'Annual / Monthly')}</div>
                  <div className="mt-1 text-lg font-bold text-teal-800 font-mono-num">
                    {plansReport.annualCount} / {plansReport.monthlyCount}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{tri('بشپړ شوي', 'تکمیل‌شده', 'Completed')}</div>
                  <div className="mt-1 text-lg font-bold text-emerald-700 font-mono-num">
                    {plansReport.completedCount} ({plansReport.completionRate}%)
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{tri('په جریان کې', 'در حال اجرا', 'In Progress')}</div>
                  <div className="mt-1 text-lg font-bold text-sky-700 font-mono-num">{plansReport.inProgressCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{tri('وخت تېر پلانونه', 'پلان‌های تأخیردار', 'Overdue')}</div>
                  <div className="mt-1 text-lg font-bold text-rose-700 font-mono-num">{plansReport.overdueCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{tri('اوسط پرمختګ', 'اوسط پیشرفت', 'Avg Progress')}</div>
                  <div className="mt-1 text-lg font-bold text-slate-900 font-mono-num">{plansReport.avgProgress}%</div>
                </div>
              </div>

              {/* Annual vs Monthly Comparison + Department Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {tri('د کلني او میاشتيني پلانونو پرتله', 'مقایسه پلان سالانه و ماهوار', 'Annual vs Monthly Plans')}
                  </h3>
                  <div className="space-y-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="font-medium text-slate-800">
                          {getPlanPeriodLabel('Annual', lang)} (<span className="font-mono-num">{plansReport.annualCount}</span>)
                        </span>
                        <span className="font-mono-num font-semibold text-teal-800">
                          {plansReport.annualAvgProgress}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-teal-600 rounded-full" style={{ width: `${plansReport.annualAvgProgress}%` }} />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tri('بودیجه', 'بودجه', 'Budget')}:{' '}
                        <span className="font-mono-num">{plansReport.annualBudget.toLocaleString()}</span> {t.currency}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="font-medium text-slate-800">
                          {getPlanPeriodLabel('Monthly', lang)} (<span className="font-mono-num">{plansReport.monthlyCount}</span>)
                        </span>
                        <span className="font-mono-num font-semibold text-sky-800">
                          {plansReport.monthlyAvgProgress}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-sky-600 rounded-full" style={{ width: `${plansReport.monthlyAvgProgress}%` }} />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tri('بودیجه', 'بودجه', 'Budget')}:{' '}
                        <span className="font-mono-num">{plansReport.monthlyBudget.toLocaleString()}</span> {t.currency}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-x-auto">
                  <div className="border-b border-slate-100 px-5 py-3.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {tri('د څانګو له مخې د پلانونو احصایه', 'احصائیه پلان‌ها به تفکیک بخش‌ها', 'Plans by Department')}
                    </h3>
                  </div>
                  <table className="w-full text-start text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 text-start font-semibold">{tri('څانګه', 'بخش', 'Department')}</th>
                        <th className="px-4 py-2.5 text-end font-semibold">{tri('ټول', 'کل', 'Total')}</th>
                        <th className="px-4 py-2.5 text-end font-semibold">{tri('کلني', 'سالانه', 'Annual')}</th>
                        <th className="px-4 py-2.5 text-end font-semibold">{tri('میاشتيني', 'ماهوار', 'Monthly')}</th>
                        <th className="px-4 py-2.5 text-end font-semibold">{tri('بشپړ', 'تکمیل', 'Done')}</th>
                        <th className="px-4 py-2.5 text-end font-semibold">{tri('اوسط٪', 'اوسط٪', 'Avg %')}</th>
                        <th className="px-4 py-2.5 text-end font-semibold">{tri('بودیجه', 'بودجه', 'Budget')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {plansReport.byDepartment.map((d) => (
                        <tr key={d.department}>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{d.department}</td>
                          <td className="px-4 py-2.5 text-end font-mono-num">{d.total}</td>
                          <td className="px-4 py-2.5 text-end font-mono-num">{d.annual}</td>
                          <td className="px-4 py-2.5 text-end font-mono-num">{d.monthly}</td>
                          <td className="px-4 py-2.5 text-end font-mono-num text-emerald-700">{d.completed}</td>
                          <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-teal-800">{d.avgProgress}%</td>
                          <td className="px-4 py-2.5 text-end font-mono-num">{d.budget.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Full Plans Report Table */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <div className="border-b border-slate-100 px-5 py-3.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {tri('د پلانونو تفصیلي رسمي راپور', 'گزارش رسمی تفصیلی پلان‌ها', 'Official Plans Execution Report')}
                  </h3>
                </div>
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('کوډ', 'کود', 'Code')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('ډول / میاشت', 'نوع / ماه', 'Period')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('عنوان', 'عنوان', 'Title')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('څانګه', 'بخش', 'Department')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('مسوول', 'مسوول', 'Responsible')}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{tri('تعقیبونه', 'تعقیب‌ها', 'Logs')}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{tri('بودیجه', 'بودجه', 'Budget')}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{tri('پرمختګ', 'پیشرفت', 'Progress')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {plansReport.rows.map((r) => (
                      <tr key={r.plan.Id}>
                        <td className="px-4 py-2.5 font-mono-num text-slate-600 whitespace-nowrap">{r.plan.PlanCode || '—'}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {getPlanPeriodLabel(r.period, lang)}
                          {r.period === 'Monthly' && r.plan.ShamsiMonth
                            ? ` · ${getShamsiMonthLabel(r.plan.ShamsiMonth, lang)}`
                            : ''}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{r.plan.Title}</td>
                        <td className="px-4 py-2.5 text-slate-700">{r.plan.Department}</td>
                        <td className="px-4 py-2.5 text-slate-700">{r.responsibleName}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num">{r.followUpCount}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num">{r.plan.Budget.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-teal-800">{r.progress}%</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <StatusText
                            label={getPlanStatusLabel(r.plan.Status, lang)}
                            tone={getPlanStatusTone(r.plan.Status, r.isOverdue)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {reportTab === 'tasks' && (
            <div className="space-y-5">
              {/* Tasks Report Summary Metrics */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{tri('ټولې دندې', 'کل وظایف', 'Total Tasks')}</div>
                  <div className="mt-1 text-lg font-bold text-slate-900 font-mono-num">{tasksReport.totalTasks}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{getTaskStatusLabel('Completed', lang)}</div>
                  <div className="mt-1 text-lg font-bold text-emerald-700 font-mono-num">
                    {tasksReport.completedCount} ({tasksReport.completionRate}%)
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{getTaskStatusLabel('InProgress', lang)}</div>
                  <div className="mt-1 text-lg font-bold text-sky-700 font-mono-num">{tasksReport.inProgressCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{getTaskStatusLabel('Pending', lang)}</div>
                  <div className="mt-1 text-lg font-bold text-amber-700 font-mono-num">{tasksReport.pendingCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{getTaskStatusLabel('Overdue', lang)}</div>
                  <div className="mt-1 text-lg font-bold text-rose-700 font-mono-num">{tasksReport.overdueCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] text-slate-500">{tri('اوسط پرمختګ', 'اوسط پیشرفت', 'Avg Progress')}</div>
                  <div className="mt-1 text-lg font-bold text-slate-900 font-mono-num">{tasksReport.avgProgress}%</div>
                </div>
              </div>

              {/* Assignee Workload & Execution Summary */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <div className="border-b border-slate-100 px-5 py-3.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {tri('د مسوولینو له مخې د دندو احصایه', 'احصائیه وظایف بر اساس مسوولین', 'Tasks Performance by Assignee')}
                  </h3>
                </div>
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('مسوول', 'مسوول', 'Assignee')}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{tri('ټولې', 'کل', 'Total')}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{getTaskStatusLabel('Completed', lang)}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{getTaskStatusLabel('InProgress', lang)}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{getTaskStatusLabel('Pending', lang)}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{getTaskStatusLabel('Overdue', lang)}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{tri('اوسط٪', 'اوسط٪', 'Avg %')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tasksReport.byAssignee.map((a) => (
                      <tr key={a.personnelId}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{a.name}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num">{a.total}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num text-emerald-700">{a.completed}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num text-sky-700">{a.inProgress}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num text-amber-700">{a.pending}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num text-rose-700">{a.overdue}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-teal-800">{a.avgProgress}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Full Tasks Execution Report Table */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <div className="border-b border-slate-100 px-5 py-3.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {tri('د دندو تفصیلي رسمي راپور', 'گزارش رسمی تفصیلی وظایف', 'Official Tasks Execution Report')}
                  </h3>
                </div>
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('کوډ', 'کود', 'Code')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('دنده', 'وظیفه', 'Task')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('تړلی پلان', 'پلان مرتبط', 'Plan')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('مسوول', 'مسوول', 'Assignee')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('پای نېټه', 'موعد', 'Due Date')}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{tri('تعقیبونه', 'تعقیب‌ها', 'Logs')}</th>
                      <th className="px-4 py-2.5 text-end font-semibold">{tri('پرمختګ', 'پیشرفت', 'Progress')}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{t.status}</th>
                      <th className="px-4 py-2.5 text-start font-semibold">{tri('وروستی اجراآت', 'آخرین اجراآت', 'Latest Action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tasksReport.rows.map((r) => (
                      <tr key={r.task.Id}>
                        <td className="px-4 py-2.5 font-mono-num text-slate-600 whitespace-nowrap">{r.task.TaskCode || '—'}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{r.task.Title}</td>
                        <td className="px-4 py-2.5 text-slate-700">{r.linkedPlanTitle}</td>
                        <td className="px-4 py-2.5 text-slate-700">{r.assigneeName}</td>
                        <td className="px-4 py-2.5 font-mono-num text-slate-600 whitespace-nowrap">
                          {formatShamsiDate(r.task.DueDate, lang)}
                        </td>
                        <td className="px-4 py-2.5 text-end font-mono-num">{r.followUpCount}</td>
                        <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-teal-800">
                          {r.effectiveStatus === 'Completed' ? 100 : r.task.ProgressPercent}%
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <StatusText
                            label={getTaskStatusLabel(r.effectiveStatus, lang)}
                            tone={getTaskStatusTone(r.effectiveStatus)}
                          />
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {r.latestFollowUp?.Actions || r.task.CompletionReport || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Plan Add / Edit Modal (Full Official Characteristics) */}
      <Modal
        open={planModalOpen}
        onClose={() => {
          setPlanModalOpen(false);
          setEditingPlanId(null);
        }}
        title={
          editingPlanId
            ? tri('د پلان سمون', 'ویرایش پلان', 'Edit Plan')
            : planForm.PlanPeriod === 'Monthly'
              ? tri('نوی میاشتینی پلان', 'پلان ماهوار جدید', 'New Monthly Plan')
              : tri('نوی کلنی پلان', 'پلان سالانه جدید', 'New Annual Plan')
        }
        size="xl"
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label={tri('د پلان ډول', 'نوع پلان', 'Plan Period')} required>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={planForm.PlanPeriod}
                  onChange={(e) =>
                    setPlanForm({
                      ...planForm,
                      PlanPeriod: e.target.value as 'Annual' | 'Monthly',
                    })
                  }
                >
                  <option value="Annual">{getPlanPeriodLabel('Annual', lang)}</option>
                  <option value="Monthly">{getPlanPeriodLabel('Monthly', lang)}</option>
                </select>
              )}
            </Field>

            {planForm.PlanPeriod === 'Monthly' && (
              <Field label={tri('میاشت', 'ماه', 'Shamsi Month')} required>
                {(id) => (
                  <select
                    id={id}
                    className={selectClassName}
                    value={planForm.ShamsiMonth}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, ShamsiMonth: Number(e.target.value) || 1 })
                    }
                  >
                    {shamsiMonths.map((mName, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}

            <Field label={tri('د پلان کوډ / شمېره', 'کود / شماره پلان', 'Plan Code')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.PlanCode}
                  onChange={(e) => setPlanForm({ ...planForm, PlanCode: e.target.value })}
                />
              )}
            </Field>

            <Field label={tri('تعلیمي کال', 'سال تعلیمی', 'Academic Year')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={planForm.SchoolYearId}
                  onChange={(e) => setPlanForm({ ...planForm, SchoolYearId: e.target.value })}
                >
                  {db.schoolYears.map((sy) => (
                    <option key={sy.Id} value={sy.Id}>
                      {sy.YearName}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label={tri('د پلان عنوان', 'عنوان پلان', 'Plan Title')} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.Title}
                  onChange={(e) => setPlanForm({ ...planForm, Title: e.target.value })}
                  required
                />
              )}
            </Field>

            <Field label={tri('اړونده څانګه', 'بخش مرتبط', 'Department')} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.Department}
                  onChange={(e) => setPlanForm({ ...planForm, Department: e.target.value })}
                  required
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label={tri('اساسي موخه / هدف', 'هدف اساسی', 'Goal')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.Goal}
                  onChange={(e) => setPlanForm({ ...planForm, Goal: e.target.value })}
                />
              )}
            </Field>

            <Field label={tri('متوقعه پایله', 'نتیجه متوقعه', 'Expected Outcome')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.ExpectedOutcome}
                  onChange={(e) => setPlanForm({ ...planForm, ExpectedOutcome: e.target.value })}
                />
              )}
            </Field>
          </div>

          <Field label={tri('تفصیلي فعالیتونه / شرح', 'فعالیت‌های تفصیلی / شرح', 'Description')}>
            {(id) => (
              <textarea
                id={id}
                rows={2}
                className={inputClassName}
                value={planForm.Description}
                onChange={(e) => setPlanForm({ ...planForm, Description: e.target.value })}
              />
            )}
          </Field>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label={tri('د ارزونې او بریا شاخصونه', 'شاخص‌های ارزیابی', 'Success Indicators')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.Indicators}
                  onChange={(e) => setPlanForm({ ...planForm, Indicators: e.target.value })}
                />
              )}
            </Field>

            <Field label={tri('لازم منابع او وسایل', 'منابع و وسایل لازم', 'Required Resources')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.RequiredResources}
                  onChange={(e) => setPlanForm({ ...planForm, RequiredResources: e.target.value })}
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label={tri('مسوول شخص', 'شخص مسوول', 'Responsible')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={planForm.ResponsibleId}
                  onChange={(e) => setPlanForm({ ...planForm, ResponsibleId: e.target.value })}
                >
                  {db.personnel.map((p) => (
                    <option key={p.Id} value={p.Id}>
                      {p.FirstName} {p.FatherName}
                    </option>
                  ))}
                </select>
              )}
            </Field>

            <Field label={tri('لومړیتوب', 'اولویت', 'Priority')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={planForm.Priority}
                  onChange={(e) =>
                    setPlanForm({ ...planForm, Priority: e.target.value as Plan['Priority'] })
                  }
                >
                  <option value="High">{getPriorityLabel('High', lang)}</option>
                  <option value="Medium">{getPriorityLabel('Medium', lang)}</option>
                  <option value="Low">{getPriorityLabel('Low', lang)}</option>
                </select>
              )}
            </Field>

            <Field label={t.status}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={planForm.Status}
                  onChange={(e) =>
                    setPlanForm({ ...planForm, Status: e.target.value as Plan['Status'] })
                  }
                >
                  <option value="Planned">{getPlanStatusLabel('Planned', lang)}</option>
                  <option value="InProgress">{getPlanStatusLabel('InProgress', lang)}</option>
                  <option value="Completed">{getPlanStatusLabel('Completed', lang)}</option>
                  <option value="OnHold">{getPlanStatusLabel('OnHold', lang)}</option>
                </select>
              )}
            </Field>

            <Field label={tri('تخمیني بودیجه', 'بودجه تخمینی', 'Budget')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={planForm.Budget}
                  onChange={(e) => setPlanForm({ ...planForm, Budget: Number(e.target.value) })}
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label={tri('د پیل نېټه', 'تاریخ شروع', 'Start Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={planForm.StartDate}
                  onChange={(val) => setPlanForm({ ...planForm, StartDate: val })}
                />
              )}
            </Field>

            <Field label={tri('د پای نېټه', 'تاریخ ختم', 'End Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={planForm.EndDate}
                  onChange={(val) => setPlanForm({ ...planForm, EndDate: val })}
                />
              )}
            </Field>

            <Field label={tri('منظور کوونکی', 'منظورکننده', 'Approved By')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.ApprovedBy}
                  onChange={(e) => setPlanForm({ ...planForm, ApprovedBy: e.target.value })}
                />
              )}
            </Field>

            <Field label={tri('د منظورۍ نېټه', 'تاریخ منظوری', 'Approval Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={planForm.ApprovalDate}
                  onChange={(val) => setPlanForm({ ...planForm, ApprovalDate: val })}
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label={tri('همکاران / کمېټه', 'همکاران / کمیته', 'Collaborators')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.Collaborators}
                  onChange={(e) => setPlanForm({ ...planForm, Collaborators: e.target.value })}
                />
              )}
            </Field>

            <Field label={tri('ملاحظات', 'ملاحظات', 'Notes')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={planForm.Notes}
                  onChange={(e) => setPlanForm({ ...planForm, Notes: e.target.value })}
                />
              )}
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setPlanModalOpen(false);
                setEditingPlanId(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Plan Follow-Up Modal (تعقیب) */}
      <Modal
        open={Boolean(activeFollowUpPlan)}
        onClose={() => {
          setFollowUpPlanId(null);
          setEditingPlanProgressId(null);
        }}
        title={tri('د پلان تعقیب او پرمختګ ثبت', 'تعقیب پلان و ثبت پیشرفت', 'Plan Follow-up')}
        size="xl"
      >
        {activeFollowUpPlan && (
          <div className="space-y-5">
            {/* Plan Summary Header */}
            <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-3.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900">
                  {activeFollowUpPlan.PlanCode ? `${activeFollowUpPlan.PlanCode} · ` : ''}
                  {activeFollowUpPlan.Title}
                </div>
                <span className="font-mono-num font-bold text-teal-800">
                  {getEffectivePlanProgress(activeFollowUpPlan, db.planProgress)}%
                </span>
              </div>
              <div className="text-slate-600">
                {getPlanPeriodLabel(getPlanPeriod(activeFollowUpPlan), lang)} ·{' '}
                {activeFollowUpPlan.Department} ·{' '}
                {getPersonName(activeFollowUpPlan.ResponsibleId)} ·{' '}
                <span className="font-mono-num">
                  {formatShamsiDate(activeFollowUpPlan.StartDate, lang)} ←{' '}
                  {formatShamsiDate(activeFollowUpPlan.EndDate, lang)}
                </span>
              </div>
            </div>

            {/* Add / Edit Follow-Up Form */}
            <form
              onSubmit={handleSavePlanFollowUp}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-slate-800">
                {editingPlanProgressId
                  ? tri('د تعقیب ریکارډ سمون', 'ویرایش گزارش تعقیب', 'Edit Follow-up Record')
                  : tri('نوی تعقیب ثبتول', 'ثبت تعقیب جدید', 'Log New Follow-up')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label={tri('د تعقیب نېټه', 'تاریخ تعقیب', 'Date')}>
                  {(id) => (
                    <ShamsiDateInput
                      id={id}
                      value={planFollowUpForm.Date}
                      onChange={(val) => setPlanFollowUpForm({ ...planFollowUpForm, Date: val })}
                    />
                  )}
                </Field>
                <Field label={tri('پرمختګ سلنه (%)', 'فیصدی پیشرفت (%)', 'Progress %')}>
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      max={100}
                      className={inputClassName}
                      value={planFollowUpForm.ProgressPercent}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                        setPlanFollowUpForm({
                          ...planFollowUpForm,
                          ProgressPercent: val,
                          Status: val >= 100 ? 'Completed' : planFollowUpForm.Status,
                        });
                      }}
                    />
                  )}
                </Field>
                <Field label={t.status}>
                  {(id) => (
                    <select
                      id={id}
                      className={selectClassName}
                      value={planFollowUpForm.Status}
                      onChange={(e) => {
                        const st = e.target.value as Plan['Status'];
                        setPlanFollowUpForm({
                          ...planFollowUpForm,
                          Status: st,
                          ProgressPercent: st === 'Completed' ? 100 : planFollowUpForm.ProgressPercent,
                        });
                      }}
                    >
                      <option value="Planned">{getPlanStatusLabel('Planned', lang)}</option>
                      <option value="InProgress">{getPlanStatusLabel('InProgress', lang)}</option>
                      <option value="Completed">{getPlanStatusLabel('Completed', lang)}</option>
                      <option value="OnHold">{getPlanStatusLabel('OnHold', lang)}</option>
                    </select>
                  )}
                </Field>
                <Field label={tri('تعقیب کوونکی', 'تعقیب‌کننده', 'Followed By')}>
                  {(id) => (
                    <select
                      id={id}
                      className={selectClassName}
                      value={planFollowUpForm.ResponsibleId}
                      onChange={(e) =>
                        setPlanFollowUpForm({ ...planFollowUpForm, ResponsibleId: e.target.value })
                      }
                    >
                      {db.personnel.map((p) => (
                        <option key={p.Id} value={p.Id}>
                          {p.FirstName} {p.FatherName}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>

              <Field label={tri('ترسره شوي اجراآت', 'اجراآت انجام‌شده', 'Actions Taken')} required>
                {(id) => (
                  <textarea
                    id={id}
                    rows={2}
                    className={inputClassName}
                    value={planFollowUpForm.Actions}
                    onChange={(e) => setPlanFollowUpForm({ ...planFollowUpForm, Actions: e.target.value })}
                    required
                  />
                )}
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Field label={tri('ستونزې او خنډونه', 'مشکلات و موانع', 'Issues / Obstacles')}>
                  {(id) => (
                    <input
                      id={id}
                      className={inputClassName}
                      value={planFollowUpForm.Issues}
                      onChange={(e) => setPlanFollowUpForm({ ...planFollowUpForm, Issues: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={tri('راتلونکی اقدام', 'اقدام بعدی', 'Next Action')}>
                  {(id) => (
                    <input
                      id={id}
                      className={inputClassName}
                      value={planFollowUpForm.NextAction}
                      onChange={(e) =>
                        setPlanFollowUpForm({ ...planFollowUpForm, NextAction: e.target.value })
                      }
                    />
                  )}
                </Field>
                <Field label={tri('ملاحظات', 'ملاحظات', 'Notes')}>
                  {(id) => (
                    <input
                      id={id}
                      className={inputClassName}
                      value={planFollowUpForm.Notes}
                      onChange={(e) => setPlanFollowUpForm({ ...planFollowUpForm, Notes: e.target.value })}
                    />
                  )}
                </Field>
              </div>

              <div className="flex justify-end gap-2">
                {editingPlanProgressId && (
                  <button
                    type="button"
                    onClick={() => setEditingPlanProgressId(null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{editingPlanProgressId ? t.save : tri('تعقیب ثبتول', 'ثبت تعقیب', 'Save Follow-up')}</span>
                </button>
              </div>
            </form>

            {/* Follow-Up Timeline List */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-800">
                {tri('د تعقیب مخینه', 'تاریخچه تعقیب‌ها', 'Follow-up History')} (
                <span className="font-mono-num">{activePlanFollowUps.length}</span>)
              </h4>
              {activePlanFollowUps.length === 0 ? (
                <p className="text-xs text-slate-500">{t.noRecords}</p>
              ) : (
                <div className="space-y-2">
                  {activePlanFollowUps.map((pp) => (
                    <div
                      key={pp.Id}
                      className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num font-semibold text-slate-800">
                            {formatShamsiDate(pp.Date, lang)}
                          </span>
                          <span className="font-mono-num font-bold text-teal-700 bg-teal-50 rounded px-2 py-0.5">
                            {pp.ProgressPercent}%
                          </span>
                          <StatusText
                            label={getPlanStatusLabel(pp.Status, lang)}
                            tone={getPlanStatusTone(pp.Status as Plan['Status'], false)}
                          />
                          <span className="text-slate-500">· {getPersonName(pp.ResponsibleId)}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditPlanFollowUp(pp)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'planProgress',
                                id: pp.Id,
                                title: `${formatShamsiDate(pp.Date, lang)} (${pp.ProgressPercent}%)`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </div>
                      <div className="text-slate-800">{pp.Actions}</div>
                      {(pp.Issues || pp.NextAction || pp.Notes) && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-slate-600">
                          {pp.Issues && (
                            <div>
                              <span className="font-medium text-rose-700">
                                {tri('ستونزې', 'مشکلات', 'Issues')}:{' '}
                              </span>
                              {pp.Issues}
                            </div>
                          )}
                          {pp.NextAction && (
                            <div>
                              <span className="font-medium text-teal-800">
                                {tri('راتلونکی ګام', 'اقدام بعدی', 'Next')}:{' '}
                              </span>
                              {pp.NextAction}
                            </div>
                          )}
                          {pp.Notes && (
                            <div>
                              <span className="font-medium text-slate-700">
                                {tri('ملاحظات', 'ملاحظات', 'Notes')}:{' '}
                              </span>
                              {pp.Notes}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Task Add / Edit Modal */}
      <Modal
        open={taskModalOpen}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTaskId(null);
        }}
        title={
          editingTaskId
            ? tri('د دندې سمون', 'ویرایش وظیفه', 'Edit Task')
            : tri('نوې دنده', 'وظیفه جدید', 'New Task')
        }
        size="lg"
      >
        <form onSubmit={handleSaveTask} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={tri('د دندې کوډ', 'کود وظیفه', 'Task Code')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={taskForm.TaskCode}
                  onChange={(e) => setTaskForm({ ...taskForm, TaskCode: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('کټګوري / څانګه', 'کتگوری / بخش', 'Category')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={taskForm.Category}
                  onChange={(e) => setTaskForm({ ...taskForm, Category: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('تړلی پلان', 'پلان مرتبط', 'Linked Plan')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={taskForm.PlanId}
                  onChange={(e) => setTaskForm({ ...taskForm, PlanId: e.target.value })}
                >
                  <option value="">{tri('— خپلواکه دنده —', '— وظیفه مستقل —', '— Standalone —')}</option>
                  {yearPlans.map((p) => (
                    <option key={p.Id} value={p.Id}>
                      {p.Title}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          <Field label={tri('د دندې عنوان', 'عنوان وظیفه', 'Task Title')} required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={taskForm.Title}
                onChange={(e) => setTaskForm({ ...taskForm, Title: e.target.value })}
                required
              />
            )}
          </Field>

          <Field label={tri('تفصیل او لارښوونه', 'تفصیل و رهنمود', 'Description')}>
            {(id) => (
              <textarea
                id={id}
                rows={2}
                className={inputClassName}
                value={taskForm.Description}
                onChange={(e) => setTaskForm({ ...taskForm, Description: e.target.value })}
              />
            )}
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label={tri('مسوول شخص', 'مسوول اجرا', 'Assigned To')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={taskForm.AssignedTo}
                  onChange={(e) => setTaskForm({ ...taskForm, AssignedTo: e.target.value })}
                >
                  {db.personnel.map((p) => (
                    <option key={p.Id} value={p.Id}>
                      {p.FirstName} {p.FatherName}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={tri('سپارونکی', 'سپارنده', 'Assigned By')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={taskForm.AssignedBy}
                  onChange={(e) => setTaskForm({ ...taskForm, AssignedBy: e.target.value })}
                >
                  <option value="">—</option>
                  {db.personnel.map((p) => (
                    <option key={p.Id} value={p.Id}>
                      {p.FirstName} {p.FatherName}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={tri('لومړیتوب', 'اولویت', 'Priority')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={taskForm.Priority}
                  onChange={(e) =>
                    setTaskForm({ ...taskForm, Priority: e.target.value as TaskItem['Priority'] })
                  }
                >
                  <option value="High">{getPriorityLabel('High', lang)}</option>
                  <option value="Medium">{getPriorityLabel('Medium', lang)}</option>
                  <option value="Low">{getPriorityLabel('Low', lang)}</option>
                </select>
              )}
            </Field>
            <Field label={t.status}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={taskForm.Status}
                  onChange={(e) => {
                    const st = e.target.value as TaskItem['Status'];
                    setTaskForm({
                      ...taskForm,
                      Status: st,
                      ProgressPercent: st === 'Completed' ? 100 : taskForm.ProgressPercent,
                    });
                  }}
                >
                  <option value="Pending">{getTaskStatusLabel('Pending', lang)}</option>
                  <option value="InProgress">{getTaskStatusLabel('InProgress', lang)}</option>
                  <option value="Completed">{getTaskStatusLabel('Completed', lang)}</option>
                  <option value="Overdue">{getTaskStatusLabel('Overdue', lang)}</option>
                </select>
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label={tri('د سپارلو نېټه', 'تاریخ سپردن', 'Assigned Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={taskForm.AssignmentDate}
                  onChange={(val) => setTaskForm({ ...taskForm, AssignmentDate: val })}
                />
              )}
            </Field>
            <Field label={tri('د پیل نېټه', 'تاریخ شروع', 'Start Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={taskForm.StartDate}
                  onChange={(val) => setTaskForm({ ...taskForm, StartDate: val })}
                />
              )}
            </Field>
            <Field label={tri('د پای نېټه (موعد)', 'موعد ختم', 'Due Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={taskForm.DueDate}
                  onChange={(val) => setTaskForm({ ...taskForm, DueDate: val })}
                />
              )}
            </Field>
            <Field label={tri('پرمختګ (%)', 'پیشرفت (%)', 'Progress %')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  max={100}
                  className={inputClassName}
                  value={taskForm.ProgressPercent}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                    setTaskForm({
                      ...taskForm,
                      ProgressPercent: val,
                      Status: val >= 100 ? 'Completed' : taskForm.Status,
                    });
                  }}
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label={tri('د بشپړېدو راپور', 'گزارش تکمیل', 'Completion Report')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={taskForm.CompletionReport}
                  onChange={(e) => setTaskForm({ ...taskForm, CompletionReport: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('ملاحظات', 'ملاحظات', 'Notes')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={taskForm.Notes}
                  onChange={(e) => setTaskForm({ ...taskForm, Notes: e.target.value })}
                />
              )}
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setTaskModalOpen(false);
                setEditingTaskId(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Task Follow-Up Modal (د دندې تعقیب) */}
      <Modal
        open={Boolean(activeFollowUpTask)}
        onClose={() => {
          setFollowUpTaskId(null);
          setEditingTaskFollowUpId(null);
        }}
        title={tri('د دندې تعقیب او اجراآت', 'تعقیب وظیفه و اجراآت', 'Task Follow-up')}
        size="xl"
      >
        {activeFollowUpTask && (
          <div className="space-y-5">
            <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-3.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900">
                  {activeFollowUpTask.TaskCode ? `${activeFollowUpTask.TaskCode} · ` : ''}
                  {activeFollowUpTask.Title}
                </div>
                <span className="font-mono-num font-bold text-teal-800">
                  {activeFollowUpTask.ProgressPercent}%
                </span>
              </div>
              <div className="text-slate-600">
                {getPersonName(activeFollowUpTask.AssignedTo)} ·{' '}
                {tri('موعد', 'موعد', 'Due')}:{' '}
                <span className="font-mono-num">
                  {formatShamsiDate(activeFollowUpTask.DueDate, lang)}
                </span>
                {activeFollowUpTask.PlanId
                  ? ` · ${db.plans.find((p) => p.Id === activeFollowUpTask.PlanId)?.Title || ''}`
                  : ''}
              </div>
            </div>

            <form
              onSubmit={handleSaveTaskFollowUp}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-slate-800">
                {editingTaskFollowUpId
                  ? tri('د دندې تعقیب سمون', 'ویرایش تعقیب وظیفه', 'Edit Task Follow-up')
                  : tri('د دندې نوی تعقیب', 'ثبت تعقیب جدید وظیفه', 'Log Task Follow-up')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label={tri('د تعقیب نېټه', 'تاریخ تعقیب', 'Date')}>
                  {(id) => (
                    <ShamsiDateInput
                      id={id}
                      value={taskFollowUpForm.Date}
                      onChange={(val) => setTaskFollowUpForm({ ...taskFollowUpForm, Date: val })}
                    />
                  )}
                </Field>
                <Field label={tri('پرمختګ (%)', 'پیشرفت (%)', 'Progress %')}>
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      max={100}
                      className={inputClassName}
                      value={taskFollowUpForm.ProgressPercent}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                        setTaskFollowUpForm({
                          ...taskFollowUpForm,
                          ProgressPercent: val,
                          Status: val >= 100 ? 'Completed' : taskFollowUpForm.Status,
                        });
                      }}
                    />
                  )}
                </Field>
                <Field label={t.status}>
                  {(id) => (
                    <select
                      id={id}
                      className={selectClassName}
                      value={taskFollowUpForm.Status}
                      onChange={(e) => {
                        const st = e.target.value as TaskItem['Status'];
                        setTaskFollowUpForm({
                          ...taskFollowUpForm,
                          Status: st,
                          ProgressPercent:
                            st === 'Completed' ? 100 : taskFollowUpForm.ProgressPercent,
                        });
                      }}
                    >
                      <option value="Pending">{getTaskStatusLabel('Pending', lang)}</option>
                      <option value="InProgress">{getTaskStatusLabel('InProgress', lang)}</option>
                      <option value="Completed">{getTaskStatusLabel('Completed', lang)}</option>
                      <option value="Overdue">{getTaskStatusLabel('Overdue', lang)}</option>
                    </select>
                  )}
                </Field>
                <Field label={tri('تعقیب کوونکی', 'تعقیب‌کننده', 'Followed By')}>
                  {(id) => (
                    <select
                      id={id}
                      className={selectClassName}
                      value={taskFollowUpForm.FollowedBy}
                      onChange={(e) =>
                        setTaskFollowUpForm({ ...taskFollowUpForm, FollowedBy: e.target.value })
                      }
                    >
                      {db.personnel.map((p) => (
                        <option key={p.Id} value={p.Id}>
                          {p.FirstName} {p.FatherName}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>

              <Field label={tri('ترسره شوي اجراآت', 'اجراآت انجام‌شده', 'Actions Taken')} required>
                {(id) => (
                  <textarea
                    id={id}
                    rows={2}
                    className={inputClassName}
                    value={taskFollowUpForm.Actions}
                    onChange={(e) =>
                      setTaskFollowUpForm({ ...taskFollowUpForm, Actions: e.target.value })
                    }
                    required
                  />
                )}
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Field label={tri('خنډونه / ستونزې', 'موانع / مشکلات', 'Obstacles')}>
                  {(id) => (
                    <input
                      id={id}
                      className={inputClassName}
                      value={taskFollowUpForm.Obstacles}
                      onChange={(e) =>
                        setTaskFollowUpForm({ ...taskFollowUpForm, Obstacles: e.target.value })
                      }
                    />
                  )}
                </Field>
                <Field label={tri('راتلونکی اقدام', 'اقدام بعدی', 'Next Action')}>
                  {(id) => (
                    <input
                      id={id}
                      className={inputClassName}
                      value={taskFollowUpForm.NextAction}
                      onChange={(e) =>
                        setTaskFollowUpForm({ ...taskFollowUpForm, NextAction: e.target.value })
                      }
                    />
                  )}
                </Field>
                <Field label={tri('ملاحظات', 'ملاحظات', 'Notes')}>
                  {(id) => (
                    <input
                      id={id}
                      className={inputClassName}
                      value={taskFollowUpForm.Notes}
                      onChange={(e) =>
                        setTaskFollowUpForm({ ...taskFollowUpForm, Notes: e.target.value })
                      }
                    />
                  )}
                </Field>
              </div>

              <div className="flex justify-end gap-2">
                {editingTaskFollowUpId && (
                  <button
                    type="button"
                    onClick={() => setEditingTaskFollowUpId(null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{editingTaskFollowUpId ? t.save : tri('تعقیب ثبتول', 'ثبت تعقیب', 'Save Follow-up')}</span>
                </button>
              </div>
            </form>

            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-800">
                {tri('د تعقیب مخینه', 'تاریخچه تعقیب‌ها', 'Follow-up History')} (
                <span className="font-mono-num">{activeTaskFollowUps.length}</span>)
              </h4>
              {activeTaskFollowUps.length === 0 ? (
                <p className="text-xs text-slate-500">{t.noRecords}</p>
              ) : (
                <div className="space-y-2">
                  {activeTaskFollowUps.map((tf) => (
                    <div
                      key={tf.Id}
                      className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num font-semibold text-slate-800">
                            {formatShamsiDate(tf.Date, lang)}
                          </span>
                          <span className="font-mono-num font-bold text-teal-700 bg-teal-50 rounded px-2 py-0.5">
                            {tf.ProgressPercent}%
                          </span>
                          <StatusText
                            label={getTaskStatusLabel(tf.Status, lang)}
                            tone={getTaskStatusTone(tf.Status)}
                          />
                          <span className="text-slate-500">· {getPersonName(tf.FollowedBy)}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditTaskFollowUp(tf)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'taskFollowUp',
                                id: tf.Id,
                                taskId: tf.TaskId,
                                title: `${formatShamsiDate(tf.Date, lang)} (${tf.ProgressPercent}%)`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </div>
                      <div className="text-slate-800">{tf.Actions}</div>
                      {(tf.Obstacles || tf.NextAction || tf.Notes) && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-slate-600">
                          {tf.Obstacles && (
                            <div>
                              <span className="font-medium text-rose-700">
                                {tri('خنډونه', 'موانع', 'Obstacles')}:{' '}
                              </span>
                              {tf.Obstacles}
                            </div>
                          )}
                          {tf.NextAction && (
                            <div>
                              <span className="font-medium text-teal-800">
                                {tri('راتلونکی ګام', 'اقدام بعدی', 'Next')}:{' '}
                              </span>
                              {tf.NextAction}
                            </div>
                          )}
                          {tf.Notes && (
                            <div>
                              <span className="font-medium text-slate-700">
                                {tri('ملاحظات', 'ملاحظات', 'Notes')}:{' '}
                              </span>
                              {tf.Notes}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={tri('د ړنګولو تایید', 'تأیید حذف', 'Confirm Delete')}
        message={
          deleteTarget
            ? `${tri('آیا ډاډه یاست چې لاندې ریکارډ ړنګ شي؟', 'آیا مطمئن هستید این مورد حذف شود؟', 'Are you sure you want to delete:')} «${deleteTarget.title}»`
            : ''
        }
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        tone="danger"
      />
    </div>
  );
};
