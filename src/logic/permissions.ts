import type {
  AppModuleKey,
  Role,
  UserAccessRestrictions,
  UserAccount,
} from '../types/schema';
import { ALL_MODULE_KEYS, FULL_RESTRICTIONS } from '../db/emptyDatabase';

export interface EffectiveUserAccess {
  allowedModules: AppModuleKey[];
  allowedSubTabs: Partial<Record<AppModuleKey, string[]>>;
  readOnlyModules: AppModuleKey[];
  restrictions: UserAccessRestrictions;
  isFullAdmin: boolean;
  assignedClassSectionIds: string[];
  attendanceStudentsOnly: boolean;
}

export function getDefaultRoleAccess(roleId: string): {
  allowedModules: AppModuleKey[];
  readOnlyModules: AppModuleKey[];
  restrictions: UserAccessRestrictions;
} {
  if (roleId === 'role-admin') {
    return {
      allowedModules: [...ALL_MODULE_KEYS],
      readOnlyModules: [],
      restrictions: { ...FULL_RESTRICTIONS },
    };
  }
  if (roleId === 'role-teacher') {
    return {
      allowedModules: [
        'dashboard',
        'students',
        'idcards',
        'classes',
        'timetable',
        'attendance',
        'exams',
        'library',
        'textbooks',
        'plans',
        'lessons',
      ],
      readOnlyModules: ['dashboard'],
      restrictions: {
        canCreate: true,
        canEdit: true,
        canDelete: false,
        canExport: true,
      },
    };
  }
  if (roleId === 'role-finance') {
    return {
      allowedModules: ['dashboard', 'reports', 'finance', 'inventory', 'textbooks', 'plans'],
      readOnlyModules: ['dashboard', 'reports'],
      restrictions: {
        canCreate: true,
        canEdit: true,
        canDelete: false,
        canExport: true,
      },
    };
  }
  if (roleId === 'role-viewer') {
    return {
      allowedModules: ['dashboard', 'reports'],
      readOnlyModules: ['dashboard', 'reports'],
      restrictions: {
        canCreate: false,
        canEdit: false,
        canDelete: false,
        canExport: true,
      },
    };
  }
  return {
    allowedModules: ['dashboard'],
    readOnlyModules: ['dashboard'],
    restrictions: {
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canExport: true,
    },
  };
}

