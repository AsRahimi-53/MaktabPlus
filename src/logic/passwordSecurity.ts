import type { UserAccount } from '../types/schema';
import { sha256Hex } from './licensing';

const HASH_PREFIX = 'sha256v1';
const HASH_ROUNDS = 2000;
const SALT_BYTES = 16;

function generateRandomSaltHex(): string {
  const bytes = new Uint8Array(SALT_BYTES);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    // Non-crypto environment fallback (never expected in modern browsers, Electron, or Node)
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function stretchSha256(plain: string, salt: string): string {
  let acc = sha256Hex(`${HASH_PREFIX}|${salt}|${plain}|0`);
  for (let i = 1; i < HASH_ROUNDS; i++) {
    acc = sha256Hex(`${salt}|${acc}|${plain}|${i}`);
  }
  return acc;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const aLen = a.length;
  const bLen = b.length;
  const maxLen = Math.max(aLen, bLen);
  let diff = aLen ^ bLen;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < aLen ? a.charCodeAt(i) : 0;
    const cb = i < bLen ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function isHashedPassword(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  const parts = value.split('$');
  return (
    parts.length === 3 &&
    parts[0] === HASH_PREFIX &&
    /^[0-9a-f]{16,64}$/i.test(parts[1]) &&
    /^[0-9a-f]{64}$/i.test(parts[2])
  );
}

export function hashPassword(plain: string, saltOverride?: string): string {
  const salt = (saltOverride && /^[0-9a-f]{16,64}$/i.test(saltOverride))
    ? saltOverride.toLowerCase()
    : generateRandomSaltHex();
  const digest = stretchSha256(plain, salt);
  return `${HASH_PREFIX}$${salt}$${digest}`;
}

export function ensureHashedPassword(value: string): string {
  if (!value) return '';
  if (isHashedPassword(value)) return value;
  return hashPassword(value);
}

export function verifyPassword(
  stored: string,
  candidate: string,
): { ok: boolean; needsUpgrade: boolean } {
  if (!stored || !candidate) {
    return { ok: false, needsUpgrade: false };
  }
  if (isHashedPassword(stored)) {
    const [, salt, expectedDigest] = stored.split('$');
    const actualDigest = stretchSha256(candidate, salt.toLowerCase());
    return {
      ok: constantTimeEqual(actualDigest, expectedDigest.toLowerCase()),
      needsUpgrade: false,
    };
  }
  // Backward compatibility for legacy plaintext accounts: auto-upgrade on successful login
  const matched = constantTimeEqual(stored, candidate);
  return {
    ok: matched,
    needsUpgrade: matched,
  };
}

export function sanitizeUsersForPersistence(users: UserAccount[]): UserAccount[] {
  if (!Array.isArray(users)) return [];
  return users.map((u) => {
    const current = typeof u.PasswordHash === 'string' ? u.PasswordHash : '';
    if (!current || isHashedPassword(current)) return u;
    return {
      ...u,
      PasswordHash: hashPassword(current),
    };
  });
}
