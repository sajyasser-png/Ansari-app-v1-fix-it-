import crypto from 'crypto';
import firebaseConfig from '@/firebase-applet-config.json';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;

function base64UrlToBuffer(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function parseJsonBase64Url<T>(segment: string): T | null {
  try {
    return JSON.parse(base64UrlToBuffer(segment).toString('utf8')) as T;
  } catch {
    return null;
  }
}

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  try {
    const res = await fetch(GOOGLE_CERTS_URL, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      return certCache?.certs || {};
    }

    const certs = (await res.json()) as Record<string, string>;
    const cacheControl = res.headers.get('cache-control') || '';
    const match = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = match ? Math.max(60, Math.min(86400, Number(match[1]))) : 3600;

    certCache = {
      certs,
      expiresAt: now + maxAgeSec * 1000,
    };
    return certs;
  } catch {
    return certCache?.certs || {};
  }
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256 JWT) against
 * Google's official public X.509 certificates without requiring Admin SDK IAM.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || idToken.length > 8192) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSig] = parts;
  const header = parseJsonBase64Url<{ alg?: string; kid?: string }>(encodedHeader);
  const payload = parseJsonBase64Url<{
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  }>(encodedPayload);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const projectId = firebaseConfig.projectId;
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.iss !== expectedIssuer || payload.aud !== projectId) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    return null;
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null;

  let certs = await getGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) return null;

  const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8');
  const signature = base64UrlToBuffer(encodedSig);

  const isValid = crypto.verify('RSA-SHA256', signingInput, certPem, signature);
  if (!isValid) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : null,
  };
}

/**
 * Extracts and verifies a Bearer Firebase ID token from a NextRequest/Request.
 */
export async function extractVerifiedUser(
  request: Request,
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = request.headers.get('authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    return await verifyFirebaseIdToken(match[1].trim());
  } catch {
    return null;
  }
}
