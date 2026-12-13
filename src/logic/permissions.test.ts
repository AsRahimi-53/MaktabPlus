import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_MODULE_KEYS,
  FULL_RESTRICTIONS,
  createEmptyDatabase,
  initializeInstitutionDatabase,
} from '../db/emptyDatabase';
import {
  canAccessModule,
  canAccessSubTab,
  canDeleteActivityLogs,
  canDeleteUser,
  canMutateModule,
  ensureAdminRoleHasLatestModules,
  getAllowedAttendanceTabs,
  isActionPermittedForAudit,
  isActionPermittedInModule,
  isClassSectionAllowedForUser,
  isModuleReadOnly,
  mapAuditModuleToAppModule,
  resolveEffectiveUserAccess,
  validateUserAccountInput,
} from './permissions';

const sampleAdmin = {
  Id: 'usr-1',
  Username: 'admin',
  PasswordHash: 'admin123',
  RoleId: 'role-admin',
  PersonnelId: '',
  IsActive: true,
  LastLogin: '1405-01-01T08:00:00',
  AllowedModules: [...ALL_MODULE_KEYS],
  Restrictions: { ...FULL_RESTRICTIONS },
};

test('createEmptyDatabase starts completely empty including zero pre-seeded users so school signup is enforced', () => {
  const db = createEmptyDatabase();

  assert.equal(db.schools.length, 0);
  assert.equal(db.schoolYears.length, 0);
  assert.equal(db.students.length, 0);
  assert.equal(db.personnel.length, 0);
  assert.equal(db.classes.length, 0);
  assert.equal(db.subjects.length, 0);
  assert.equal(db.studentAttendance.length, 0);
  assert.equal(db.grades.length, 0);
  assert.equal(db.income.length, 0);
  assert.equal(db.expenses.length, 0);
  assert.equal(db.inventoryItems.length, 0);
  assert.equal(db.libraryBooks.length, 0);
  assert.equal(db.textbooks.length, 0);
  assert.equal(db.plans.length, 0);
  assert.equal(db.tasks.length, 0);

  assert.ok(db.roles.length >= 4);
  assert.equal(db.users.length, 0);
});

test('initializeInstitutionDatabase supports School and Madrasa setup cleanly', () => {
  const empty = createEmptyDatabase();
  const { nextDb, yearId, schoolId } = initializeInstitutionDatabase(empty, {
    code: 'MDR-101',
    name: 'دارالعلوم النور',
    institutionType: 'Madrasa',
    levelType: 'Madrasa',
    ownershipType: 'Community',
    genderType: 'Boys',
    establishmentYear: 1405,
    province: 'کندهار',
    district: 'مرکز',
    address: 'شهرنو',
    academicYearName: '۱۴۰۵',
    yearStartDate: '1405-01-01',
    yearEndDate: '1405-12-29',
    adminUsername: 'mudir',
    adminPassword: 'secret',
    todayIso: '1405-01-01',
    nowIso: '1405-01-01T08:00:00',
  });

  assert.equal(nextDb.schools.length, 1);
  assert.equal(nextDb.schools[0].Id, schoolId);
  assert.equal(nextDb.schools[0].InstitutionType, 'Madrasa');
  assert.equal(nextDb.schools[0].Name, 'دارالعلوم النور');
  assert.equal(nextDb.schoolYears.length, 1);
  assert.equal(nextDb.schoolYears[0].Id, yearId);
  assert.equal(nextDb.gradeRules.length, 2);
  assert.equal(nextDb.gradeRules[0].TotalMax, 40);
  assert.equal(nextDb.gradeRules[1].TotalMax, 60);
  assert.equal(nextDb.users[0].Username, 'mudir');
  assert.equal(nextDb.users[0].PasswordHash, 'secret');
});

