import crypto from 'crypto';
import { extractVerifiedUser, type VerifiedFirebaseUser } from './firebase-auth-verify';
import type { QuotaSnapshot, TokenUsage, UserTier } from './types';

export interface RequestPrincipal {
  key: string;
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  tier: UserTier;
  cohortName?: string;
}

export interface QuotaCheckResult {
  allowed: boolean;
  status: 200 | 429;
  retryAfterSeconds: number;
  reason?: string;
  reasonAr?: string;
  snapshot: QuotaSnapshot;
}

export interface CohortInviteCode {
  code: string;
  label: string;
  maxUses: number;
  usedCount: number;
  createdAt: string;
  createdBy: string;
}

interface TierPolicy {
  label: string;
  labelAr: string;
  dailyRequests: number; // -1 unlimited
  minuteRequests: number;
  dailyTokens: number; // -1 unlimited
  maxToolCalls: number;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'sajyasser@gmail.com';
const ONE_MINUTE_MS = 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function parsePositiveInt(envVal: string | undefined, fallback: number): number {
  if (!envVal) return fallback;
  const n = Number.parseInt(envVal, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function getTierPolicy(tier: UserTier): TierPolicy {
  const guestDaily = parsePositiveInt(process.env.GUEST_DAILY_LIMIT, 3);
  const registeredDaily = parsePositiveInt(process.env.DEFAULT_USER_DAILY_LIMIT, 20);
  const cohortDaily = parsePositiveInt(process.env.SUMMER_COHORT_DAILY_LIMIT, 100);

  switch (tier) {
    case 'admin':
      return {
        label: 'Admin / Researcher',
        labelAr: 'مشرف / باحث',
        dailyRequests: -1,
        minuteRequests: 60,
        dailyTokens: -1,
        maxToolCalls: 10,
      };
    case 'cohort':
      return {
        label: 'Summer Cohort',
        labelAr: 'حساب دفعة الصيف',
        dailyRequests: cohortDaily,
        minuteRequests: 25,
        dailyTokens: 600_000,
        maxToolCalls: 10,
      };
    case 'registered':
      return {
        label: 'Registered User',
        labelAr: 'مستخدم مسجل',
        dailyRequests: registeredDaily,
        minuteRequests: 10,
        dailyTokens: 120_000,
        maxToolCalls: 8,
      };
    default:
      return {
        label: 'Guest',
        labelAr: 'زائر',
        dailyRequests: guestDaily,
        minuteRequests: 2,
        dailyTokens: 15_000,
        maxToolCalls: 6,
      };
  }
}

interface MemoryWindowEntry {
  requestTimestamps: number[];
  tokenEvents: Array<{ ts: number; tokens: number }>;
}

interface GlobalQuotaStore {
  windows: Map<string, MemoryWindowEntry>;
  cohortMembers: Map<string, { cohortName: string; grantedAt: string; via: string }>;
  adminCodes: Map<string, CohortInviteCode>;
  hmacSecret: Buffer;
}

const g = globalThis as unknown as { __ansariQuotaStore?: GlobalQuotaStore };

function getStore(): GlobalQuotaStore {
  if (!g.__ansariQuotaStore) {
    const envSecret = process.env.JWT_SECRET?.trim();
    g.__ansariQuotaStore = {
      windows: new Map(),
      cohortMembers: new Map(),
      adminCodes: new Map(),
      hmacSecret: envSecret ? Buffer.from(envSecret, 'utf8') : crypto.randomBytes(32),
    };
  }
  return g.__ansariQuotaStore;
}

function getRedisConfig(): { url: string; token: string } | null {
  const rawUrl = (process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_TOKEN || '').trim();
  if (!rawUrl || !token || !rawUrl.startsWith('https://')) {
    return null;
  }
  return { url: rawUrl.replace(/\/$/, ''), token };
}

async function runRedisPipeline(commands: Array<Array<string | number>>): Promise<unknown[] | null> {
  const cfg = getRedisConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: unknown }>;
    return data.map((entry) => entry?.result);
  } catch {
    return null;
  }
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Validates that an optional COHORT_VERIFY_WEBHOOK_URL is safe against SSRF.
 */
function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^fc|^fd|^fe80/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function checkEmailDomainCohort(email: string | null): string | null {
  if (!email) return null;
  const rawDomains = process.env.SUMMER_COHORT_DOMAINS?.trim();
  if (!rawDomains) return null;
  const parts = email.toLowerCase().split('@');
  if (parts.length !== 2) return null;
  const domain = parts[1];
  const allowed = rawDomains
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  for (const d of allowed) {
    if (domain === d || domain.endsWith(`.${d}`)) {
      return `Summer Cohort (${d})`;
    }
  }
  return null;
}

export function isAdminUser(user: VerifiedFirebaseUser | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  if (user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  const extraAdmins = (process.env.ANSARI_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return extraAdmins.includes(user.email.toLowerCase());
}

function createGuestKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
  const rawGuestId = (request.headers.get('x-ansari-guest-id') || '').replace(
    /[^a-zA-Z0-9_\-]/g,
    '',
  ).slice(0, 64);
  const hash = crypto
    .createHash('sha256')
    .update(`${ip}::${rawGuestId || 'anon'}`)
    .digest('hex')
    .slice(0, 24);
  return `guest:${hash}`;
}

/**
 * Signs a tamper-proof cohort membership token so cohort status survives restarts
 * if sent in `X-Ansari-Cohort-Token` alongside the verified Firebase ID token.
 */
export function signCohortToken(uid: string, cohortName: string): string {
  const store = getStore();
  const payload = Buffer.from(
    JSON.stringify({ uid, cohortName, iat: Date.now() }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', store.hmacSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyCohortToken(token: string | null, expectedUid: string): string | null {
  if (!token || token.length > 512) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const store = getStore();
  const expectedSig = crypto
    .createHmac('sha256', store.hmacSecret)
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeCompare(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as { uid?: string; cohortName?: string };
    if (decoded.uid === expectedUid && typeof decoded.cohortName === 'string') {
      return decoded.cohortName;
    }
    return null;
  } catch {
    return null;
  }
}

export async function resolvePrincipal(request: Request): Promise<RequestPrincipal> {
  const verifiedUser = await extractVerifiedUser(request);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return {
      key: createGuestKey(request),
      uid: null,
      email: null,
      emailVerified: false,
      tier: 'guest',
    };
  }

  if (isAdminUser(verifiedUser)) {
    return {
      key: `user:${verifiedUser.uid}`,
      uid: verifiedUser.uid,
      email: verifiedUser.email,
      emailVerified: true,
      tier: 'admin',
      cohortName: 'Admin / Researcher',
    };
  }

  const store = getStore();
  const existingCohort = store.cohortMembers.get(verifiedUser.uid);
  if (existingCohort) {
    return {
      key: `user:${verifiedUser.uid}`,
      uid: verifiedUser.uid,
      email: verifiedUser.email,
      emailVerified: true,
      tier: 'cohort',
      cohortName: existingCohort.cohortName,
    };
  }

  // Check signed cohort token header
  const cohortTokenName = verifyCohortToken(
    request.headers.get('x-ansari-cohort-token'),
    verifiedUser.uid,
  );
  if (cohortTokenName) {
    store.cohortMembers.set(verifiedUser.uid, {
      cohortName: cohortTokenName,
      grantedAt: new Date().toISOString(),
      via: 'token',
    });
    return {
      key: `user:${verifiedUser.uid}`,
      uid: verifiedUser.uid,
      email: verifiedUser.email,
      emailVerified: true,
      tier: 'cohort',
      cohortName: cohortTokenName,
    };
  }

  // Check automatic domain-based Summer Cohort membership
  const domainCohort = checkEmailDomainCohort(verifiedUser.email);
  if (domainCohort) {
    store.cohortMembers.set(verifiedUser.uid, {
      cohortName: domainCohort,
      grantedAt: new Date().toISOString(),
      via: 'domain',
    });
    return {
      key: `user:${verifiedUser.uid}`,
      uid: verifiedUser.uid,
      email: verifiedUser.email,
      emailVerified: true,
      tier: 'cohort',
      cohortName: domainCohort,
    };
  }

  return {
    key: `user:${verifiedUser.uid}`,
    uid: verifiedUser.uid,
    email: verifiedUser.email,
    emailVerified: true,
    tier: 'registered',
  };
}

function pruneMemoryEntry(entry: MemoryWindowEntry, now: number): void {
  const dayCutoff = now - ONE_DAY_MS;
  entry.requestTimestamps = entry.requestTimestamps.filter((ts) => ts > dayCutoff);
  entry.tokenEvents = entry.tokenEvents.filter((ev) => ev.ts > dayCutoff);
}

async function readSlidingWindowState(
  principalKey: string,
  now: number,
): Promise<{
  minuteUsed: number;
  dailyUsed: number;
  dailyTokensUsed: number;
  oldestMinuteTs: number | null;
  oldestDayTs: number | null;
  backend: 'redis' | 'memory';
}> {
  const reqZKey = `ansari:rl:req:${principalKey}`;
  const tokZKey = `ansari:rl:tok:${principalKey}`;
  const dayCutoff = now - ONE_DAY_MS;
  const minCutoff = now - ONE_MINUTE_MS;

  const redisResults = await runRedisPipeline([
    ['ZREMRANGEBYSCORE', reqZKey, '-inf', dayCutoff],
    ['ZCOUNT', reqZKey, minCutoff, '+inf'],
    ['ZCARD', reqZKey],
    ['ZRANGE', reqZKey, 0, 0, 'WITHSCORES'],
    ['ZREMRANGEBYSCORE', tokZKey, '-inf', dayCutoff],
    ['ZRANGE', tokZKey, 0, -1],
  ]);

  if (redisResults) {
    const minuteUsed = Number(redisResults[1] ?? 0);
    const dailyUsed = Number(redisResults[2] ?? 0);
    const oldestPair = Array.isArray(redisResults[3]) ? redisResults[3] : [];
    const oldestDayTs = oldestPair.length >= 2 ? Number(oldestPair[1]) : null;
    const tokMembers = Array.isArray(redisResults[5]) ? redisResults[5] : [];
    let dailyTokensUsed = 0;
    for (const member of tokMembers) {
      if (typeof member === 'string') {
        const parts = member.split(':');
        const val = Number(parts[1] ?? 0);
        if (Number.isFinite(val)) dailyTokensUsed += val;
      }
    }
    return {
      minuteUsed,
      dailyUsed,
      dailyTokensUsed,
      oldestMinuteTs: minuteUsed > 0 ? now - 15_000 : null,
      oldestDayTs: Number.isFinite(oldestDayTs ?? NaN) ? oldestDayTs : null,
      backend: 'redis',
    };
  }

  const store = getStore();
  let entry = store.windows.get(principalKey);
  if (!entry) {
    entry = { requestTimestamps: [], tokenEvents: [] };
    store.windows.set(principalKey, entry);
  }
  pruneMemoryEntry(entry, now);

  const minuteReqs = entry.requestTimestamps.filter((ts) => ts > minCutoff);
  const dailyTokensUsed = entry.tokenEvents.reduce((sum, ev) => sum + ev.tokens, 0);

  return {
    minuteUsed: minuteReqs.length,
    dailyUsed: entry.requestTimestamps.length,
    dailyTokensUsed,
    oldestMinuteTs: minuteReqs.length > 0 ? minuteReqs[0] : null,
    oldestDayTs: entry.requestTimestamps.length > 0 ? entry.requestTimestamps[0] : null,
    backend: 'memory',
  };
}

function buildSnapshot(
  principal: RequestPrincipal,
  state: Awaited<ReturnType<typeof readSlidingWindowState>>,
  now: number,
): QuotaSnapshot {
  const policy = getTierPolicy(principal.tier);
  const dailyRemaining =
    policy.dailyRequests < 0 ? -1 : Math.max(0, policy.dailyRequests - state.dailyUsed);
  const rawResetMs = state.oldestDayTs ? state.oldestDayTs + ONE_DAY_MS : now + ONE_DAY_MS;
  const resetMs = Number.isFinite(rawResetMs) ? rawResetMs : now + ONE_DAY_MS;

  return {
    tier: principal.tier,
    tierLabel: policy.label,
    tierLabelAr: policy.labelAr,
    dailyLimit: policy.dailyRequests,
    dailyUsed: state.dailyUsed,
    dailyRemaining,
    minuteLimit: policy.minuteRequests,
    minuteUsed: state.minuteUsed,
    dailyTokenLimit: policy.dailyTokens,
    dailyTokensUsed: state.dailyTokensUsed,
    maxToolCalls: policy.maxToolCalls,
    resetsAt: new Date(resetMs).toISOString(),
    cohortName: principal.cohortName,
    backend: state.backend,
  };
}

/**
 * Quota Interceptor: verifies Sliding Window per-minute rate limit,
 * daily request quota, and daily token budget before invoking the LLM.
 */
export async function checkQuota(principal: RequestPrincipal): Promise<QuotaCheckResult> {
  const now = Date.now();
  const policy = getTierPolicy(principal.tier);
  const state = await readSlidingWindowState(principal.key, now);
  const snapshot = buildSnapshot(principal, state, now);

  if (state.minuteUsed >= policy.minuteRequests) {
    const retryAfter = Math.max(
      5,
      Math.ceil(((state.oldestMinuteTs ?? now) + ONE_MINUTE_MS - now) / 1000),
    );
    return {
      allowed: false,
      status: 429,
      retryAfterSeconds: retryAfter,
      reason: `Too many requests right now (${policy.minuteRequests}/min limit). Please wait ${retryAfter}s and try again.`,
      reasonAr: `تجاوزت حد الطلبات في الدقيقة (${policy.minuteRequests} طلب/دقيقة). يرجى الانتظار ${retryAfter} ثانية ثم المحاولة مجدداً.`,
      snapshot,
    };
  }

  if (policy.dailyRequests >= 0 && state.dailyUsed >= policy.dailyRequests) {
    const retryAfter = Math.max(
      60,
      Math.ceil(((state.oldestDayTs ?? now) + ONE_DAY_MS - now) / 1000),
    );
    const upgradeHint =
      principal.tier === 'guest'
        ? 'Sign in with Google for 20 daily questions, or activate a Summer Cohort code for 100.'
        : 'Activate a Summer Cohort invitation code for 100 daily questions, or wait for your daily quota to reset.';
    const upgradeHintAr =
      principal.tier === 'guest'
        ? 'سجّل الدخول بحساب Google للحصول على 20 سؤالاً يومياً، أو فعّل كود دفعة الصيف للحصول على 100 سؤال.'
        : 'يمكنك تفعيل كود دفعة الصيف للحصول على 100 سؤال يومياً، أو الانتظار حتى تجديد الحصة.';
    return {
      allowed: false,
      status: 429,
      retryAfterSeconds: retryAfter,
      reason: `You reached your daily limit (${policy.dailyRequests} questions/day). ${upgradeHint}`,
      reasonAr: `وصلت إلى الحد اليومي لحصتك (${policy.dailyRequests} سؤالاً/يوم). ${upgradeHintAr}`,
      snapshot,
    };
  }

  if (policy.dailyTokens >= 0 && state.dailyTokensUsed >= policy.dailyTokens) {
    const retryAfter = Math.max(
      60,
      Math.ceil(((state.oldestDayTs ?? now) + ONE_DAY_MS - now) / 1000),
    );
    return {
      allowed: false,
      status: 429,
      retryAfterSeconds: retryAfter,
      reason: `You reached your daily token allowance (${policy.dailyTokens.toLocaleString()} tokens). Your quota will reset automatically.`,
      reasonAr: `استنفدت رصيد الرموز اليومي (${policy.dailyTokens.toLocaleString()} رمز). سيتجدد رصيدك تلقائياً قريباً.`,
      snapshot,
    };
  }

  return {
    allowed: true,
    status: 200,
    retryAfterSeconds: 0,
    snapshot,
  };
}

/**
 * Deducts 1 request and exact token usage immediately after LLM streaming completes.
 */
export async function recordQuotaUsage(
  principal: RequestPrincipal,
  usage: TokenUsage,
): Promise<QuotaSnapshot> {
  const now = Date.now();
  const safeTokens = Math.max(1, Math.min(250_000, Math.round(usage.totalTokens || 0)));
  const eventId = `${now}-${crypto.randomUUID().slice(0, 8)}`;

  const reqZKey = `ansari:rl:req:${principal.key}`;
  const tokZKey = `ansari:rl:tok:${principal.key}`;
  const redisRes = await runRedisPipeline([
    ['ZADD', reqZKey, now, eventId],
    ['EXPIRE', reqZKey, 90000],
    ['ZADD', tokZKey, now, `${eventId}:${safeTokens}`],
    ['EXPIRE', tokZKey, 90000],
  ]);

  if (!redisRes) {
    const store = getStore();
    let entry = store.windows.get(principal.key);
    if (!entry) {
      entry = { requestTimestamps: [], tokenEvents: [] };
      store.windows.set(principal.key, entry);
    }
    pruneMemoryEntry(entry, now);
    entry.requestTimestamps.push(now);
    entry.tokenEvents.push({ ts: now, tokens: safeTokens });
  }

  const updatedState = await readSlidingWindowState(principal.key, now);
  return buildSnapshot(principal, updatedState, now);
}

/**
 * Admin helper: creates a new Summer Cohort invitation code in memory.
 */
export function createAdminCohortCode(
  adminEmail: string,
  label: string,
  maxUses: number,
): CohortInviteCode {
  const store = getStore();
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const code = `SUMMER-${randomSuffix}`;
  const record: CohortInviteCode = {
    code,
    label: label.trim().slice(0, 80) || 'Summer Cohort',
    maxUses: Math.max(1, Math.min(500, Math.floor(maxUses || 50))),
    usedCount: 0,
    createdAt: new Date().toISOString(),
    createdBy: adminEmail,
  };
  store.adminCodes.set(code, record);
  return record;
}

export function listAdminCohortCodes(): CohortInviteCode[] {
  const store = getStore();
  return Array.from(store.adminCodes.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

/**
 * Redeems a Summer Cohort invitation code for an authenticated user via:
 * 1) Admin-minted invitation codes,
 * 2) Environment-configured `SUMMER_COHORT_CODES`, or
 * 3) Optional SSRF-hardened `COHORT_VERIFY_WEBHOOK_URL`.
 */
export async function redeemCohortCode(
  user: VerifiedFirebaseUser,
  rawCode: string,
): Promise<
  | { ok: true; cohortName: string; cohortToken: string }
  | { ok: false; error: string }
> {
  const normalizedCode = rawCode.trim().toUpperCase();
  if (!normalizedCode || normalizedCode.length < 4 || normalizedCode.length > 64) {
    return { ok: false, error: 'Please enter a valid cohort invitation code.' };
  }

  const store = getStore();

  // 1. Check Admin-minted codes
  const minted = store.adminCodes.get(normalizedCode);
  if (minted) {
    if (minted.usedCount >= minted.maxUses) {
      return { ok: false, error: 'This cohort invitation code has reached its redemption limit.' };
    }
    minted.usedCount += 1;
    store.cohortMembers.set(user.uid, {
      cohortName: minted.label,
      grantedAt: new Date().toISOString(),
      via: 'admin-code',
    });
    return {
      ok: true,
      cohortName: minted.label,
      cohortToken: signCohortToken(user.uid, minted.label),
    };
  }

  // 2. Check server-configured SUMMER_COHORT_CODES (timing-safe)
  const envCodes = (process.env.SUMMER_COHORT_CODES || '')
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  for (const envCode of envCodes) {
    if (timingSafeCompare(normalizedCode, envCode)) {
      const cohortName = 'Summer Cohort';
      store.cohortMembers.set(user.uid, {
        cohortName,
        grantedAt: new Date().toISOString(),
        via: 'env-code',
      });
      return {
        ok: true,
        cohortName,
        cohortToken: signCohortToken(user.uid, cohortName),
      };
    }
  }

  // 3. Optional external Cohort Verification Webhook (strictly SSRF-guarded)
  const webhookUrl = process.env.COHORT_VERIFY_WEBHOOK_URL?.trim();
  if (webhookUrl && isSafeExternalHttpsUrl(webhookUrl)) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.COHORT_VERIFY_WEBHOOK_SECRET
            ? { Authorization: `Bearer ${process.env.COHORT_VERIFY_WEBHOOK_SECRET}` }
            : {}),
        },
        body: JSON.stringify({
          uid: user.uid,
          email: user.email,
          code: normalizedCode,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          valid?: boolean;
          cohortName?: string;
        };
        if (data.valid === true) {
          const cohortName =
            typeof data.cohortName === 'string' && data.cohortName.trim()
              ? data.cohortName.trim().slice(0, 80)
              : 'Summer Cohort';
          store.cohortMembers.set(user.uid, {
            cohortName,
            grantedAt: new Date().toISOString(),
            via: 'webhook',
          });
          return {
            ok: true,
            cohortName,
            cohortToken: signCohortToken(user.uid, cohortName),
          };
        }
      }
    } catch {
      return { ok: false, error: 'Could not reach the cohort verification service right now.' };
    }
  }

  return {
    ok: false,
    error: 'Invalid or expired cohort invitation code. Ask your program coordinator for a valid code.',
  };
}