export function resolveEffectiveUserAccess(
  user: UserAccount | null | undefined,
  roles: Role[],
): EffectiveUserAccess {
  if (!user) {
    return {
      allowedModules: [...ALL_MODULE_KEYS],
      allowedSubTabs: {},
      readOnlyModules: [],
      restrictions: { ...FULL_RESTRICTIONS },
      isFullAdmin: true,
      assignedClassSectionIds: [],
      attendanceStudentsOnly: false,
    };
  }

  const role = roles.find((r) => r.Id === user.RoleId);
  const roleDefaults = getDefaultRoleAccess(user.RoleId);

  const rawModules =
    user.AllowedModules && user.AllowedModules.length > 0
      ? user.AllowedModules
      : role?.AllowedModules && role.AllowedModules.length > 0
        ? role.AllowedModules
        : roleDefaults.allowedModules;

  const validModules = Array.from(
    new Set(rawModules.filter((m) => ALL_MODULE_KEYS.includes(m))),
  );
  if (user.RoleId === 'role-admin' && !validModules.includes('about')) {
    validModules.push('about');
  }
  if (user.RoleId === 'role-admin' && !validModules.includes('idcards')) {
    validModules.push('idcards');
  }
  if (user.RoleId === 'role-admin' && !validModules.includes('correspondence')) {
    validModules.push('correspondence');
  }
  if ((user.RoleId === 'role-admin' || user.RoleId === 'role-teacher') && !validModules.includes('lessons')) {
    validModules.push('lessons');
  }
  const allowedModules: AppModuleKey[] =
    validModules.length > 0 ? validModules : ['dashboard', 'about'];

  const rawReadOnly =
    user.ReadOnlyModules !== undefined
      ? user.ReadOnlyModules
      : role?.ReadOnlyModules !== undefined
        ? role.ReadOnlyModules
        : roleDefaults.readOnlyModules;

  const readOnlyModules = Array.from(
    new Set(rawReadOnly.filter((m) => allowedModules.includes(m))),
  );

  const rawRestrictions = user.Restrictions || role?.Restrictions || roleDefaults.restrictions;
  const restrictions: UserAccessRestrictions = {
    canCreate: Boolean(rawRestrictions.canCreate),
    canEdit: Boolean(rawRestrictions.canEdit),
    canDelete: Boolean(rawRestrictions.canDelete),
    canExport: Boolean(rawRestrictions.canExport),
  };

  const assignedClassSectionIds = Array.isArray(user.AssignedClassSectionIds)
    ? Array.from(new Set(user.AssignedClassSectionIds.map((id) => id.trim()).filter(Boolean)))
    : [];
  const attendanceStudentsOnly = Boolean(user.AttendanceStudentsOnly);

  const rawSubTabs =
    user.AllowedSubTabs !== undefined
      ? user.AllowedSubTabs
      : role?.AllowedSubTabs !== undefined
        ? role.AllowedSubTabs
        : {};

  const allowedSubTabs: Partial<Record<AppModuleKey, string[]>> = {};
  for (const modKey of allowedModules) {
    const list = rawSubTabs?.[modKey];
    if (Array.isArray(list)) {
      const cleaned = Array.from(new Set(list.map((id) => id.trim()).filter(Boolean)));
      if (cleaned.length > 0) {
        allowedSubTabs[modKey] = cleaned;
      }
    }
  }
  if (attendanceStudentsOnly) {
    allowedSubTabs.attendance = ['students'];
  }

  const hasSubTabRestrictions = Object.keys(allowedSubTabs).length > 0;

  const isFullAdmin =
    user.RoleId === 'role-admin' &&
    allowedModules.length === ALL_MODULE_KEYS.length &&
    readOnlyModules.length === 0 &&
    !hasSubTabRestrictions &&
    assignedClassSectionIds.length === 0 &&
    !attendanceStudentsOnly &&
    restrictions.canCreate &&
    restrictions.canEdit &&
    restrictions.canDelete &&
    restrictions.canExport;

  return {
    allowedModules,
    allowedSubTabs,
    readOnlyModules,
    restrictions,
    isFullAdmin,
    assignedClassSectionIds,
    attendanceStudentsOnly,
  };
}

export function isClassSectionAllowedForUser(
  access: EffectiveUserAccess,
  classSectionId: string,
): boolean {
  if (!access.assignedClassSectionIds || access.assignedClassSectionIds.length === 0) {
    return true;
  }
  return access.assignedClassSectionIds.includes(classSectionId);
}

export function canAccessSubTab(
  access:
    | Pick<EffectiveUserAccess, 'attendanceStudentsOnly' | 'allowedSubTabs'>
    | undefined,
  moduleKey: AppModuleKey,
  subTabId: string,
): boolean {
  if (!access) return true;
  if (moduleKey === 'attendance' && access.attendanceStudentsOnly && subTabId !== 'students') {
    return false;
  }
  const allowedList = access.allowedSubTabs?.[moduleKey];
  if (!allowedList || allowedList.length === 0) {
    return true;
  }
  return allowedList.includes(subTabId);
}

export function getAllowedAttendanceTabs(
  access: Pick<EffectiveUserAccess, 'attendanceStudentsOnly' | 'allowedSubTabs'>,
): ('students' | 'personnel' | 'rules')[] {
  const all: ('students' | 'personnel' | 'rules')[] = ['students', 'personnel', 'rules'];
  return all.filter((tab) => canAccessSubTab(access, 'attendance', tab));
}

export function canAccessModule(
  access: EffectiveUserAccess,
  moduleKey: AppModuleKey,
): boolean {
  if (moduleKey === 'about') return true;
  return access.allowedModules.includes(moduleKey);
}

export function isModuleReadOnly(
  access: EffectiveUserAccess,
  moduleKey: AppModuleKey,
): boolean {
  return access.readOnlyModules.includes(moduleKey);
}

