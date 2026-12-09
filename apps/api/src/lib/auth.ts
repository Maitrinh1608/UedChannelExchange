import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppContextEnv, AuthUser } from '../types';
import { generateId, generateSessionToken, sha256Hex } from './crypto';

export const SESSION_COOKIE_NAME = 'ued_session';
export const STUDENT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 ngày
export const STAFF_IDLE_TTL_MS = 30 * 60 * 1000; // 30 phút không hoạt động
export const STAFF_MAX_TTL_MS = 8 * 60 * 60 * 1000; // Tối đa 8 giờ
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 phút
const LOGIN_MAX_ATTEMPTS = 7;

function isHttpsRequest(c: Context<AppContextEnv>): boolean {
  const url = new URL(c.req.url);
  if (url.protocol === 'https:') return true;
  const proto = c.req.header('x-forwarded-proto');
  return proto === 'https';
}

export async function createSession(
  c: Context<AppContextEnv>,
  userId: string,
  role?: 'student' | 'manager' | 'admin'
): Promise<string> {
  const effectiveRole =
    role ||
    (
      await c.env.DB.prepare('SELECT role FROM users WHERE id = ?')
        .bind(userId)
        .first<{ role: 'student' | 'manager' | 'admin' }>()
    )?.role ||
    'student';

  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const sessionId = generateId();
  const now = new Date();
  const nowIso = now.toISOString();
  const isStaff = effectiveRole === 'admin' || effectiveRole === 'manager';
  const ttlMs = isStaff ? STAFF_MAX_TTL_MS : STUDENT_SESSION_TTL_SECONDS * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs);

  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, last_active_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(sessionId, userId, tokenHash, expiresAt.toISOString(), nowIso, nowIso)
    .run();

  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttpsRequest(c),
    sameSite: 'Lax',
    path: '/',
    ...(isStaff ? {} : { maxAge: STUDENT_SESSION_TTL_SECONDS }),
  });

  return sessionId;
}

export async function destroySession(c: Context<AppContextEnv>): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (token) {
    const tokenHash = await sha256Hex(token);
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();
  }

  deleteCookie(c, SESSION_COOKIE_NAME, {
    path: '/',
    secure: isHttpsRequest(c),
    sameSite: 'Lax',
  });
}

function isPassiveSessionCheck(path: string, method: string): boolean {
  if (method !== 'GET') return false;
  if (path === '/api/auth/me' || path === '/api/health') return true;
  return /^\/api\/conversations\/[^/]+\/messages$/.test(path);
}

