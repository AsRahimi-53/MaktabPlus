import type { AppDatabase, LocalActivationCertificate } from '../types/schema';
import type { SyncMetadata } from '../logic/cloudSync';
import { doesDatabaseMatchCertificate } from '../logic/licensing';
import { repairClassSectionsData } from '../logic/classLabels';
import { ensureAdminRoleHasLatestModules } from '../logic/permissions';
import { ensureShamsiISO } from '../utils/date';
import { createEmptyDatabase } from './emptyDatabase';
import { createSeedDatabase } from './seedData';

const DB_NAME = 'MaktabProOfflineDB';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const RECORD_KEY = 'primary_database';
const CERT_KEY = 'activation_certificate';
const LAST_SEEN_KEY = 'last_seen_shamsi';
const SYNC_META_KEY = 'cloud_sync_meta';
const FALLBACK_KEY = 'maktabpro_offline_db_v1';
const CERT_FALLBACK_KEY = 'maktabpro_activation_cert_v1';
const LAST_SEEN_FALLBACK_KEY = 'maktabpro_last_seen_shamsi_v1';
const SYNC_META_FALLBACK_KEY = 'maktabpro_cloud_sync_meta_v1';

function getRecordKey(scopeKey?: string): string {
  return scopeKey ? `${RECORD_KEY}::${scopeKey}` : RECORD_KEY;
}

function getFallbackKey(scopeKey?: string): string {
  return scopeKey ? `${FALLBACK_KEY}_${scopeKey}` : FALLBACK_KEY;
}

function getSyncMetaKey(scopeKey?: string): string {
  return scopeKey ? `${SYNC_META_KEY}::${scopeKey}` : SYNC_META_KEY;
}

function getSyncMetaFallbackKey(scopeKey?: string): string {
  return scopeKey ? `${SYNC_META_FALLBACK_KEY}_${scopeKey}` : SYNC_META_FALLBACK_KEY;
}

const DATE_KEYS = new Set([
  'CreatedDate',
  'UpdatedDate',
  'StartDate',
  'EndDate',
  'AppointmentDate',
  'Date',
  'SupervisorStartDate',
  'BirthDate',
  'AdmissionDate',
  'EnrollmentDate',
  'ExitDate',
  'CreatedAt',
  'UpdatedAt',
  'ExamDate',
  'RecordedAt',
  'ChangedAt',
  'IssueDate',
  'DueDate',
  'ReturnDate',
  'ReceiptDate',
  'AssignmentDate',
  'CompletionDate',
  'ApprovalDate',
  'LastLogin',
  'Timestamp',
  'UploadedAt',
]);

function normalizeValue(val: unknown, key?: string): unknown {
  if (Array.isArray(val)) {
    return val.map((item) => normalizeValue(item));
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = normalizeValue(v, k);
    }
    return out;
  }
  if (typeof val === 'string' && key && DATE_KEYS.has(key)) {
    return ensureShamsiISO(val);
  }
  return val;
}

function normalizeDatabase(db: AppDatabase): AppDatabase {
  const normalized = normalizeValue(db) as AppDatabase;
  return repairClassSectionsData({
    ...normalized,
    stationeryItems: normalized.stationeryItems || [],
    stationeryReturns: normalized.stationeryReturns || [],
    taskFollowUps: normalized.taskFollowUps || [],
    correspondence: normalized.correspondence || [],
    roles: ensureAdminRoleHasLatestModules(normalized.roles || []),
    schoolYears: normalized.schoolYears.map((yr) => {
      const cleanedName = yr.YearName.includes(' - ')
        ? yr.YearName.split(' - ')[0].trim()
        : yr.YearName;
      return { ...yr, YearName: cleanedName };
    }),
    gradeRules: (normalized.gradeRules || []).map((gr) => {
      if (gr.ExamType === 'Midterm' && gr.TotalMax === 100) {
        return {
          ...gr,
          WrittenMax: 36,
          OralMax: 0,
          ActivityMax: 2,
          HomeworkMax: 2,
          TotalMax: 40,
          PassMark: 16,
          PassPercentage: 40,
          AllowedFailedSubjects: 3,
          ConditionalPassEnabled: false,
        };
      }
      if (gr.ExamType === 'Final' && gr.TotalMax === 100) {
        return {
          ...gr,
          WrittenMax: 54,
          OralMax: 0,
          ActivityMax: 3,
          HomeworkMax: 3,
          TotalMax: 60,
          PassMark: 24,
          PassPercentage: 40,
          AllowedFailedSubjects: 3,
          ConditionalPassEnabled: true,
        };
      }
      return gr;
    }),
  });
}

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open error'));
  });
}

