import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDatabase } from '../db/emptyDatabase';
import { resolveEffectiveUserAccess } from './permissions';
import {
  getDefaultSubTab,
  getVisibleModuleSubMenus,
  MODULE_SUBMENUS,
  popNavFrame,
  pushNavFrame,
  sanitizeNavStack,
  type NavHistoryFrame,
} from './navigation';

test('MODULE_SUBMENUS includes continuousEval under exams and respects restricted attendance tabs', () => {
  const examSubs = (MODULE_SUBMENUS.exams || []).map((s) => s.id);
  assert.ok(examSubs.includes('continuousEval'));
  assert.ok(examSubs.includes('midterm'));
  assert.ok(examSubs.includes('finalResult'));

  const db = createEmptyDatabase();
  const restrictedAttendanceTeacher = {
    Id: 'usr-t',
    Username: 'att_teacher',
    PasswordHash: '123',
    RoleId: 'role-teacher',
    PersonnelId: 'p-1',
    IsActive: true,
    LastLogin: '1405-01-01',
    AllowedModules: ['attendance' as const],
    ReadOnlyModules: [],
    Restrictions: { canCreate: true, canEdit: true, canDelete: false, canExport: false },
    AttendanceStudentsOnly: true,
    AssignedClassSectionIds: ['cs-7a'],
  };
  const access = resolveEffectiveUserAccess(restrictedAttendanceTeacher, db.roles);
  const attSubs = getVisibleModuleSubMenus('attendance', access).map((s) => s.id);
  assert.deepEqual(attSubs, ['students']);
  assert.equal(getDefaultSubTab('dashboard', access), undefined);
});

test('pushNavFrame, popNavFrame, and sanitizeNavStack maintain step-by-step sub-tab & module back history', () => {
  const db = createEmptyDatabase();
  const adminAccess = resolveEffectiveUserAccess(null, db.roles);

  let stack: NavHistoryFrame[] = [{ module: 'dashboard' }];
  stack = pushNavFrame(stack, { module: 'exams', subTab: 'midterm' }, adminAccess);
  stack = pushNavFrame(stack, { module: 'exams', subTab: 'continuousEval' }, adminAccess);
  // Duplicate push is ignored
  stack = pushNavFrame(stack, { module: 'exams', subTab: 'continuousEval' }, adminAccess);
  assert.equal(stack.length, 3);
  assert.deepEqual(stack[2], { module: 'exams', subTab: 'continuousEval' });

  // Stepping back returns to previous sub-tab, then to dashboard
  stack = popNavFrame(stack);
  assert.deepEqual(stack[stack.length - 1], { module: 'exams', subTab: 'midterm' });
  stack = popNavFrame(stack);
  assert.deepEqual(stack[stack.length - 1], { module: 'dashboard' });
  // Cannot pop below root
  stack = popNavFrame(stack);
  assert.equal(stack.length, 1);

  // sanitizeNavStack strips disallowed modules and invalid sub-tabs
  const viewerAccess = resolveEffectiveUserAccess(
    {
      Id: 'v-1',
      Username: 'viewer',
      PasswordHash: '123',
      RoleId: 'role-viewer',
      PersonnelId: '',
      IsActive: true,
      LastLogin: '1405-01-01',
      AllowedModules: ['attendance'],
      ReadOnlyModules: ['attendance'],
      AttendanceStudentsOnly: true,
    },
    db.roles,
  );
  const sanitized = sanitizeNavStack(
    [
      { module: 'finance', subTab: 'income' },
      { module: 'attendance', subTab: 'personnel' },
    ],
    viewerAccess,
  );
  assert.deepEqual(sanitized, [{ module: 'attendance', subTab: 'students' }]);
});

test('getVisibleModuleSubMenus and sanitizeNavStack enforce per-module AllowedSubTabs including correspondence', () => {
  const corSubs = (MODULE_SUBMENUS.correspondence || []).map((s) => s.id);
  assert.deepEqual(corSubs, ['incoming', 'outgoing', 'documents', 'reports']);

  const db = createEmptyDatabase();
  const partialAccess = resolveEffectiveUserAccess(
    {
      Id: 'usr-sub-nav',
      Username: 'subnav',
      PasswordHash: '123',
      RoleId: 'role-teacher',
      PersonnelId: '',
      IsActive: true,
      LastLogin: '1405-01-01',
      AllowedModules: ['exams', 'correspondence'],
      AllowedSubTabs: {
        exams: ['continuousEval'],
        correspondence: ['outgoing', 'reports'],
      },
    },
    db.roles,
  );

  assert.deepEqual(
    getVisibleModuleSubMenus('exams', partialAccess).map((s) => s.id),
    ['continuousEval'],
  );
  assert.equal(getDefaultSubTab('exams', partialAccess), 'continuousEval');
  assert.deepEqual(
    getVisibleModuleSubMenus('correspondence', partialAccess).map((s) => s.id),
    ['outgoing', 'reports'],
  );
  assert.equal(getDefaultSubTab('correspondence', partialAccess), 'outgoing');

  const normalized = sanitizeNavStack(
    [
      { module: 'exams', subTab: 'midterm' },
      { module: 'correspondence', subTab: 'incoming' },
    ],
    partialAccess,
  );
  assert.deepEqual(normalized, [
    { module: 'exams', subTab: 'continuousEval' },
    { module: 'correspondence', subTab: 'outgoing' },
  ]);
});