test('resolveEffectiveUserAccess honors user-specific module & action restrictions over role defaults', () => {
  const db = createEmptyDatabase();
  const restrictedUser = {
    Id: 'usr-2',
    Username: 'teacher1',
    PasswordHash: '1234',
    RoleId: 'role-teacher',
    PersonnelId: '',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
    AllowedModules: ['dashboard', 'attendance', 'reports'] as const,
    ReadOnlyModules: ['reports'] as const,
    Restrictions: {
      canCreate: true,
      canEdit: false,
      canDelete: false,
      canExport: false,
    },
  };

  const access = resolveEffectiveUserAccess(
    {
      ...restrictedUser,
      AllowedModules: [...restrictedUser.AllowedModules],
      ReadOnlyModules: [...restrictedUser.ReadOnlyModules],
    },
    db.roles,
  );

  assert.equal(access.isFullAdmin, false);
  assert.equal(canAccessModule(access, 'dashboard'), true);
  assert.equal(canAccessModule(access, 'attendance'), true);
  assert.equal(canAccessModule(access, 'about'), true);
  assert.equal(canAccessModule(access, 'finance'), false);
  assert.equal(canAccessModule(access, 'security'), false);

  assert.equal(isActionPermittedForAudit(access.restrictions, 'CREATE'), true);
  assert.equal(isActionPermittedForAudit(access.restrictions, 'ATTENDANCE_MARK'), true);
  assert.equal(isActionPermittedForAudit(access.restrictions, 'DELETE'), false);
  assert.equal(isActionPermittedForAudit(access.restrictions, 'TIMETABLE_CLEAR'), false);

  const adminAccess = resolveEffectiveUserAccess(sampleAdmin, db.roles);
  assert.equal(adminAccess.isFullAdmin, true);
  assert.equal(adminAccess.allowedModules.length, ALL_MODULE_KEYS.length);

  const legacyAdmin = {
    ...sampleAdmin,
    AllowedModules: ALL_MODULE_KEYS.filter((m) => m !== 'idcards'),
  };
  const legacyAdminAccess = resolveEffectiveUserAccess(legacyAdmin, db.roles);
  assert.equal(canAccessModule(legacyAdminAccess, 'idcards'), true);
});

test('per-module ReadOnlyModules blocks mutations in read-only modules while permitting full modules', () => {
  const db = createEmptyDatabase();
  const hybridUser = {
    Id: 'usr-hybrid',
    Username: 'hybrid1',
    PasswordHash: '1234',
    RoleId: 'role-teacher',
    PersonnelId: '',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
    AllowedModules: ['dashboard', 'students', 'attendance', 'finance'] as ('dashboard' | 'students' | 'attendance' | 'finance')[],
    ReadOnlyModules: ['students', 'finance'] as ('students' | 'finance')[],
    Restrictions: {
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canExport: true,
    },
  };

  const access = resolveEffectiveUserAccess(hybridUser, db.roles);
  assert.equal(isModuleReadOnly(access, 'students'), true);
  assert.equal(isModuleReadOnly(access, 'finance'), true);
  assert.equal(isModuleReadOnly(access, 'attendance'), false);

  assert.equal(canMutateModule(access, 'students', 'create'), false);
  assert.equal(canMutateModule(access, 'students', 'edit'), false);
  assert.equal(canMutateModule(access, 'attendance', 'create'), true);
  assert.equal(mapAuditModuleToAppModule('Students'), 'students');
  assert.equal(mapAuditModuleToAppModule('Grades'), 'exams');

  assert.deepEqual(
    isActionPermittedInModule(access, hybridUser, 'CREATE', 'Students', 'students'),
    { allowed: false, reason: 'moduleReadOnly' },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, hybridUser, 'UPDATE', undefined, 'finance'),
    { allowed: false, reason: 'moduleReadOnly' },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, hybridUser, 'ATTENDANCE_MARK', 'Attendance', 'attendance'),
    { allowed: true },
  );
});

