import type { AppDatabase } from '../types/schema';
import { todayShamsiDateTimeISO } from '../utils/date';
import { sanitizeUsersForPersistence } from './passwordSecurity';

export interface BackupEnvelope {
  format: 'MaktabPlusBackup' | 'MaktabProBackup';
  version: number;
  createdAt: string;
  encrypted: boolean;
  checksum: string;
  payload: string;
}

export function computeChecksum(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function xorCipher(input: string, key: string): string {
  if (!key) return input;
  const out: string[] = [];
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i) ^ key.charCodeAt(i % key.length);
    out.push(String.fromCharCode(code));
  }
  return out.join('');
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function serializeBackup(
  db: AppDatabase,
  options: { encrypt?: boolean; passphrase?: string; createdAt?: string } = {},
): { jsonString: string; byteSize: number } {
  const safeDb: AppDatabase = {
    ...db,
    users: sanitizeUsersForPersistence(db.users || []),
  };
  const rawJson = JSON.stringify(safeDb);
  const checksum = computeChecksum(rawJson);
  const encrypted = Boolean(options.encrypt && options.passphrase);
  const payload = encrypted
    ? toBase64Utf8(xorCipher(rawJson, options.passphrase || ''))
    : rawJson;

  const envelope: BackupEnvelope = {
    format: 'MaktabPlusBackup',
    version: 1,
    createdAt: options.createdAt || todayShamsiDateTimeISO(),
    encrypted,
    checksum,
    payload,
  };
  const jsonString = JSON.stringify(envelope, null, 2);
  const byteSize = new TextEncoder().encode(jsonString).length;
  return { jsonString, byteSize };
}

export function deserializeBackup(
  jsonString: string,
  passphrase?: string,
): { ok: true; db: AppDatabase } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonString) as BackupEnvelope;
    if (
      !parsed ||
      (parsed.format !== 'MaktabPlusBackup' && parsed.format !== 'MaktabProBackup') ||
      typeof parsed.payload !== 'string'
    ) {
      return { ok: false, error: 'INVALID_BACKUP_FORMAT' };
    }
    let rawJson = parsed.payload;
    if (parsed.encrypted) {
      if (!passphrase) return { ok: false, error: 'PASSPHRASE_REQUIRED' };
      rawJson = xorCipher(fromBase64Utf8(parsed.payload), passphrase);
    }
    const actualChecksum = computeChecksum(rawJson);
    if (actualChecksum !== parsed.checksum) {
      return { ok: false, error: parsed.encrypted ? 'INVALID_PASSPHRASE_OR_CORRUPTED' : 'CHECKSUM_MISMATCH' };
    }
    const db = JSON.parse(rawJson) as AppDatabase;
    if (!Array.isArray(db.schools) || !Array.isArray(db.students) || !Array.isArray(db.personnel)) {
      return { ok: false, error: 'INCOMPLETE_SCHEMA' };
    }
    const safeDb: AppDatabase = {
      ...db,
      users: Array.isArray(db.users) ? sanitizeUsersForPersistence(db.users) : [],
    };
    return { ok: true, db: safeDb };
  } catch {
    return { ok: false, error: 'PARSE_ERROR' };
  }
}