async function readRawDatabaseByKey(recordKey: string, fallbackKey: string): Promise<AppDatabase | undefined> {
  try {
    const idb = await openIDB();
    const data = await new Promise<AppDatabase | undefined>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(recordKey);
      getReq.onsuccess = () => resolve(getReq.result as AppDatabase | undefined);
      getReq.onerror = () => reject(getReq.error);
    });
    idb.close();
    if (data && Array.isArray(data.schools)) {
      return data;
    }
  } catch {
    // fallback below
  }
  try {
    const raw = localStorage.getItem(fallbackKey);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDatabase;
      if (parsed && Array.isArray(parsed.schools)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return undefined;
}

export async function loadOfflineDatabase(
  scopeKey?: string,
  cert?: LocalActivationCertificate | null,
): Promise<AppDatabase> {
  const scopedRecordKey = getRecordKey(scopeKey);
  const scopedFallbackKey = getFallbackKey(scopeKey);

  const scopedData = await readRawDatabaseByKey(scopedRecordKey, scopedFallbackKey);
  if (scopedData) {
    const normalized = normalizeDatabase(scopedData);
    await saveOfflineDatabase(normalized, scopeKey);
    return normalized;
  }

  // Migrate legacy unscoped database ONLY if it matches the currently activated school
  if (scopeKey && cert) {
    const legacyData = await readRawDatabaseByKey(RECORD_KEY, FALLBACK_KEY);
    if (legacyData && doesDatabaseMatchCertificate(legacyData, cert)) {
      const normalized = normalizeDatabase(legacyData);
      await saveOfflineDatabase(normalized, scopeKey);
      return normalized;
    }
  }

  const empty = createEmptyDatabase();
  await saveOfflineDatabase(empty, scopeKey);
  return empty;
}

export async function saveOfflineDatabase(db: AppDatabase, scopeKey?: string): Promise<void> {
  const recordKey = getRecordKey(scopeKey);
  const fallbackKey = getFallbackKey(scopeKey);
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(db, recordKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    try {
      localStorage.setItem(fallbackKey, JSON.stringify(db));
    } catch {
      // ignore quota errors
    }
  }
}

export async function resetOfflineDatabase(scopeKey?: string): Promise<AppDatabase> {
  const empty = createEmptyDatabase();
  await saveOfflineDatabase(empty, scopeKey);
  return empty;
}

export async function loadDemoOfflineDatabase(scopeKey?: string): Promise<AppDatabase> {
  const seeded = createSeedDatabase();
  await saveOfflineDatabase(seeded, scopeKey);
  return seeded;
}

export async function loadActivationCertificate(): Promise<LocalActivationCertificate | null> {
  try {
    const idb = await openIDB();
    const cert = await new Promise<LocalActivationCertificate | undefined>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CERT_KEY);
      req.onsuccess = () => resolve(req.result as LocalActivationCertificate | undefined);
      req.onerror = () => reject(req.error);
    });
    idb.close();
    if (cert && cert.licenseId) return cert;
  } catch {
    // fallback below
  }
  try {
    const raw = localStorage.getItem(CERT_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalActivationCertificate;
      if (parsed && parsed.licenseId) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export async function saveActivationCertificate(cert: LocalActivationCertificate): Promise<void> {
  try {
    localStorage.setItem(CERT_FALLBACK_KEY, JSON.stringify(cert));
  } catch {
    // ignore quota errors
  }
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(cert, CERT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // localStorage fallback already written
  }
}

export async function clearActivationCertificate(): Promise<void> {
  try {
    localStorage.removeItem(CERT_FALLBACK_KEY);
  } catch {
    // ignore
  }
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(CERT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // ignore
  }
}

export async function loadLastSeenShamsi(): Promise<string> {
  let lsVal = '';
  try {
    lsVal = localStorage.getItem(LAST_SEEN_FALLBACK_KEY) || '';
  } catch {
    // ignore
  }
  try {
    const idb = await openIDB();
    const idbVal = await new Promise<string | undefined>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(LAST_SEEN_KEY);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : '');
      req.onerror = () => reject(req.error);
    });
    idb.close();
    const a = idbVal || '';
    return a > lsVal ? a : lsVal;
  } catch {
    return lsVal;
  }
}

export async function saveLastSeenShamsi(dateShamsi: string): Promise<void> {
  if (!dateShamsi) return;
  try {
    localStorage.setItem(LAST_SEEN_FALLBACK_KEY, dateShamsi);
  } catch {
    // ignore
  }
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(dateShamsi, LAST_SEEN_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // ignore
  }
}

const DEFAULT_SYNC_META: SyncMetadata = {
  lastSyncedCloudUpdatedAt: '',
  lastLocalMutationAt: '',
  hasPendingPush: false,
  lastServerCheckAt: '',
};

export async function loadSyncMetadata(scopeKey?: string): Promise<SyncMetadata> {
  const key = getSyncMetaKey(scopeKey);
  const fbKey = getSyncMetaFallbackKey(scopeKey);
  try {
    const idb = await openIDB();
    const res = await new Promise<SyncMetadata | undefined>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as SyncMetadata | undefined);
      req.onerror = () => reject(req.error);
    });
    idb.close();
    if (res && typeof res === 'object') {
      return {
        lastSyncedCloudUpdatedAt: String(res.lastSyncedCloudUpdatedAt || ''),
        lastLocalMutationAt: String(res.lastLocalMutationAt || ''),
        hasPendingPush: Boolean(res.hasPendingPush),
        lastServerCheckAt: String(res.lastServerCheckAt || ''),
      };
    }
  } catch {
    // fallback below
  }
  try {
    const raw = localStorage.getItem(fbKey);
    if (raw) {
      const parsed = JSON.parse(raw) as SyncMetadata;
      return {
        lastSyncedCloudUpdatedAt: String(parsed.lastSyncedCloudUpdatedAt || ''),
        lastLocalMutationAt: String(parsed.lastLocalMutationAt || ''),
        hasPendingPush: Boolean(parsed.hasPendingPush),
        lastServerCheckAt: String(parsed.lastServerCheckAt || ''),
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_SYNC_META };
}

export async function saveSyncMetadata(meta: SyncMetadata, scopeKey?: string): Promise<void> {
  const key = getSyncMetaKey(scopeKey);
  const fbKey = getSyncMetaFallbackKey(scopeKey);
  try {
    localStorage.setItem(fbKey, JSON.stringify(meta));
  } catch {
    // ignore
  }
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(meta, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // ignore
  }
}


