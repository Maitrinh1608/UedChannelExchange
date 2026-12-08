import { Hono } from 'hono';
import type { AppContextEnv } from '../types';
import { generateId, hashPassword, verifyPassword } from '../lib/crypto';
import {
  checkLoginRateLimit,
  clearFailedLogins,
  createSession,
  destroySession,
  recordFailedLogin,
  requireAuth,
} from '../lib/auth';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../lib/validation';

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

  const {
    fullName,
    studentId,
    password,
    username,
    className,
    majorName,
    phone,
    hasZalo,
    email,
  } = parsed.data;

  const cleanUsername = username?.trim() || null;
  const cleanClassName = className?.trim() || null;
  const cleanMajorName = majorName?.trim() || null;
  const cleanPhone = phone?.trim() || null;
  const cleanEmail = email?.trim() || null;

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

  if (cleanUsername) {
    const existingUsername = await c.env.DB.prepare('SELECT id FROM users WHERE username = ?')
      .bind(cleanUsername)
      .first<{ id: string }>();
    if (existingUsername) {
      return c.json({ error: 'Tên đăng nhập này đã được sử dụng. Vui lòng chọn tên khác.' }, 409);
    }
  }

  const id = generateId();
  const passwordHash = await hashPassword(password);
  const nowIso = new Date().toISOString();

  // API đăng ký công khai CHỈ được tạo tài khoản role = 'student'
  try {
    await c.env.DB.prepare(
      `INSERT INTO users (
        id, student_id, username, full_name, class_name, major_name, phone, has_zalo, email,
        avatar_attachment_id, password_hash, role, card_verified, card_verified_at, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'student', 1, ?, 0, ?, ?)`
    )
      .bind(
        id,
        studentId,
        cleanUsername,
        fullName,
        cleanClassName,
        cleanMajorName,
        cleanPhone,
        hasZalo ? 1 : 0,
        cleanEmail,
        passwordHash,
        nowIso,
        nowIso,
        nowIso
      )
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return c.json({ error: 'Mã sinh viên hoặc tên đăng nhập này đã tồn tại trong hệ thống.' }, 409);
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
        username: cleanUsername,
        fullName,
        className: cleanClassName,
        majorName: cleanMajorName,
        phone: cleanPhone,
        hasZalo: Boolean(hasZalo),
        email: cleanEmail,
        avatarAttachmentId: null,
        avatarUrl: null,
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
      { error: parsed.error.issues[0]?.message || 'Vui lòng nhập đầy đủ thông tin đăng nhập và mật khẩu.' },
      400
    );
  }

  const { studentId: identifier, password } = parsed.data;

  const limit = await checkLoginRateLimit(c, identifier);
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
    `SELECT id, student_id, username, full_name, class_name, major_name, phone, has_zalo, email,
            avatar_attachment_id, password_hash, role, card_verified, card_verified_at, is_locked, lock_reason
     FROM users
     WHERE student_id = ? OR username = ?`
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
      is_locked: number;
      lock_reason: string | null;
    }>();

  if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
    await recordFailedLogin(c, identifier);
    return c.json({ error: 'Mã sinh viên / tên đăng nhập hoặc mật khẩu không đúng.' }, 401);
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
  await createSession(c, userRow.id);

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
      avatarUrl: userRow.avatar_attachment_id ? `/api/files/${userRow.avatar_attachment_id}` : null,
      role: userRow.role,
      cardVerified: userRow.card_verified === 1,
      cardVerifiedAt: userRow.card_verified_at,
    },
  });
});

authRoutes.put('/profile', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message || 'Thông tin hồ sơ chưa hợp lệ.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      400
    );
  }

  const data = parsed.data;
  const cleanUsername = data.username?.trim() || null;
  const cleanClassName = data.className?.trim() || null;
  const cleanMajorName = data.majorName?.trim() || null;
  const cleanPhone = data.phone?.trim() || null;
  const cleanEmail = data.email?.trim() || null;
  const avatarId =
    data.avatarAttachmentId !== undefined ? data.avatarAttachmentId : user.avatarAttachmentId;

  if (cleanUsername) {
    const dup = await c.env.DB.prepare('SELECT id FROM users WHERE username = ? AND id != ?')
      .bind(cleanUsername, user.id)
      .first<{ id: string }>();
    if (dup) {
      return c.json({ error: 'Tên đăng nhập này đã được người khác sử dụng.' }, 409);
    }
  }

  if (avatarId) {
    const att = await c.env.DB.prepare(
      'SELECT id, purpose, uploader_id FROM attachments WHERE id = ?'
    )
      .bind(avatarId)
      .first<{ id: string; purpose: string; uploader_id: string }>();
    if (!att || att.purpose !== 'avatar' || att.uploader_id !== user.id) {
      return c.json({ error: 'Ảnh đại diện không hợp lệ.' }, 400);
    }
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE users
     SET username = ?, full_name = ?, class_name = ?, major_name = ?,
         phone = ?, has_zalo = ?, email = ?, avatar_attachment_id = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      cleanUsername,
      data.fullName.trim(),
      cleanClassName,
      cleanMajorName,
      cleanPhone,
      data.hasZalo ? 1 : 0,
      cleanEmail,
      avatarId || null,
      nowIso,
      user.id
    )
    .run();

  return c.json({
    message: 'Đã cập nhật hồ sơ cá nhân.',
    user: {
      ...user,
      username: cleanUsername,
      fullName: data.fullName.trim(),
      className: cleanClassName,
      majorName: cleanMajorName,
      phone: cleanPhone,
      hasZalo: Boolean(data.hasZalo),
      email: cleanEmail,
      avatarAttachmentId: avatarId || null,
      avatarUrl: avatarId ? `/api/files/${avatarId}` : null,
    },
  });
});

authRoutes.put('/password', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Thông tin đổi mật khẩu chưa hợp lệ.' },
      400
    );
  }

  const row = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?')
    .bind(user.id)
    .first<{ password_hash: string }>();

  if (!row || !(await verifyPassword(parsed.data.currentPassword, row.password_hash))) {
    return c.json({ error: 'Mật khẩu hiện tại không đúng.' }, 400);
  }

  const nextHash = await hashPassword(parsed.data.newPassword);
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
    .bind(nextHash, nowIso, user.id)
    .run();

  return c.json({ message: 'Đã đổi mật khẩu thành công.' });
});

authRoutes.post('/logout', async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});
