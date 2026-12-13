import type {
  LicenseStatus,
  LocalActivationCertificate,
  School,
  SchoolLicenseRecord,
} from '../types/schema';

export const SUPER_ADMIN_EMAIL = 'salamraihan53@gmail.com';

export const DEVELOPER_CONTACT = {
  developerName: 'Yaraan Technology',
  telegramHandle: '@YaraanMedia',
  telegramUrl: 'https://t.me/YaraanMedia',
  whatsappDisplay: '0747844817',
  whatsappInternational: '93747844817',
  whatsappUrl: 'https://wa.me/93747844817',
  email: 'Yaraan817@gmail.com',
} as const;

export type SuperAdminAuthErrorCode =
  | 'unauthorizedEmail'
  | 'emailNotVerified'
  | 'providerDisabled'
  | 'invalidCredentials';

export function classifySuperAdminAuthError(errorMessage: string): SuperAdminAuthErrorCode {
  if (errorMessage.includes('UNAUTHORIZED_SUPER_ADMIN')) return 'unauthorizedEmail';
  if (errorMessage.includes('EMAIL_NOT_VERIFIED')) return 'emailNotVerified';
  if (errorMessage.includes('auth/operation-not-allowed')) return 'providerDisabled';
  return 'invalidCredentials';
}

const CERT_SIGNING_SECRET = 'MaktabPro-License-Guard-1405-Afghan-EdTech-v1';
const OFFLINE_TOKEN_SALT = 'MaktabPro-Offline-Token-9914-Auth';

/**
 * Pure synchronous SHA-256 implementation so hashing is 100% identical across
 * HTTP, HTTPS, PWA Service Worker, and Node.js tests without async WebCrypto limitations.
 */
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (ch) => String(PERSIAN_DIGITS.indexOf(ch)))
    .replace(/[٠-٩]/g, (ch) => String(ARABIC_DIGITS.indexOf(ch)));
}

/**
 * Normalizes Pashto/Dari/Arabic text consistently so minor keyboard differences
 * (ي vs ی, ك vs ک, extra spaces, Arabic digits) match reliably without weakening exact field matching.
 */
