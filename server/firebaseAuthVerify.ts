import crypto from 'node:crypto';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CachedCerts {
  certs: Record<string, string>;
  expiresAtMs: number;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

let certCache: CachedCerts | null = null;

function parseBase64UrlJson<T>(segment: string): T | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const secs = Number(match[1]);
  return Number.isFinite(secs) && secs >= 60 ? Math.min(secs, 86400) : 3600;
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    throw new Error('CERTS_FETCH_FAILED');
  }
  const data = (await resp.json()) as Record<string, string>;
  const maxAgeMs = parseMaxAgeSeconds(resp.headers.get('cache-control')) * 1000;
  certCache = { certs: data, expiresAtMs: now + maxAgeMs };
  return data;
}

export interface VerifyTokenOptions {
  projectId: string;
  nowSeconds?: number;
  certsOverride?: Record<string, string>;
}

/**
 * Cryptographically verifies a Firebase ID token (RS256 JWT) using Google's
 * official public X.509 certificates. Requires zero IAM roles or service account keys.
 */
export async function verifyFirebaseIdToken(
  token: string,
  options: VerifyTokenOptions,
): Promise<VerifiedFirebaseUser> {
  const cleanToken = token.trim();
  const parts = cleanToken.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('INVALID_TOKEN_FORMAT');
  }

  const header = parseBase64UrlJson<{ alg?: unknown; kid?: unknown }>(parts[0]);
  const payload = parseBase64UrlJson<Record<string, unknown>>(parts[1]);
  if (!header || !payload) {
    throw new Error('INVALID_TOKEN_JSON');
  }
  if (header.alg !== 'RS256') {
    throw new Error('INVALID_TOKEN_ALG');
  }
  const kid = typeof header.kid === 'string' ? header.kid : '';
  if (!kid) {
    throw new Error('MISSING_TOKEN_KID');
  }

  const projectId = options.projectId.trim();
  if (!projectId) {
    throw new Error('MISSING_PROJECT_ID');
  }

  const nowSec = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const skew = 30;
  const exp = Number(payload.exp);
  const iat = Number(payload.iat);
  const authTime = Number(payload.auth_time);
  const aud = String(payload.aud || '');
  const iss = String(payload.iss || '');
  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';

  if (!Number.isFinite(exp) || exp <= nowSec - skew) {
    throw new Error('TOKEN_EXPIRED');
  }
  if (!Number.isFinite(iat) || iat > nowSec + skew) {
    throw new Error('INVALID_TOKEN_IAT');
  }
  if (!Number.isFinite(authTime) || authTime > nowSec + skew) {
    throw new Error('INVALID_TOKEN_AUTH_TIME');
  }
  if (aud !== projectId) {
    throw new Error('INVALID_TOKEN_AUD');
  }
  if (iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('INVALID_TOKEN_ISS');
  }
  if (!sub || sub.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(sub)) {
    throw new Error('INVALID_TOKEN_SUB');
  }

  let certPem: string | undefined;
  if (options.certsOverride) {
    certPem = options.certsOverride[kid];
  } else {
    let certs = await fetchGooglePublicCerts(false);
    certPem = certs[kid];
    if (!certPem) {
      certs = await fetchGooglePublicCerts(true);
      certPem = certs[kid];
    }
  }
  if (!certPem) {
    throw new Error('UNKNOWN_TOKEN_KID');
  }

  const signature = Buffer.from(parts[2], 'base64url');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();

  const isValid = verifier.verify(certPem, signature);
  if (!isValid) {
    throw new Error('INVALID_TOKEN_SIGNATURE');
  }

  return {
    uid: sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    name: typeof payload.name === 'string' ? payload.name : '',
    emailVerified: payload.email_verified === true,
  };
}
