import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  CACHE_SIZE_UNLIMITED,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  getDocsFromCache,
  getFirestore,
  initializeFirestore,
  limit,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
  type QuerySnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  checkLicenseStatus,
  computeLicenseId,
  isSuperAdminEmail,
  normalizeUniqueCode,
} from '../logic/licensing';
import {
  DEFAULT_REFERRAL_SETTINGS,
  deriveDeterministicReferralCode,
  isValidReferralCodeFormat,
  MAX_REFERRALS_PER_SCHOOL,
  normalizeReferralCode,
} from '../logic/referral';
import {
  normalizeRemoteWorkspace,
  prepareWorkspacePayload,
  type RemoteSchoolWorkspaceRecord,
} from '../logic/cloudSync';
import type {
  DailyRecordBatchInput,
  RemoteDailyRecordBatch,
} from '../logic/attendanceBatches';
import type {
  AppDatabase,
  LicenseStatus,
  LocalActivationCertificate,
  ReferralCodeRecord,
  ReferralSettingsRecord,
  School,
  SchoolLicenseRecord,
  SchoolRegistrationRequestRecord,
} from '../types/schema';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
        localCache: persistentLocalCache({
          cacheSizeBytes: CACHE_SIZE_UNLIMITED,
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          ignoreUndefinedProperties: true,
          localCache: persistentLocalCache({
            cacheSizeBytes: CACHE_SIZE_UNLIMITED,
          }),
        },
        firebaseConfig.firestoreDatabaseId,
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}

export const firestoreDb = createFirestoreInstance();
export const firebaseAuth = getAuth(app);

/**
 * Cache-first single-document reader: checks Firestore IndexedDB cache FIRST
 * (0 server reads on hit) before falling back to server/network.
 */
async function getDocCacheFirst(
  docRef: DocumentReference,
  forceServer = false,
): Promise<DocumentSnapshot> {
  if (!forceServer) {
    try {
      const cached = await getDocFromCache(docRef);
      if (cached.exists()) {
        return cached;
      }
    } catch {
      // Cache miss -> fall back to network/default getDoc below
    }
    return await getDoc(docRef);
  }
  try {
    return await getDocFromServer(docRef);
  } catch (serverErr) {
    if (isOfflineOrUnavailableError(serverErr)) {
      return await getDocFromCache(docRef);
    }
    throw serverErr;
  }
}

/**
 * Cache-first query reader: reads local IndexedDB persistent cache FIRST
 * unless forceServer is requested.
 */
async function getDocsCacheFirst(q: Query, forceServer = false): Promise<QuerySnapshot> {
  if (!forceServer) {
    try {
      const cached = await getDocsFromCache(q);
      if (!cached.empty) {
        return cached;
      }
    } catch {
      // Cache miss -> fall back to network
    }
  }
  return await getDocs(q);
}

function isNotFoundFirestoreError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code).toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return code === 'not-found' || msg.includes('no document to update') || msg.includes('not_found');
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
      tenantId: firebaseAuth.currentUser?.tenantId,
      providerInfo:
        firebaseAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isOfflineOrUnavailableError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code).toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('unavailable') ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to get document')
  );
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof navigator === 'undefined' || navigator.onLine !== false) {
  void testConnection();
} else if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void testConnection(), { once: true });
}

export function subscribeSuperAdminAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(firebaseAuth, (user) => {
    if (user && isSuperAdminEmail(user.email) && user.emailVerified) {
      cb(user);
    } else {
      cb(null);
    }
  });
}

export async function signInSuperAdminWithEmailPassword(
  email: string,
  password: string,
): Promise<User> {
  const cleanEmail = email.trim();
  if (!isSuperAdminEmail(cleanEmail)) {
    throw new Error('UNAUTHORIZED_SUPER_ADMIN');
  }
  const cred = await signInWithEmailAndPassword(firebaseAuth, cleanEmail, password);
  const user = cred.user;
  if (!isSuperAdminEmail(user.email)) {
    await signOut(firebaseAuth);
    throw new Error('UNAUTHORIZED_SUPER_ADMIN');
  }
  if (!user.emailVerified) {
    try {
      await sendEmailVerification(user);
    } catch {
      // ignore verification email throttle errors
    }
    await signOut(firebaseAuth);
    throw new Error('EMAIL_NOT_VERIFIED');
  }
  return user;
}

