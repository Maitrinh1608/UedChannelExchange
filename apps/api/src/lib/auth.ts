import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppContextEnv, AuthUser } from '../types';
import { generateId, generateSessionToken, sha256Hex } from './crypto';
import {
  atomicClearLimit,
  atomicGetLimit,
  atomicIncrLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from './rate-limit';

export const SESSION_COOKIE_NAME = 'ued_session';
export const STUDENT_IDLE_TTL_MS = 60 * 60 * 1000; // 60 phút không thao tác
export const STUDENT_MAX_TTL_MS = 24 * 60 * 60 * 1000; // Tối đa 24 giờ
export const STAFF_IDLE_TTL_MS = 30 * 60 * 1000; // 30 phút không hoạt động
export const STAFF_MAX_TTL_MS = 8 * 60 * 60 * 1000; // Tối đa 8 giờ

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
  const ttlMs = isStaff ? STAFF_MAX_TTL_MS : STUDENT_MAX_TTL_MS;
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
  if (
    path === '/api/auth/me' ||
    path === '/api/health' ||
    path === '/api/conversations/unread-count' ||
    path === '/api/conversations'
  ) {
    return true;
  }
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
              u.phone, u.has_zalo, u.email, u.avatar_attachment_id, u.role,
              u.card_verified, u.card_verified_at, u.email_verified, u.email_verified_at,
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
        email_verified: number;
        email_verified_at: string | null;
        is_locked: number;
      }>();

    if (row) {
      const isStaff = row.role === 'admin' || row.role === 'manager';
      const maxExpired = new Date(row.session_expires_at).getTime() <= nowMs;
      const lastActiveMs = new Date(row.session_last_active_at || row.session_created_at).getTime();
      const idleTtlMs = isStaff ? STAFF_IDLE_TTL_MS : STUDENT_IDLE_TTL_MS;
      const idleExpired = nowMs - lastActiveMs > idleTtlMs;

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
          emailVerified: row.email_verified === 1,
          emailVerifiedAt: row.email_verified_at,
        };
        c.set('user', user);
        c.set('sessionId', row.session_id);

        // Chỉ gia hạn mốc không hoạt động trên các request tương tác (tránh polling/passive check tự kéo dài phiên)
        if (!isPassiveSessionCheck(c.req.path, c.req.method)) {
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

function getLoginIdKey(identifier: string): string {
  return `limit:login:id:${identifier.trim().toLowerCase()}`;
}

function getLoginIpKey(c: Context<AppContextEnv>): string {
  return `limit:login:ip:${getClientIp(c)}`;
}

export async function checkLoginRateLimit(
  c: Context<AppContextEnv>,
  identifier: string
): Promise<{ blocked: boolean; retryAfterSeconds?: number }> {
  const [idState, ipState] = await Promise.all([
    atomicGetLimit(c.env, getLoginIdKey(identifier)),
    atomicGetLimit(c.env, getLoginIpKey(c)),
  ]);

  if (idState.count >= RATE_LIMIT_POLICIES.LOGIN_ID_MAX) {
    return { blocked: true, retryAfterSeconds: idState.ttlSeconds || RATE_LIMIT_POLICIES.LOGIN_ID_WINDOW_SEC };
  }
  if (ipState.count >= RATE_LIMIT_POLICIES.LOGIN_IP_MAX) {
    return { blocked: true, retryAfterSeconds: ipState.ttlSeconds || RATE_LIMIT_POLICIES.LOGIN_IP_WINDOW_SEC };
  }
  return { blocked: false };
}

export async function recordFailedLogin(
  c: Context<AppContextEnv>,
  identifier: string
): Promise<void> {
  await Promise.all([
    atomicIncrLimit(c.env, getLoginIdKey(identifier), RATE_LIMIT_POLICIES.LOGIN_ID_WINDOW_SEC),
    atomicIncrLimit(c.env, getLoginIpKey(c), RATE_LIMIT_POLICIES.LOGIN_IP_WINDOW_SEC),
  ]);
}

export async function clearFailedLogins(
  c: Context<AppContextEnv>,
  identifier: string
): Promise<void> {
  await atomicClearLimit(c.env, getLoginIdKey(identifier));
}
