import type { Context } from 'hono';
import type { AppContextEnv, Env } from '../types';
import { isRedisConfigured, redisDel, redisGetInt, redisIncrWithTtl } from './redis';

export function getClientIp(c: Context<AppContextEnv>): string {
  return (
    c.req.header('cf-connecting-ip')?.trim() ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

async function d1IncrWithTtl(
  db: D1Database,
  key: string,
  ttlSeconds: number
): Promise<{ count: number; ttlSeconds: number }> {
  const nowMs = Date.now();
  const nextResetAtMs = nowMs + ttlSeconds * 1000;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, count, reset_at_ms)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at_ms <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at_ms = CASE WHEN rate_limits.reset_at_ms <= ? THEN excluded.reset_at_ms ELSE rate_limits.reset_at_ms END
       RETURNING count, reset_at_ms`
    )
    .bind(key, nextResetAtMs, nowMs, nowMs)
    .first<{ count: number; reset_at_ms: number }>();

  const count = row?.count ?? 1;
  const remainingSec = Math.max(1, Math.ceil(((row?.reset_at_ms ?? nextResetAtMs) - nowMs) / 1000));
  return { count, ttlSeconds: remainingSec };
}

async function d1GetCount(
  db: D1Database,
  key: string
): Promise<{ count: number; ttlSeconds: number }> {
  const nowMs = Date.now();
  const row = await db
    .prepare('SELECT count, reset_at_ms FROM rate_limits WHERE key = ?')
    .bind(key)
    .first<{ count: number; reset_at_ms: number }>();

  if (!row || row.reset_at_ms <= nowMs) {
    return { count: 0, ttlSeconds: 0 };
  }
  return {
    count: row.count,
    ttlSeconds: Math.max(1, Math.ceil((row.reset_at_ms - nowMs) / 1000)),
  };
}

async function d1DelKey(db: D1Database, key: string): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
}

export async function atomicIncrLimit(
  env: Env,
  key: string,
  ttlSeconds: number
): Promise<{ count: number; ttlSeconds: number; backend: 'redis' | 'd1' }> {
  if (isRedisConfigured(env)) {
    try {
      const res = await redisIncrWithTtl(env, key, ttlSeconds);
      return { ...res, backend: 'redis' };
    } catch (err) {
      console.warn(
        `[rate-limit] Redis error, falling back to D1 atomic counter: ${err instanceof Error ? err.message : 'unknown'}`
      );
    }
  }
  const d1Res = await d1IncrWithTtl(env.DB, key, ttlSeconds);
  return { ...d1Res, backend: 'd1' };
}

export async function atomicGetLimit(
  env: Env,
  key: string
): Promise<{ count: number; ttlSeconds: number }> {
  if (isRedisConfigured(env)) {
    try {
      const r = await redisGetInt(env, key);
      return { count: r.value, ttlSeconds: r.ttlSeconds };
    } catch {
      // Fallback to D1
    }
  }
  return d1GetCount(env.DB, key);
}

export async function atomicClearLimit(env: Env, key: string): Promise<void> {
  if (isRedisConfigured(env)) {
    try {
      await redisDel(env, key);
    } catch {
      // Ignore Redis error when clearing
    }
  }
  await d1DelKey(env.DB, key);
}

export function rateLimitedResponse(
  c: Context<AppContextEnv>,
  message: string,
  retryAfterSeconds: number
): Response {
  const retry = Math.max(1, Math.ceil(retryAfterSeconds));
  c.header('Retry-After', String(retry));
  return c.json({ error: message, retryAfterSeconds: retry }, 429);
}

export interface RateRule {
  key: string;
  limit: number;
  windowSeconds: number;
  message: string;
}

export async function enforceRateRules(
  c: Context<AppContextEnv>,
  rules: RateRule[]
): Promise<Response | null> {
  for (const rule of rules) {
    const res = await atomicIncrLimit(c.env, rule.key, rule.windowSeconds);
    if (res.count > rule.limit) {
      console.warn(`[rate-limit] Blocked key=${rule.key.split(':').slice(0, 3).join(':')} count=${res.count}`);
      return rateLimitedResponse(c, rule.message, res.ttlSeconds);
    }
  }
  return null;
}

export const RATE_LIMIT_POLICIES = {
  LOGIN_ID_MAX: 5,
  LOGIN_ID_WINDOW_SEC: 15 * 60,
  LOGIN_IP_MAX: 30,
  LOGIN_IP_WINDOW_SEC: 15 * 60,
  REGISTER_SID_MAX: 10,
  REGISTER_SID_WINDOW_SEC: 15 * 60,
  REGISTER_IP_MAX: 25,
  REGISTER_IP_WINDOW_SEC: 15 * 60,
  OTP_COOLDOWN_SEC: 60,
  OTP_EMAIL_HOURLY_MAX: 3,
  OTP_IP_HOURLY_MAX: 15,
  VERIFY_OTP_IP_MAX: 20,
  VERIFY_OTP_WINDOW_SEC: 15 * 60,
  LISTING_CREATE_HOURLY_MAX: 5,
  CHAT_MESSAGE_MINUTE_MAX: 30,
  CONVERSATION_CREATE_HOURLY_MAX: 20,
  FILE_UPLOAD_HOURLY_MAX: 20,
  REPORT_CREATE_HOURLY_MAX: 5,
  WRITE_GENERAL_15M_MAX: 30,
  RESET_ISSUE_TARGET_HOURLY_MAX: 5,
  RESET_ISSUE_ACTOR_HOURLY_MAX: 20,
} as const;