export const attachAuthMiddleware: MiddlewareHandler<AppContextEnv> = async (c, next) => {
  c.set('user', null);
  c.set('sessionId', null);

  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (token) {
    const tokenHash = await sha256Hex(token);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const row = await c.env.DB.prepare(
      `SELECT s.id AS session_id, s.expires_at AS session_expires_at,
              s.last_active_at AS session_last_active_at, s.created_at AS session_created_at,
              u.id, u.student_id, u.username, u.full_name, u.class_name, u.major_name,
              u.phone, u.has_zalo, u.email, u.avatar_attachment_id, u.role, u.card_verified, u.card_verified_at,
              u.is_locked
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
      .bind(tokenHash)
      .first<{
        session_id: string;
        session_expires_at: string;
        session_last_active_at: string | null;
        session_created_at: string;
        id: string;
        student_id: string;
        username: string | null;
        full_name: string;
        class_name: string | null;
        major_name: string | null;
        phone: string | null;
        has_zalo: number;
        email: string | null;
        avatar_attachment_id: string | null;
        role: 'student' | 'manager' | 'admin';
        card_verified: number;
        card_verified_at: string | null;
        is_locked: number;
      }>();

    if (row) {
      const isStaff = row.role === 'admin' || row.role === 'manager';
      const maxExpired = new Date(row.session_expires_at).getTime() <= nowMs;
      const lastActiveMs = new Date(row.session_last_active_at || row.session_created_at).getTime();
      const idleExpired = isStaff && nowMs - lastActiveMs > STAFF_IDLE_TTL_MS;

      if (maxExpired || idleExpired || row.is_locked === 1) {
        await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(row.session_id).run();
        deleteCookie(c, SESSION_COOKIE_NAME, {
          path: '/',
          secure: isHttpsRequest(c),
          sameSite: 'Lax',
        });
      } else {
        const user: AuthUser = {
          id: row.id,
          studentId: row.student_id,
          username: row.username,
          fullName: row.full_name,
          className: row.class_name,
          majorName: row.major_name,
          phone: row.phone,
          hasZalo: row.has_zalo === 1,
          email: row.email,
          avatarAttachmentId: row.avatar_attachment_id,
          avatarUrl: row.avatar_attachment_id ? `/api/files/${row.avatar_attachment_id}` : null,
          role: row.role,
          cardVerified: row.card_verified === 1,
          cardVerifiedAt: row.card_verified_at,
        };
        c.set('user', user);
        c.set('sessionId', row.session_id);

        // Chỉ gia hạn mốc không hoạt động trên các request tương tác (tránh polling/passive check tự kéo dài phiên)
        if (isStaff && !isPassiveSessionCheck(c.req.path, c.req.method)) {
          await c.env.DB.prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?')
            .bind(nowIso, row.session_id)
            .run();
        }
      }
    }
  }

  await next();
};

export const requireAuth: MiddlewareHandler<AppContextEnv> = async (c, next) => {
  if (!c.get('user')) {
    return c.json({ error: 'Vui lòng đăng nhập để thực hiện thao tác này.' }, 401);
  }
  await next();
};

export const requireManager: MiddlewareHandler<AppContextEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để tiếp tục.' }, 401);
  }
  if (user.role !== 'manager') {
    return c.json({ error: 'Bạn không có quyền Manager để truy cập chức năng này.' }, 403);
  }
  await next();
};

export const requireStudent: MiddlewareHandler<AppContextEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để thực hiện thao tác này.' }, 401);
  }
  if (user.role !== 'student') {
    return c.json({ error: 'Chức năng này chỉ dành cho tài khoản sinh viên.' }, 403);
  }
  await next();
};

export const requireAdmin: MiddlewareHandler<AppContextEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để tiếp tục.' }, 401);
  }
  if (user.role !== 'admin') {
    return c.json({ error: 'Chỉ tài khoản Admin mới có quyền truy cập chức năng quản trị này.' }, 403);
  }
  await next();
};

export const requireStaff: MiddlewareHandler<AppContextEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Vui lòng đăng nhập để tiếp tục.' }, 401);
  }
  if (user.role !== 'admin' && user.role !== 'manager') {
    return c.json({ error: 'Chỉ Admin hoặc Manager mới có quyền truy cập chức năng này.' }, 403);
  }
  await next();
};

function getRateLimitKey(c: Context<AppContextEnv>, studentId: string): string {
  const ip =
    c.req.header('cf-connecting-ip') ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  return `login:${ip}:${studentId.trim()}`;
}

export async function checkLoginRateLimit(
  c: Context<AppContextEnv>,
  studentId: string
): Promise<{ blocked: boolean; retryAfterSeconds?: number }> {
  const key = getRateLimitKey(c, studentId);
  const now = Date.now();

  const row = await c.env.DB.prepare(
    'SELECT attempts, window_start, locked_until FROM login_attempts WHERE key = ?'
  )
    .bind(key)
    .first<{ attempts: number; window_start: string; locked_until: string | null }>();

  if (!row) return { blocked: false };

  if (row.locked_until) {
    const lockedUntilMs = Date.parse(row.locked_until);
    if (lockedUntilMs > now) {
      return {
        blocked: true,
        retryAfterSeconds: Math.ceil((lockedUntilMs - now) / 1000),
      };
    }
  }

  return { blocked: false };
}

export async function recordFailedLogin(
  c: Context<AppContextEnv>,
  studentId: string
): Promise<void> {
  const key = getRateLimitKey(c, studentId);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const row = await c.env.DB.prepare(
    'SELECT attempts, window_start FROM login_attempts WHERE key = ?'
  )
    .bind(key)
    .first<{ attempts: number; window_start: string }>();

  if (!row || now - Date.parse(row.window_start) > LOGIN_WINDOW_MS) {
    await c.env.DB.prepare(
      `INSERT INTO login_attempts (key, attempts, window_start, locked_until)
       VALUES (?, 1, ?, NULL)
       ON CONFLICT(key) DO UPDATE SET attempts = 1, window_start = excluded.window_start, locked_until = NULL`
    )
      .bind(key, nowIso)
      .run();
    return;
  }

  const nextAttempts = row.attempts + 1;
  const lockedUntil =
    nextAttempts >= LOGIN_MAX_ATTEMPTS
      ? new Date(now + LOGIN_WINDOW_MS).toISOString()
      : null;

  await c.env.DB.prepare(
    'UPDATE login_attempts SET attempts = ?, locked_until = ? WHERE key = ?'
  )
    .bind(nextAttempts, lockedUntil, key)
    .run();
}

export async function clearFailedLogins(
  c: Context<AppContextEnv>,
  studentId: string
): Promise<void> {
  const key = getRateLimitKey(c, studentId);
  await c.env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
}
