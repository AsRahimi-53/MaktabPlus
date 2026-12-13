import type {
  Personnel,
  Plan,
  PlanProgress,
  TaskFollowUp,
  TaskItem,
} from '../types/schema';

export type PlanPeriod = 'Annual' | 'Monthly';

export function getPlanPeriod(plan: Plan): PlanPeriod {
  if (plan.PlanPeriod === 'Monthly' || plan.PlanPeriod === 'Annual') {
    return plan.PlanPeriod;
  }
  return plan.ShamsiMonth ? 'Monthly' : 'Annual';
}

export function getPlanFollowUpsSorted(
  planId: string,
  planProgress: PlanProgress[],
): PlanProgress[] {
  return planProgress
    .map((entry, idx) => ({ entry, idx }))
    .filter((x) => x.entry.PlanId === planId)
    .sort((a, b) => {
      const dateCmp = (a.entry.Date || '').localeCompare(b.entry.Date || '');
      return dateCmp !== 0 ? dateCmp : a.idx - b.idx;
    })
    .map((x) => x.entry);
}

export function getEffectivePlanProgress(
  plan: Plan,
  planProgress: PlanProgress[],
): number {
  if (plan.Status === 'Completed') return 100;
  const followUps = getPlanFollowUpsSorted(plan.Id, planProgress);
  if (followUps.length === 0) return 0;
  const raw = Number(followUps[followUps.length - 1].ProgressPercent);
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function isPlanOverdue(plan: Plan, todayISO: string): boolean {
  if (plan.Status === 'Completed') return false;
  if (!plan.EndDate || !todayISO) return false;
  return plan.EndDate < todayISO;
}

export function getEffectiveTaskStatus(
  task: TaskItem,
  todayISO: string,
): TaskItem['Status'] {
  if (task.Status === 'Completed') return 'Completed';
  if (task.DueDate && todayISO && task.DueDate < todayISO) return 'Overdue';
  return task.Status;
}

export function getTaskFollowUpsSorted(
  taskId: string,
  taskFollowUps: TaskFollowUp[],
): TaskFollowUp[] {
  return taskFollowUps
    .map((entry, idx) => ({ entry, idx }))
    .filter((x) => x.entry.TaskId === taskId)
    .sort((a, b) => {
      const dateCmp = (a.entry.Date || '').localeCompare(b.entry.Date || '');
      return dateCmp !== 0 ? dateCmp : a.idx - b.idx;
    })
    .map((x) => x.entry);
}

export function deriveTaskStateFromFollowUps(
  task: TaskItem,
  taskFollowUps: TaskFollowUp[],
): Pick<TaskItem, 'ProgressPercent' | 'Status' | 'CompletionDate'> {
  const sorted = getTaskFollowUpsSorted(task.Id, taskFollowUps);
  if (sorted.length === 0) {
    return {
      ProgressPercent: task.ProgressPercent,
      Status: task.Status,
      CompletionDate: task.CompletionDate,
    };
  }
  const latest = sorted[sorted.length - 1];
  const pct = Math.max(0, Math.min(100, Math.round(Number(latest.ProgressPercent) || 0)));
  const status: TaskItem['Status'] =
    pct >= 100 || latest.Status === 'Completed' ? 'Completed' : latest.Status;
  return {
    ProgressPercent: status === 'Completed' ? 100 : pct,
    Status: status,
    CompletionDate: status === 'Completed' ? latest.Date || task.CompletionDate : '',
  };
}

export interface PlanReportRow {
  plan: Plan;
  period: PlanPeriod;
  progress: number;
  isOverdue: boolean;
  followUpCount: number;
  latestFollowUp?: PlanProgress;
  responsibleName: string;
}

export interface DepartmentPlanStat {
  department: string;
  total: number;
  annual: number;
  monthly: number;
  completed: number;
  avgProgress: number;
  budget: number;
}

export interface PlansReportSummary {
  totalPlans: number;
  annualCount: number;
  monthlyCount: number;
  plannedCount: number;
  inProgressCount: number;
  completedCount: number;
  onHoldCount: number;
  overdueCount: number;
  avgProgress: number;
  annualAvgProgress: number;
  monthlyAvgProgress: number;
  completionRate: number;
  totalBudget: number;
  annualBudget: number;
  monthlyBudget: number;
  byDepartment: DepartmentPlanStat[];
  rows: PlanReportRow[];
}

export function computePlansReport(
  plans: Plan[],
  planProgress: PlanProgress[],
  personnel: Personnel[],
  todayISO: string,
  schoolYearId?: string,
): PlansReportSummary {
  const personMap = new Map(
    personnel.map((p) => [p.Id, `${p.FirstName}${p.FatherName ? ` ${p.FatherName}` : ''}`]),
  );

  const filtered = plans.filter(
    (p) => !schoolYearId || !p.SchoolYearId || p.SchoolYearId === schoolYearId,
  );

  const rows: PlanReportRow[] = filtered.map((plan) => {
    const period = getPlanPeriod(plan);
    const followUps = getPlanFollowUpsSorted(plan.Id, planProgress);
    const progress = getEffectivePlanProgress(plan, planProgress);
    const overdue = isPlanOverdue(plan, todayISO);
    return {
      plan,
      period,
      progress,
      isOverdue: overdue,
      followUpCount: followUps.length,
      latestFollowUp: followUps.length > 0 ? followUps[followUps.length - 1] : undefined,
      responsibleName: personMap.get(plan.ResponsibleId) || '—',
    };
  });

  const annualRows = rows.filter((r) => r.period === 'Annual');
  const monthlyRows = rows.filter((r) => r.period === 'Monthly');

  const avg = (items: PlanReportRow[]) =>
    items.length > 0
      ? Math.round(items.reduce((s, r) => s + r.progress, 0) / items.length)
      : 0;

  const deptMap = new Map<string, PlanReportRow[]>();
  for (const r of rows) {
    const dept = r.plan.Department?.trim() || '—';
    const arr = deptMap.get(dept) || [];
    arr.push(r);
    deptMap.set(dept, arr);
  }

  const byDepartment: DepartmentPlanStat[] = Array.from(deptMap.entries()).map(
    ([department, items]) => ({
      department,
      total: items.length,
      annual: items.filter((i) => i.period === 'Annual').length,
      monthly: items.filter((i) => i.period === 'Monthly').length,
      completed: items.filter((i) => i.plan.Status === 'Completed').length,
      avgProgress: avg(items),
      budget: items.reduce((s, i) => s + (Number(i.plan.Budget) || 0), 0),
    }),
  );

  const completedCount = rows.filter((r) => r.plan.Status === 'Completed').length;

  return {
    totalPlans: rows.length,
    annualCount: annualRows.length,
    monthlyCount: monthlyRows.length,
    plannedCount: rows.filter((r) => r.plan.Status === 'Planned').length,
    inProgressCount: rows.filter((r) => r.plan.Status === 'InProgress').length,
    completedCount,
    onHoldCount: rows.filter((r) => r.plan.Status === 'OnHold').length,
    overdueCount: rows.filter((r) => r.isOverdue).length,
    avgProgress: avg(rows),
    annualAvgProgress: avg(annualRows),
    monthlyAvgProgress: avg(monthlyRows),
    completionRate: rows.length > 0 ? Math.round((completedCount / rows.length) * 100) : 0,
    totalBudget: rows.reduce((s, r) => s + (Number(r.plan.Budget) || 0), 0),
    annualBudget: annualRows.reduce((s, r) => s + (Number(r.plan.Budget) || 0), 0),
    monthlyBudget: monthlyRows.reduce((s, r) => s + (Number(r.plan.Budget) || 0), 0),
    byDepartment,
    rows,
  };
}

export interface TaskReportRow {
  task: TaskItem;
  effectiveStatus: TaskItem['Status'];
  assigneeName: string;
  assignedByName: string;
  linkedPlanTitle: string;
  followUpCount: number;
  latestFollowUp?: TaskFollowUp;
}

export interface AssigneeTaskStat {
  personnelId: string;
  name: string;
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  overdue: number;
  avgProgress: number;
}

export interface TasksReportSummary {
  totalTasks: number;
  pendingCount: number;
  inProgressCount: number;
  completedCount: number;
  overdueCount: number;
  highPriorityOpenCount: number;
  avgProgress: number;
  completionRate: number;
  byAssignee: AssigneeTaskStat[];
  rows: TaskReportRow[];
}

export function computeTasksReport(
  tasks: TaskItem[],
  taskFollowUps: TaskFollowUp[],
  plans: Plan[],
  personnel: Personnel[],
  todayISO: string,
  schoolYearId?: string,
): TasksReportSummary {
  const personMap = new Map(
    personnel.map((p) => [p.Id, `${p.FirstName}${p.FatherName ? ` ${p.FatherName}` : ''}`]),
  );
  const planMap = new Map(plans.map((p) => [p.Id, p.Title]));

  const filtered = tasks.filter(
    (tk) => !schoolYearId || !tk.SchoolYearId || tk.SchoolYearId === schoolYearId,
  );

  const rows: TaskReportRow[] = filtered.map((task) => {
    const effectiveStatus = getEffectiveTaskStatus(task, todayISO);
    const followUps = getTaskFollowUpsSorted(task.Id, taskFollowUps);
    return {
      task,
      effectiveStatus,
      assigneeName: personMap.get(task.AssignedTo) || task.AssignedTo || '—',
      assignedByName: task.AssignedBy ? personMap.get(task.AssignedBy) || '—' : '—',
      linkedPlanTitle: task.PlanId ? planMap.get(task.PlanId) || '—' : '—',
      followUpCount: followUps.length,
      latestFollowUp: followUps.length > 0 ? followUps[followUps.length - 1] : undefined,
    };
  });

  const assigneeMap = new Map<string, TaskReportRow[]>();
  for (const r of rows) {
    const key = r.task.AssignedTo || 'unassigned';
    const arr = assigneeMap.get(key) || [];
    arr.push(r);
    assigneeMap.set(key, arr);
  }

  const byAssignee: AssigneeTaskStat[] = Array.from(assigneeMap.entries()).map(
    ([personnelId, items]) => ({
      personnelId,
      name: items[0]?.assigneeName || '—',
      total: items.length,
      completed: items.filter((i) => i.effectiveStatus === 'Completed').length,
      inProgress: items.filter((i) => i.effectiveStatus === 'InProgress').length,
      pending: items.filter((i) => i.effectiveStatus === 'Pending').length,
      overdue: items.filter((i) => i.effectiveStatus === 'Overdue').length,
      avgProgress:
        items.length > 0
          ? Math.round(
              items.reduce(
                (s, i) =>
                  s + (i.effectiveStatus === 'Completed' ? 100 : Number(i.task.ProgressPercent) || 0),
                0,
              ) / items.length,
            )
          : 0,
    }),
  );

  const completedCount = rows.filter((r) => r.effectiveStatus === 'Completed').length;

  return {
    totalTasks: rows.length,
    pendingCount: rows.filter((r) => r.effectiveStatus === 'Pending').length,
    inProgressCount: rows.filter((r) => r.effectiveStatus === 'InProgress').length,
    completedCount,
    overdueCount: rows.filter((r) => r.effectiveStatus === 'Overdue').length,
    highPriorityOpenCount: rows.filter(
      (r) => r.task.Priority === 'High' && r.effectiveStatus !== 'Completed',
    ).length,
    avgProgress:
      rows.length > 0
        ? Math.round(
            rows.reduce(
              (s, r) =>
                s + (r.effectiveStatus === 'Completed' ? 100 : Number(r.task.ProgressPercent) || 0),
              0,
            ) / rows.length,
          )
        : 0,
    completionRate: rows.length > 0 ? Math.round((completedCount / rows.length) * 100) : 0,
    byAssignee,
    rows,
  };
}
