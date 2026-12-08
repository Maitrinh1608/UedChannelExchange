import { Hono } from 'hono';
import type { AppContextEnv } from '../types';
import { generateId, hashPassword, verifyPassword } from '../lib/crypto';
import {
  checkLoginRateLimit,
  clearFailedLogins,
  createSession,
  destroySession,
  recordFailedLogin,
} from '../lib/auth';
import { loginSchema, registerSchema } from '../lib/validation';

export const authRoutes = new Hono<AppContextEnv>();

authRoutes.get('/me', (c) => {
  const user = c.get('user');
  return c.json({ user });
});

authRoutes.post('/register', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return c.json(
      {
        error: firstIssue?.message || 'Dữ liệu đăng ký không hợp lệ.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      400
    );
  }

  const { fullName, studentId, password } = parsed.data;

  // Kiểm tra trùng mã sinh viên (giữ nguyên chuỗi, kể cả số 0 ở đầu)
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE student_id = ?')
    .bind(studentId)
    .first<{ id: string }>();

  if (existing) {
    return c.json(
      { error: 'Mã sinh viên này đã được đăng ký tài khoản. Vui lòng đăng nhập hoặc kiểm tra lại.' },
      409
    );
  }

  const id = generateId();
  const passwordHash = await hashPassword(password);
  const nowIso = new Date().toISOString();

  // API đăng ký công khai CHỈ được tạo tài khoản role = 'student'
  try {
    await c.env.DB.prepare(
      `INSERT INTO users (
        id, student_id, full_name, password_hash, role, card_verified, card_verified_at, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'student', 1, ?, 0, ?, ?)`
    )
      .bind(id, studentId, fullName, passwordHash, nowIso, nowIso, nowIso)
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return c.json({ error: 'Mã sinh viên này đã tồn tại trong hệ thống.' }, 409);
    }
    throw err;
  }

  await createSession(c, id);

  return c.json(
    {
      message: 'Đã đối chiếu thông tin thẻ và tạo tài khoản thành công.',
      user: {
        id,
        studentId,
        fullName,
        role: 'student' as const,
        cardVerified: true,
        cardVerifiedAt: nowIso,
      },
    },
    201
  );
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Vui lòng nhập đầy đủ mã sinh viên và mật khẩu.' },
      400
    );
  }

  const { studentId, password } = parsed.data;

  const limit = await checkLoginRateLimit(c, studentId);
  if (limit.blocked) {
    return c.json(
      {
        error: `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(
          (limit.retryAfterSeconds || 60) / 60
        )} phút.`,
      },
      429
    );
  }

  const userRow = await c.env.DB.prepare(
    `SELECT id, student_id, full_name, password_hash, role, card_verified, card_verified_at
     FROM users WHERE student_id = ?`
  )
    .bind(studentId)
    .first<{
      id: string;
      student_id: string;
      full_name: string;
      password_hash: string;
      role: 'student' | 'manager';
      card_verified: number;
      card_verified_at: string | null;
    }>();

  if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
    await recordFailedLogin(c, studentId);
    return c.json({ error: 'Mã sinh viên hoặc mật khẩu không đúng.' }, 401);
  }

  await clearFailedLogins(c, studentId);
  await createSession(c, userRow.id);

  return c.json({
    user: {
      id: userRow.id,
      studentId: userRow.student_id,
      fullName: userRow.full_name,
      role: userRow.role,
      cardVerified: userRow.card_verified === 1,
      cardVerifiedAt: userRow.card_verified_at,
    },
  });
});

authRoutes.post('/logout', async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});