export function canMutateModule(
  access: EffectiveUserAccess,
  moduleKey: AppModuleKey,
  op?: 'create' | 'edit' | 'delete',
): boolean {
  if (!canAccessModule(access, moduleKey)) return false;
  if (isModuleReadOnly(access, moduleKey)) return false;
  if (op === 'create') return access.restrictions.canCreate;
  if (op === 'edit') return access.restrictions.canEdit || access.restrictions.canCreate;
  if (op === 'delete') return access.restrictions.canDelete;
  return access.restrictions.canCreate || access.restrictions.canEdit || access.restrictions.canDelete;
}

export function canDeleteActivityLogs(
  user: UserAccount | null | undefined,
  access: EffectiveUserAccess,
): boolean {
  if (!user || !user.IsActive) return false;
  return user.RoleId === 'role-admin' && access.restrictions.canDelete;
}

export function mapAuditModuleToAppModule(auditModule?: string): AppModuleKey | null {
  if (!auditModule) return null;
  const m = auditModule.trim().toLowerCase();
  if (m === 'dashboard') return 'dashboard';
  if (m === 'reports') return 'reports';
  if (m === 'school' || m === 'schoolyear' || m === 'settings' || m === 'system') return 'school';
  if (m === 'personnel' || m === 'positions' || m === 'staff') return 'personnel';
  if (m === 'students' || m === 'promotion' || m === 'admissions' || m === 'enrollments') return 'students';
  if (m === 'idcards' || m === 'idcard') return 'idcards';
  if (m === 'classes' || m === 'subjects' || m === 'classsubjects' || m === 'sections') return 'classes';
  if (m === 'timetable' || m === 'schedule') return 'timetable';
  if (m === 'attendance') return 'attendance';
  if (
    m === 'exams' ||
    m === 'grades' ||
    m === 'exam' ||
    m === 'evaluations' ||
    m === 'evaluation'
  )
    return 'exams';
  if (m === 'finance' || m === 'income' || m === 'expenses') return 'finance';
  if (m === 'inventory') return 'inventory';
  if (m === 'library') return 'library';
  if (m === 'textbooks' || m === 'stationery') return 'textbooks';
  if (m === 'plans' || m === 'tasks') return 'plans';
  if (m === 'correspondence' || m === 'letters' || m === 'sadira' || m === 'warida') return 'correspondence';
  if (m === 'security' || m === 'users' || m === 'roles' || m === 'activitylogs') return 'security';
  if (m === 'backup' || m === 'attachments') return 'backup';
  return null;
}

export function isActionPermittedForAudit(
  restrictions: UserAccessRestrictions,
  auditAction: string,
): boolean {
  const upper = auditAction.toUpperCase();
  if (upper === 'LOGIN' || upper === 'LOGOUT') return true;
  if (upper.includes('DELETE') || upper.includes('CLEAR') || upper.includes('REMOVE')) {
    return restrictions.canDelete;
  }
  if (
    upper.includes('CREATE') ||
    upper.includes('ADD') ||
    upper.includes('IMPORT') ||
    upper.includes('ISSUE') ||
    upper.includes('RECEIVE') ||
    upper.includes('BACKUP') ||
    upper.includes('ATTACHMENT')
  ) {
    return restrictions.canCreate;
  }
  if (
    upper.includes('UPDATE') ||
    upper.includes('EDIT') ||
    upper.includes('UPSERT') ||
    upper.includes('MARK') ||
    upper.includes('ATTENDANCE') ||
    upper.includes('RETURN') ||
    upper.includes('PROMOTE') ||
    upper.includes('GENERATE') ||
    upper.includes('GRADE')
  ) {
    return restrictions.canEdit || restrictions.canCreate;
  }
  return true;
}

