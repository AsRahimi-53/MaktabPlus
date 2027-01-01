import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  clearActivationCertificate,
  loadActivationCertificate,
  loadDemoOfflineDatabase,
  loadLastSeenShamsi,
  loadOfflineDatabase,
  loadSyncMetadata,
  resetOfflineDatabase,
  saveActivationCertificate,
  saveLastSeenShamsi,
  saveOfflineDatabase,
  saveSyncMetadata,
} from '../db/indexedDb';
import {
  ALL_MODULE_KEYS,
  FULL_RESTRICTIONS,
  initializeInstitutionDatabase,
  type InstitutionOnboardingInput,
} from '../db/emptyDatabase';
import {
  canAccessModule,
  canDeleteActivityLogs,
  canMutateModule,
  isActionPermittedInModule,
  isModuleReadOnly,
  resolveEffectiveUserAccess,
  type EffectiveUserAccess,
} from '../logic/permissions';
import {
  authenticateDemoCredentials,
  buildDemoReadOnlyUserAccess,
  createReadOnlyDemoDatabase,
} from '../logic/demoMode';
import {
  getDefaultSubTab,
  getVisibleModuleSubMenus,
  normalizeNavFrame,
  popNavFrame,
  pushNavFrame,
  sanitizeNavStack,
  type NavHistoryFrame,
} from '../logic/navigation';
import {
  computeEffectiveShamsiDate,
  computeInstitutionScopeKey,
  createSignedCertificate,
  isCertificateActive,
  validateAccountSignup,
  type AccountSignupErrorKey,
} from '../logic/licensing';
import {
  decideBootSyncAction,
  hasMeaningfulLocalRecords,
  normalizeRemoteWorkspace,
  shouldFetchRemoteWorkspaceOnBoot,
  type RemoteSchoolWorkspaceRecord,
  type SyncMetadata,
} from '../logic/cloudSync';
import {
  ensureHashedPassword,
  isHashedPassword,
  sanitizeUsersForPersistence,
  verifyPassword,
} from '../logic/passwordSecurity';
import {
  buildBatchScopeKey,
  buildContinuousEvalBatch,
  buildPersonnelAttendanceBatch,
  buildStudentAttendanceBatch,
  mergeDailyBatchesIntoDatabase,
  type PendingBatchScope,
} from '../logic/attendanceBatches';
import {
  fetchDailyRecordBatchesOnline,
  fetchSchoolWorkspaceOnline,
  saveDailyRecordBatchOnline,
  saveSchoolWorkspaceOnline,
  subscribeSuperAdminAuth,
  verifyLicenseOnline,
} from '../firebase/client';
import { todayShamsiDateTimeISO, todayShamsiISO } from '../utils/date';
import type {
  ActivityLog,
  AppDatabase,
  AppModuleKey,
  LocalActivationCertificate,
  UserAccount,
} from '../types/schema';

export type LicenseGateTab = 'activate' | 'registerRequest';
export type SuperAdminTab = 'schools' | 'referrals' | 'requests';

export interface QuickSearchTarget {
  kind: 'student' | 'personnel' | 'classSection';
  id: string;
  nonce: number;
}

export type LoginResult =
  | { ok: true }
  | { ok: false; reason: 'invalidCredentials' | 'noCloudAccount' | 'offlineNoAccount' };

export interface CloudSyncResult {
  ok: boolean;
  action: 'pulled' | 'pushed' | 'upToDate' | 'offline' | 'notFound' | 'noSchool' | 'error';
}

interface DatabaseContextValue {
  db: AppDatabase | null;
  isLoading: boolean;
  activeModule: AppModuleKey;
  setActiveModule: (mod: AppModuleKey) => void;
  activeSubTabs: Partial<Record<AppModuleKey, string>>;
  navigateTo: (mod: AppModuleKey, subTab?: string) => void;
  setModuleSubTab: (mod: AppModuleKey, subTab: string) => void;
  canGoBack: boolean;
  goBack: () => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  licenseGateTab: LicenseGateTab;
  setLicenseGateTab: (tab: LicenseGateTab) => void;
  superAdminTab: SuperAdminTab;
  setSuperAdminTab: (tab: SuperAdminTab) => void;
  pendingEntitySelection: QuickSearchTarget | null;
  openEntityFromSearch: (kind: QuickSearchTarget['kind'], id: string) => void;
  clearPendingEntitySelection: () => void;
  activeYearId: string;
  setActiveYearId: (yearId: string) => void;
  currentUser: UserAccount | null;
  userAccess: EffectiveUserAccess;
  isModuleReadOnlyNow: (mod?: AppModuleKey) => boolean;
  canMutateNow: (mod?: AppModuleKey, op?: 'create' | 'edit' | 'delete') => boolean;
  canDeleteLogsNow: boolean;
  permissionNotice: string | null;
  clearPermissionNotice: () => void;
  isLocked: boolean;
  lockSession: () => void;
  login: (username: string, password: string) => Promise<LoginResult>;
  registerSchoolAccount: (input: {
    schoolCode: string;
    inviteCode?: string;
    username: string;
    password: string;
    confirmPassword: string;
  }) => { ok: true } | { ok: false; errorKey: AccountSignupErrorKey };
  switchUser: (userId: string) => void;
  initializeInstitution: (input: InstitutionOnboardingInput) => void;
  updateDb: (
    updater: (prev: AppDatabase) => AppDatabase,
    audit?: {
      action: string;
      module: string;
      recordId: string;
      details: string;
      classSectionId?: string;
      batchScope?: PendingBatchScope;
    },
  ) => boolean;
  replaceDatabase: (nextDb: AppDatabase, auditDetails?: string) => void;
  resetToEmpty: () => Promise<void>;
  loadDemoData: () => Promise<void>;
  resetToDemo: () => Promise<void>;
  // Cloud sync & cross-device login helpers
  bypassOnboardingToLogin: boolean;
  setBypassOnboardingToLogin: (open: boolean) => void;
  syncAndOpenLogin: () => Promise<{ synced: boolean }>;
  syncWorkspaceWithCloud: (mode?: 'auto' | 'push' | 'pull') => Promise<CloudSyncResult>;
  isSyncingCloud: boolean;
  lastSyncedAt: string;
  pendingBatchCount: number;
  flushPendingBatches: () => Promise<{ flushed: number }>;
  // Licensing & Super Admin state
  activationCert: LocalActivationCertificate | null;
  isDeviceActivated: boolean;
  isLicenseExpired: boolean;
  licenseExpiresAt: string;
  effectiveTodayShamsi: string;
  renewalMode: boolean;
  setRenewalMode: (open: boolean) => void;
  activationIssueReason: string | null;
  activateDevice: (
    cert: LocalActivationCertificate,
    preFetchedRemoteWorkspace?: RemoteSchoolWorkspaceRecord | null,
  ) => Promise<void>;
  deactivateDevice: () => Promise<void>;
  superAdminUser: FirebaseUser | null;
  superAdminPortalOpen: boolean;
  setSuperAdminPortalOpen: (open: boolean) => void;
  superAdminWorkspaceMode: boolean;
  setSuperAdminWorkspaceMode: (enabled: boolean) => void;
  // Read-Only Demo Mode
  isDemoMode: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
}

const DatabaseContext = createContext<DatabaseContextValue | null>(null);

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const EMPTY_SYNC_META: SyncMetadata = {
  lastSyncedCloudUpdatedAt: '',
  lastLocalMutationAt: '',
  hasPendingPush: false,
};