export async function signOutSuperAdmin(): Promise<void> {
  await signOut(firebaseAuth);
}

function formatTimestampValue(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return '';
}

function mapDocToLicenseRecord(id: string, data: Record<string, unknown>): SchoolLicenseRecord {
  const province = String(data.province || '');
  const feeAmount = Number(data.feeAmount || 0);
  const discountAmount = Number(data.discountAmount || 0);
  const baseFeeAmount =
    data.baseFeeAmount !== undefined ? Number(data.baseFeeAmount) : feeAmount + discountAmount;
  const referralCode =
    typeof data.referralCode === 'string' && isValidReferralCodeFormat(data.referralCode)
      ? normalizeReferralCode(data.referralCode)
      : deriveDeterministicReferralCode(id, province);

  return {
    id,
    province,
    district: String(data.district || ''),
    schoolName: String(data.schoolName || ''),
    institutionType: data.institutionType === 'Madrasa' ? 'Madrasa' : 'School',
    levelType: (data.levelType as School['LevelType']) || 'HighSchool',
    uniqueCode: String(data.uniqueCode || ''),
    adminUsername: String(data.adminUsername || 'admin'),
    adminPassword: String(data.adminPassword || 'admin123'),
    status: (data.status as LicenseStatus) || 'Active',
    planName: String(data.planName || 'Standard'),
    feeAmount,
    baseFeeAmount,
    discountPercent: Number(data.discountPercent || 0),
    discountAmount,
    referralCode,
    referredByCode: normalizeReferralCode(
      typeof data.referredByCode === 'string' ? data.referredByCode : '',
    ),
    referredByLicenseId: String(data.referredByLicenseId || ''),
    referrerRewardPercent: Number(data.referrerRewardPercent || 0),
    referrerRewardAmount: Number(data.referrerRewardAmount || 0),
    referralRewardSettled: Boolean(data.referralRewardSettled),
    expiresAt: String(data.expiresAt || ''),
    notes: String(data.notes || ''),
    ownerUid: String(data.ownerUid || ''),
    createdAt: formatTimestampValue(data.createdAt),
    updatedAt: formatTimestampValue(data.updatedAt),
  };
}

export interface LicenseLookupResponse {
  ok: boolean;
  reason?: 'notFound' | 'suspended' | 'expired' | 'offline' | 'error';
  license?: SchoolLicenseRecord;
}

export async function verifyLicenseOnline(
  province: string,
  district: string,
  schoolName: string,
  uniqueCode: string,
  todayShamsi: string,
  forceServer = false,
): Promise<LicenseLookupResponse> {
  const licenseId = computeLicenseId(province, district, schoolName, uniqueCode);
  const path = `licensed_schools/${licenseId}`;
  try {
    const snap = await getDocCacheFirst(doc(firestoreDb, 'licensed_schools', licenseId), forceServer);

    if (!snap || !snap.exists()) {
      return { ok: false, reason: 'notFound' };
    }

    const record = mapDocToLicenseRecord(snap.id, snap.data() as Record<string, unknown>);
    const statusCheck = checkLicenseStatus(record, todayShamsi);
    if (!statusCheck.ok) {
      return {
        ok: false,
        reason: statusCheck.status === 'Expired' ? 'expired' : 'suspended',
        license: record,
      };
    }

    return { ok: true, license: record };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
    if (isOfflineOrUnavailableError(error)) {
      return { ok: false, reason: 'offline' };
    }
    return { ok: false, reason: 'error' };
  }
}

