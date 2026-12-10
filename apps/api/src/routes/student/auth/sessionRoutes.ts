import type { Hono } from 'hono';
import type { AppContextEnv } from '../../../types';
import { verifyPassword } from '../../../lib/crypto';
import { RATE_LIMIT_POLICIES, rateLimitedResponse } from '../../../lib/rate-limit';
import {
  checkLoginRateLimit,
  clearFailedLogins,
  createSession,
  destroySession,
  recordFailedLogin,
} from '../../../lib/auth';
import { loginSchema } from '../../../lib/validation';

export function registerSessionRoutes(authRoutes: Hono<AppContextEnv>) {
  authRoutes.get('/me', (c) => {
    const user = c.get('user');
    return c.json({ user });
  });

  authRoutes.post('/login', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Vui lòng nhập đầy đủ thông tin đăng nhập và mật khẩu.',
        },
        400
      );
    }

    const { studentId: identifier, password } = parsed.data;

    const limit = await checkLoginRateLimit(c, identifier);
    if (limit.blocked) {
      return rateLimitedResponse(
        c,
        `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(
          (limit.retryAfterSeconds || 60) / 60
        )} phút.`,
        limit.retryAfterSeconds || RATE_LIMIT_POLICIES.LOGIN_ID_WINDOW_SEC
      );
    }

    // Sinh viên chỉ đăng nhập bằng student_id; Admin/Manager giữ hỗ trợ đăng nhập bằng student_id hoặc username
    const userRow = await c.env.DB.prepare(
      `SELECT id, student_id, username, full_name, class_name, major_name, phone, has_zalo, email,
              avatar_attachment_id, password_hash, role, card_verified, card_verified_at,
              email_verified, email_verified_at, is_locked, lock_reason
       FROM users
       WHERE student_id = ? OR (username = ? AND role != 'student')`
    )
      .bind(identifier, identifier)
      .first<{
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
        password_hash: string;
        role: 'student' | 'manager' | 'admin';
        card_verified: number;
        card_verified_at: string | null;
        email_verified: number;
        email_verified_at: string | null;
        is_locked: number;
        lock_reason: string | null;
      }>();

    if (!userRow) {
      await recordFailedLogin(c, identifier);
      return c.json({ error: 'Mã sinh viên / mã tài khoản hoặc mật khẩu không đúng.' }, 401);
    }

    if (userRow.password_hash === 'PASSWORD_RESET_REQUIRED') {
      return c.json(
        {
          error:
            'Mật khẩu của tài khoản này vừa được đặt lại bởi quản lý. Vui lòng dùng "Quên mật khẩu?" và mã 6 số để đặt mật khẩu mới trước khi đăng nhập.',
        },
        403
      );
    }

    if (!(await verifyPassword(password, userRow.password_hash))) {
      await recordFailedLogin(c, identifier);
      return c.json({ error: 'Mã sinh viên / mã tài khoản hoặc mật khẩu không đúng.' }, 401);
    }

    if (userRow.is_locked === 1) {
      return c.json(
        {
          error: userRow.lock_reason
            ? `Tài khoản của bạn đang bị khóa. Lý do: ${userRow.lock_reason}`
            : 'Tài khoản của bạn hiện đang bị khóa. Vui lòng liên hệ quản trị viên.',
        },
        403
      );
    }

    await clearFailedLogins(c, identifier);
    await createSession(c, userRow.id, userRow.role);

    return c.json({
      user: {
        id: userRow.id,
        studentId: userRow.student_id,
        username: userRow.username,
        fullName: userRow.full_name,
        className: userRow.class_name,
        majorName: userRow.major_name,
        phone: userRow.phone,
        hasZalo: userRow.has_zalo === 1,
        email: userRow.email,
        avatarAttachmentId: userRow.avatar_attachment_id,
        avatarUrl: userRow.avatar_attachment_id
          ? `/api/files/${userRow.avatar_attachment_id}`
          : null,
        role: userRow.role,
        cardVerified: userRow.card_verified === 1,
        cardVerifiedAt: userRow.card_verified_at,
        emailVerified: userRow.email_verified === 1,
        emailVerifiedAt: userRow.email_verified_at,
      },
    });
  });

  authRoutes.post('/logout', async (c) => {
    await destroySession(c);
    return c.json({ ok: true });
  });
}