export const DatabaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [navHistory, setNavHistory] = useState<NavHistoryFrame[]>([{ module: 'dashboard' }]);
  const [activeSubTabs, setActiveSubTabs] = useState<Partial<Record<AppModuleKey, string>>>({});
  const [mobileMenuOpen, setMobileMenuOpenState] = useState(false);
  const [licenseGateTab, setLicenseGateTabState] = useState<LicenseGateTab>('activate');
  const [superAdminTab, setSuperAdminTabState] = useState<SuperAdminTab>('schools');
  const [pendingEntitySelection, setPendingEntitySelection] =
    useState<QuickSearchTarget | null>(null);
  const [activeYearId, setActiveYearId] = useState<string>('');
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [isLocked, setIsLocked] = useState<boolean>(true);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [bypassOnboardingToLogin, setBypassOnboardingToLogin] = useState<boolean>(false);

  const [activationCert, setActivationCert] = useState<LocalActivationCertificate | null>(null);
  const [lastSeenShamsi, setLastSeenShamsi] = useState<string>(() => todayShamsiISO());
  const [renewalMode, setRenewalModeState] = useState<boolean>(false);
  const [superAdminUser, setSuperAdminUser] = useState<FirebaseUser | null>(null);
  const [superAdminPortalOpen, setSuperAdminPortalOpenState] = useState<boolean>(false);
  const [superAdminWorkspaceMode, setSuperAdminWorkspaceMode] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [syncMeta, setSyncMeta] = useState<SyncMetadata>(EMPTY_SYNC_META);
  const [pendingBatchCount, setPendingBatchCount] = useState<number>(0);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const isDemoModeRef = useRef<boolean>(false);
  const preDemoSnapshotRef = useRef<{
    db: AppDatabase | null;
    activationCert: LocalActivationCertificate | null;
    activeYearId: string;
    bypassOnboardingToLogin: boolean;
  } | null>(null);

  const historySeqRef = useRef<number>(0);
  const navHistoryRef = useRef<NavHistoryFrame[]>(navHistory);
  const mobileMenuOpenRef = useRef<boolean>(mobileMenuOpen);
  const superAdminPortalOpenRef = useRef<boolean>(superAdminPortalOpen);
  const renewalModeRef = useRef<boolean>(renewalMode);
  const licenseGateTabRef = useRef<LicenseGateTab>(licenseGateTab);
  const superAdminTabRef = useRef<SuperAdminTab>(superAdminTab);

  useEffect(() => {
    navHistoryRef.current = navHistory;
  }, [navHistory]);
  useEffect(() => {
    mobileMenuOpenRef.current = mobileMenuOpen;
  }, [mobileMenuOpen]);
  useEffect(() => {
    superAdminPortalOpenRef.current = superAdminPortalOpen;
  }, [superAdminPortalOpen]);
  useEffect(() => {
    renewalModeRef.current = renewalMode;
  }, [renewalMode]);
  useEffect(() => {
    licenseGateTabRef.current = licenseGateTab;
  }, [licenseGateTab]);
  useEffect(() => {
    superAdminTabRef.current = superAdminTab;
  }, [superAdminTab]);

  const scopeKey = useMemo(
    () =>
      activationCert
        ? computeInstitutionScopeKey(
            activationCert.province,
            activationCert.district,
            activationCert.schoolName,
          )
        : '',
    [activationCert],
  );

  const dbRef = useRef<AppDatabase | null>(null);
  const certRef = useRef<LocalActivationCertificate | null>(null);
  const scopeKeyRef = useRef<string>('');
  const syncMetaRef = useRef<SyncMetadata>(EMPTY_SYNC_META);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingBatchesRef = useRef<Map<string, PendingBatchScope>>(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    certRef.current = activationCert;
  }, [activationCert]);

  useEffect(() => {
    scopeKeyRef.current = scopeKey;
  }, [scopeKey]);

  useEffect(() => {
    syncMetaRef.current = syncMeta;
  }, [syncMeta]);

  useEffect(() => {
    isDemoModeRef.current = isDemoMode;
  }, [isDemoMode]);

  const effectiveTodayShamsi = useMemo(
    () => computeEffectiveShamsiDate(todayShamsiISO(), lastSeenShamsi, activationCert?.activatedAt),
    [lastSeenShamsi, activationCert?.activatedAt],
  );

  const certValidity = useMemo(
    () => isCertificateActive(activationCert, effectiveTodayShamsi),
    [activationCert, effectiveTodayShamsi],
  );

  const isSuperAdminPreview = Boolean(superAdminUser && superAdminWorkspaceMode);
  const isLicenseExpired =
    !isDemoMode && !certValidity.active && certValidity.reason === 'expired' && !isSuperAdminPreview;
  const hasRegisteredSchool = Boolean(db && db.schools.length > 0);
  // If an already-set-up school expires, keep them in strict Read-Only mode so old data is visible
  // while ALL data entry and modifications are blocked until a renewed license code is entered.
  const isDeviceActivated =
    isDemoMode || certValidity.active || (isLicenseExpired && hasRegisteredSchool) || isSuperAdminPreview;
  const activationIssueReason = certValidity.active ? null : certValidity.reason || null;

  const applyRemoteWorkspaceLocally = useCallback(
    async (
      remote: RemoteSchoolWorkspaceRecord,
      targetScope: string,
      localSnapshot: AppDatabase | null,
      forceFetchBatches = false,
    ): Promise<AppDatabase> => {
      let merged = normalizeRemoteWorkspace(remote.workspace, localSnapshot);
      const batches = await fetchDailyRecordBatchesOnline(remote.licenseId, forceFetchBatches);
      if (batches.length > 0) {
        merged = mergeDailyBatchesIntoDatabase(merged, batches);
      }
      await saveOfflineDatabase(merged, targetScope);
      const nowIso = new Date().toISOString();
      const nextMeta: SyncMetadata = {
        lastSyncedCloudUpdatedAt: remote.clientUpdatedAt || remote.updatedAt || nowIso,
        lastLocalMutationAt: syncMetaRef.current.lastLocalMutationAt || nowIso,
        hasPendingPush: false,
        lastServerCheckAt: nowIso,
      };
      await saveSyncMetadata(nextMeta, targetScope);
      if (mountedRef.current) {
        syncMetaRef.current = nextMeta;
        setSyncMeta(nextMeta);
        setDb(merged);
        const yr = merged.schoolYears.find((y) => y.IsCurrent) || merged.schoolYears[0];
        if (yr) setActiveYearId(yr.Id);
      }
      return merged;
    },
    [],
  );

  const flushPendingBatches = useCallback(async (): Promise<{ flushed: number }> => {
    if (batchTimerRef.current) {
      clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    const targetCert = certRef.current;
    const targetDb = dbRef.current;
    const targetScope = scopeKeyRef.current;
    const items = Array.from(pendingBatchesRef.current.values());
    if (items.length === 0) {
      if (mountedRef.current) setPendingBatchCount(0);
      return { flushed: 0 };
    }
    if (!targetCert?.licenseId || !targetDb || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return { flushed: 0 };
    }

    if (targetCert.verificationMode !== 'online') {
      const onlineLicenseCheck = await verifyLicenseOnline(
        targetCert.province,
        targetCert.district,
        targetCert.schoolName,
        targetCert.uniqueCode,
        todayShamsiISO(),
      );
      if (!onlineLicenseCheck.ok) {
        if (onlineLicenseCheck.reason !== 'offline') {
          pendingBatchesRef.current.clear();
          if (mountedRef.current) setPendingBatchCount(0);
          const clearedMeta: SyncMetadata = {
            lastSyncedCloudUpdatedAt: syncMetaRef.current.lastSyncedCloudUpdatedAt,
            lastLocalMutationAt: syncMetaRef.current.lastLocalMutationAt || new Date().toISOString(),
            hasPendingPush: false,
            lastServerCheckAt: syncMetaRef.current.lastServerCheckAt,
          };
          syncMetaRef.current = clearedMeta;
          if (mountedRef.current) setSyncMeta(clearedMeta);
          void saveSyncMetadata(clearedMeta, targetScope);
        }
        return { flushed: 0 };
      }
    }

    const updatedBy =
      targetDb.users.find((u) => u.Id === currentUserId)?.Username ||
      targetDb.users[0]?.Username ||
      'admin';
    const stamp = new Date().toISOString();
    let flushed = 0;

    for (const scope of items) {
      const payload =
        scope.kind === 'student_attendance'
          ? buildStudentAttendanceBatch({
              db: targetDb,
              licenseId: targetCert.licenseId,
              schoolYearId: scope.schoolYearId,
              classSectionId: scope.classSectionId,
              date: scope.date,
              updatedBy,
              clientUpdatedAt: stamp,
            })
          : scope.kind === 'personnel_attendance'
            ? buildPersonnelAttendanceBatch({
                db: targetDb,
                licenseId: targetCert.licenseId,
                schoolYearId: scope.schoolYearId,
                date: scope.date,
                updatedBy,
                clientUpdatedAt: stamp,
              })
            : buildContinuousEvalBatch({
                db: targetDb,
                licenseId: targetCert.licenseId,
                schoolYearId: scope.schoolYearId,
                classSectionId: scope.classSectionId,
                date: scope.date,
                updatedBy,
                clientUpdatedAt: stamp,
              });

      try {
        const res = await saveDailyRecordBatchOnline(payload);
        if (res.ok) {
          pendingBatchesRef.current.delete(buildBatchScopeKey(scope));
          flushed += 1;
        }
      } catch {
        // Keep failed scope in queue for next online flush
      }
    }

    if (mountedRef.current) {
      setPendingBatchCount(pendingBatchesRef.current.size);
    }
    if (flushed > 0) {
      const nextMeta: SyncMetadata = {
        lastSyncedCloudUpdatedAt: stamp,
        lastLocalMutationAt: syncMetaRef.current.lastLocalMutationAt || stamp,
        hasPendingPush: pendingBatchesRef.current.size > 0,
        lastServerCheckAt: syncMetaRef.current.lastServerCheckAt || stamp,
      };
      syncMetaRef.current = nextMeta;
      if (mountedRef.current) setSyncMeta(nextMeta);
      void saveSyncMetadata(nextMeta, targetScope);
    }
    return { flushed };
  }, [currentUserId]);

  const queueGroupedBatchSync = useCallback(
    (scope: PendingBatchScope) => {
      if (isDemoModeRef.current) return;
      const targetCert = certRef.current;
      const targetScope = scopeKeyRef.current;
      if (!targetCert?.licenseId) return;

      const key = buildBatchScopeKey(scope);
      pendingBatchesRef.current.set(key, scope);
      if (mountedRef.current) {
        setPendingBatchCount(pendingBatchesRef.current.size);
      }

      const mutationStamp = new Date().toISOString();
      const pendingMeta: SyncMetadata = {
        lastSyncedCloudUpdatedAt: syncMetaRef.current.lastSyncedCloudUpdatedAt,
        lastLocalMutationAt: mutationStamp,
        hasPendingPush: true,
        lastServerCheckAt: syncMetaRef.current.lastServerCheckAt,
      };
      syncMetaRef.current = pendingMeta;
      setSyncMeta(pendingMeta);
      void saveSyncMetadata(pendingMeta, targetScope);

      if (batchTimerRef.current) {
        clearTimeout(batchTimerRef.current);
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      // Coalesce multiple student clicks within 4.5s into a single grouped Firestore document write
      batchTimerRef.current = setTimeout(() => {
        batchTimerRef.current = null;
        void flushPendingBatches();
      }, 4500);
    },
    [flushPendingBatches],
  );

  const pushWorkspaceNow = useCallback(
    async (
      targetDb: AppDatabase,
      targetCert: LocalActivationCertificate,
      targetScope: string,
      forceOverwrite = false,
    ): Promise<CloudSyncResult> => {
      if (!targetDb || targetDb.schools.length === 0) {
        return { ok: false, action: 'noSchool' };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { ok: false, action: 'offline' };
      }
      if (targetCert.verificationMode !== 'online') {
        const onlineLicenseCheck = await verifyLicenseOnline(
          targetCert.province,
          targetCert.district,
          targetCert.schoolName,
          targetCert.uniqueCode,
          todayShamsiISO(),
        );
        if (!onlineLicenseCheck.ok) {
          return {
            ok: false,
            action: onlineLicenseCheck.reason === 'offline' ? 'offline' : 'notFound',
          };
        }
      }

      const currentMeta = await loadSyncMetadata(targetScope);
      // Safety check: if this device has never synced with cloud before, verify we aren't overwriting an existing populated cloud school
      if (!forceOverwrite && !currentMeta.lastSyncedCloudUpdatedAt) {
        const existingRemote = await fetchSchoolWorkspaceOnline(targetCert.licenseId);
        if (
          existingRemote.ok &&
          existingRemote.workspace &&
          existingRemote.workspace.workspace.schools.length > 0
        ) {
          const decision = decideBootSyncAction({
            hasSchoolsLocal: targetDb.schools.length > 0,
            hasUsersLocal: targetDb.users.length > 0,
            localHasMeaningfulData: hasMeaningfulLocalRecords(targetDb),
            hasPendingPush: currentMeta.hasPendingPush,
            lastSyncedCloudUpdatedAt: currentMeta.lastSyncedCloudUpdatedAt,
            remoteHasSchools: true,
            remoteHasUsers: existingRemote.workspace.workspace.users.length > 0,
            remoteClientUpdatedAt: existingRemote.workspace.clientUpdatedAt || null,
          });
          if (decision === 'pull') {
            await applyRemoteWorkspaceLocally(existingRemote.workspace, targetScope, targetDb);
            return { ok: true, action: 'pulled' };
          }
        }
      }

      await flushPendingBatches();

      const stamp = new Date().toISOString();
      try {
        const res = await saveSchoolWorkspaceOnline(targetCert, targetDb, stamp);
        if (res.ok) {
          const nextMeta: SyncMetadata = {
            lastSyncedCloudUpdatedAt: stamp,
            lastLocalMutationAt: stamp,
            hasPendingPush: false,
            lastServerCheckAt: stamp,
          };
          await saveSyncMetadata(nextMeta, targetScope);
          if (mountedRef.current) {
            syncMetaRef.current = nextMeta;
            setSyncMeta(nextMeta);
          }
          return { ok: true, action: 'pushed' };
        }
        return { ok: false, action: res.reason === 'offline' ? 'offline' : 'error' };
      } catch {
        return { ok: false, action: 'error' };
      }
    },
    [applyRemoteWorkspaceLocally, flushPendingBatches],
  );

  const scheduleCloudPush = useCallback(
    (nextDb: AppDatabase, immediate = false) => {
      if (isDemoModeRef.current) return;
      const targetCert = certRef.current;
      const targetScope = scopeKeyRef.current;
      if (!targetCert?.licenseId || nextDb.schools.length === 0) return;

      const mutationStamp = new Date().toISOString();
      const pendingMeta: SyncMetadata = {
        lastSyncedCloudUpdatedAt: syncMetaRef.current.lastSyncedCloudUpdatedAt,
        lastLocalMutationAt: mutationStamp,
        hasPendingPush: true,
        lastServerCheckAt: syncMetaRef.current.lastServerCheckAt,
      };
      syncMetaRef.current = pendingMeta;
      setSyncMeta(pendingMeta);
      void saveSyncMetadata(pendingMeta, targetScope);

      if (pushTimerRef.current) {
        clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      if (immediate) {
        void pushWorkspaceNow(nextDb, targetCert, targetScope);
      } else {
        pushTimerRef.current = setTimeout(() => {
          pushTimerRef.current = null;
          const latestDb = dbRef.current;
          const latestCert = certRef.current;
          if (latestDb && latestCert) {
            void pushWorkspaceNow(latestDb, latestCert, scopeKeyRef.current);
          }
        }, 1200);
      }
    },
    [pushWorkspaceNow],
  );

  const syncWorkspaceWithCloud = useCallback(
    async (mode: 'auto' | 'push' | 'pull' = 'auto'): Promise<CloudSyncResult> => {
      if (isDemoModeRef.current) {
        return { ok: false, action: 'offline' };
      }
      const targetCert = certRef.current;
      const targetDb = dbRef.current;
      const targetScope = scopeKeyRef.current;
      if (!targetCert?.licenseId) {
        return { ok: false, action: 'error' };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { ok: false, action: 'offline' };
      }

      setIsSyncingCloud(true);
      try {
        await flushPendingBatches();

        if (mode === 'push') {
          if (!targetDb || targetDb.schools.length === 0) {
            return { ok: false, action: 'noSchool' };
          }
          return await pushWorkspaceNow(targetDb, targetCert, targetScope, true);
        }

        const forceServer = mode === 'pull';
        const remoteRes = await fetchSchoolWorkspaceOnline(targetCert.licenseId, forceServer);
        if (mode === 'pull') {
          if (!remoteRes.ok || !remoteRes.workspace) {
            return { ok: false, action: remoteRes.reason === 'offline' ? 'offline' : 'notFound' };
          }
          await applyRemoteWorkspaceLocally(remoteRes.workspace, targetScope, targetDb, true);
          return { ok: true, action: 'pulled' };
        }

        // 'auto' mode
        const currentMeta = await loadSyncMetadata(targetScope);
        const nowIso = new Date().toISOString();
        const checkedMeta: SyncMetadata = { ...currentMeta, lastServerCheckAt: nowIso };
        syncMetaRef.current = checkedMeta;
        void saveSyncMetadata(checkedMeta, targetScope);

        const decision = decideBootSyncAction({
          hasSchoolsLocal: Boolean(targetDb && targetDb.schools.length > 0),
          hasUsersLocal: Boolean(targetDb && targetDb.users.length > 0),
          localHasMeaningfulData: hasMeaningfulLocalRecords(targetDb),
          hasPendingPush: currentMeta.hasPendingPush,
          lastSyncedCloudUpdatedAt: currentMeta.lastSyncedCloudUpdatedAt,
          remoteHasSchools: Boolean(remoteRes.ok && remoteRes.workspace?.workspace.schools.length),
          remoteHasUsers: Boolean(remoteRes.ok && remoteRes.workspace?.workspace.users.length),
          remoteClientUpdatedAt: remoteRes.workspace?.clientUpdatedAt || null,
        });

        if (decision === 'pull' && remoteRes.ok && remoteRes.workspace) {
          await applyRemoteWorkspaceLocally(remoteRes.workspace, targetScope, targetDb, true);
          return { ok: true, action: 'pulled' };
        }
        if (decision === 'push' && targetDb && targetDb.schools.length > 0) {
          return await pushWorkspaceNow(targetDb, targetCert, targetScope);
        }
        return { ok: true, action: 'upToDate' };
      } finally {
        if (mountedRef.current) setIsSyncingCloud(false);
      }
    },
    [applyRemoteWorkspaceLocally, flushPendingBatches, pushWorkspaceNow],
  );

  const isLicenseExpiredRef = useRef(isLicenseExpired);
  useEffect(() => {
    isLicenseExpiredRef.current = isLicenseExpired;
  }, [isLicenseExpired]);

  useEffect(() => {
    mountedRef.current = true;
    const systemToday = todayShamsiISO();
    Promise.all([loadActivationCertificate(), loadLastSeenShamsi()])
      .then(async ([loadedCert, storedLastSeen]) => {
        const bootScope = loadedCert
          ? computeInstitutionScopeKey(
              loadedCert.province,
              loadedCert.district,
              loadedCert.schoolName,
            )
          : '';
        const [loadedDb, loadedMeta] = await Promise.all([
          loadOfflineDatabase(bootScope, loadedCert),
          loadSyncMetadata(bootScope),
        ]);
        if (!mountedRef.current) return;

        const effective = computeEffectiveShamsiDate(
          systemToday,
          storedLastSeen,
          loadedCert?.activatedAt,
        );
        setLastSeenShamsi(effective);
        void saveLastSeenShamsi(effective);
        setDb(loadedDb);
        setSyncMeta(loadedMeta);
        syncMetaRef.current = loadedMeta;
        setActivationCert(loadedCert);
        const currentYr = loadedDb.schoolYears.find((y) => y.IsCurrent) || loadedDb.schoolYears[0];
        if (currentYr) setActiveYearId(currentYr.Id);
        else setActiveYearId('');
        setIsLoading(false);

        // Cache-first boot: skip redundant Firestore server reads when local data is fresh within 15-min cooldown
        const needsBootCloudCheck = shouldFetchRemoteWorkspaceOnBoot({
          localHasSchools: loadedDb.schools.length > 0,
          hasPendingPush: loadedMeta.hasPendingPush,
          lastServerCheckAt: loadedMeta.lastServerCheckAt,
        });

        if (typeof navigator !== 'undefined' && navigator.onLine && loadedCert && needsBootCloudCheck) {
          const checkStamp = new Date().toISOString();
          const refreshedMeta: SyncMetadata = { ...loadedMeta, lastServerCheckAt: checkStamp };
          syncMetaRef.current = refreshedMeta;
          setSyncMeta(refreshedMeta);
          void saveSyncMetadata(refreshedMeta, bootScope);

          if (loadedCert.verificationMode === 'online') {
            void verifyLicenseOnline(
              loadedCert.province,
              loadedCert.district,
              loadedCert.schoolName,
              loadedCert.uniqueCode,
              effective,
            ).then((res) => {
              if (!mountedRef.current) return;
              if (res.license) {
                const refreshed = createSignedCertificate(
                  res.license,
                  loadedCert.activatedAt,
                  'online',
                );
                if (
                  refreshed.status !== loadedCert.status ||
                  refreshed.expiresAt !== loadedCert.expiresAt ||
                  refreshed.referralCode !== loadedCert.referralCode ||
                  refreshed.referredByCode !== loadedCert.referredByCode ||
                  refreshed.feeAmount !== loadedCert.feeAmount ||
                  refreshed.discountPercent !== loadedCert.discountPercent ||
                  refreshed.baseFeeAmount !== loadedCert.baseFeeAmount
                ) {
                  setActivationCert(refreshed);
                  void saveActivationCertificate(refreshed);
                }
              }
            });
          }

          // Background workspace sync (automatically uploads first-device legacy data OR pulls updates on second device)
          const activeStatus = isCertificateActive(loadedCert, effective);
          if (activeStatus.active && loadedCert.verificationMode === 'online') {
            void (async () => {
              const remoteRes = await fetchSchoolWorkspaceOnline(loadedCert.licenseId);
              if (!mountedRef.current) return;
              const decision = decideBootSyncAction({
                hasSchoolsLocal: loadedDb.schools.length > 0,
                hasUsersLocal: loadedDb.users.length > 0,
                localHasMeaningfulData: hasMeaningfulLocalRecords(loadedDb),
                hasPendingPush: loadedMeta.hasPendingPush,
                lastSyncedCloudUpdatedAt: loadedMeta.lastSyncedCloudUpdatedAt,
                remoteHasSchools: Boolean(remoteRes.ok && remoteRes.workspace?.workspace.schools.length),
                remoteHasUsers: Boolean(remoteRes.ok && remoteRes.workspace?.workspace.users.length),
                remoteClientUpdatedAt: remoteRes.workspace?.clientUpdatedAt || null,
              });
              if (decision === 'pull' && remoteRes.ok && remoteRes.workspace) {
                await applyRemoteWorkspaceLocally(remoteRes.workspace, bootScope, loadedDb);
              } else if (decision === 'push' && loadedDb.schools.length > 0) {
                await pushWorkspaceNow(loadedDb, loadedCert, bootScope);
              }
            })();
          }
        }
      });

    const handleOnline = () => {
      if (!isDemoModeRef.current && certRef.current && !isLicenseExpiredRef.current) {
        void flushPendingBatches().then(() => syncWorkspaceWithCloud('auto'));
      }
    };
    const handleVisibilityOrPageHide = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        void flushPendingBatches();
      }
    };
    const handlePageHide = () => {
      void flushPendingBatches();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('pagehide', handlePageHide);
      document.addEventListener('visibilitychange', handleVisibilityOrPageHide);
    }

    const unsubAuth = subscribeSuperAdminAuth((user) => {
      if (!mountedRef.current) return;
      setSuperAdminUser(user);
      if (!user) {
        setSuperAdminWorkspaceMode(false);
      }
    });

    return () => {
      mountedRef.current = false;
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      if (batchTimerRef.current) clearTimeout(batchTimerRef.current);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('pagehide', handlePageHide);
        document.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      }
      unsubAuth();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentUser = db?.users.find((u) => u.Id === currentUserId) || null;

  const baseUserAccess = useMemo(
    () => resolveEffectiveUserAccess(currentUser, db?.roles || []),
    [currentUser, db?.roles],
  );

  const userAccess: EffectiveUserAccess = useMemo(() => {
    if (isDemoMode) {
      return buildDemoReadOnlyUserAccess();
    }
    if (!isLicenseExpired) return baseUserAccess;
    return {
      allowedModules: baseUserAccess.allowedModules,
      allowedSubTabs: baseUserAccess.allowedSubTabs,
      readOnlyModules: [...ALL_MODULE_KEYS],
      restrictions: {
        canCreate: false,
        canEdit: false,
        canDelete: false,
        canExport: baseUserAccess.restrictions.canExport,
      },
      isFullAdmin: false,
      assignedClassSectionIds: baseUserAccess.assignedClassSectionIds,
      attendanceStudentsOnly: baseUserAccess.attendanceStudentsOnly,
    };
  }, [isDemoMode, baseUserAccess, isLicenseExpired]);

  const currentFrame = navHistory[navHistory.length - 1] || { module: 'dashboard' as AppModuleKey };
  const activeModule: AppModuleKey = canAccessModule(userAccess, currentFrame.module)
    ? currentFrame.module
    : (userAccess.allowedModules[0] as AppModuleKey) || 'dashboard';

  const userAccessRef = useRef(userAccess);
  useEffect(() => {
    userAccessRef.current = userAccess;
  }, [userAccess]);

  const pushBrowserHistorySnapshot = useCallback(
    (snapshot: {
      navStack?: NavHistoryFrame[];
      mobileDrawerOpen?: boolean;
      superAdminPortalOpen?: boolean;
      superAdminTab?: SuperAdminTab;
      renewalMode?: boolean;
      licenseGateTab?: LicenseGateTab;
    }) => {
      if (typeof window === 'undefined' || !window.history?.pushState) return;
      const nextSeq = historySeqRef.current + 1;
      historySeqRef.current = nextSeq;
      try {
        window.history.pushState(
          {
            __maktab: true,
            seq: nextSeq,
            navStack: snapshot.navStack ?? navHistoryRef.current,
            mobileDrawerOpen: snapshot.mobileDrawerOpen ?? false,
            superAdminPortalOpen:
              snapshot.superAdminPortalOpen ?? superAdminPortalOpenRef.current,
            superAdminTab: snapshot.superAdminTab ?? superAdminTabRef.current,
            renewalMode: snapshot.renewalMode ?? renewalModeRef.current,
            licenseGateTab: snapshot.licenseGateTab ?? licenseGateTabRef.current,
          },
          '',
        );
      } catch {
        // Ignore history restrictions in sandboxed environments
      }
    },
    [],
  );

  // Synchronize initial history entry & mobile/browser hardware back button (popstate)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.history.state?.__maktab) {
      try {
        window.history.replaceState(
          {
            __maktab: true,
            seq: 0,
            navStack: navHistoryRef.current,
            mobileDrawerOpen: false,
            superAdminPortalOpen: superAdminPortalOpenRef.current,
            superAdminTab: superAdminTabRef.current,
            renewalMode: renewalModeRef.current,
            licenseGateTab: licenseGateTabRef.current,
          },
          '',
        );
      } catch {
        // Ignore
      }
    } else if (typeof window.history.state?.seq === 'number') {
      historySeqRef.current = window.history.state.seq;
    }

    const handlePopState = (ev: PopStateEvent) => {
      const state = ev.state;
      if (state && state.__maktab) {
        historySeqRef.current = typeof state.seq === 'number' ? state.seq : Math.max(0, historySeqRef.current - 1);
        setMobileMenuOpenState(Boolean(state.mobileDrawerOpen));
        setSuperAdminPortalOpenState(Boolean(state.superAdminPortalOpen));
        if (state.superAdminTab) setSuperAdminTabState(state.superAdminTab);
        setRenewalModeState(Boolean(state.renewalMode));
        if (state.licenseGateTab) setLicenseGateTabState(state.licenseGateTab);
        if (Array.isArray(state.navStack) && state.navStack.length > 0) {
          const sanitized = sanitizeNavStack(state.navStack, userAccessRef.current);
          setNavHistory(sanitized);
          const top = sanitized[sanitized.length - 1];
          if (top?.subTab) {
            setActiveSubTabs((prev) =>
              prev[top.module] === top.subTab ? prev : { ...prev, [top.module]: top.subTab },
            );
          }
        }
        return;
      }

      // Fallback step-back when browser popped outside our tagged state
      historySeqRef.current = Math.max(0, historySeqRef.current - 1);
      if (mobileMenuOpenRef.current) {
        setMobileMenuOpenState(false);
        return;
      }
      if (superAdminPortalOpenRef.current) {
        setSuperAdminPortalOpenState(false);
        return;
      }
      if (renewalModeRef.current) {
        setRenewalModeState(false);
        return;
      }
      if (licenseGateTabRef.current !== 'activate') {
        setLicenseGateTabState('activate');
        return;
      }
      setNavHistory((prev) => {
        const popped = popNavFrame(prev);
        const top = popped[popped.length - 1];
        if (top?.subTab) {
          setActiveSubTabs((tabs) =>
            tabs[top.module] === top.subTab ? tabs : { ...tabs, [top.module]: top.subTab },
          );
        }
        return popped;
      });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Re-sanitize navHistory whenever user permissions change
  useEffect(() => {
    setNavHistory((prev) => {
      const sanitized = sanitizeNavStack(prev, userAccess);
      const top = sanitized[sanitized.length - 1];
      if (top?.subTab) {
        setActiveSubTabs((tabs) =>
          tabs[top.module] === top.subTab ? tabs : { ...tabs, [top.module]: top.subTab },
        );
      }
      return sanitized;
    });
  }, [userAccess]);

  const navigateTo = useCallback(
    (mod: AppModuleKey, subTab?: string) => {
      if (!canAccessModule(userAccessRef.current, mod)) return;
      const targetSubTab =
        subTab ??
        activeSubTabs[mod] ??
        getDefaultSubTab(mod, userAccessRef.current);
      const frame = normalizeNavFrame(
        { module: mod, subTab: targetSubTab },
        userAccessRef.current,
      );
      if (frame.subTab) {
        setActiveSubTabs((prev) =>
          prev[frame.module] === frame.subTab ? prev : { ...prev, [frame.module]: frame.subTab },
        );
      }
      setMobileMenuOpenState(false);
      setNavHistory((prev) => {
        const next = pushNavFrame(prev, frame, userAccessRef.current);
        if (next !== prev) {
          pushBrowserHistorySnapshot({ navStack: next, mobileDrawerOpen: false });
        }
        return next;
      });
    },
    [activeSubTabs, pushBrowserHistorySnapshot],
  );

  const setActiveModule = useCallback(
    (mod: AppModuleKey) => {
      navigateTo(mod);
    },
    [navigateTo],
  );

  const setModuleSubTab = useCallback(
    (mod: AppModuleKey, subTab: string) => {
      setActiveSubTabs((prev) =>
        prev[mod] === subTab ? prev : { ...prev, [mod]: subTab },
      );
      setNavHistory((prev) => {
        const top = prev[prev.length - 1];
        if (!top || top.module !== mod) return prev;
        const next = pushNavFrame(prev, { module: mod, subTab }, userAccessRef.current);
        if (next !== prev) {
          pushBrowserHistorySnapshot({ navStack: next, mobileDrawerOpen: false });
        }
        return next;
      });
    },
    [pushBrowserHistorySnapshot],
  );

  const setMobileMenuOpen = useCallback(
    (open: boolean) => {
      if (open === mobileMenuOpenRef.current) return;
      setMobileMenuOpenState(open);
      if (open) {
        pushBrowserHistorySnapshot({ mobileDrawerOpen: true });
      }
    },
    [pushBrowserHistorySnapshot],
  );

  const setRenewalMode = useCallback(
    (open: boolean) => {
      if (open === renewalModeRef.current) return;
      setRenewalModeState(open);
      if (open) {
        pushBrowserHistorySnapshot({ renewalMode: true });
      }
    },
    [pushBrowserHistorySnapshot],
  );

  const setSuperAdminPortalOpen = useCallback(
    (open: boolean) => {
      if (open === superAdminPortalOpenRef.current) return;
      setSuperAdminPortalOpenState(open);
      if (open) {
        pushBrowserHistorySnapshot({ superAdminPortalOpen: true });
      }
    },
    [pushBrowserHistorySnapshot],
  );

  const setLicenseGateTab = useCallback(
    (nextTab: LicenseGateTab) => {
      if (nextTab === licenseGateTabRef.current) return;
      setLicenseGateTabState(nextTab);
      pushBrowserHistorySnapshot({ licenseGateTab: nextTab });
    },
    [pushBrowserHistorySnapshot],
  );

  const setSuperAdminTab = useCallback(
    (nextTab: SuperAdminTab) => {
      if (nextTab === superAdminTabRef.current) return;
      setSuperAdminTabState(nextTab);
      pushBrowserHistorySnapshot({ superAdminPortalOpen: true, superAdminTab: nextTab });
    },
    [pushBrowserHistorySnapshot],
  );

  const canGoBack = navHistory.length > 1;

  const goBack = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.history?.state?.__maktab &&
      typeof window.history.state.seq === 'number' &&
      window.history.state.seq > 0
    ) {
      window.history.back();
      return;
    }
    setNavHistory((prev) => {
      const next = popNavFrame(prev);
      const top = next[next.length - 1];
      if (top?.subTab) {
        setActiveSubTabs((tabs) =>
          tabs[top.module] === top.subTab ? tabs : { ...tabs, [top.module]: top.subTab },
        );
      }
      return next;
    });
  }, []);

  const clearPendingEntitySelection = useCallback(() => {
    setPendingEntitySelection(null);
  }, []);

  const openEntityFromSearch = useCallback(
    (kind: QuickSearchTarget['kind'], id: string) => {
      if (!id) return;
      const access = userAccessRef.current;
      if (kind === 'student') {
        const targetMod: AppModuleKey | null = canAccessModule(access, 'students')
          ? 'students'
          : canAccessModule(access, 'idcards')
            ? 'idcards'
            : null;
        if (!targetMod) return;
        setPendingEntitySelection({ kind: 'student', id, nonce: Date.now() });
        navigateTo(targetMod);
        return;
      }
      if (kind === 'personnel') {
        if (!canAccessModule(access, 'personnel')) return;
        setPendingEntitySelection({ kind: 'personnel', id, nonce: Date.now() });
        navigateTo('personnel', 'directory');
        return;
      }
      if (kind === 'classSection') {
        if (canAccessModule(access, 'classes')) {
          setPendingEntitySelection({ kind: 'classSection', id, nonce: Date.now() });
          navigateTo('classes', 'classSections');
        } else if (canAccessModule(access, 'attendance')) {
          setPendingEntitySelection({ kind: 'classSection', id, nonce: Date.now() });
          navigateTo('attendance', 'students');
        }
      }
    },
    [navigateTo],
  );

  const clearPermissionNotice = useCallback(() => {
    setPermissionNotice(null);
  }, []);

  const isModuleReadOnlyNow = useCallback(
    (mod?: AppModuleKey) => {
      if (isDemoMode || isLicenseExpired) return true;
      return isModuleReadOnly(userAccess, mod || activeModule);
    },
    [isDemoMode, isLicenseExpired, userAccess, activeModule],
  );

  const canMutateNow = useCallback(
    (mod?: AppModuleKey, op?: 'create' | 'edit' | 'delete') => {
      if (isDemoMode || isLicenseExpired) return false;
      return canMutateModule(userAccess, mod || activeModule, op);
    },
    [isDemoMode, isLicenseExpired, userAccess, activeModule],
  );

  const canDeleteLogsNow = useMemo(
    () => !isDemoMode && !isLicenseExpired && canDeleteActivityLogs(currentUser, userAccess),
    [isDemoMode, isLicenseExpired, currentUser, userAccess],
  );

  const updateDb = useCallback(
    (
      updater: (prev: AppDatabase) => AppDatabase,
      audit?: {
        action: string;
        module: string;
        recordId: string;
        details: string;
        classSectionId?: string;
        batchScope?: PendingBatchScope;
      },
    ): boolean => {
      if (isDemoMode) {
        setPermissionNotice(
          'په Demo حالت کې یوازې نمونه يي سیسټم کتلی شئ؛ هېڅ تغیرات، اضافه کول، سمون یا حذف نشئ کولی.',
        );
        return false;
      }
      if (isLicenseExpired) {
        setPermissionNotice(
          'د دې ښوونځي د فعالیت وخت پای ته رسېدلی دی! تر نوي کولو پورې سیستم ته نوي معلومات نشئ ورکولای.',
        );
        return false;
      }

      const check = isActionPermittedInModule(
        userAccess,
        currentUser,
        audit?.action || 'UPDATE',
        audit?.module,
        activeModule,
        audit?.classSectionId,
      );

      if (!check.allowed) {
        if (check.reason === 'adminLogsOnly') {
          setPermissionNotice(
            'یوازې مدیر (Admin) کولی شي د فعالیتونو ریکارډ ړنګ یا پاک کړي.',
          );
        } else if (check.reason === 'moduleReadOnly') {
          setPermissionNotice(
            'تاسو د دې برخې یوازې لیدونکی یاست او تغیرات نشئ راوستلی.',
          );
        } else if (check.reason === 'moduleDenied') {
          setPermissionNotice(
            'ستاسو اکاونټ دې برخې ته د لاسرسي او بدلون اجازه نلري.',
          );
        } else if (check.reason === 'personnelAttendanceRestricted') {
          setPermissionNotice(
            'ستاسو اکاونټ یوازې د شاګردانو د حاضري اخیستلو صلاحیت لري؛ د کارکوونکو حاضري یا قوانینو ته لاسرسی نلرئ.',
          );
        } else if (check.reason === 'classRestricted') {
          setPermissionNotice(
            'تاسو یوازې د خپل ټاکلي ټولګي د شاګردانو حاضري اخیستلی شئ؛ نورو ټولګیو ته اجازه نلرئ.',
          );
        } else if (check.reason === 'managerOnlyEvaluationEdit') {
          setPermissionNotice(
            'ثبت شوې ارزونې، صنفي فعالیت او کورنۍ دندې نمرې قلف شوي دي — یوازې مدیر (Admin) یې تغیر یا حذف کولی شي.',
          );
        } else {
          setPermissionNotice(
            'ستاسو اکاونټ د دې عمل (اضافه/سمون/حذف) صلاحیت نلري. د مدیر سره اړیکه ونیسئ.',
          );
        }
        return false;
      }

      setDb((prev) => {
        if (!prev) return prev;
        let next = updater(prev);
        if (audit && audit.action !== 'ACTIVITY_LOG_DELETE') {
          const log: ActivityLog = {
            Id: uid('log'),
            UserId: currentUserId,
            Action: audit.action,
            Module: audit.module,
            RecordId: audit.recordId,
            Timestamp: todayShamsiDateTimeISO(),
            Details: audit.details,
          };
          next = {
            ...next,
            activityLogs: [log, ...next.activityLogs].slice(0, 500),
          };
        }
        void saveOfflineDatabase(next, scopeKey);
        if (audit?.batchScope) {
          // Group daily attendance / continuous eval writes into 1 document per class/date
          queueGroupedBatchSync(audit.batchScope);
        } else {
          scheduleCloudPush(next, false);
        }
        return next;
      });
      return true;
    },
    [
      isLicenseExpired,
      currentUserId,
      currentUser,
      userAccess,
      activeModule,
      scopeKey,
      queueGroupedBatchSync,
      scheduleCloudPush,
    ],
  );

  const initializeInstitution = useCallback(
    (input: InstitutionOnboardingInput) => {
      if (isDemoMode || isLicenseExpired) return;
      setDb((prev) => {
        if (!prev) return prev;
        const { nextDb, yearId } = initializeInstitutionDatabase(prev, input);
        const securedDb: AppDatabase = {
          ...nextDb,
          users: sanitizeUsersForPersistence(nextDb.users),
        };
        setActiveYearId(yearId);
        setIsLocked(true);
        setBypassOnboardingToLogin(false);
        void saveOfflineDatabase(securedDb, scopeKey);
        scheduleCloudPush(securedDb, true);
        return securedDb;
      });
    },
    [isDemoMode, isLicenseExpired, scopeKey, scheduleCloudPush],
  );

  const replaceDatabase = useCallback(
    (nextDb: AppDatabase, auditDetails = 'Database restored from backup') => {
      if (isDemoMode) {
        setPermissionNotice('په Demo حالت کې بیک اپ نشئ راوستلی.');
        return;
      }
      if (isLicenseExpired) {
        setPermissionNotice(
          'د دې ښوونځي د فعالیت وخت پای ته رسېدلی دی! تر نوي کولو پورې بیک اپ نشئ راوستلی.',
        );
        return;
      }
      const check = isActionPermittedInModule(
        userAccess,
        currentUser,
        'CREATE',
        'Backup',
        activeModule,
      );
      if (!check.allowed) {
        setPermissionNotice('تاسو د بیک اپ د بېرته راوستلو اجازه نلرئ.');
        return;
      }
      const log: ActivityLog = {
        Id: uid('log'),
        UserId: currentUserId,
        Action: 'RESTORE_BACKUP',
        Module: 'Backup',
        RecordId: 'db',
        Timestamp: todayShamsiDateTimeISO(),
        Details: auditDetails,
      };
      const withLog: AppDatabase = {
        ...nextDb,
        activityLogs: [log, ...(nextDb.activityLogs || [])].slice(0, 500),
      };
      setDb(withLog);
      const yr = withLog.schoolYears.find((y) => y.IsCurrent) || withLog.schoolYears[0];
      setActiveYearId(yr ? yr.Id : '');
      void saveOfflineDatabase(withLog, scopeKey);
      scheduleCloudPush(withLog, true);
    },
    [isDemoMode, isLicenseExpired, currentUserId, currentUser, userAccess, activeModule, scopeKey, scheduleCloudPush],
  );

  const resetToEmpty = useCallback(async () => {
    if (isDemoMode || isLicenseExpired) {
      setPermissionNotice(
        isDemoMode
          ? 'په Demo حالت کې سیسټم نشئ پاکولی.'
          : 'د فعالیت وخت پای ته رسېدلی دی! تر نوي کولو پورې بدلون نشئ راوستلی.',
      );
      return;
    }
    const fresh = await resetOfflineDatabase(scopeKey);
    await saveSyncMetadata(EMPTY_SYNC_META, scopeKey);
    setSyncMeta(EMPTY_SYNC_META);
    setDb(fresh);
    setActiveYearId('');
    setCurrentUserId('');
    setIsLocked(true);
    setBypassOnboardingToLogin(false);
    setPermissionNotice(null);
  }, [isDemoMode, isLicenseExpired, scopeKey]);

  const loadDemoData = useCallback(async () => {
    if (isDemoMode || isLicenseExpired) {
      setPermissionNotice(
        isDemoMode
          ? 'تاسو دمګړۍ په Demo حالت کې یاست.'
          : 'د فعالیت وخت پای ته رسېدلی دی! تر نوي کولو پورې بدلون نشئ راوستلی.',
      );
      return;
    }
    const seeded = await loadDemoOfflineDatabase(scopeKey);
    setDb(seeded);
    const yr = seeded.schoolYears.find((y) => y.IsCurrent) || seeded.schoolYears[0];
    setActiveYearId(yr ? yr.Id : '');
    setCurrentUserId(seeded.users[0]?.Id || 'usr-1');
    setPermissionNotice(null);
    scheduleCloudPush(seeded, true);
  }, [isDemoMode, isLicenseExpired, scopeKey, scheduleCloudPush]);

  const enterDemoMode = useCallback(() => {
    if (!isDemoModeRef.current) {
      preDemoSnapshotRef.current = {
        db: dbRef.current,
        activationCert: certRef.current,
        activeYearId,
        bypassOnboardingToLogin,
      };
    }
    const demoDb = createReadOnlyDemoDatabase();
    const currentYr = demoDb.schoolYears.find((y) => y.IsCurrent) || demoDb.schoolYears[0];
    isDemoModeRef.current = true;
    setIsDemoMode(true);
    setRenewalModeState(false);
    setSuperAdminPortalOpenState(false);
    setBypassOnboardingToLogin(false);
    setDb(demoDb);
    setActiveYearId(currentYr ? currentYr.Id : '');
    setCurrentUserId(demoDb.users[0]?.Id || 'usr-1');
    setIsLocked(false);
    setPermissionNotice(null);
    setNavHistory([{ module: 'dashboard' }]);
    setActiveSubTabs({});
  }, [activeYearId, bypassOnboardingToLogin]);

  const exitDemoMode = useCallback(() => {
    if (!isDemoModeRef.current) return;
    isDemoModeRef.current = false;
    setIsDemoMode(false);
    const snap = preDemoSnapshotRef.current;
    preDemoSnapshotRef.current = null;
    setDb(snap?.db ?? null);
    setActivationCert(snap?.activationCert ?? null);
    setActiveYearId(snap?.activeYearId ?? '');
    setBypassOnboardingToLogin(snap?.bypassOnboardingToLogin ?? false);
    setCurrentUserId('');
    setIsLocked(true);
    setPermissionNotice(null);
    setNavHistory([{ module: 'dashboard' }]);
    setActiveSubTabs({});
  }, []);

  const activateDevice = useCallback(
    async (
      cert: LocalActivationCertificate,
      preFetchedRemoteWorkspace?: RemoteSchoolWorkspaceRecord | null,
    ) => {
      const nextScope = computeInstitutionScopeKey(cert.province, cert.district, cert.schoolName);
      await saveActivationCertificate(cert);
      setActivationCert(cert);
      setRenewalMode(false);
      setSuperAdminPortalOpen(false);
      setBypassOnboardingToLogin(false);
      setPermissionNotice(null);

      const [scopedDb, scopedMeta] = await Promise.all([
        loadOfflineDatabase(nextScope, cert),
        loadSyncMetadata(nextScope),
      ]);

      let finalDb = scopedDb;
      let finalMeta = scopedMeta;

      let remoteWorkspace = preFetchedRemoteWorkspace || null;
      if (!remoteWorkspace && typeof navigator !== 'undefined' && navigator.onLine) {
        const fetched = await fetchSchoolWorkspaceOnline(cert.licenseId);
        if (fetched.ok && fetched.workspace) {
          remoteWorkspace = fetched.workspace;
        }
      }

      const decision = decideBootSyncAction({
        hasSchoolsLocal: scopedDb.schools.length > 0,
        hasUsersLocal: scopedDb.users.length > 0,
        localHasMeaningfulData: hasMeaningfulLocalRecords(scopedDb),
        hasPendingPush: scopedMeta.hasPendingPush,
        lastSyncedCloudUpdatedAt: scopedMeta.lastSyncedCloudUpdatedAt,
        remoteHasSchools: Boolean(remoteWorkspace && remoteWorkspace.workspace.schools.length > 0),
        remoteHasUsers: Boolean(remoteWorkspace && remoteWorkspace.workspace.users.length > 0),
        remoteClientUpdatedAt: remoteWorkspace?.clientUpdatedAt || null,
      });

      if (decision === 'pull' && remoteWorkspace) {
        finalDb = normalizeRemoteWorkspace(remoteWorkspace.workspace, scopedDb);
        await saveOfflineDatabase(finalDb, nextScope);
        finalMeta = {
          lastSyncedCloudUpdatedAt:
            remoteWorkspace.clientUpdatedAt || remoteWorkspace.updatedAt || new Date().toISOString(),
          lastLocalMutationAt: new Date().toISOString(),
          hasPendingPush: false,
        };
        await saveSyncMetadata(finalMeta, nextScope);
      } else if (decision === 'push' && scopedDb.schools.length > 0) {
        void pushWorkspaceNow(scopedDb, cert, nextScope);
      }

      setSyncMeta(finalMeta);
      setDb(finalDb);
      const currentYr = finalDb.schoolYears.find((y) => y.IsCurrent) || finalDb.schoolYears[0];
      setActiveYearId(currentYr ? currentYr.Id : '');
      setCurrentUserId('');
      setIsLocked(true);
    },
    [pushWorkspaceNow],
  );

  const syncAndOpenLogin = useCallback(async (): Promise<{ synced: boolean }> => {
    const targetCert = certRef.current;
    const targetScope = scopeKeyRef.current;
    if (targetCert?.licenseId && typeof navigator !== 'undefined' && navigator.onLine) {
      setIsSyncingCloud(true);
      try {
        const res = await fetchSchoolWorkspaceOnline(targetCert.licenseId);
        if (res.ok && res.workspace && res.workspace.workspace.schools.length > 0) {
          await applyRemoteWorkspaceLocally(res.workspace, targetScope, dbRef.current);
          setBypassOnboardingToLogin(false);
          setIsLocked(true);
          return { synced: true };
        }
      } finally {
        if (mountedRef.current) setIsSyncingCloud(false);
      }
    }
    setBypassOnboardingToLogin(true);
    setIsLocked(true);
    return { synced: false };
  }, [applyRemoteWorkspaceLocally]);

  const deactivateDevice = useCallback(async () => {
    await clearActivationCertificate();
    setActivationCert(null);
  }, []);

  const lockSession = useCallback(() => {
    setIsLocked(true);
  }, []);

  const login = useCallback(
    async (username: string, password: string): Promise<LoginResult> => {
      if (isDemoModeRef.current) {
        if (!authenticateDemoCredentials(username, password)) {
          return { ok: false, reason: 'invalidCredentials' };
        }
        const demoAdmin = dbRef.current?.users[0];
        setCurrentUserId(demoAdmin?.Id || 'usr-1');
        setIsLocked(false);
        setPermissionNotice(null);
        return { ok: true };
      }

      let activeDb = dbRef.current;
      const targetCert = certRef.current;
      const targetScope = scopeKeyRef.current;
      const isOnlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;

      const findMatchingUser = (candidateDb: AppDatabase | null): UserAccount | undefined =>
        candidateDb?.users.find(
          (u) =>
            u.IsActive &&
            u.Username.toLowerCase() === username.trim().toLowerCase() &&
            verifyPassword(u.PasswordHash, password).ok,
        );

      let found = findMatchingUser(activeDb);

      // If no local users exist yet, user isn't matched locally, OR device can pull newer cloud state
      if (targetCert?.licenseId && isOnlineNow) {
        const shouldCheckCloud =
          !activeDb ||
          activeDb.schools.length === 0 ||
          activeDb.users.length === 0 ||
          !found ||
          !syncMetaRef.current.hasPendingPush;

        if (shouldCheckCloud) {
          const remoteRes = await fetchSchoolWorkspaceOnline(targetCert.licenseId);
          if (remoteRes.ok && remoteRes.workspace && remoteRes.workspace.workspace.schools.length > 0) {
            const remoteHasMatch = Boolean(findMatchingUser(remoteRes.workspace.workspace));
            const currentMeta = await loadSyncMetadata(targetScope);
            const decision = decideBootSyncAction({
              hasSchoolsLocal: Boolean(activeDb && activeDb.schools.length > 0),
              hasUsersLocal: Boolean(activeDb && activeDb.users.length > 0),
              localHasMeaningfulData: hasMeaningfulLocalRecords(activeDb),
              hasPendingPush: currentMeta.hasPendingPush,
              lastSyncedCloudUpdatedAt: currentMeta.lastSyncedCloudUpdatedAt,
              remoteHasSchools: true,
              remoteHasUsers: remoteRes.workspace.workspace.users.length > 0,
              remoteClientUpdatedAt: remoteRes.workspace.clientUpdatedAt || null,
            });
            if (decision === 'pull' || (!found && remoteHasMatch)) {
              activeDb = await applyRemoteWorkspaceLocally(remoteRes.workspace, targetScope, activeDb);
              setBypassOnboardingToLogin(false);
              found = findMatchingUser(activeDb);
            }
          }
        }
      }

      if (!activeDb || activeDb.users.length === 0) {
        return {
          ok: false,
          reason: isOnlineNow ? 'noCloudAccount' : 'offlineNoAccount',
        };
      }

      if (!found) {
        return { ok: false, reason: 'invalidCredentials' };
      }

      setCurrentUserId(found.Id);
      setIsLocked(false);
      setBypassOnboardingToLogin(false);
      setPermissionNotice(null);
      const currentYr = activeDb.schoolYears.find((y) => y.IsCurrent) || activeDb.schoolYears[0];
      if (currentYr) setActiveYearId((prev) => prev || currentYr.Id);

      setDb((prev) => {
        if (!prev) return prev;
        const log: ActivityLog = {
          Id: uid('log'),
          UserId: found!.Id,
          Action: 'LOGIN',
          Module: 'Security',
          RecordId: found!.Id,
          Timestamp: todayShamsiDateTimeISO(),
          Details: `User ${found!.Username} signed in`,
        };
        const hadLegacyPasswords = prev.users.some(
          (u) => Boolean(u.PasswordHash) && !isHashedPassword(u.PasswordHash),
        );
        const nextUsers = (hadLegacyPasswords
          ? sanitizeUsersForPersistence(prev.users)
          : prev.users
        ).map((u) =>
          u.Id === found!.Id ? { ...u, LastLogin: todayShamsiDateTimeISO() } : u,
        );
        const next: AppDatabase = {
          ...prev,
          users: nextUsers,
          activityLogs: [log, ...prev.activityLogs].slice(0, 500),
        };
        void saveOfflineDatabase(next, targetScope);
        scheduleCloudPush(next, hadLegacyPasswords);
        return next;
      });
      return { ok: true };
    },
    [applyRemoteWorkspaceLocally, scheduleCloudPush],
  );

  const registerSchoolAccount = useCallback(
    (input: {
      schoolCode: string;
      inviteCode?: string;
      username: string;
      password: string;
      confirmPassword: string;
    }): { ok: true } | { ok: false; errorKey: AccountSignupErrorKey } => {
      if (isDemoMode || isLicenseExpired) return { ok: false, errorKey: 'licenseExpired' };
      if (!db) return { ok: false, errorKey: 'emptySchoolCode' };

      const isFirstAccount = db.users.length === 0;
      const expectedInviteCode =
        db.systemSettings.find((s) => s.Key === 'StaffSignupInviteCode')?.Value || '';

      const validation = validateAccountSignup({
        enteredSchoolCode: input.schoolCode,
        enteredInviteCode: input.inviteCode,
        expectedInviteCode,
        cert: activationCert,
        fallbackSchoolCode: db.schools[0]?.Code,
        isFirstAccount,
        username: input.username,
        password: input.password,
        confirmPassword: input.confirmPassword,
        existingUsernames: db.users.map((u) => u.Username),
      });

      if (!validation.ok) return validation;

      const inviteRoleMode =
        db.systemSettings.find((s) => s.Key === 'StaffSignupInviteRoleMode')?.Value || 'viewer';
      const inviteClassSectionId =
        db.systemSettings.find((s) => s.Key === 'StaffSignupClassSectionId')?.Value?.trim() || '';
      const isTeacherAttendanceInvite = inviteRoleMode === 'teacherClassAttendance';

      const newUserId = uid('usr');
      const now = todayShamsiDateTimeISO();
      const hashedPassword = ensureHashedPassword(input.password);
      const newUser: UserAccount = isFirstAccount
        ? {
            Id: newUserId,
            Username: input.username.trim(),
            PasswordHash: hashedPassword,
            RoleId: 'role-admin',
            PersonnelId: '',
            IsActive: true,
            LastLogin: now,
            LicenseId: activationCert?.licenseId,
            AllowedModules: [...ALL_MODULE_KEYS],
            ReadOnlyModules: [],
            Restrictions: { ...FULL_RESTRICTIONS },
          }
        : isTeacherAttendanceInvite
          ? {
              Id: newUserId,
              Username: input.username.trim(),
              PasswordHash: hashedPassword,
              RoleId: 'role-teacher',
              PersonnelId: '',
              IsActive: true,
              LastLogin: now,
              LicenseId: activationCert?.licenseId,
              AllowedModules: ['attendance'],
              ReadOnlyModules: [],
              Restrictions: {
                canCreate: true,
                canEdit: true,
                canDelete: false,
                canExport: false,
              },
              AttendanceStudentsOnly: true,
              AssignedClassSectionIds: inviteClassSectionId ? [inviteClassSectionId] : [],
            }
          : {
              Id: newUserId,
              Username: input.username.trim(),
              PasswordHash: hashedPassword,
              RoleId: 'role-viewer',
              PersonnelId: '',
              IsActive: true,
              LastLogin: now,
              LicenseId: activationCert?.licenseId,
              AllowedModules: ['dashboard', 'reports'],
              ReadOnlyModules: ['dashboard', 'reports'],
              Restrictions: {
                canCreate: false,
                canEdit: false,
                canDelete: false,
                canExport: true,
              },
            };

      const log: ActivityLog = {
        Id: uid('log'),
        UserId: newUserId,
        Action: 'ACCOUNT_REGISTERED',
        Module: 'Security',
        RecordId: newUserId,
        Timestamp: now,
        Details: `${
          isFirstAccount
            ? 'Primary Admin'
            : isTeacherAttendanceInvite
              ? 'Class Attendance Teacher'
              : 'Staff Viewer'
        } account created: ${newUser.Username}`,
      };

      setDb((prev) => {
        if (!prev) return prev;
        const next: AppDatabase = {
          ...prev,
          users: [...prev.users, newUser],
          activityLogs: [log, ...prev.activityLogs].slice(0, 500),
        };
        void saveOfflineDatabase(next, scopeKey);
        scheduleCloudPush(next, true);
        return next;
      });
      setCurrentUserId(newUserId);
      setIsLocked(false);
      setBypassOnboardingToLogin(false);
      setPermissionNotice(null);
      return { ok: true };
    },
    [db, activationCert, isLicenseExpired, scopeKey, scheduleCloudPush],
  );

  const switchUser = useCallback((userId: string) => {
    setCurrentUserId(userId);
    setIsLocked(false);
    setPermissionNotice(null);
  }, []);

  return (
    <DatabaseContext.Provider
      value={{
        db,
        isLoading,
        activeModule,
        setActiveModule,
        activeSubTabs,
        navigateTo,
        setModuleSubTab,
        canGoBack,
        goBack,
        mobileMenuOpen,
        setMobileMenuOpen,
        licenseGateTab,
        setLicenseGateTab,
        superAdminTab,
        setSuperAdminTab,
        pendingEntitySelection,
        openEntityFromSearch,
        clearPendingEntitySelection,
        activeYearId,
        setActiveYearId,
        currentUser,
        userAccess,
        isModuleReadOnlyNow,
        canMutateNow,
        canDeleteLogsNow,
        permissionNotice,
        clearPermissionNotice,
        isLocked,
        lockSession,
        login,
        registerSchoolAccount,
        switchUser,
        initializeInstitution,
        updateDb,
        replaceDatabase,
        resetToEmpty,
        loadDemoData,
        resetToDemo: resetToEmpty,
        bypassOnboardingToLogin,
        setBypassOnboardingToLogin,
        syncAndOpenLogin,
        syncWorkspaceWithCloud,
        isSyncingCloud,
        lastSyncedAt: syncMeta.lastSyncedCloudUpdatedAt,
        pendingBatchCount,
        flushPendingBatches,
        activationCert,
        isDeviceActivated,
        isLicenseExpired,
        licenseExpiresAt: activationCert?.expiresAt || '',
        effectiveTodayShamsi,
        renewalMode,
        setRenewalMode,
        activationIssueReason,
        activateDevice,
        deactivateDevice,
        superAdminUser,
        superAdminPortalOpen,
        setSuperAdminPortalOpen,
        superAdminWorkspaceMode,
        setSuperAdminWorkspaceMode,
        isDemoMode,
        enterDemoMode,
        exitDemoMode,
      }}
    >
      {children}
    </DatabaseContext.Provider>
  );
};

export function useDatabase(): DatabaseContextValue {
  const ctx = useContext(DatabaseContext);
  if (!ctx) throw new Error('useDatabase must be used inside DatabaseProvider');
  return ctx;
}

export function useModuleSubTab<T extends string>(
  moduleKey: AppModuleKey,
  defaultTab: T,
): [T, (nextTab: T) => void] {
  const { activeSubTabs, setModuleSubTab, userAccess } = useDatabase();
  const visibleSubMenus = useMemo(
    () => getVisibleModuleSubMenus(moduleKey, userAccess),
    [moduleKey, userAccess],
  );
  const candidate = (activeSubTabs[moduleKey] as T | undefined) || defaultTab;
  const currentTab =
    visibleSubMenus.length > 0 && !visibleSubMenus.some((s) => s.id === candidate)
      ? (visibleSubMenus[0].id as T)
      : candidate;
  const setTab = useCallback(
    (nextTab: T) => {
      if (visibleSubMenus.length > 0 && !visibleSubMenus.some((s) => s.id === nextTab)) {
        return;
      }
      setModuleSubTab(moduleKey, nextTab);
    },
    [moduleKey, setModuleSubTab, visibleSubMenus],
  );
  return [currentTab, setTab];
}