test('only active role-admin can delete or clear activity logs', () => {
  const db = createEmptyDatabase();
  const adminAccess = resolveEffectiveUserAccess(sampleAdmin, db.roles);
  assert.equal(canDeleteActivityLogs(sampleAdmin, adminAccess), true);
  assert.deepEqual(
    isActionPermittedInModule(adminAccess, sampleAdmin, 'ACTIVITY_LOG_DELETE', 'Security', 'security'),
    { allowed: true },
  );

  // Even a non-admin user granted security module + canDelete cannot delete activity logs
  const superTeacher = {
    Id: 'usr-t2',
    Username: 'teacher_sec',
    PasswordHash: '123',
    RoleId: 'role-teacher',
    PersonnelId: '',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
    AllowedModules: ['dashboard', 'security'] as ('dashboard' | 'security')[],
    ReadOnlyModules: [] as ('dashboard' | 'security')[],
    Restrictions: { canCreate: true, canEdit: true, canDelete: true, canExport: true },
  };
  const teacherAccess = resolveEffectiveUserAccess(superTeacher, db.roles);
  assert.equal(canDeleteActivityLogs(superTeacher, teacherAccess), false);
  assert.deepEqual(
    isActionPermittedInModule(teacherAccess, superTeacher, 'ACTIVITY_LOG_DELETE', 'Security', 'security'),
    { allowed: false, reason: 'adminLogsOnly' },
  );
  assert.deepEqual(
    isActionPermittedInModule(teacherAccess, superTeacher, 'ACTIVITY_LOG_CLEAR', 'Security', 'security'),
    { allowed: false, reason: 'adminLogsOnly' },
  );
});

test('canDeleteUser prevents self-deletion and deleting the last active admin', () => {
  const viewer = {
    Id: 'usr-2',
    Username: 'viewer',
    PasswordHash: '123',
    RoleId: 'role-viewer',
    PersonnelId: '',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
  };
  const secondAdmin = {
    Id: 'usr-3',
    Username: 'admin2',
    PasswordHash: '123',
    RoleId: 'role-admin',
    PersonnelId: '',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
  };

  assert.deepEqual(canDeleteUser([sampleAdmin], 'usr-1', 'usr-1'), { ok: false, reason: 'self' });
  assert.deepEqual(canDeleteUser([sampleAdmin, viewer], 'usr-2', 'usr-1'), {
    ok: false,
    reason: 'lastAdmin',
  });
  assert.deepEqual(canDeleteUser([sampleAdmin, viewer], 'usr-1', 'usr-2'), { ok: true });
  assert.deepEqual(canDeleteUser([sampleAdmin, secondAdmin], 'usr-1', 'usr-3'), { ok: true });
});

test('validateUserAccountInput checks empty username, duplicate username, password on create, and empty modules', () => {
  const users = [sampleAdmin];
  assert.equal(
    validateUserAccountInput(
      { username: '', password: '123', roleId: 'role-viewer', allowedModules: ['dashboard'] },
      users,
    ).errorKey,
    'emptyUsername',
  );
  assert.equal(
    validateUserAccountInput(
      { username: 'ADMIN', password: '123', roleId: 'role-viewer', allowedModules: ['dashboard'] },
      users,
    ).errorKey,
    'duplicateUsername',
  );
  assert.equal(
    validateUserAccountInput(
      { username: 'newuser', password: '', roleId: 'role-viewer', allowedModules: ['dashboard'] },
      users,
    ).errorKey,
    'emptyPassword',
  );
  assert.equal(
    validateUserAccountInput(
      { username: 'admin', password: '', roleId: 'role-admin', allowedModules: ['dashboard'] },
      users,
      'usr-1',
    ).ok,
    true,
  );
  assert.equal(
    validateUserAccountInput(
      { username: 'newuser', password: '123', roleId: 'role-viewer', allowedModules: [] },
      users,
    ).errorKey,
    'emptyModules',
  );
});

