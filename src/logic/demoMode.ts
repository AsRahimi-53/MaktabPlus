import { ALL_MODULE_KEYS } from '../db/emptyDatabase';
import { createSeedDatabase } from '../db/seedData';
import type { AppDatabase, UserAccount } from '../types/schema';
import { ensureAdminRoleHasLatestModules, type EffectiveUserAccess } from './permissions';

export const DEMO_CREDENTIALS = {
  username: 'admin',
  password: 'admin',
} as const;

export function authenticateDemoCredentials(username: string, password: string): boolean {
  return (
    username.trim().toLowerCase() === DEMO_CREDENTIALS.username &&
    password === DEMO_CREDENTIALS.password
  );
}

export function buildDemoReadOnlyUserAccess(): EffectiveUserAccess {
  return {
    allowedModules: [...ALL_MODULE_KEYS],
    allowedSubTabs: {},
    readOnlyModules: [...ALL_MODULE_KEYS],
    restrictions: {
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canExport: true,
    },
    isFullAdmin: false,
    assignedClassSectionIds: [],
    attendanceStudentsOnly: false,
  };
}

export function createReadOnlyDemoDatabase(): AppDatabase {
  const seed = createSeedDatabase();
  const roles = ensureAdminRoleHasLatestModules(seed.roles);

  const demoAdminUser: UserAccount = {
    ...(seed.users[0] || {
      Id: 'usr-1',
      Username: DEMO_CREDENTIALS.username,
      PasswordHash: DEMO_CREDENTIALS.password,
      RoleId: 'role-admin',
      PersonnelId: 'per-1',
      IsActive: true,
      LastLogin: '1405-01-01T08:00:00',
    }),
    Id: seed.users[0]?.Id || 'usr-1',
    Username: DEMO_CREDENTIALS.username,
    PasswordHash: DEMO_CREDENTIALS.password,
    RoleId: 'role-admin',
    IsActive: true,
    AllowedModules: [...ALL_MODULE_KEYS],
    ReadOnlyModules: [...ALL_MODULE_KEYS],
    Restrictions: {
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canExport: true,
    },
  };

  const remainingUsers = seed.users
    .slice(1)
    .map((u) => ({
      ...u,
      ReadOnlyModules: [...ALL_MODULE_KEYS],
      Restrictions: {
        canCreate: false,
        canEdit: false,
        canDelete: false,
        canExport: true,
      },
    }));

  return {
    ...seed,
    roles,
    users: [demoAdminUser, ...remainingUsers],
  };
}