export function isActionPermittedInModule(
  access: EffectiveUserAccess,
  user: UserAccount | null | undefined,
  auditAction: string,
  auditModule?: string,
  activeModule?: AppModuleKey,
  targetClassSectionId?: string,
): {
  allowed: boolean;
  reason?:
    | 'adminLogsOnly'
    | 'moduleReadOnly'
    | 'moduleDenied'
    | 'actionRestricted'
    | 'personnelAttendanceRestricted'
    | 'classRestricted'
    | 'managerOnlyEvaluationEdit';
} {
  const upper = auditAction.toUpperCase();
  if (upper === 'LOGIN' || upper === 'LOGOUT') {
    return { allowed: true };
  }

  if (upper === 'ACTIVITY_LOG_DELETE' || upper === 'ACTIVITY_LOG_CLEAR') {
    if (!canDeleteActivityLogs(user, access)) {
      return { allowed: false, reason: 'adminLogsOnly' };
    }
    return { allowed: true };
  }

  if (upper === 'EVALUATION_UPDATE' || upper === 'EVALUATION_DELETE') {
    if (!access.isFullAdmin) {
      return { allowed: false, reason: 'managerOnlyEvaluationEdit' };
    }
    return { allowed: true };
  }

  const targetMod = mapAuditModuleToAppModule(auditModule) || activeModule || null;
  if (targetMod && !canAccessModule(access, targetMod)) {
    return { allowed: false, reason: 'moduleDenied' };
  }
  if (targetMod && isModuleReadOnly(access, targetMod)) {
    return { allowed: false, reason: 'moduleReadOnly' };
  }

  if (
    access.attendanceStudentsOnly &&
    (upper.startsWith('PERSONNEL_ATTENDANCE') || upper === 'ATTENDANCE_RULE_UPDATE')
  ) {
    return { allowed: false, reason: 'personnelAttendanceRestricted' };
  }

  if (
    access.assignedClassSectionIds.length > 0 &&
    targetMod === 'attendance' &&
    targetClassSectionId &&
    !access.assignedClassSectionIds.includes(targetClassSectionId)
  ) {
    return { allowed: false, reason: 'classRestricted' };
  }

  if (!isActionPermittedForAudit(access.restrictions, auditAction)) {
    return { allowed: false, reason: 'actionRestricted' };
  }

  return { allowed: true };
}

export function canDeleteUser(
  users: UserAccount[],
  currentUserId: string,
  targetUserId: string,
): { ok: boolean; reason?: 'notFound' | 'self' | 'lastAdmin' } {
  const target = users.find((u) => u.Id === targetUserId);
  if (!target) return { ok: false, reason: 'notFound' };
  if (target.Id === currentUserId) return { ok: false, reason: 'self' };

  if (target.RoleId === 'role-admin' && target.IsActive) {
    const otherActiveAdmins = users.filter(
      (u) => u.Id !== target.Id && u.RoleId === 'role-admin' && u.IsActive,
    );
    if (otherActiveAdmins.length === 0) {
      return { ok: false, reason: 'lastAdmin' };
    }
  }
  return { ok: true };
}

export function validateUserAccountInput(
  input: {
    username: string;
    password: string;
    roleId: string;
    allowedModules: AppModuleKey[];
  },
  existingUsers: UserAccount[],
  editingUserId?: string,
): { ok: boolean; errorKey?: 'emptyUsername' | 'duplicateUsername' | 'emptyPassword' | 'emptyModules' } {
  const uname = input.username.trim();
  if (!uname) return { ok: false, errorKey: 'emptyUsername' };

  const dup = existingUsers.find(
    (u) =>
      u.Id !== editingUserId &&
      u.Username.trim().toLowerCase() === uname.toLowerCase(),
  );
  if (dup) return { ok: false, errorKey: 'duplicateUsername' };

  if (!editingUserId && !input.password.trim()) {
    return { ok: false, errorKey: 'emptyPassword' };
  }

  if (!input.allowedModules || input.allowedModules.length === 0) {
    return { ok: false, errorKey: 'emptyModules' };
  }

  return { ok: true };
}

/**
 * Ensures pre-existing stored `role-admin` role definitions automatically
 * include newly introduced built-in admin modules (`idcards`, `correspondence`, `about`).
 */
export function ensureAdminRoleHasLatestModules(roles: Role[]): Role[] {
  return (roles || []).map((role) => {
    if (role.Id !== 'role-admin') return role;
    if (!role.AllowedModules || role.AllowedModules.length === 0) {
      return { ...role, AllowedModules: [...ALL_MODULE_KEYS] };
    }
    const nextModules = Array.from(
      new Set<AppModuleKey>([
        ...role.AllowedModules.filter((m) => ALL_MODULE_KEYS.includes(m)),
        'idcards',
        'correspondence',
        'lessons',
        'about',
      ]),
    );
    return {
      ...role,
      AllowedModules: nextModules,
    };
  });
}