export function normalizeLicenseField(value: string): string {
  return normalizeDigits(value || '')
    .replace(/\u0640/g, '') // remove tatweel
    .replace(/[\u200c\u200f\u200e]/g, ' ') // zero-width joiners to space
    .replace(/[يیىئ]/g, 'ی')
    .replace(/[كک]/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ةه]/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeUniqueCode(code: string): string {
  return normalizeDigits(code || '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
}

export function computeLicenseId(
  province: string,
  district: string,
  schoolName: string,
  uniqueCode: string,
): string {
  const canonical = [
    normalizeLicenseField(province),
    normalizeLicenseField(district),
    normalizeLicenseField(schoolName),
    normalizeUniqueCode(uniqueCode),
  ].join('|');
  return sha256Hex(canonical);
}

export function computeInstitutionScopeKey(
  province: string,
  district: string,
  schoolName: string,
): string {
  const p = normalizeLicenseField(province);
  const d = normalizeLicenseField(district);
  const s = normalizeLicenseField(schoolName);
  if (!p || !d || !s) return '';
  return `inst_${sha256Hex(`${p}|${d}|${s}`).slice(0, 24)}`;
}

export function doesDatabaseMatchCertificate(
  db: {
    schools: Array<{ Name?: string; Province?: string; District?: string; Code?: string }>;
    users: Array<{ LicenseId?: string }>;
  },
  cert:
    | Pick<
        LocalActivationCertificate,
        'licenseId' | 'province' | 'district' | 'schoolName' | 'uniqueCode'
      >
    | null
    | undefined,
): boolean {
  if (!cert) return false;
  if (db.schools.length === 0 && db.users.length === 0) return true;

  if (db.users.some((u) => u.LicenseId && u.LicenseId === cert.licenseId)) {
    return true;
  }

  if (db.schools.length > 0) {
    const s = db.schools[0];
    if (s.Code && normalizeUniqueCode(s.Code) === normalizeUniqueCode(cert.uniqueCode)) {
      return true;
    }
    const nameMatch = normalizeLicenseField(s.Name || '') === normalizeLicenseField(cert.schoolName);
    const provMatch =
      !s.Province || normalizeLicenseField(s.Province) === normalizeLicenseField(cert.province);
    const distMatch =
      !s.District || normalizeLicenseField(s.District) === normalizeLicenseField(cert.district);
    return nameMatch && provMatch && distMatch;
  }

  return db.users.every((u) => !u.LicenseId || u.LicenseId === cert.licenseId);
}

export function generateUniqueLicenseCode(provincePrefix = 'MK'): string {
  const cleanPrefix =
    provincePrefix
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'MK';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += chars[Math.floor(Math.random() * chars.length)];
    part2 += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${cleanPrefix}-${part1}-${part2}`;
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64u: string): string {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Generates an air-gapped signed offline activation code bound to the exact
 * (province, district, schoolName, institutionType, levelType, expiresAt).
 * Customers can enter this code in the Unique Code field even with zero internet on day 1.
 */
export function generateOfflineSignedCode(input: {
  province: string;
  district: string;
  schoolName: string;
  institutionType: 'School' | 'Madrasa';
  levelType: School['LevelType'];
  uniqueCode: string;
  expiresAt: string;
}): string {
  const bindingHash = computeLicenseId(
    input.province,
    input.district,
    input.schoolName,
    input.uniqueCode,
  ).slice(0, 16);

  const payload = JSON.stringify({
    b: bindingHash,
    c: normalizeUniqueCode(input.uniqueCode),
    t: input.institutionType,
    l: input.levelType,
    e: input.expiresAt || '',
  });
  const encoded = toBase64Url(payload);
  const sig = sha256Hex(`${OFFLINE_TOKEN_SALT}|${encoded}`).slice(0, 16).toUpperCase();
  return `MKO-${encoded}.${sig}`;
}

export interface OfflineTokenVerificationResult {
  valid: boolean;
  reason?: 'invalidFormat' | 'invalidSignature' | 'mismatch' | 'expired';
  license?: Omit<SchoolLicenseRecord, 'ownerUid' | 'feeAmount'>;
}

export function verifyOfflineSignedCode(
  province: string,
  district: string,
  schoolName: string,
  rawToken: string,
  todayShamsi: string,
): OfflineTokenVerificationResult {
  const trimmed = rawToken.trim();
  if (!trimmed.startsWith('MKO-') || !trimmed.includes('.')) {
    return { valid: false, reason: 'invalidFormat' };
  }

  const withoutPrefix = trimmed.slice(4);
  const dotIdx = withoutPrefix.lastIndexOf('.');
  if (dotIdx <= 0) return { valid: false, reason: 'invalidFormat' };

  const encoded = withoutPrefix.slice(0, dotIdx);
  const providedSig = withoutPrefix.slice(dotIdx + 1).toUpperCase();
  const expectedSig = sha256Hex(`${OFFLINE_TOKEN_SALT}|${encoded}`).slice(0, 16).toUpperCase();

  if (providedSig !== expectedSig) {
    return { valid: false, reason: 'invalidSignature' };
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as {
      b: string;
      c: string;
      t: 'School' | 'Madrasa';
      l: School['LevelType'];
      e: string;
    };

    const expectedBinding = computeLicenseId(province, district, schoolName, parsed.c).slice(0, 16);
    if (parsed.b !== expectedBinding) {
      return { valid: false, reason: 'mismatch' };
    }

    if (parsed.e && todayShamsi && parsed.e < todayShamsi) {
      return { valid: false, reason: 'expired' };
    }

    const licenseId = computeLicenseId(province, district, schoolName, parsed.c);
    return {
      valid: true,
      license: {
        id: licenseId,
        province: province.trim(),
        district: district.trim(),
        schoolName: schoolName.trim(),
        institutionType: parsed.t === 'Madrasa' ? 'Madrasa' : 'School',
        levelType: parsed.l || (parsed.t === 'Madrasa' ? 'Madrasa' : 'HighSchool'),
        uniqueCode: parsed.c,
        adminUsername: 'admin',
        adminPassword: parsed.c,
        status: 'Active',
        planName: 'Offline License',
        expiresAt: parsed.e || '',
        notes: '',
      },
    };
  } catch {
    return { valid: false, reason: 'invalidFormat' };
  }
}

function certificateSigningPayload(cert: Omit<LocalActivationCertificate, 'signature'>): string {
  return [
    String(cert.version),
    cert.licenseId,
    normalizeLicenseField(cert.province),
    normalizeLicenseField(cert.district),
    normalizeLicenseField(cert.schoolName),
    cert.institutionType,
    cert.levelType,
    normalizeUniqueCode(cert.uniqueCode),
    cert.expiresAt || '',
    cert.status,
    cert.activatedAt,
    cert.verificationMode,
  ].join('|');
}

export function createSignedCertificate(
  license: Pick<
    SchoolLicenseRecord,
    | 'id'
    | 'province'
    | 'district'
    | 'schoolName'
    | 'institutionType'
    | 'levelType'
    | 'uniqueCode'
    | 'adminUsername'
    | 'adminPassword'
    | 'planName'
    | 'expiresAt'
    | 'status'
  > &
    Partial<
      Pick<
        SchoolLicenseRecord,
        'referralCode' | 'referredByCode' | 'baseFeeAmount' | 'discountPercent' | 'feeAmount'
      >
    >,
  activatedAt: string,
  verificationMode: 'online' | 'offline-token',
): LocalActivationCertificate {
  const unsigned: Omit<LocalActivationCertificate, 'signature'> = {
    version: 1,
    licenseId: license.id,
    province: license.province.trim(),
    district: license.district.trim(),
    schoolName: license.schoolName.trim(),
    institutionType: license.institutionType,
    levelType: license.levelType,
    uniqueCode: normalizeUniqueCode(license.uniqueCode),
    adminUsername: license.adminUsername || 'admin',
    adminPassword: license.adminPassword || 'admin123',
    planName: license.planName || 'Standard',
    expiresAt: license.expiresAt || '',
    status: license.status,
    activatedAt,
    verificationMode,
    ...(license.referralCode ? { referralCode: license.referralCode } : {}),
    ...(license.referredByCode ? { referredByCode: license.referredByCode } : {}),
    ...(license.baseFeeAmount !== undefined ? { baseFeeAmount: license.baseFeeAmount } : {}),
    ...(license.discountPercent !== undefined ? { discountPercent: license.discountPercent } : {}),
    ...(license.feeAmount !== undefined ? { feeAmount: license.feeAmount } : {}),
  };
  const signature = sha256Hex(`${CERT_SIGNING_SECRET}|${certificateSigningPayload(unsigned)}`);
  return { ...unsigned, signature };
}

export function verifyLocalCertificateIntegrity(
  cert: LocalActivationCertificate | null | undefined,
): boolean {
  if (!cert || cert.version !== 1 || !cert.signature || !cert.licenseId) return false;
  const { signature, ...unsigned } = cert;
  const expectedSig = sha256Hex(`${CERT_SIGNING_SECRET}|${certificateSigningPayload(unsigned)}`);
  return signature === expectedSig;
}

export function isCertificateActive(
  cert: LocalActivationCertificate | null | undefined,
  todayShamsi: string,
): { active: boolean; reason?: 'missing' | 'tampered' | 'suspended' | 'expired' } {
  if (!cert) return { active: false, reason: 'missing' };
  if (!verifyLocalCertificateIntegrity(cert)) return { active: false, reason: 'tampered' };
  if (cert.status !== 'Active') {
    return { active: false, reason: cert.status === 'Expired' ? 'expired' : 'suspended' };
  }
  if (cert.expiresAt && todayShamsi && cert.expiresAt < todayShamsi) {
    return { active: false, reason: 'expired' };
  }
  return { active: true };
}

export function checkLicenseStatus(
  license: Pick<SchoolLicenseRecord, 'status' | 'expiresAt'>,
  todayShamsi: string,
): { ok: boolean; status: LicenseStatus } {
  if (license.status === 'Suspended') return { ok: false, status: 'Suspended' };
  if (license.status === 'Expired') return { ok: false, status: 'Expired' };
  if (license.expiresAt && todayShamsi && license.expiresAt < todayShamsi) {
    return { ok: false, status: 'Expired' };
  }
  return { ok: true, status: 'Active' };
}

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

/**
 * Verifies the school code typed during account creation against the registered school's
 * active certificate code (supports either the standard code e.g. KBL-8821-XP or an MKO-... offline token
 * that decodes to the exact same uniqueCode and institution identity).
 */
export function verifySchoolRegistrationCode(
  enteredCode: string,
  cert: Pick<LocalActivationCertificate, 'province' | 'district' | 'schoolName' | 'uniqueCode'> | null | undefined,
  fallbackSchoolCode?: string,
): boolean {
  const cleanEntered = enteredCode.trim();
  if (!cleanEntered) return false;

  if (cert) {
    if (normalizeUniqueCode(cleanEntered) === normalizeUniqueCode(cert.uniqueCode)) {
      return true;
    }
    if (cleanEntered.toUpperCase().startsWith('MKO-')) {
      const parsed = verifyOfflineSignedCode(
        cert.province,
        cert.district,
        cert.schoolName,
        cleanEntered,
        '',
      );
      if (parsed.valid && parsed.license) {
        return normalizeUniqueCode(parsed.license.uniqueCode) === normalizeUniqueCode(cert.uniqueCode);
      }
    }
  }

  if (fallbackSchoolCode) {
    return normalizeUniqueCode(cleanEntered) === normalizeUniqueCode(fallbackSchoolCode);
  }
  return false;
}

export function generateStaffInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 6; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  return `INV-${part}`;
}

export interface AccountSignupInput {
  enteredSchoolCode: string;
  enteredInviteCode?: string;
  expectedInviteCode?: string;
  cert: Pick<LocalActivationCertificate, 'province' | 'district' | 'schoolName' | 'uniqueCode'> | null | undefined;
  fallbackSchoolCode?: string;
  isFirstAccount: boolean;
  username: string;
  password: string;
  confirmPassword: string;
  existingUsernames: string[];
}

export type AccountSignupErrorKey =
  | 'licenseExpired'
  | 'emptySchoolCode'
  | 'invalidSchoolCode'
  | 'inviteCodeRequired'
  | 'invalidInviteCode'
  | 'shortUsername'
  | 'duplicateUsername'
  | 'shortPassword'
  | 'passwordMismatch';

export function validateAccountSignup(
  input: AccountSignupInput,
): { ok: true } | { ok: false; errorKey: AccountSignupErrorKey } {
  if (!input.enteredSchoolCode.trim()) {
    return { ok: false, errorKey: 'emptySchoolCode' };
  }

  if (!verifySchoolRegistrationCode(input.enteredSchoolCode, input.cert, input.fallbackSchoolCode)) {
    return { ok: false, errorKey: 'invalidSchoolCode' };
  }

  // Once the first Admin account has claimed the school, ordinary outsiders CANNOT self-register
  // unless the School Admin explicitly enabled a Staff Invite PIN and provided it to them.
  if (!input.isFirstAccount) {
    const expectedInvite = normalizeUniqueCode(input.expectedInviteCode || '');
    const providedInvite = normalizeUniqueCode(input.enteredInviteCode || '');
    if (!expectedInvite) {
      return { ok: false, errorKey: 'inviteCodeRequired' };
    }
    if (!providedInvite || providedInvite !== expectedInvite) {
      return { ok: false, errorKey: 'invalidInviteCode' };
    }
  }

  const uname = input.username.trim();
  if (uname.length < 3) {
    return { ok: false, errorKey: 'shortUsername' };
  }

  if (input.existingUsernames.some((u) => u.trim().toLowerCase() === uname.toLowerCase())) {
    return { ok: false, errorKey: 'duplicateUsername' };
  }

  if (input.password.length < 4) {
    return { ok: false, errorKey: 'shortPassword' };
  }

  if (input.password !== input.confirmPassword) {
    return { ok: false, errorKey: 'passwordMismatch' };
  }

  return { ok: true };
}

export type LicenseDurationPreset = 'unlimited' | '1m' | '3m' | '6m' | '1y' | 'custom';

export function durationPresetToDays(preset: LicenseDurationPreset): number | null {
  if (preset === '1m') return 30;
  if (preset === '3m') return 90;
  if (preset === '6m') return 180;
  if (preset === '1y') return 365;
  return null;
}

/**
 * Normalizes user-entered Shamsi expiry dates (e.g. "۱۴۰۵/۱۲/۲۹" -> "1405-12-29").
 * Returns empty string for empty input.
 */
export function normalizeShamsiExpiryInput(raw: string): string {
  const cleaned = normalizeDigits((raw || '').trim()).replace(/\//g, '-');
  if (!cleaned) return '';
  const match = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return cleaned;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1300 || year > 1600 || month < 1 || month > 12 || day < 1 || day > 31) {
    return cleaned;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isValidShamsiExpiryDate(value: string): boolean {
  if (!value) return true;
  const normalized = normalizeShamsiExpiryInput(value);
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return year >= 1390 && year <= 1550 && month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

/**
 * Monotonic Shamsi date guard so rolling the system clock backwards offline
 * cannot re-enable an expired license.
 */
export function computeEffectiveShamsiDate(
  systemTodayShamsi: string,
  lastSeenShamsi?: string | null,
  certActivatedAt?: string | null,
): string {
  const candidates = [systemTodayShamsi, lastSeenShamsi || '', certActivatedAt || '']
    .map((d) => normalizeShamsiExpiryInput(d))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (candidates.length === 0) return systemTodayShamsi;
  return candidates.sort()[candidates.length - 1];
}