test('single-class student attendance teacher restricts modules, class sections, and personnel attendance', () => {
  const db = createEmptyDatabase();
  const classTeacher = {
    Id: 'usr-cs-7a',
    Username: 'teacher_7a',
    PasswordHash: '1234',
    RoleId: 'role-teacher',
    PersonnelId: 'per-1',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
    AllowedModules: ['attendance' as const],
    ReadOnlyModules: [],
    Restrictions: {
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canExport: false,
    },
    AssignedClassSectionIds: ['cs-7a'],
    AttendanceStudentsOnly: true,
  };

  const access = resolveEffectiveUserAccess(classTeacher, db.roles);
  assert.equal(access.isFullAdmin, false);
  assert.equal(access.attendanceStudentsOnly, true);
  assert.deepEqual(access.assignedClassSectionIds, ['cs-7a']);

  // Module checks: only attendance (+ always-accessible about)
  assert.equal(canAccessModule(access, 'attendance'), true);
  assert.equal(canAccessModule(access, 'students'), false);
  assert.equal(canAccessModule(access, 'personnel'), false);
  assert.equal(canAccessModule(access, 'exams'), false);
  assert.equal(canAccessModule(access, 'dashboard'), false);

  // Allowed tabs & class section scope
  assert.deepEqual(getAllowedAttendanceTabs(access), ['students']);
  assert.equal(isClassSectionAllowedForUser(access, 'cs-7a'), true);
  assert.equal(isClassSectionAllowedForUser(access, 'cs-8a'), false);

  // Mutations allowed ONLY for assigned class student attendance
  assert.deepEqual(
    isActionPermittedInModule(access, classTeacher, 'ATTENDANCE', 'Attendance', 'attendance', 'cs-7a'),
    { allowed: true },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, classTeacher, 'ATTENDANCE_BULK', 'Attendance', 'attendance', 'cs-7a'),
    { allowed: true },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, classTeacher, 'ATTENDANCE', 'Attendance', 'attendance', 'cs-8a'),
    { allowed: false, reason: 'classRestricted' },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, classTeacher, 'PERSONNEL_ATTENDANCE', 'Attendance', 'attendance'),
    { allowed: false, reason: 'personnelAttendanceRestricted' },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, classTeacher, 'PERSONNEL_ATTENDANCE_BULK', 'Attendance', 'attendance'),
    { allowed: false, reason: 'personnelAttendanceRestricted' },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, classTeacher, 'ATTENDANCE_RULE_UPDATE', 'Attendance', 'attendance'),
    { allowed: false, reason: 'personnelAttendanceRestricted' },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, classTeacher, 'CREATE', 'Students', 'students'),
    { allowed: false, reason: 'moduleDenied' },
  );
  assert.deepEqual(
    isActionPermittedInModule(access, classTeacher, 'DELETE', 'Students', 'students'),
    { allowed: false, reason: 'moduleDenied' },
  );
});

test('teachers can submit continuous evaluations but ONLY full manager can edit or delete them', () => {
  const db = createEmptyDatabase();
  const teacherWithExams = {
    Id: 'usr-t-exams',
    Username: 'ustad_ahmad',
    PasswordHash: '1234',
    RoleId: 'role-teacher',
    PersonnelId: 'per-2',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
    AllowedModules: ['dashboard' as const, 'exams' as const],
    ReadOnlyModules: ['dashboard' as const],
    Restrictions: { canCreate: true, canEdit: true, canDelete: true, canExport: true },
  };
  const teacherAccess = resolveEffectiveUserAccess(teacherWithExams, db.roles);
  const adminAccess = resolveEffectiveUserAccess(sampleAdmin, db.roles);

  assert.equal(mapAuditModuleToAppModule('Evaluations'), 'exams');

  // Teacher can submit/create new evaluation marks
  assert.deepEqual(
    isActionPermittedInModule(teacherAccess, teacherWithExams, 'EVALUATION_CREATE', 'Evaluations', 'exams'),
    { allowed: true },
  );

  // Teacher CANNOT edit or delete submitted evaluations even with canEdit/canDelete flags
  assert.deepEqual(
    isActionPermittedInModule(teacherAccess, teacherWithExams, 'EVALUATION_UPDATE', 'Evaluations', 'exams'),
    { allowed: false, reason: 'managerOnlyEvaluationEdit' },
  );
  assert.deepEqual(
    isActionPermittedInModule(teacherAccess, teacherWithExams, 'EVALUATION_DELETE', 'Evaluations', 'exams'),
    { allowed: false, reason: 'managerOnlyEvaluationEdit' },
  );

  // Manager (role-admin) CAN edit and delete submitted evaluations
  assert.deepEqual(
    isActionPermittedInModule(adminAccess, sampleAdmin, 'EVALUATION_UPDATE', 'Evaluations', 'exams'),
    { allowed: true },
  );
  assert.deepEqual(
    isActionPermittedInModule(adminAccess, sampleAdmin, 'EVALUATION_DELETE', 'Evaluations', 'exams'),
    { allowed: true },
  );
});

