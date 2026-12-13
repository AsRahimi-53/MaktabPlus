import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import {
  computePlansReport,
  computeTasksReport,
  deriveTaskStateFromFollowUps,
  getEffectivePlanProgress,
  getEffectiveTaskStatus,
  getPlanPeriod,
  isPlanOverdue,
} from './plansTasks';

test('getPlanPeriod identifies Annual and Monthly plans accurately', () => {
  const db = createSeedDatabase();
  const annual = db.plans.find((p) => p.Id === 'pln-1')!;
  const monthly = db.plans.find((p) => p.Id === 'pln-3')!;

  assert.equal(getPlanPeriod(annual), 'Annual');
  assert.equal(getPlanPeriod(monthly), 'Monthly');
  assert.equal(getPlanPeriod({ ...annual, PlanPeriod: undefined, ShamsiMonth: undefined }), 'Annual');
  assert.equal(getPlanPeriod({ ...annual, PlanPeriod: undefined, ShamsiMonth: 5 }), 'Monthly');
});

test('getEffectivePlanProgress picks chronological latest entry and returns 100 when Completed', () => {
  const db = createSeedDatabase();
  const pln1 = db.plans.find((p) => p.Id === 'pln-1')!;
  assert.equal(getEffectivePlanProgress(pln1, db.planProgress), 60);

  const olderLater = [
    ...db.planProgress,
    {
      Id: 'pp-old',
      PlanId: 'pln-1',
      Date: '1405-02-01',
      ProgressPercent: 20,
      Status: 'InProgress',
      Actions: 'Earlier milestone',
      Issues: '',
      NextAction: '',
      ResponsibleId: 'per-2',
      Notes: '',
    },
  ];
  // Even if inserted at end, chronological sort keeps 1405-04-10 (60%) as latest
  assert.equal(getEffectivePlanProgress(pln1, olderLater), 60);

  assert.equal(
    getEffectivePlanProgress({ ...pln1, Status: 'Completed' }, db.planProgress),
    100,
  );
});

test('isPlanOverdue and getEffectiveTaskStatus detect overdue items automatically', () => {
  const db = createSeedDatabase();
  const pln1 = db.plans.find((p) => p.Id === 'pln-1')!; // EndDate 1405-08-08, InProgress
  assert.equal(isPlanOverdue(pln1, '1405-08-15'), true);
  assert.equal(isPlanOverdue(pln1, '1405-08-01'), false);
  assert.equal(isPlanOverdue({ ...pln1, Status: 'Completed' }, '1405-09-01'), false);

  const tsk1 = db.tasks.find((t) => t.Id === 'tsk-1')!; // DueDate 1405-08-27, InProgress
  assert.equal(getEffectiveTaskStatus(tsk1, '1405-08-20'), 'InProgress');
  assert.equal(getEffectiveTaskStatus(tsk1, '1405-08-28'), 'Overdue');
  assert.equal(getEffectiveTaskStatus({ ...tsk1, Status: 'Completed' }, '1405-09-01'), 'Completed');
});

test('deriveTaskStateFromFollowUps syncs task progress, status, and completion date from latest follow-up', () => {
  const db = createSeedDatabase();
  const tsk2 = db.tasks.find((t) => t.Id === 'tsk-2')!;
  const synced = deriveTaskStateFromFollowUps(tsk2, [
    {
      Id: 'tf-new',
      TaskId: 'tsk-2',
      Date: '1405-08-25',
      ProgressPercent: 100,
      Status: 'Completed',
      Actions: 'جرد مکمل شو',
      Obstacles: '',
      NextAction: '',
      FollowedBy: 'per-1',
      Notes: '',
    },
  ]);

  assert.equal(synced.ProgressPercent, 100);
  assert.equal(synced.Status, 'Completed');
  assert.equal(synced.CompletionDate, '1405-08-25');
});

test('computePlansReport and computeTasksReport aggregate Annual, Monthly, departments, and assignees accurately', () => {
  const db = createSeedDatabase();
  const plansRep = computePlansReport(db.plans, db.planProgress, db.personnel, '1405-08-15', 'sy-1405');

  assert.equal(plansRep.totalPlans, 3);
  assert.equal(plansRep.annualCount, 2);
  assert.equal(plansRep.monthlyCount, 1);
  assert.equal(plansRep.totalBudget, 137000);
  assert.equal(plansRep.annualBudget, 125000);
  assert.equal(plansRep.monthlyBudget, 12000);
  assert.equal(plansRep.overdueCount, 1);
  assert.equal(plansRep.avgProgress, Math.round((60 + 0 + 70) / 3));
  assert.ok(plansRep.byDepartment.length >= 2);

  const tasksRep = computeTasksReport(
    db.tasks,
    db.taskFollowUps || [],
    db.plans,
    db.personnel,
    '1405-08-15',
    'sy-1405',
  );
  assert.equal(tasksRep.totalTasks, 2);
  assert.equal(tasksRep.inProgressCount, 1);
  assert.equal(tasksRep.pendingCount, 1);
  assert.equal(tasksRep.avgProgress, 50);
  assert.equal(tasksRep.byAssignee.length, 2);
});