export async function listLicensedSchools(): Promise<SchoolLicenseRecord[]> {
  const path = 'licensed_schools';
  try {
    const q = query(collection(firestoreDb, path), orderBy('updatedAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToLicenseRecord(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface UpsertLicenseInput {
  previousId?: string;
  previousReferralCode?: string;
  province: string;
  district: string;
  schoolName: string;
  institutionType: 'School' | 'Madrasa';
  levelType: School['LevelType'];
  uniqueCode: string;
  adminUsername: string;
  adminPassword: string;
  status: LicenseStatus;
  planName: string;
  feeAmount: number;
  baseFeeAmount?: number;
  discountPercent?: number;
  discountAmount?: number;
  referralCode?: string;
  referredByCode?: string;
  referredByLicenseId?: string;
  referrerRewardPercent?: number;
  referrerRewardAmount?: number;
  referralRewardSettled?: boolean;
  expiresAt: string;
  notes: string;
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export async function saveLicensedSchool(input: UpsertLicenseInput): Promise<SchoolLicenseRecord> {
  const user = firebaseAuth.currentUser;
  if (!user || !isSuperAdminEmail(user.email) || !user.emailVerified) {
    throw new Error('UNAUTHORIZED_SUPER_ADMIN');
  }

  const province = clampString(input.province, 120);
  const district = clampString(input.district, 120);
  const schoolName = clampString(input.schoolName, 200);
  const uniqueCode = clampString(normalizeUniqueCode(input.uniqueCode), 64);
  const adminUsername = clampString(input.adminUsername || 'admin', 64);
  const adminPassword = clampString(input.adminPassword || 'admin123', 64);
  const planName = clampString(input.planName || 'سالانه جواز / Annual', 80);
  const feeAmount = Math.max(0, Math.min(100000000, Number(input.feeAmount) || 0));
  const baseFeeAmount = Math.max(
    feeAmount,
    Math.min(
      100000000,
      Number(input.baseFeeAmount !== undefined ? input.baseFeeAmount : feeAmount) || 0,
    ),
  );
  const discountPercent = Math.max(0, Math.min(100, Number(input.discountPercent || 0)));
  const discountAmount = Math.max(
    0,
    Math.min(
      100000000,
      Number(input.discountAmount !== undefined ? input.discountAmount : Math.max(0, baseFeeAmount - feeAmount)),
    ),
  );
  const newId = computeLicenseId(province, district, schoolName, uniqueCode);
  const normalizedOwnRef = normalizeReferralCode(input.referralCode);
  const referralCode = isValidReferralCodeFormat(normalizedOwnRef)
    ? normalizedOwnRef
    : deriveDeterministicReferralCode(newId, province);
  const referredByCode = normalizeReferralCode(input.referredByCode || '');
  const referredByLicenseId = clampString(input.referredByLicenseId || '', 64);
  const referrerRewardPercent = Math.max(0, Math.min(100, Number(input.referrerRewardPercent || 0)));
  const referrerRewardAmount = Math.max(0, Math.min(100000000, Number(input.referrerRewardAmount || 0)));
  const referralRewardSettled = Boolean(input.referralRewardSettled);
  const expiresAt = clampString(input.expiresAt || '', 32);
  const notes = clampString(input.notes || '', 500);

  if (
    !province ||
    !district ||
    !schoolName ||
    uniqueCode.length < 4 ||
    adminUsername.length < 2 ||
    adminPassword.length < 4
  ) {
    throw new Error('INVALID_LICENSE_PAYLOAD');
  }

  const path = `licensed_schools/${newId}`;

  if (referredByCode) {
    let alreadyCountedOnThisLicense = false;
    const prevIdCheck = input.previousId || newId;
    if (prevIdCheck) {
      const prevSnap = await getDoc(doc(firestoreDb, 'licensed_schools', prevIdCheck));
      if (prevSnap.exists()) {
        const prevRefCode = normalizeReferralCode(
          String((prevSnap.data() as Record<string, unknown>).referredByCode || ''),
        );
        if (prevRefCode === referredByCode) {
          alreadyCountedOnThisLicense = true;
        }
      }
    }

    if (!alreadyCountedOnThisLicense) {
      const refMatchesSnap = await getDocs(
        query(
          collection(firestoreDb, 'licensed_schools'),
          where('referredByCode', '==', referredByCode),
        ),
      );
      const otherRefCount = refMatchesSnap.docs.filter(
        (d) => d.id !== input.previousId && d.id !== newId,
      ).length;
      if (otherRefCount >= MAX_REFERRALS_PER_SCHOOL) {
        throw new Error('REFERRAL_LIMIT_REACHED');
      }
    }
  }

  const payload = {
    id: newId,
    province,
    district,
    schoolName,
    institutionType: input.institutionType,
    levelType: input.levelType,
    uniqueCode,
    adminUsername,
    adminPassword,
    status: input.status,
    planName,
    feeAmount,
    baseFeeAmount,
    discountPercent,
    discountAmount,
    referralCode,
    referredByCode,
    referredByLicenseId,
    referrerRewardPercent,
    referrerRewardAmount,
    referralRewardSettled,
    expiresAt,
    notes,
    ownerUid: user.uid,
  };

  try {
    if (input.previousId && input.previousId === newId) {
      await updateDoc(doc(firestoreDb, 'licensed_schools', newId), {
        province,
        district,
        schoolName,
        institutionType: input.institutionType,
        levelType: input.levelType,
        uniqueCode,
        adminUsername,
        adminPassword,
        status: input.status,
        planName,
        feeAmount,
        baseFeeAmount,
        discountPercent,
        discountAmount,
        referralCode,
        referredByCode,
        referredByLicenseId,
        referrerRewardPercent,
        referrerRewardAmount,
        referralRewardSettled,
        expiresAt,
        notes,
        updatedAt: serverTimestamp(),
      });
    } else if (input.previousId && input.previousId !== newId) {
      const batch = writeBatch(firestoreDb);
      batch.set(doc(firestoreDb, 'licensed_schools', newId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.delete(doc(firestoreDb, 'licensed_schools', input.previousId));
      await batch.commit();
    } else {
      await setDoc(doc(firestoreDb, 'licensed_schools', newId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Keep public exact-code referral index synchronized
    const refDocRef = doc(firestoreDb, 'referral_codes', referralCode);
    const existingRefSnap = await getDoc(refDocRef);
    if (existingRefSnap.exists()) {
      await updateDoc(refDocRef, {
        licenseId: newId,
        schoolName,
        province,
        isActive: input.status === 'Active',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDocRef, {
        code: referralCode,
        licenseId: newId,
        schoolName,
        province,
        isActive: input.status === 'Active',
        invitedCount: 0,
        totalEarnedDiscount: 0,
        settledDiscount: 0,
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (
      input.previousReferralCode &&
      normalizeReferralCode(input.previousReferralCode) &&
      normalizeReferralCode(input.previousReferralCode) !== referralCode
    ) {
      try {
        await deleteDoc(doc(firestoreDb, 'referral_codes', normalizeReferralCode(input.previousReferralCode)));
      } catch {
        // ignore missing old referral code doc
      }
    }

    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, input.previousId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteLicensedSchool(id: string, referralCode?: string): Promise<void> {
  const path = `licensed_schools/${id}`;
  try {
    await deleteDoc(doc(firestoreDb, 'licensed_schools', id));
    const cleanRef = normalizeReferralCode(referralCode);
    if (cleanRef && isValidReferralCodeFormat(cleanRef)) {
      try {
        await deleteDoc(doc(firestoreDb, 'referral_codes', cleanRef));
      } catch {
        // ignore if already removed
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncReferralCodeAggregatesOnline(
  licenses: SchoolLicenseRecord[],
): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || !isSuperAdminEmail(user.email) || !user.emailVerified) {
    return;
  }

  for (const lic of licenses) {
    const code = normalizeReferralCode(lic.referralCode);
    if (!code || !isValidReferralCodeFormat(code)) continue;

    const referred = licenses.filter(
      (other) =>
        other.id !== lic.id &&
        (normalizeReferralCode(other.referredByCode) === code || other.referredByLicenseId === lic.id),
    );
    const invitedCount = referred.length;
    const totalEarnedDiscount = referred.reduce(
      (sum, item) => sum + Math.max(0, Number(item.referrerRewardAmount || 0)),
      0,
    );
    const settledDiscount = referred
      .filter((item) => Boolean(item.referralRewardSettled))
      .reduce((sum, item) => sum + Math.max(0, Number(item.referrerRewardAmount || 0)), 0);

    const refDocRef = doc(firestoreDb, 'referral_codes', code);
    try {
      const snap = await getDoc(refDocRef);
      if (snap.exists()) {
        const existingData = snap.data() as Record<string, unknown>;
        if (
          Number(existingData.invitedCount || 0) !== invitedCount ||
          Number(existingData.totalEarnedDiscount || 0) !== totalEarnedDiscount ||
          Number(existingData.settledDiscount || 0) !== settledDiscount ||
          Boolean(existingData.isActive) !== (lic.status === 'Active')
        ) {
          await updateDoc(refDocRef, {
            licenseId: lic.id,
            schoolName: lic.schoolName.slice(0, 200),
            province: lic.province.slice(0, 120),
            isActive: lic.status === 'Active',
            invitedCount,
            totalEarnedDiscount,
            settledDiscount,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(refDocRef, {
          code,
          licenseId: lic.id,
          schoolName: lic.schoolName.slice(0, 200),
          province: lic.province.slice(0, 120),
          isActive: lic.status === 'Active',
          invitedCount,
          totalEarnedDiscount,
          settledDiscount,
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // non-fatal aggregate sync warning
    }
  }
}

export async function fetchReferralSettingsOnline(
  forceServer = false,
): Promise<ReferralSettingsRecord> {
  try {
    const snap = await getDocCacheFirst(doc(firestoreDb, 'referral_settings', 'global'), forceServer);
    if (!snap || !snap.exists()) {
      return DEFAULT_REFERRAL_SETTINGS;
    }
    const data = snap.data() as Record<string, unknown>;
    return {
      id: 'global',
      defaultBaseFee: Number(data.defaultBaseFee ?? DEFAULT_REFERRAL_SETTINGS.defaultBaseFee),
      buyerDiscountPercent: Number(
        data.buyerDiscountPercent ?? DEFAULT_REFERRAL_SETTINGS.buyerDiscountPercent,
      ),
      referrerDiscountPercent: Number(
        data.referrerDiscountPercent ?? DEFAULT_REFERRAL_SETTINGS.referrerDiscountPercent,
      ),
      currencyLabel: String(data.currencyLabel || DEFAULT_REFERRAL_SETTINGS.currencyLabel),
      ownerUid: String(data.ownerUid || ''),
      updatedAt: formatTimestampValue(data.updatedAt),
    };
  } catch {
    return DEFAULT_REFERRAL_SETTINGS;
  }
}

export async function saveReferralSettingsOnline(input: {
  defaultBaseFee: number;
  buyerDiscountPercent: number;
  referrerDiscountPercent: number;
  currencyLabel: string;
}): Promise<ReferralSettingsRecord> {
  const user = firebaseAuth.currentUser;
  if (!user || !isSuperAdminEmail(user.email) || !user.emailVerified) {
    throw new Error('UNAUTHORIZED_SUPER_ADMIN');
  }
  const docRef = doc(firestoreDb, 'referral_settings', 'global');
  const payload = {
    id: 'global' as const,
    defaultBaseFee: Math.max(0, Math.min(100000000, Math.round(Number(input.defaultBaseFee) || 0))),
    buyerDiscountPercent: Math.max(0, Math.min(100, Number(input.buyerDiscountPercent) || 0)),
    referrerDiscountPercent: Math.max(0, Math.min(100, Number(input.referrerDiscountPercent) || 0)),
    currencyLabel: clampString(input.currencyLabel || 'AFN', 32) || 'AFN',
    ownerUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    try {
      await updateDoc(docRef, {
        defaultBaseFee: payload.defaultBaseFee,
        buyerDiscountPercent: payload.buyerDiscountPercent,
        referrerDiscountPercent: payload.referrerDiscountPercent,
        currencyLabel: payload.currencyLabel,
        ownerUid: payload.ownerUid,
        updatedAt: serverTimestamp(),
      });
    } catch (updErr) {
      if (isNotFoundFirestoreError(updErr)) {
        await setDoc(docRef, payload);
      } else {
        throw updErr;
      }
    }
    return {
      ...payload,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'referral_settings/global');
  }
}

export async function lookupReferralCodeOnline(
  rawCode: string,
  forceServer = false,
): Promise<{
  ok: boolean;
  reason?: 'invalidFormat' | 'notFound' | 'inactive' | 'limitReached' | 'offline' | 'error';
  referral?: ReferralCodeRecord;
}> {
  const code = normalizeReferralCode(rawCode);
  if (!isValidReferralCodeFormat(code)) {
    return { ok: false, reason: 'invalidFormat' };
  }
  try {
    const snap = await getDocCacheFirst(doc(firestoreDb, 'referral_codes', code), forceServer);
    if (!snap || !snap.exists()) {
      return { ok: false, reason: 'notFound' };
    }
    const data = snap.data() as Record<string, unknown>;
    const record: ReferralCodeRecord = {
      code: String(data.code || snap.id),
      licenseId: String(data.licenseId || ''),
      schoolName: String(data.schoolName || ''),
      province: String(data.province || ''),
      isActive: Boolean(data.isActive),
      invitedCount: Number(data.invitedCount || 0),
      totalEarnedDiscount: Number(data.totalEarnedDiscount || 0),
      settledDiscount: Number(data.settledDiscount || 0),
      ownerUid: String(data.ownerUid || ''),
      createdAt: formatTimestampValue(data.createdAt),
      updatedAt: formatTimestampValue(data.updatedAt),
    };
    if (!record.isActive) {
      return { ok: false, reason: 'inactive', referral: record };
    }
    if (record.invitedCount >= MAX_REFERRALS_PER_SCHOOL) {
      return { ok: false, reason: 'limitReached', referral: record };
    }
    return { ok: true, referral: record };
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return { ok: false, reason: 'offline' };
    }
    return { ok: false, reason: 'error' };
  }
}

export async function submitRegistrationRequestOnline(input: {
  province: string;
  district: string;
  schoolName: string;
  institutionType: 'School' | 'Madrasa';
  contactPhone: string;
  referralCode: string;
  baseFeeAmount: number;
  discountPercent: number;
  netFeeAmount: number;
  notes?: string;
}): Promise<{ ok: boolean; request?: SchoolRegistrationRequestRecord; reason?: string }> {
  const id = `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const province = clampString(input.province, 120);
  const district = clampString(input.district, 120);
  const schoolName = clampString(input.schoolName, 200);
  const contactPhone = clampString(input.contactPhone, 32);
  const referralCode = normalizeReferralCode(input.referralCode);
  const baseFeeAmount = Math.max(0, Math.min(100000000, Math.round(Number(input.baseFeeAmount) || 0)));
  const discountPercent = Math.max(0, Math.min(100, Number(input.discountPercent) || 0));
  const netFeeAmount = Math.max(0, Math.min(100000000, Math.round(Number(input.netFeeAmount) || 0)));
  const notes = clampString(input.notes || '', 500);

  if (!province || !district || !schoolName) {
    return { ok: false, reason: 'invalidInput' };
  }

  try {
    await setDoc(doc(firestoreDb, 'registration_requests', id), {
      id,
      province,
      district,
      schoolName,
      institutionType: input.institutionType,
      contactPhone,
      referralCode,
      baseFeeAmount,
      discountPercent,
      netFeeAmount,
      status: 'Pending',
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ok: true,
      request: {
        id,
        province,
        district,
        schoolName,
        institutionType: input.institutionType,
        contactPhone,
        referralCode,
        baseFeeAmount,
        discountPercent,
        netFeeAmount,
        status: 'Pending',
        notes,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return { ok: false, reason: 'offline' };
    }
    return { ok: false, reason: 'error' };
  }
}

export async function listRegistrationRequestsOnline(): Promise<SchoolRegistrationRequestRecord[]> {
  const path = 'registration_requests';
  try {
    const q = query(collection(firestoreDb, path), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        province: String(data.province || ''),
        district: String(data.district || ''),
        schoolName: String(data.schoolName || ''),
        institutionType: data.institutionType === 'Madrasa' ? 'Madrasa' : 'School',
        contactPhone: String(data.contactPhone || ''),
        referralCode: String(data.referralCode || ''),
        baseFeeAmount: Number(data.baseFeeAmount || 0),
        discountPercent: Number(data.discountPercent || 0),
        netFeeAmount: Number(data.netFeeAmount || 0),
        status:
          data.status === 'Approved'
            ? 'Approved'
            : data.status === 'Rejected'
              ? 'Rejected'
              : 'Pending',
        notes: String(data.notes || ''),
        createdAt: formatTimestampValue(data.createdAt),
        updatedAt: formatTimestampValue(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateRegistrationRequestStatusOnline(
  id: string,
  status: 'Pending' | 'Approved' | 'Rejected',
  notes = '',
): Promise<void> {
  const path = `registration_requests/${id}`;
  try {
    await updateDoc(doc(firestoreDb, 'registration_requests', id), {
      status,
      notes: clampString(notes, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRegistrationRequestOnline(id: string): Promise<void> {
  const path = `registration_requests/${id}`;
  try {
    await deleteDoc(doc(firestoreDb, 'registration_requests', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface WorkspaceFetchResponse {
  ok: boolean;
  reason?: 'notFound' | 'offline' | 'permissionDenied' | 'error';
  workspace?: RemoteSchoolWorkspaceRecord;
}

export async function fetchSchoolWorkspaceOnline(
  licenseId: string,
  forceServer = false,
): Promise<WorkspaceFetchResponse> {
  if (!licenseId || !/^[a-f0-9]{64}$/.test(licenseId)) {
    return { ok: false, reason: 'notFound' };
  }
  try {
    const snap = await getDocCacheFirst(doc(firestoreDb, 'school_workspaces', licenseId), forceServer);

    if (!snap || !snap.exists()) {
      return { ok: false, reason: 'notFound' };
    }

    const data = snap.data() as Record<string, unknown>;
    const rawWorkspace = (data.workspace || {}) as Record<string, unknown>;
    const normalizedDb = normalizeRemoteWorkspace(rawWorkspace);

    return {
      ok: true,
      workspace: {
        id: String(data.id || snap.id),
        licenseId: String(data.licenseId || snap.id),
        schoolName: String(data.schoolName || ''),
        province: String(data.province || ''),
        district: String(data.district || ''),
        schoolCode: String(data.schoolCode || ''),
        schemaVersion: Number(data.schemaVersion || 1),
        clientUpdatedAt: String(data.clientUpdatedAt || ''),
        workspace: normalizedDb,
        createdAt: formatTimestampValue(data.createdAt),
        updatedAt: formatTimestampValue(data.updatedAt),
      },
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      return { ok: false, reason: 'permissionDenied' };
    }
    if (isOfflineOrUnavailableError(error)) {
      return { ok: false, reason: 'offline' };
    }
    return { ok: false, reason: 'error' };
  }
}

export interface WorkspaceSaveResponse {
  ok: boolean;
  reason?: 'noSchool' | 'tooLarge' | 'offline' | 'permissionDenied' | 'error';
  clientUpdatedAt?: string;
}

export async function saveSchoolWorkspaceOnline(
  cert: Pick<
    LocalActivationCertificate,
    'licenseId' | 'province' | 'district' | 'schoolName' | 'uniqueCode'
  >,
  db: AppDatabase,
  clientUpdatedAt: string,
): Promise<WorkspaceSaveResponse> {
  const prepared = prepareWorkspacePayload(db, cert, clientUpdatedAt);
  if (!prepared.ok) {
    return { ok: false, reason: prepared.reason };
  }

  const docRef = doc(firestoreDb, 'school_workspaces', cert.licenseId);
  const path = `school_workspaces/${cert.licenseId}`;

  try {
    // Zero-read upsert: attempt updateDoc directly first; fall back to setDoc only if doc does not exist yet.
    try {
      await updateDoc(docRef, {
        schoolName: prepared.document.schoolName,
        province: prepared.document.province,
        district: prepared.document.district,
        schoolCode: prepared.document.schoolCode,
        schemaVersion: prepared.document.schemaVersion,
        clientUpdatedAt: prepared.document.clientUpdatedAt,
        workspace: prepared.document.workspace,
        updatedAt: serverTimestamp(),
      });
    } catch (updateErr) {
      if (isNotFoundFirestoreError(updateErr)) {
        await setDoc(docRef, {
          ...prepared.document,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        throw updateErr;
      }
    }
    return { ok: true, clientUpdatedAt: prepared.document.clientUpdatedAt };
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return { ok: false, reason: 'offline' };
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Persists a single grouped daily attendance / continuous evaluation batch document
 * for one (licenseId, kind, classSectionId, date) without triggering a full-workspace rewrite
 * or an extra pre-write server read.
 */
export async function saveDailyRecordBatchOnline(
  batch: DailyRecordBatchInput,
): Promise<{ ok: boolean; reason?: 'offline' | 'error' }> {
  const docRef = doc(firestoreDb, 'daily_record_batches', batch.id);
  const path = `daily_record_batches/${batch.id}`;

  try {
    try {
      await updateDoc(docRef, {
        schoolYearId: batch.schoolYearId,
        recordCount: batch.recordCount,
        entries: batch.entries,
        updatedBy: batch.updatedBy,
        clientUpdatedAt: batch.clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    } catch (updateErr) {
      if (isNotFoundFirestoreError(updateErr)) {
        await setDoc(docRef, {
          ...batch,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        throw updateErr;
      }
    }
    return { ok: true };
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return { ok: false, reason: 'offline' };
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchDailyRecordBatchesOnline(
  licenseId: string,
  forceServer = false,
): Promise<RemoteDailyRecordBatch[]> {
  if (!licenseId || !/^[a-f0-9]{64}$/.test(licenseId)) {
    return [];
  }
  const path = 'daily_record_batches';
  try {
    const q = query(
      collection(firestoreDb, path),
      where('licenseId', '==', licenseId),
      limit(200),
    );
    const snap = await getDocsCacheFirst(q, forceServer);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        licenseId: String(data.licenseId || licenseId),
        kind: (data.kind as RemoteDailyRecordBatch['kind']) || 'student_attendance',
        schoolYearId: String(data.schoolYearId || ''),
        classSectionId: String(data.classSectionId || ''),
        date: String(data.date || ''),
        recordCount: Number(data.recordCount || 0),
        entries: (data.entries || {}) as Record<string, Record<string, unknown>>,
        updatedBy: String(data.updatedBy || ''),
        clientUpdatedAt: String(data.clientUpdatedAt || ''),
        createdAt: formatTimestampValue(data.createdAt),
        updatedAt: formatTimestampValue(data.updatedAt),
      };
    });
  } catch {
    return [];
  }
}