test('granular AllowedSubTabs restricts specific sub-tabs while keeping permitted sub-tabs open', () => {
  const db = createEmptyDatabase();
  const rolesWithSubTabs = db.roles.map((r) =>
    r.Id === 'role-finance'
      ? {
          ...r,
          AllowedSubTabs: {
            finance: ['income'],
            correspondence: ['incoming', 'outgoing'],
          },
        }
      : r,
  );

  const financeClerk = {
    Id: 'usr-fin-sub',
    Username: 'fin_clerk',
    PasswordHash: '123',
    RoleId: 'role-finance',
    PersonnelId: '',
    IsActive: true,
    LastLogin: '1405-01-01',
    AllowedModules: ['dashboard' as const, 'finance' as const, 'correspondence' as const, 'exams' as const],
    AllowedSubTabs: {
      finance: ['income'],
      exams: ['continuousEval'],
    },
  };

  const access = resolveEffectiveUserAccess(financeClerk, rolesWithSubTabs);
  assert.equal(canAccessSubTab(access, 'finance', 'income'), true);
  assert.equal(canAccessSubTab(access, 'finance', 'expenses'), false);
  assert.equal(canAccessSubTab(access, 'finance', 'categories'), false);
  assert.equal(canAccessSubTab(access, 'exams', 'continuousEval'), true);
  assert.equal(canAccessSubTab(access, 'exams', 'midterm'), false);
  // Module without AllowedSubTabs entry allows all its sub-tabs
  assert.equal(canAccessSubTab(access, 'correspondence', 'documents'), true);

  // Role fallback applies when user AllowedSubTabs is omitted
  const roleInheritedUser = {
    Id: 'usr-fin-role',
    Username: 'fin_role',
    PasswordHash: '123',
    RoleId: 'role-finance',
    PersonnelId: '',
    IsActive: true,
    LastLogin: '1405-01-01',
    AllowedModules: ['finance' as const, 'correspondence' as const],
  };
  const roleInheritedAccess = resolveEffectiveUserAccess(roleInheritedUser, rolesWithSubTabs);
  assert.equal(canAccessSubTab(roleInheritedAccess, 'finance', 'income'), true);
  assert.equal(canAccessSubTab(roleInheritedAccess, 'finance', 'expenses'), false);
  assert.equal(canAccessSubTab(roleInheritedAccess, 'correspondence', 'outgoing'), true);
  assert.equal(canAccessSubTab(roleInheritedAccess, 'correspondence', 'documents'), false);

  assert.equal(mapAuditModuleToAppModule('Correspondence'), 'correspondence');
  assert.equal(mapAuditModuleToAppModule('Letters'), 'correspondence');
});

test('legacy role-admin users and roles automatically receive newly added correspondence module', () => {
  const legacyModules = ALL_MODULE_KEYS.filter((m) => m !== 'correspondence');
  const legacyRoles = [
    {
      Id: 'role-admin',
      Name: 'Admin',
      AllowedModules: [...legacyModules],
    },
    {
      Id: 'role-teacher',
      Name: 'Teacher',
      AllowedModules: ['dashboard' as const, 'exams' as const],
    },
  ];
  const upgradedRoles = ensureAdminRoleHasLatestModules(legacyRoles);
  assert.equal(upgradedRoles[0].AllowedModules?.includes('correspondence'), true);
  assert.equal(upgradedRoles[1].AllowedModules?.includes('correspondence'), false);

  const legacyAdminUser = {
    Id: 'usr-legacy-1',
    Username: 'admin',
    PasswordHash: '1234',
    RoleId: 'role-admin',
    PersonnelId: '',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
    AllowedModules: [...legacyModules],
  };
  const access = resolveEffectiveUserAccess(legacyAdminUser, legacyRoles);
  assert.equal(canAccessModule(access, 'correspondence'), true);
  assert.equal(access.isFullAdmin, true);
});
