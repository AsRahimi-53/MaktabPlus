import React, { useState } from 'react';
import { Edit2, Eye, Lock, Plus, Search, Shield, ShieldCheck, Trash2 } from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectClassName, selectInlineClassName } from '../components/common/FormField';
import { ConfirmModal, Modal } from '../components/common/Modal';
import { StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { ExcelImportButton } from '../components/common/ExcelImportModal';
import { ALL_MODULE_KEYS, FULL_RESTRICTIONS } from '../db/emptyDatabase';
import {
  canAccessSubTab,
  canDeleteUser,
  getDefaultRoleAccess,
  resolveEffectiveUserAccess,
  validateUserAccountInput,
} from '../logic/permissions';
import { getSubMenuLabel, MODULE_SUBMENUS } from '../logic/navigation';
import { generateStaffInviteCode } from '../logic/licensing';
import { formatClassSectionLabel } from '../logic/classLabels';
import { formatShamsiDateTime, todayShamsiDateTimeISO } from '../utils/date';
import { ensureHashedPassword } from '../logic/passwordSecurity';
import type { ActivityLog, AppModuleKey, Role, UserAccessRestrictions, UserAccount } from '../types/schema';

interface UserFormState {
  Username: string;
  PasswordHash: string;
  RoleId: string;
  PersonnelId: string;
  IsActive: boolean;
  AllowedModules: AppModuleKey[];
  AllowedSubTabs: Partial<Record<AppModuleKey, string[]>>;
  ReadOnlyModules: AppModuleKey[];
  Restrictions: UserAccessRestrictions;
  AssignedClassSectionId: string;
  AttendanceStudentsOnly: boolean;
}

function normalizeAllowedSubTabsForSave(
  allowedModules: AppModuleKey[],
  draft: Partial<Record<AppModuleKey, string[]>>,
): Partial<Record<AppModuleKey, string[]>> {
  const out: Partial<Record<AppModuleKey, string[]>> = {};
  for (const modKey of allowedModules) {
    const allSubs = MODULE_SUBMENUS[modKey];
    if (!allSubs || allSubs.length === 0) continue;
    const selected = draft[modKey];
    if (!Array.isArray(selected)) continue;
    const validIds = allSubs.map((s) => s.id);
    const cleaned = Array.from(new Set(selected.filter((id) => validIds.includes(id))));
    if (cleaned.length > 0 && cleaned.length < validIds.length) {
      out[modKey] = cleaned;
    }
  }
  return out;
}

export const UsersSecurityView: React.FC = () => {
  const {
    db,
    activeYearId,
    currentUser,
    userAccess,
    canDeleteLogsNow,
    canMutateNow,
    switchUser,
    lockSession,
    updateDb,
  } = useDatabase();
  const { lang, t, tri } = useI18n();
  const [tab, setTab] = useModuleSubTab<'users' | 'roles' | 'logs'>('security', 'users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  const [userModal, setUserModal] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userFormError, setUserFormError] = useState('');
  const [actionBanner, setActionBanner] = useState<{ text: string; tone: 'success' | 'danger' } | null>(null);
  const [deleteTargetUser, setDeleteTargetUser] = useState<UserAccount | null>(null);

  const [deleteTargetLog, setDeleteTargetLog] = useState<ActivityLog | null>(null);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);

  const [userForm, setUserForm] = useState<UserFormState>({
    Username: '',
    PasswordHash: '',
    RoleId: 'role-admin',
    PersonnelId: '',
    IsActive: true,
    AllowedModules: [...ALL_MODULE_KEYS],
    AllowedSubTabs: {},
    ReadOnlyModules: [],
    Restrictions: { ...FULL_RESTRICTIONS },
    AssignedClassSectionId: '',
    AttendanceStudentsOnly: false,
  });

  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [roleModulesDraft, setRoleModulesDraft] = useState<AppModuleKey[]>([]);
  const [roleSubTabsDraft, setRoleSubTabsDraft] = useState<Partial<Record<AppModuleKey, string[]>>>({});
  const [roleReadOnlyDraft, setRoleReadOnlyDraft] = useState<AppModuleKey[]>([]);
  const [roleRestrictionsDraft, setRoleRestrictionsDraft] = useState<UserAccessRestrictions>({
    ...FULL_RESTRICTIONS,
  });

  if (!db) return null;

  const canModifySecurity = canMutateNow('security');

  const sortedClassSections = [...db.classSections].sort((a, b) => {
    if (a.SchoolYearId === activeYearId && b.SchoolYearId !== activeYearId) return -1;
    if (b.SchoolYearId === activeYearId && a.SchoolYearId !== activeYearId) return 1;
    return 0;
  });

  const formatCsOptionLabel = (csId: string) => {
    const cs = db.classSections.find((x) => x.Id === csId);
    if (!cs) return csId;
    const base = formatClassSectionLabel(cs, db.classes, db.sections, csId);
    const yr = db.schoolYears.find((y) => y.Id === cs.SchoolYearId)?.YearName;
    return yr ? `${base} (${yr})` : base;
  };

  const openAddUserModal = () => {
    const defaultRoleId = db.roles[0]?.Id || 'role-admin';
    const roleObj = db.roles.find((r) => r.Id === defaultRoleId);
    const defaults = getDefaultRoleAccess(defaultRoleId);
    setEditingUserId(null);
    setUserFormError('');
    setUserForm({
      Username: '',
      PasswordHash: '',
      RoleId: defaultRoleId,
      PersonnelId: '',
      IsActive: true,
      AllowedModules:
        roleObj?.AllowedModules && roleObj.AllowedModules.length > 0
          ? [...roleObj.AllowedModules]
          : [...defaults.allowedModules],
      AllowedSubTabs: roleObj?.AllowedSubTabs ? { ...roleObj.AllowedSubTabs } : {},
      ReadOnlyModules:
        roleObj?.ReadOnlyModules !== undefined
          ? [...roleObj.ReadOnlyModules]
          : [...defaults.readOnlyModules],
      Restrictions: roleObj?.Restrictions ? { ...roleObj.Restrictions } : { ...defaults.restrictions },
      AssignedClassSectionId: '',
      AttendanceStudentsOnly: false,
    });
    setUserModal(true);
  };

  const openEditUserModal = (user: UserAccount) => {
    const effective = resolveEffectiveUserAccess(user, db.roles);
    setEditingUserId(user.Id);
    setUserFormError('');
    setUserForm({
      Username: user.Username,
      PasswordHash: '',
      RoleId: user.RoleId,
      PersonnelId: user.PersonnelId || '',
      IsActive: user.IsActive,
      AllowedModules: [...effective.allowedModules],
      AllowedSubTabs: { ...effective.allowedSubTabs },
      ReadOnlyModules: [...effective.readOnlyModules],
      Restrictions: { ...effective.restrictions },
      AssignedClassSectionId: effective.assignedClassSectionIds[0] || '',
      AttendanceStudentsOnly: effective.attendanceStudentsOnly,
    });
    setUserModal(true);
  };

  const applyRolePresetToForm = (roleId: string) => {
    const roleObj = db.roles.find((r) => r.Id === roleId);
    const defaults = getDefaultRoleAccess(roleId);
    setUserForm((prev) => ({
      ...prev,
      RoleId: roleId,
      AllowedModules:
        roleObj?.AllowedModules && roleObj.AllowedModules.length > 0
          ? [...roleObj.AllowedModules]
          : [...defaults.allowedModules],
      AllowedSubTabs: roleObj?.AllowedSubTabs ? { ...roleObj.AllowedSubTabs } : {},
      ReadOnlyModules:
        roleObj?.ReadOnlyModules !== undefined
          ? [...roleObj.ReadOnlyModules]
          : [...defaults.readOnlyModules],
      Restrictions: roleObj?.Restrictions ? { ...roleObj.Restrictions } : { ...defaults.restrictions },
      AssignedClassSectionId: '',
      AttendanceStudentsOnly: false,
    }));
  };

  const applyTeacherClassAttendancePreset = () => {
    const teacherRoleId =
      db.roles.find((r) => r.Id === 'role-teacher')?.Id || userForm.RoleId;
    const defaultCsId =
      userForm.AssignedClassSectionId || sortedClassSections[0]?.Id || '';
    setUserForm((prev) => ({
      ...prev,
      RoleId: teacherRoleId,
      AllowedModules: ['attendance'],
      AllowedSubTabs: { attendance: ['students'] },
      ReadOnlyModules: [],
      Restrictions: {
        canCreate: true,
        canEdit: true,
        canDelete: false,
        canExport: false,
      },
      AttendanceStudentsOnly: true,
      AssignedClassSectionId: defaultCsId,
    }));
  };

  const toggleFormModule = (modKey: AppModuleKey) => {
    setUserForm((prev) => {
      const exists = prev.AllowedModules.includes(modKey);
      const nextSubTabs = { ...prev.AllowedSubTabs };
      if (exists) {
        delete nextSubTabs[modKey];
      }
      return {
        ...prev,
        AllowedModules: exists
          ? prev.AllowedModules.filter((m) => m !== modKey)
          : [...prev.AllowedModules, modKey],
        AllowedSubTabs: nextSubTabs,
        ReadOnlyModules: exists
          ? prev.ReadOnlyModules.filter((m) => m !== modKey)
          : prev.ReadOnlyModules,
      };
    });
  };

  const toggleFormSubTab = (modKey: AppModuleKey, subId: string) => {
    const allSubs = (MODULE_SUBMENUS[modKey] || []).map((s) => s.id);
    if (allSubs.length === 0) return;
    setUserForm((prev) => {
      const current = prev.AllowedSubTabs[modKey] || allSubs;
      const exists = current.includes(subId);
      if (exists && current.length <= 1) {
        // Keep at least 1 sub-section enabled while parent module is checked
        return prev;
      }
      const nextList = exists
        ? current.filter((id) => id !== subId)
        : allSubs.filter((id) => current.includes(id) || id === subId);

      const nextSubTabs = { ...prev.AllowedSubTabs };
      if (nextList.length >= allSubs.length) {
        delete nextSubTabs[modKey];
      } else {
        nextSubTabs[modKey] = nextList;
      }

      const nextAttendanceStudentsOnly =
        modKey === 'attendance'
          ? nextList.length === 1 && nextList[0] === 'students'
          : prev.AttendanceStudentsOnly;

      return {
        ...prev,
        AllowedSubTabs: nextSubTabs,
        AttendanceStudentsOnly: nextAttendanceStudentsOnly,
      };
    });
  };

  const selectAllFormSubTabs = (modKey: AppModuleKey) => {
    setUserForm((prev) => {
      const nextSubTabs = { ...prev.AllowedSubTabs };
      delete nextSubTabs[modKey];
      return {
        ...prev,
        AllowedSubTabs: nextSubTabs,
        AttendanceStudentsOnly: modKey === 'attendance' ? false : prev.AttendanceStudentsOnly,
      };
    });
  };

  const setFormModuleReadOnly = (modKey: AppModuleKey, readOnly: boolean) => {
    setUserForm((prev) => ({
      ...prev,
      ReadOnlyModules: readOnly
        ? Array.from(new Set([...prev.ReadOnlyModules, modKey]))
        : prev.ReadOnlyModules.filter((m) => m !== modKey),
    }));
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError('');

    const validation = validateUserAccountInput(
      {
        username: userForm.Username,
        password: userForm.PasswordHash,
        roleId: userForm.RoleId,
        allowedModules: userForm.AllowedModules,
      },
      db.users,
      editingUserId || undefined,
    );

    if (!validation.ok) {
      if (validation.errorKey === 'emptyUsername') {
        setUserFormError(tri('کارن نوم اړین دی.', 'نام کاربری ضروری است.', 'Username is required.'));
      } else if (validation.errorKey === 'duplicateUsername') {
        setUserFormError(tri('دا کارن نوم مخکې ثبت شوی دی.', 'این نام کاربری قبلاً ثبت شده است.', 'Username already exists.'));
      } else if (validation.errorKey === 'emptyPassword') {
        setUserFormError(tri('پټنوم اړین دی.', 'رمز عبور ضروری است.', 'Password is required.'));
      } else if (validation.errorKey === 'emptyModules') {
        setUserFormError(tri('لږ تر لږه یوه برخه انتخاب کړئ.', 'حداقل یک بخش را انتخاب کنید.', 'Select at least one module.'));
      }
      return;
    }

    const filteredReadOnly = userForm.ReadOnlyModules.filter((m) =>
      userForm.AllowedModules.includes(m),
    );
    const cleanedSubTabs = normalizeAllowedSubTabsForSave(
      userForm.AllowedModules,
      userForm.AllowedSubTabs,
    );
    if (userForm.AttendanceStudentsOnly && userForm.AllowedModules.includes('attendance')) {
      cleanedSubTabs.attendance = ['students'];
    }
    const uname = userForm.Username.trim();

    if (editingUserId) {
      const existing = db.users.find((u) => u.Id === editingUserId);
      if (!existing) return;

      const isDeactivatingSelf = existing.Id === currentUser?.Id && !userForm.IsActive;
      const otherAdmins = db.users.filter(
        (u) => u.Id !== existing.Id && u.RoleId === 'role-admin' && u.IsActive,
      );
      if (
        isDeactivatingSelf ||
        (existing.RoleId === 'role-admin' &&
          (!userForm.IsActive || userForm.RoleId !== 'role-admin') &&
          otherAdmins.length === 0)
      ) {
        setUserFormError(
          tri(
            'وروستی فعال مدیر حساب نشي غیرفعال یا کمېدلی.',
            'آخرین حساب مدیر فعال را نمی‌توان غیرفعال کرد.',
            'Cannot deactivate or demote the last active admin account.',
          ),
        );
        return;
      }

      const assignedClassIds = userForm.AssignedClassSectionId
        ? [userForm.AssignedClassSectionId]
        : [];
      const ok = updateDb(
        (prev) => ({
          ...prev,
          users: prev.users.map((u) =>
            u.Id === editingUserId
              ? {
                  ...u,
                  Username: uname,
                  PasswordHash: userForm.PasswordHash.trim()
                    ? ensureHashedPassword(userForm.PasswordHash.trim())
                    : u.PasswordHash,
                  RoleId: userForm.RoleId,
                  PersonnelId: userForm.PersonnelId,
                  IsActive: userForm.IsActive,
                  AllowedModules: [...userForm.AllowedModules],
                  AllowedSubTabs: cleanedSubTabs,
                  ReadOnlyModules: [...filteredReadOnly],
                  Restrictions: { ...userForm.Restrictions },
                  AssignedClassSectionIds: assignedClassIds,
                  AttendanceStudentsOnly: userForm.AttendanceStudentsOnly,
                }
              : u,
          ),
        }),
        {
          action: 'USER_UPDATE',
          module: 'Security',
          recordId: editingUserId,
          details: `Updated user ${uname} (${userForm.AllowedModules.length} modules, ${Object.keys(cleanedSubTabs).length} sub-scopes, ${filteredReadOnly.length} read-only${assignedClassIds.length > 0 ? `, class:${assignedClassIds[0]}` : ''})`,
        },
      );
      if (ok) {
        setActionBanner({
          text: tri('د کاروونکي حساب او صلاحیتونه نوي شول.', 'حساب کاربری و صلاحیت‌ها بروزرسانی شد.', 'User account updated.'),
          tone: 'success',
        });
      }
    } else {
      const id = uid('usr');
      const assignedClassIds = userForm.AssignedClassSectionId
        ? [userForm.AssignedClassSectionId]
        : [];
      const ok = updateDb(
        (prev) => ({
          ...prev,
          users: [
            ...prev.users,
            {
              Id: id,
              Username: uname,
              PasswordHash: ensureHashedPassword(userForm.PasswordHash.trim()),
              RoleId: userForm.RoleId,
              PersonnelId: userForm.PersonnelId,
              IsActive: userForm.IsActive,
              LastLogin: todayShamsiDateTimeISO(),
              AllowedModules: [...userForm.AllowedModules],
              AllowedSubTabs: cleanedSubTabs,
              ReadOnlyModules: [...filteredReadOnly],
              Restrictions: { ...userForm.Restrictions },
              AssignedClassSectionIds: assignedClassIds,
              AttendanceStudentsOnly: userForm.AttendanceStudentsOnly,
            },
          ],
        }),
        {
          action: 'USER_CREATE',
          module: 'Security',
          recordId: id,
          details: `Created user ${uname} (${userForm.AllowedModules.length} modules, ${Object.keys(cleanedSubTabs).length} sub-scopes, ${filteredReadOnly.length} read-only${assignedClassIds.length > 0 ? `, class:${assignedClassIds[0]}` : ''})`,
        },
      );
      if (ok) {
        setActionBanner({
          text: tri('نوی کاروونکی په بریالیتوب جوړ شو.', 'کاربر جدید با موفقیت ایجاد شد.', 'User created successfully.'),
          tone: 'success',
        });
      }
    }

    setUserModal(false);
  };

  const handleRequestDeleteUser = (u: UserAccount) => {
    const check = canDeleteUser(db.users, currentUser?.Id || '', u.Id);
    if (!check.ok) {
      setActionBanner({
        text:
          check.reason === 'self'
            ? tri('تاسو نشئ کولی خپل اوسنی فعال کارن حذف کړئ.', 'شما نمی‌توانید کاربر فعلی خود را حذف کنید.', 'You cannot delete the currently signed-in account.')
            : tri('وروستی فعال مدیر کارن نشي حذف کېدلی.', 'آخرین مدیر فعال سیستم قابل حذف نیست.', 'Cannot delete the last active administrator.'),
        tone: 'danger',
      });
      return;
    }
    setDeleteTargetUser(u);
  };

  const handleConfirmDeleteUser = () => {
    if (!deleteTargetUser) return;
    const target = deleteTargetUser;
    const ok = updateDb(
      (prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.Id !== target.Id),
      }),
      {
        action: 'USER_DELETE',
        module: 'Security',
        recordId: target.Id,
        details: `Deleted user ${target.Username}`,
      },
    );
    setDeleteTargetUser(null);
    if (ok) {
      setActionBanner({
        text: tri('کارن حساب حذف شو.', 'حساب کاربری حذف شد.', 'User account deleted.'),
        tone: 'success',
      });
    }
  };

  const handleConfirmDeleteLog = () => {
    if (!deleteTargetLog) return;
    const target = deleteTargetLog;
    const ok = updateDb(
      (prev) => ({
        ...prev,
        activityLogs: prev.activityLogs.filter((l) => l.Id !== target.Id),
      }),
      {
        action: 'ACTIVITY_LOG_DELETE',
        module: 'Security',
        recordId: target.Id,
        details: `Deleted log ${target.Id}`,
      },
    );
    setDeleteTargetLog(null);
    if (ok) {
      setActionBanner({
        text: tri('د فعالیت ریکارډ ړنګ شو.', 'ریکارْد فعالیت حذف شد.', 'Activity log deleted.'),
        tone: 'success',
      });
    }
  };

  const handleConfirmClearAllLogs = () => {
    const ok = updateDb(
      (prev) => ({
        ...prev,
        activityLogs: [],
      }),
      {
        action: 'ACTIVITY_LOG_CLEAR',
        module: 'Security',
        recordId: 'all',
        details: 'Admin cleared all previous activity logs',
      },
    );
    setConfirmClearLogs(false);
    if (ok) {
      setActionBanner({
        text: tri('د فعالیتونو ټول ریکارډونه پاک شول.', 'تمام گزارش فعالیت‌ها پاک شد.', 'All activity logs cleared.'),
        tone: 'success',
      });
    }
  };

  const openEditRoleModal = (role: Role) => {
    const defaults = getDefaultRoleAccess(role.Id);
    setEditingRole(role);
    setRoleModulesDraft(
      role.AllowedModules && role.AllowedModules.length > 0
        ? [...role.AllowedModules]
        : [...defaults.allowedModules],
    );
    setRoleSubTabsDraft(role.AllowedSubTabs ? { ...role.AllowedSubTabs } : {});
    setRoleReadOnlyDraft(
      role.ReadOnlyModules !== undefined
        ? [...role.ReadOnlyModules]
        : [...defaults.readOnlyModules],
    );
    setRoleRestrictionsDraft(
      role.Restrictions ? { ...role.Restrictions } : { ...defaults.restrictions },
    );
  };

  const toggleRoleSubTab = (modKey: AppModuleKey, subId: string) => {
    const allSubs = (MODULE_SUBMENUS[modKey] || []).map((s) => s.id);
    if (allSubs.length === 0) return;
    setRoleSubTabsDraft((prev) => {
      const current = prev[modKey] || allSubs;
      const exists = current.includes(subId);
      if (exists && current.length <= 1) return prev;
      const nextList = exists
        ? current.filter((id) => id !== subId)
        : allSubs.filter((id) => current.includes(id) || id === subId);
      const next = { ...prev };
      if (nextList.length >= allSubs.length) {
        delete next[modKey];
      } else {
        next[modKey] = nextList;
      }
      return next;
    });
  };

  const handleSaveRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole || roleModulesDraft.length === 0) return;
    const filteredReadOnly = roleReadOnlyDraft.filter((m) => roleModulesDraft.includes(m));
    const cleanedSubTabs = normalizeAllowedSubTabsForSave(roleModulesDraft, roleSubTabsDraft);
    const ok = updateDb(
      (prev) => ({
        ...prev,
        roles: prev.roles.map((r) =>
          r.Id === editingRole.Id
            ? {
                ...r,
                AllowedModules: [...roleModulesDraft],
                AllowedSubTabs: cleanedSubTabs,
                ReadOnlyModules: [...filteredReadOnly],
                Restrictions: { ...roleRestrictionsDraft },
              }
            : r,
        ),
      }),
      {
        action: 'ROLE_UPDATE',
        module: 'Security',
        recordId: editingRole.Id,
        details: `Updated role ${editingRole.Name}`,
      },
    );
    setEditingRole(null);
    if (ok) {
      setActionBanner({
        text: tri('د رول صلاحیتونه خوندي شول.', 'صلاحیت‌های نقش ذخیره شد.', 'Role permissions updated.'),
        tone: 'success',
      });
    }
  };

  const restrictionSummary = (r: UserAccessRestrictions) => {
    const items: { label: string; allowed: boolean }[] = [
      { label: tri('ایجاد', 'ایجاد', 'Create'), allowed: r.canCreate },
      { label: tri('سمون', 'ویرایش', 'Edit'), allowed: r.canEdit },
      { label: tri('حذف', 'حذف', 'Delete'), allowed: r.canDelete },
      { label: tri('صادرول', 'صدور', 'Export'), allowed: r.canExport },
    ];
    return items;
  };

  const filteredUsers = db.users.filter((u) => {
    const q = search.trim().toLowerCase();
    const matchRole = roleFilter === 'ALL' || u.RoleId === roleFilter;
    const matchQ = !q || u.Username.toLowerCase().includes(q);
    return matchRole && matchQ;
  });

  const filteredLogs = db.activityLogs.filter((l) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      l.Module.toLowerCase().includes(q) ||
      l.Action.toLowerCase().includes(q) ||
      l.Details.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5" data-testid="users-security-view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {canAccessSubTab(userAccess, 'security', 'users') && (
            <button
              type="button"
              onClick={() => setTab('users')}
              data-testid="security-tab-users"
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'users' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('کاروونکي', 'کاربران', 'Users')}
            </button>
          )}
          {canAccessSubTab(userAccess, 'security', 'roles') && (
            <button
              type="button"
              onClick={() => setTab('roles')}
              data-testid="security-tab-roles"
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'roles' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('رولونه او صلاحیتونه', 'نقش‌ها و صلاحیت‌ها', 'Roles & Permissions')}
            </button>
          )}
          {canAccessSubTab(userAccess, 'security', 'logs') && (
            <button
              type="button"
              onClick={() => setTab('logs')}
              data-testid="security-tab-logs"
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'logs' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('د فعالیتونو ریکارډ', 'گزارش فعالیت‌ها', 'Activity Logs')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            title={
              tab === 'users'
                ? tri('کاروونکي', 'کاربران', 'Users')
                : tab === 'roles'
                  ? tri('رولونه او صلاحیتونه', 'نقش‌ها و صلاحیت‌ها', 'Roles & Permissions')
                  : tri('د فعالیتونو ریکارډ', 'گزارش فعالیت‌ها', 'Activity Logs')
            }
            filename={`security-${tab}`}
            headers={
              tab === 'users'
                ? [
                    t.username,
                    tri('رول', 'نقش', 'Role'),
                    tri('کارکوونکی', 'کارمند', 'Personnel'),
                    tri('برخې', 'بخش‌ها', 'Modules'),
                    t.status,
                  ]
                : tab === 'roles'
                  ? [tri('رول', 'نقش', 'Role'), tri('برخې', 'بخش‌ها', 'Allowed Modules')]
                  : ['Timestamp', 'Module', 'Action', 'Details']
            }
            rows={
              tab === 'users'
                ? filteredUsers.map((u) => {
                    const eff = resolveEffectiveUserAccess(u, db.roles);
                    return [
                      u.Username,
                      db.roles.find((r) => r.Id === u.RoleId)?.Name || u.RoleId,
                      db.personnel.find((p) => p.Id === u.PersonnelId)?.FirstName || '—',
                      `${eff.allowedModules.length}/${ALL_MODULE_KEYS.length}`,
                      u.IsActive ? t.common.active : t.common.inactive,
                    ];
                  })
                : tab === 'roles'
                  ? db.roles.map((r) => {
                      const def = getDefaultRoleAccess(r.Id);
                      const mods = r.AllowedModules?.length ? r.AllowedModules : def.allowedModules;
                      return [r.Name, mods.map((m) => t.modules[m]).join(', ')];
                    })
                  : filteredLogs.map((l) => [formatShamsiDateTime(l.Timestamp, lang), l.Module, l.Action, l.Details])
            }
          />
          {tab === 'users' && canModifySecurity && <ExcelImportButton kind="users" />}
          {tab === 'logs' && canDeleteLogsNow && (
            <button
              type="button"
              disabled={db.activityLogs.length === 0}
              onClick={() => setConfirmClearLogs(true)}
              data-testid="clear-all-logs-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{tri('ټول ریکارډ پاکول', 'پاک کردن همه گزارش‌ها', 'Clear All Logs')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={lockSession}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{t.lockScreen}</span>
          </button>
          {canModifySecurity && (
            <button
              type="button"
              onClick={openAddUserModal}
              data-testid="add-user-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tri('نوی کارن', 'کاربر جدید', 'New User')}</span>
            </button>
          )}
        </div>
      </div>

      {actionBanner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            actionBanner.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {tab === 'users' && currentUser?.RoleId === 'role-admin' && (() => {
        const currentInvite =
          db.systemSettings.find((s) => s.Key === 'StaffSignupInviteCode')?.Value || '';
        const currentInviteMode =
          db.systemSettings.find((s) => s.Key === 'StaffSignupInviteRoleMode')?.Value || 'viewer';
        const currentInviteClassId =
          db.systemSettings.find((s) => s.Key === 'StaffSignupClassSectionId')?.Value || '';

        const upsertSetting = (key: string, value: string, actionName: string, details: string) => {
          updateDb(
            (prev) => {
              const exists = prev.systemSettings.some((s) => s.Key === key);
              return {
                ...prev,
                systemSettings: exists
                  ? prev.systemSettings.map((s) => (s.Key === key ? { ...s, Value: value } : s))
                  : [
                      ...prev.systemSettings,
                      {
                        Id: uid('set'),
                        Key: key,
                        Value: value,
                        Category: 'Security',
                        UpdatedAt: new Date().toISOString().slice(0, 10),
                      },
                    ],
              };
            },
            {
              action: actionName,
              module: 'Security',
              recordId: key,
              details,
            },
          );
        };

        const setInvitePin = (nextCode: string) => {
          upsertSetting(
            'StaffSignupInviteCode',
            nextCode,
            nextCode ? 'ENABLE_INVITE_PIN' : 'LOCK_INVITE_PIN',
            nextCode ? 'Enabled staff invite PIN' : 'Locked self-signup invite PIN',
          );
        };

        return (
          <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-900">
                  {tri(
                    'د نوي اکاونټ جوړولو امنیتي کوډ (د مدیر تایید)',
                    'کود امنیتی ساخت اکانت جدید (تایید مدیر)',
                    'Staff Self-Registration Invite PIN',
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  {currentInvite
                    ? tri(
                        `د اوسني تایید کوډ: ${currentInvite} — هر کارکوونکی چې د ښوونځي کوډ + دا کوډ ولري کولی شي محدود اکاونټ جوړ کړي.`,
                        `کود تایید فعلی: ${currentInvite}`,
                        `Active Invite PIN: ${currentInvite}`,
                      )
                    : tri(
                        'اوس مهال قلف دی — عادي کسان نشي کولی خپلسری اکاونټ جوړ کړي.',
                        'در حال حاضر قفل است — افراد عادی نمی‌توانند اکانت بسازند.',
                        'Currently locked — outsiders cannot self-register.',
                      )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="generate-invite-code-btn"
                  onClick={() => setInvitePin(generateStaffInviteCode())}
                  className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
                >
                  {currentInvite
                    ? tri('نوی کوډ جوړول', 'تغییر کود', 'Regenerate PIN')
                    : tri('د کارکوونکي کوډ فعالول', 'فعال‌سازی کود کارمندان', 'Enable Invite PIN')}
                </button>
                {currentInvite && (
                  <button
                    type="button"
                    data-testid="disable-invite-code-btn"
                    onClick={() => setInvitePin('')}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 cursor-pointer"
                  >
                    {tri('بندول (قلف)', 'بستن (قفل)', 'Lock')}
                  </button>
                )}
              </div>
            </div>

            {currentInvite && (
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2.5">
                <span className="text-[11px] font-medium text-slate-600">
                  {tri('د دې کوډ صلاحیت:', 'صلاحیت این کود:', 'Signup Permission Template:')}
                </span>
                <select
                  aria-label={tri('د کوډ صلاحیت', 'صلاحیت کود', 'Invite Permission Mode')}
                  data-testid="invite-pin-mode-select"
                  value={currentInviteMode}
                  onChange={(e) => {
                    const nextMode = e.target.value;
                    upsertSetting(
                      'StaffSignupInviteRoleMode',
                      nextMode,
                      'UPDATE_INVITE_SCOPE',
                      `Set staff invite role mode to ${nextMode}`,
                    );
                    if (
                      nextMode === 'teacherClassAttendance' &&
                      !currentInviteClassId &&
                      sortedClassSections[0]?.Id
                    ) {
                      upsertSetting(
                        'StaffSignupClassSectionId',
                        sortedClassSections[0].Id,
                        'UPDATE_INVITE_CLASS',
                        `Set staff invite class section to ${sortedClassSections[0].Id}`,
                      );
                    }
                  }}
                  className={selectInlineClassName}
                >
                  <option value="viewer">
                    {tri('عادي لیدونکی (ډشبورډ او راپورونه)', 'بیننده عادی (داشبورد و گزارش)', 'Viewer (Dashboard & Reports)')}
                  </option>
                  <option value="teacherClassAttendance">
                    {tri(
                      'ښوونکی — یوازې د یوه ټولګي حاضري',
                      'معلم — فقط حاضری یک صنف مشخص',
                      'Teacher — Single Class Student Attendance Only',
                    )}
                  </option>
                </select>

                {currentInviteMode === 'teacherClassAttendance' && (
                  <select
                    aria-label={tri('د ښوونکي ټولګی', 'صنف معلم', 'Assigned Class for Invite')}
                    data-testid="invite-pin-class-select"
                    value={currentInviteClassId}
                    onChange={(e) =>
                      upsertSetting(
                        'StaffSignupClassSectionId',
                        e.target.value,
                        'UPDATE_INVITE_CLASS',
                        `Set staff invite class section to ${e.target.value}`,
                      )
                    }
                    className={selectInlineClassName}
                  >
                    <option value="">
                      {tri('— یو ټولګی وټاکئ —', '— یک صنف انتخاب کنید —', '— Select one class —')}
                    </option>
                    {sortedClassSections.map((cs) => (
                      <option key={cs.Id} value={cs.Id}>
                        {formatCsOptionLabel(cs.Id)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {tab !== 'roles' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5">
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
          {tab === 'users' && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label={tri('رول', 'نقش', 'Role')}
              className={selectInlineClassName}
            >
              <option value="ALL">{t.all}</option>
              {db.roles.map((r) => (
                <option key={r.Id} value={r.Id}>
                  {r.Name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{t.username}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('رول', 'نقش', 'Role')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('کارکوونکی', 'کارمند', 'Personnel')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('صلاحیتونه او محدودیتونه', 'صلاحیت‌ها و محدودیت‌ها', 'Access & Restrictions')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((u) => {
                const role = db.roles.find((r) => r.Id === u.RoleId);
                const person = db.personnel.find((p) => p.Id === u.PersonnelId);
                const isMe = currentUser?.Id === u.Id;
                const access = resolveEffectiveUserAccess(u, db.roles);
                const caps = restrictionSummary(access.restrictions);

                return (
                  <tr key={u.Id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <span className="font-mono-num">{u.Username}</span>
                      {isMe && (
                        <span className="ms-2 rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
                          {tri('اوسنی', 'فعلی', 'Current')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{role?.Name || u.RoleId}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {person ? `${person.FirstName} ${person.FatherName}` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-800">
                          <span className="font-mono-num">{access.allowedModules.length}/{ALL_MODULE_KEYS.length}</span>{' '}
                          {tri('برخې', 'بخش', 'modules')}
                        </span>
                        {access.readOnlyModules.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                            <Eye className="w-3 h-3" />
                            <span className="font-mono-num">{access.readOnlyModules.length}</span>{' '}
                            {tri('یوازې لیدونکی', 'فقط بیننده', 'read-only')}
                          </span>
                        )}
                        {Object.keys(access.allowedSubTabs).length > 0 && (
                          <span
                            data-testid={`user-subtab-scope-${u.Username}`}
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-900"
                          >
                            <span className="font-mono-num">
                              {Object.keys(access.allowedSubTabs).length}
                            </span>{' '}
                            {tri('فرعي محدودیت', 'محدودیت فرعی', 'sub-scopes')}
                          </span>
                        )}
                        {(access.attendanceStudentsOnly || access.assignedClassSectionIds.length > 0) && (
                          <span
                            data-testid={`user-class-scope-${u.Username}`}
                            className="inline-flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900"
                          >
                            {access.attendanceStudentsOnly
                              ? tri('یوازې شاګردانو حاضري', 'فقط حاضری شاگردان', 'Students Att.')
                              : tri('ټاکلی ټولګی', 'صنف مشخص', 'Class')}
                            {access.assignedClassSectionIds.length > 0
                              ? ` · ${formatCsOptionLabel(access.assignedClassSectionIds[0])}`
                              : ''}
                          </span>
                        )}
                        {caps.map((c) => (
                          <span
                            key={c.label}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              c.allowed
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200 line-through'
                            }`}
                          >
                            {c.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={u.IsActive ? t.common.active : t.common.inactive}
                        tone={u.IsActive ? 'success' : 'neutral'}
                      />
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {!isMe && u.IsActive && (
                          <button
                            type="button"
                            onClick={() => switchUser(u.Id)}
                            data-testid={`switch-user-${u.Username}`}
                            className="rounded border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-100 cursor-pointer"
                          >
                            {tri('بدلول', 'تغییر کاربر', 'Switch')}
                          </button>
                        )}
                        {canModifySecurity && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditUserModal(u)}
                              data-testid={`edit-user-${u.Username}`}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>{t.edit}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDeleteUser(u)}
                              data-testid={`delete-user-${u.Username}`}
                              className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{tri('ړنګول', 'حذف', 'Delete')}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'roles' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {db.roles.map((r) => {
            const def = getDefaultRoleAccess(r.Id);
            const mods = r.AllowedModules && r.AllowedModules.length > 0 ? r.AllowedModules : def.allowedModules;
            const roMods = r.ReadOnlyModules !== undefined ? r.ReadOnlyModules : def.readOnlyModules;
            const restr = r.Restrictions || def.restrictions;
            return (
              <div key={r.Id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-teal-700" />
                    <h3 className="text-sm font-semibold text-slate-900">{r.Name}</h3>
                  </div>
                  {canModifySecurity && (
                    <button
                      type="button"
                      onClick={() => openEditRoleModal(r)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>{t.edit}</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {restrictionSummary(restr).map((c) => (
                    <span
                      key={c.label}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        c.allowed
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200 line-through'
                      }`}
                    >
                      {c.label}
                    </span>
                  ))}
                </div>

                <div className="text-[11px] text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-700">
                    {tri('مجاز برخې:', 'بخش‌های مجاز:', 'Allowed Modules:')}{' '}
                  </span>
                  {mods
                    .map((m) => {
                      const subList = r.AllowedSubTabs?.[m];
                      const subCount = MODULE_SUBMENUS[m]?.length || 0;
                      const subTag =
                        subList && subList.length > 0 && subList.length < subCount
                          ? ` [${subList.length}/${subCount}]`
                          : '';
                      return roMods.includes(m)
                        ? `${t.modules[m]}${subTag} (${tri('یوازې لیدونکی', 'فقط بیننده', 'Read-Only')})`
                        : `${t.modules[m]}${subTag}`;
                    })
                    .join(' · ')}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'logs' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{tri('وخت او نېټه', 'زمان و تاریخ', 'Timestamp')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('برخه', 'بخش', 'Module')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('عمل', 'عملیات', 'Action')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('تفصیل', 'جزئیات', 'Details')}</th>
                {canDeleteLogsNow && (
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={canDeleteLogsNow ? 5 : 4} className="px-4 py-8 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => (
                  <tr key={l.Id} data-testid={`activity-log-row-${l.Id}`}>
                    <td className="px-4 py-2.5 font-mono-num text-slate-500">{formatShamsiDateTime(l.Timestamp, lang)}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-700">{l.Module}</td>
                    <td className="px-4 py-2.5 font-mono-num text-slate-600">{l.Action}</td>
                    <td className="px-4 py-2.5 text-slate-800">{l.Details}</td>
                    {canDeleteLogsNow && (
                      <td className="px-4 py-2.5 text-end whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDeleteTargetLog(l)}
                          data-testid={`delete-log-${l.Id}`}
                          className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{tri('ړنګول', 'حذف', 'Delete')}</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* CREATE / EDIT USER MODAL */}
      <Modal
        open={userModal}
        onClose={() => setUserModal(false)}
        title={
          editingUserId
            ? tri('د کارن حساب او صلاحیتونو سمون', 'ویرایش کاربر و صلاحیت‌ها', 'Edit User & Permissions')
            : tri('نوی کارن حساب جوړول', 'ایجاد کاربر جدید', 'Create User Account')
        }
        size="lg"
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          {userFormError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {userFormError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label={t.username} required>
              {(id) => (
                <input
                  id={id}
                  data-testid="user-form-username"
                  className={inputClassName}
                  value={userForm.Username}
                  onChange={(e) => setUserForm({ ...userForm, Username: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field
              label={
                editingUserId
                  ? tri('نوی پټنوم (اختیاري)', 'رمز جدید (اختیاری)', 'New Password (optional)')
                  : t.password
              }
              required={!editingUserId}
            >
              {(id) => (
                <input
                  id={id}
                  data-testid="user-form-password"
                  type="password"
                  className={inputClassName}
                  value={userForm.PasswordHash}
                  onChange={(e) => setUserForm({ ...userForm, PasswordHash: e.target.value })}
                  placeholder={editingUserId ? tri('د نه بدلولو لپاره تش پرېږدئ', 'برای تغییر ندادن خالی بگذارید', 'Leave blank to keep existing') : ''}
                  required={!editingUserId}
                />
              )}
            </Field>

            <Field label={tri('رول', 'نقش', 'Role')}>
              {(id) => (
                <select
                  id={id}
                  data-testid="user-form-role"
                  className={selectClassName}
                  value={userForm.RoleId}
                  onChange={(e) => {
                    const nextRole = e.target.value;
                    if (!editingUserId) {
                      applyRolePresetToForm(nextRole);
                    } else {
                      setUserForm({ ...userForm, RoleId: nextRole });
                    }
                  }}
                >
                  {db.roles.map((r) => (
                    <option key={r.Id} value={r.Id}>
                      {r.Name}
                    </option>
                  ))}
                </select>
              )}
            </Field>

            <Field label={tri('کارکوونکی (اختیاري)', 'کارمند (اختیاری)', 'Personnel (Optional)')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={userForm.PersonnelId}
                  onChange={(e) => setUserForm({ ...userForm, PersonnelId: e.target.value })}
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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={userForm.IsActive}
                onChange={(e) => setUserForm({ ...userForm, IsActive: e.target.checked })}
              />
              <span>{tri('فعال کارن حساب', 'حساب کاربری فعال', 'Active Account')}</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="preset-teacher-class-attendance-btn"
                onClick={applyTeacherClassAttendancePreset}
                className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
              >
                {tri(
                  'یوازې د یوه ټولګي حاضري (ښوونکی)',
                  'فقط حاضری یک صنف (معلم)',
                  'Teacher: 1-Class Attendance Only',
                )}
              </button>
              <button
                type="button"
                onClick={() => applyRolePresetToForm(userForm.RoleId)}
                className="text-xs text-teal-700 hover:underline cursor-pointer"
              >
                {tri('د رول معیاري صلاحیتونه پلي کول', 'اعمال صلاحیت پیش‌فرض نقش', 'Apply Role Defaults')}
              </button>
            </div>
          </div>

          {/* Single-Class Student Attendance Restriction */}
          <div
            data-testid="user-class-attendance-scope-box"
            className="rounded-xl border border-teal-200/80 bg-teal-50/40 p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-teal-950">
                {tri(
                  'د ښوونکي لپاره د ټاکلي ټولګي د حاضري محدودیت',
                  'محدودیت حاضری صنف مشخص برای معلم',
                  'Single-Class Student Attendance Scope',
                )}
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="user-attendance-students-only"
                  checked={userForm.AttendanceStudentsOnly}
                  onChange={(e) => {
                    const checkedOnly = e.target.checked;
                    setUserForm((prev) => {
                      const nextSubTabs = { ...prev.AllowedSubTabs };
                      if (checkedOnly) {
                        nextSubTabs.attendance = ['students'];
                      } else {
                        delete nextSubTabs.attendance;
                      }
                      return {
                        ...prev,
                        AttendanceStudentsOnly: checkedOnly,
                        AllowedSubTabs: nextSubTabs,
                      };
                    });
                  }}
                />
                <span>
                  {tri(
                    'یوازې د شاګردانو حاضري (کارکوونکو حاضري او قوانین بند)',
                    'فقط حاضری شاگردان (بستن حاضری پرسونل و قوانین)',
                    'Students Attendance Only (Block Personnel Attendance & Rules)',
                  )}
                </span>
              </label>
            </div>

            <Field
              label={tri(
                'ټاکلی ټولګی / شعبه (یوازې یو ټولګی انتخاب کړئ)',
                'صنف / شعبه مشخص (تنها یک صنف انتخاب کنید)',
                'Assigned Class Section (Select One Class)',
              )}
            >
              {(id) => (
                <select
                  id={id}
                  data-testid="user-assigned-class-select"
                  className={selectClassName}
                  value={userForm.AssignedClassSectionId}
                  onChange={(e) =>
                    setUserForm({ ...userForm, AssignedClassSectionId: e.target.value })
                  }
                >
                  <option value="">
                    {tri(
                      'ټول ټولګي (پرته له ټولګي محدودیته)',
                      'همه صنف‌ها (بدون محدودیت صنف)',
                      'All Classes (No class restriction)',
                    )}
                  </option>
                  {sortedClassSections.map((cs) => (
                    <option key={cs.Id} value={cs.Id}>
                      {formatCsOptionLabel(cs.Id)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {sortedClassSections.length === 0 && (
              <p className="text-[11px] text-amber-800">
                {tri(
                  'تر اوسه کوم ټولګی نه دی ثبت شوی؛ لومړی په «ټولګي او مضامین» برخه کې ټولګی جوړ کړئ.',
                  'هنوز صنفی ثبت نشده است؛ ابتدا در بخش صنف‌ها و مضامین صنف ایجاد کنید.',
                  'No classes exist yet. Create a class section in Classes & Subjects first.',
                )}
              </p>
            )}
          </div>

          {/* Action Restrictions */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              <span>{tri('د عملیاتو محدودیتونه او صلاحیتونه', 'محدودیت‌ها و صلاحیت‌های عملیاتی', 'Action Restrictions & Permissions')}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.Restrictions.canCreate}
                  onChange={(e) =>
                    setUserForm({
                      ...userForm,
                      Restrictions: { ...userForm.Restrictions, canCreate: e.target.checked },
                    })
                  }
                />
                <span>{tri('نوی اضافه کول', 'ایجاد ریکارد', 'Can Create')}</span>
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.Restrictions.canEdit}
                  onChange={(e) =>
                    setUserForm({
                      ...userForm,
                      Restrictions: { ...userForm.Restrictions, canEdit: e.target.checked },
                    })
                  }
                />
                <span>{tri('سمون کول', 'ویرایش', 'Can Edit')}</span>
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.Restrictions.canDelete}
                  onChange={(e) =>
                    setUserForm({
                      ...userForm,
                      Restrictions: { ...userForm.Restrictions, canDelete: e.target.checked },
                    })
                  }
                />
                <span>{tri('ړنګول / حذف', 'حذف کردن', 'Can Delete')}</span>
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.Restrictions.canExport}
                  onChange={(e) =>
                    setUserForm({
                      ...userForm,
                      Restrictions: { ...userForm.Restrictions, canExport: e.target.checked },
                    })
                  }
                />
                <span>{tri('چاپ او صادرول', 'چاپ و صدور', 'Can Export')}</span>
              </label>
            </div>
          </div>

          {/* Module Access & Per-Module Read-Only Mode */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                {tri(
                  'د سیسټم برخو او فرعي برخو ته لاسرسی (بشپړ یا یوازې لیدونکی)',
                  'دسترسی به بخش‌ها و بخش‌های فرعی سیستم (کامل یا فقط بیننده)',
                  'Module & Sub-Section Access (Full or View-Only)',
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    setUserForm({
                      ...userForm,
                      AllowedModules: [...ALL_MODULE_KEYS],
                      AllowedSubTabs: {},
                    })
                  }
                  className="text-teal-700 hover:underline cursor-pointer"
                >
                  {tri('ټول ټاکل', 'انتخاب همه', 'Select All')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setUserForm((prev) => ({
                      ...prev,
                      ReadOnlyModules: [...prev.AllowedModules],
                    }))
                  }
                  className="text-amber-800 hover:underline cursor-pointer"
                >
                  {tri('ټول یوازې لیدونکی', 'همه فقط بیننده', 'All Read-Only')}
                </button>
                <button
                  type="button"
                  onClick={() => setUserForm((prev) => ({ ...prev, ReadOnlyModules: [] }))}
                  className="text-emerald-800 hover:underline cursor-pointer"
                >
                  {tri('ټول بشپړ', 'همه کامل', 'All Full')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setUserForm({
                      ...userForm,
                      AllowedModules: ['dashboard'],
                      AllowedSubTabs: {},
                      ReadOnlyModules: ['dashboard'],
                    })
                  }
                  className="text-slate-600 hover:underline cursor-pointer"
                >
                  {tri('یوازې ډشبورډ', 'فقط داشبورد', 'Dashboard Only')}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {ALL_MODULE_KEYS.map((modKey) => {
                const checked = userForm.AllowedModules.includes(modKey);
                const isRo = userForm.ReadOnlyModules.includes(modKey);
                const moduleSubMenus = MODULE_SUBMENUS[modKey] || [];
                const activeSubIds =
                  userForm.AllowedSubTabs[modKey] || moduleSubMenus.map((s) => s.id);
                return (
                  <div
                    key={modKey}
                    className={`rounded-lg border px-2.5 py-2 transition-colors space-y-2 ${
                      checked
                        ? isRo
                          ? 'border-amber-300 bg-amber-50/70 text-amber-950'
                          : 'border-teal-300 bg-teal-50/70 text-teal-950'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          data-testid={`user-module-check-${modKey}`}
                          checked={checked}
                          onChange={() => toggleFormModule(modKey)}
                        />
                        <span className="font-medium truncate">{t.modules[modKey]}</span>
                      </label>
                      {checked && (
                        <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-[10px] shrink-0">
                          <button
                            type="button"
                            onClick={() => setFormModuleReadOnly(modKey, false)}
                            data-testid={`user-module-full-${modKey}`}
                            className={`rounded px-1.5 py-0.5 font-medium cursor-pointer ${
                              !isRo ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {tri('بشپړ', 'کامل', 'Full')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormModuleReadOnly(modKey, true)}
                            data-testid={`user-module-readonly-${modKey}`}
                            className={`rounded px-1.5 py-0.5 font-medium cursor-pointer ${
                              isRo ? 'bg-amber-600 text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {tri('یوازې لیدونکی', 'فقط بیننده', 'Read-Only')}
                          </button>
                        </div>
                      )}
                    </div>

                    {checked && moduleSubMenus.length > 0 && (
                      <div
                        data-testid={`user-subtabs-box-${modKey}`}
                        className="border-t border-slate-200/80 pt-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-600">
                          <span>
                            {tri('فرعي برخې:', 'بخش‌های فرعی:', 'Sub-sections:')}{' '}
                            <strong className="font-mono-num">
                              {activeSubIds.length}/{moduleSubMenus.length}
                            </strong>
                          </span>
                          {activeSubIds.length < moduleSubMenus.length && (
                            <button
                              type="button"
                              onClick={() => selectAllFormSubTabs(modKey)}
                              className="text-teal-700 hover:underline font-medium cursor-pointer"
                            >
                              {tri('ټولې فرعي', 'همه فرعی', 'All sub-tabs')}
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {moduleSubMenus.map((sub) => {
                            const subChecked = activeSubIds.includes(sub.id);
                            return (
                              <label
                                key={sub.id}
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] cursor-pointer transition-colors ${
                                  subChecked
                                    ? 'border-teal-300 bg-white text-teal-950 font-medium'
                                    : 'border-slate-200 bg-slate-100/70 text-slate-400 line-through'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  data-testid={`user-subtab-check-${modKey}-${sub.id}`}
                                  checked={subChecked}
                                  onChange={() => toggleFormSubTab(modKey, sub.id)}
                                />
                                <span>{getSubMenuLabel(sub, lang)}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUserModal(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="save-user-btn"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* EDIT ROLE MODAL */}
      <Modal
        open={Boolean(editingRole)}
        onClose={() => setEditingRole(null)}
        title={
          editingRole
            ? `${tri('د رول سمون:', 'ویرایش نقش:', 'Edit Role:')} ${editingRole.Name}`
            : ''
        }
        size="lg"
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={roleRestrictionsDraft.canCreate}
                onChange={(e) =>
                  setRoleRestrictionsDraft({ ...roleRestrictionsDraft, canCreate: e.target.checked })
                }
              />
              <span>{tri('نوی اضافه کول', 'ایجاد ریکارد', 'Can Create')}</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={roleRestrictionsDraft.canEdit}
                onChange={(e) =>
                  setRoleRestrictionsDraft({ ...roleRestrictionsDraft, canEdit: e.target.checked })
                }
              />
              <span>{tri('سمون کول', 'ویرایش', 'Can Edit')}</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={roleRestrictionsDraft.canDelete}
                onChange={(e) =>
                  setRoleRestrictionsDraft({ ...roleRestrictionsDraft, canDelete: e.target.checked })
                }
              />
              <span>{tri('ړنګول / حذف', 'حذف', 'Can Delete')}</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={roleRestrictionsDraft.canExport}
                onChange={(e) =>
                  setRoleRestrictionsDraft({ ...roleRestrictionsDraft, canExport: e.target.checked })
                }
              />
              <span>{tri('چاپ او صادرول', 'چاپ و صدور', 'Can Export')}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {ALL_MODULE_KEYS.map((modKey) => {
              const checked = roleModulesDraft.includes(modKey);
              const isRo = roleReadOnlyDraft.includes(modKey);
              const moduleSubMenus = MODULE_SUBMENUS[modKey] || [];
              const activeSubIds =
                roleSubTabsDraft[modKey] || moduleSubMenus.map((s) => s.id);
              return (
                <div
                  key={modKey}
                  className={`rounded-lg border px-2.5 py-2 space-y-2 ${
                    checked
                      ? isRo
                        ? 'border-amber-300 bg-amber-50/70 text-amber-950'
                        : 'border-teal-300 bg-teal-50/70 text-teal-950'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setRoleModulesDraft((prev) =>
                            prev.includes(modKey) ? prev.filter((m) => m !== modKey) : [...prev, modKey],
                          );
                          if (checked) {
                            setRoleReadOnlyDraft((prev) => prev.filter((m) => m !== modKey));
                            setRoleSubTabsDraft((prev) => {
                              const next = { ...prev };
                              delete next[modKey];
                              return next;
                            });
                          }
                        }}
                      />
                      <span className="font-medium truncate">{t.modules[modKey]}</span>
                    </label>
                    {checked && (
                      <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-[10px] shrink-0">
                        <button
                          type="button"
                          onClick={() => setRoleReadOnlyDraft((prev) => prev.filter((m) => m !== modKey))}
                          className={`rounded px-1.5 py-0.5 font-medium cursor-pointer ${
                            !isRo ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tri('بشپړ', 'کامل', 'Full')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRoleReadOnlyDraft((prev) => Array.from(new Set([...prev, modKey])))}
                          className={`rounded px-1.5 py-0.5 font-medium cursor-pointer ${
                            isRo ? 'bg-amber-600 text-white' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tri('یوازې لیدونکی', 'فقط بیننده', 'Read-Only')}
                        </button>
                      </div>
                    )}
                  </div>

                  {checked && moduleSubMenus.length > 0 && (
                    <div className="border-t border-slate-200/80 pt-2 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-600">
                        <span>
                          {tri('فرعي برخې:', 'بخش‌های فرعی:', 'Sub-sections:')}{' '}
                          <strong className="font-mono-num">
                            {activeSubIds.length}/{moduleSubMenus.length}
                          </strong>
                        </span>
                        {activeSubIds.length < moduleSubMenus.length && (
                          <button
                            type="button"
                            onClick={() =>
                              setRoleSubTabsDraft((prev) => {
                                const next = { ...prev };
                                delete next[modKey];
                                return next;
                              })
                            }
                            className="text-teal-700 hover:underline font-medium cursor-pointer"
                          >
                            {tri('ټولې فرعي', 'همه فرعی', 'All sub-tabs')}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {moduleSubMenus.map((sub) => {
                          const subChecked = activeSubIds.includes(sub.id);
                          return (
                            <label
                              key={sub.id}
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] cursor-pointer transition-colors ${
                                subChecked
                                  ? 'border-teal-300 bg-white text-teal-950 font-medium'
                                  : 'border-slate-200 bg-slate-100/70 text-slate-400 line-through'
                              }`}
                            >
                              <input
                                type="checkbox"
                                data-testid={`role-subtab-check-${modKey}-${sub.id}`}
                                checked={subChecked}
                                onChange={() => toggleRoleSubTab(modKey, sub.id)}
                              />
                              <span>{getSubMenuLabel(sub, lang)}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingRole(null)}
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
        </form>
      </Modal>

      {/* DELETE USER CONFIRM MODAL */}
      <ConfirmModal
        open={Boolean(deleteTargetUser)}
        onClose={() => setDeleteTargetUser(null)}
        onConfirm={handleConfirmDeleteUser}
        title={tri('د کارن حساب ړنګول', 'حذف حساب کاربری', 'Delete User Account')}
        tone="danger"
        confirmLabel={tri('هو، حذف یې کړه', 'بله، حذف شود', 'Delete User')}
        cancelLabel={t.cancel}
        message={
          deleteTargetUser
            ? tri(
                `آیا ډاډه یاست چې کارن "${deleteTargetUser.Username}" په بشپړه توګه حذف کړئ؟`,
                `آیا مطمئن هستید که کاربر "${deleteTargetUser.Username}" حذف شود؟`,
                `Are you sure you want to delete user "${deleteTargetUser.Username}"?`,
              )
            : ''
        }
      />

      {/* DELETE SINGLE ACTIVITY LOG CONFIRM MODAL */}
      <ConfirmModal
        open={Boolean(deleteTargetLog)}
        onClose={() => setDeleteTargetLog(null)}
        onConfirm={handleConfirmDeleteLog}
        title={tri('د فعالیت ریکارډ ړنګول', 'حذف گزارش فعالیت', 'Delete Activity Log')}
        tone="danger"
        confirmLabel={tri('هو، ړنګ يې کړه', 'بله، حذف شود', 'Delete')}
        cancelLabel={t.cancel}
        message={
          deleteTargetLog
            ? tri(
                `آیا غواړئ د "${deleteTargetLog.Action}" ریکارډ ړنګ کړئ؟`,
                `آیا می‌خواهید گزارش "${deleteTargetLog.Action}" حذف شود؟`,
                `Delete activity log "${deleteTargetLog.Action}"?`,
              )
            : ''
        }
      />

      {/* CLEAR ALL ACTIVITY LOGS CONFIRM MODAL */}
      <ConfirmModal
        open={confirmClearLogs}
        onClose={() => setConfirmClearLogs(false)}
        onConfirm={handleConfirmClearAllLogs}
        title={tri('د فعالیتونو ټول ریکارډونه پاکول', 'پاک کردن همه گزارش‌های فعالیت', 'Clear All Activity Logs')}
        tone="danger"
        confirmLabel={tri('هو، ټول پاک کړه', 'بله، همه پاک شود', 'Clear All')}
        cancelLabel={t.cancel}
        message={tri(
          'آیا ډاډه یاست چې د فعالیتونو پخواني ټول ریکارډونه پاک کړئ؟',
          'آیا مطمئن هستید که تمام گزارش‌های فعالیت قبلی پاک شوند؟',
          'Are you sure you want to clear all previous activity logs?',
        )}
      />
    </div>
  );
};
