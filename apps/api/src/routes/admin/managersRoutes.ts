import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppContextEnv } from '../../types';
import { generateId, hashPassword } from '../../lib/crypto';
import { normalizeVietnameseText } from '../../lib/text';
import { issueResetCodeForUser } from '../../lib/reset-code';
import { enforceRateRules, RATE_LIMIT_POLICIES } from '../../lib/rate-limit';

const createManagerSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên cần ít nhất 2 ký tự').max(80),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._-]{3,30}$/, 'Tên đăng nhập gồm 3-30 ký tự chữ, số, ., _, -')
    .optional()
    .or(z.literal('')),
  password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự').max(128),
});

function buildManagerCodeBase(fullName: string): string {
  const slug = normalizeVietnameseText(fullName)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18);
  return `mgr-${slug || 'ued'}`;
}

const lockAccountSchema = z
  .object({
    locked: z.boolean(),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.locked && (!val.reason || val.reason.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'Khi khóa tài khoản, vui lòng nhập lý do rõ ràng (ít nhất 5 ký tự).',
      });
    }
  });

const updateManagerSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên cần ít nhất 2 ký tự').max(80),
});

const supportContactSchema = z.object({
  supportContact: z.string().trim().max(120, 'Thông tin hỗ trợ tối đa 120 ký tự'),
});

export function registerManagersRoutes(adminRoutes: Hono<AppContextEnv>) {
  adminRoutes.get('/managers', async (c) => {
    const res = await c.env.DB.prepare(
      `SELECT u.id, u.student_id, u.username, u.full_name, u.email, u.phone,
              u.is_locked, u.lock_reason, u.locked_at, u.created_at,
              lb.full_name AS locked_by_name
       FROM users u
       LEFT JOIN users lb ON lb.id = u.locked_by
       WHERE u.role = 'manager'
       ORDER BY u.created_at DESC`
    ).all<{
      id: string;
      student_id: string;
      username: string | null;
      full_name: string;
      email: string | null;
      phone: string | null;
      is_locked: number;
      lock_reason: string | null;
      locked_at: string | null;
      created_at: string;
      locked_by_name: string | null;
    }>();

    return c.json({
      managers: (res.results || []).map((r) => ({
        id: r.id,
        studentId: r.student_id,
        username: r.username,
        fullName: r.full_name,
        email: r.email,
        phone: r.phone,
        isLocked: r.is_locked === 1,
        lockReason: r.lock_reason,
        lockedAt: r.locked_at,
        lockedByName: r.locked_by_name,
        createdAt: r.created_at,
      })),
    });
  });

  adminRoutes.post('/managers', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = createManagerSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu Manager không hợp lệ.' }, 400);
    }

    const { fullName, password } = parsed.data;
    const cleanUsername = parsed.data.username?.trim() || null;

    if (cleanUsername) {
      const dupUser = await c.env.DB.prepare('SELECT id FROM users WHERE username = ?')
        .bind(cleanUsername)
        .first<{ id: string }>();
      if (dupUser) {
        return c.json({ error: 'Tên đăng nhập này đã được sử dụng.' }, 409);
      }
    }

    const id = generateId();
    const passwordHash = await hashPassword(password);
    const nowIso = new Date().toISOString();
    const baseCode = buildManagerCodeBase(fullName);

    // Tự sinh mã Manager duy nhất và xử lý trường hợp tạo đồng thời (retry khi đụng UNIQUE student_id)
    for (let attempt = 0; attempt < 8; attempt++) {
      let candidateCode: string;
      if (attempt === 0) {
        const existingBase = await c.env.DB.prepare('SELECT id FROM users WHERE student_id = ?')
          .bind(baseCode)
          .first<{ id: string }>();
        candidateCode = existingBase ? `${baseCode}-2` : baseCode;
      } else if (attempt <= 4) {
        candidateCode = `${baseCode}-${attempt + 1}`;
      } else {
        const randSuffix = crypto.randomUUID().slice(0, 4);
        candidateCode = `${baseCode}-${randSuffix}`;
      }

      try {
        await c.env.DB.prepare(
          `INSERT INTO users (
            id, student_id, username, full_name, password_hash, role, card_verified, card_verified_at,
            is_demo, is_locked, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'manager', 1, ?, 0, 0, ?, ?)`
        )
          .bind(id, candidateCode, cleanUsername, fullName, passwordHash, nowIso, nowIso, nowIso)
          .run();

        return c.json(
          {
            id,
            studentId: candidateCode,
            username: cleanUsername,
            fullName,
            message: `Đã tạo tài khoản Manager mới với mã đăng nhập ${candidateCode}.`,
          },
          201
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('UNIQUE') && msg.includes('username')) {
          return c.json({ error: 'Tên đăng nhập này đã được sử dụng.' }, 409);
        }
        if (msg.includes('UNIQUE') || msg.includes('SQLITE_CONSTRAINT')) {
          continue;
        }
        throw err;
      }
    }

    return c.json({ error: 'Không thể sinh mã Manager duy nhất lúc này. Vui lòng thử lại.' }, 409);
  });

  adminRoutes.patch('/managers/:id', async (c) => {
    const targetId = c.req.param('id');
    const target = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?')
      .bind(targetId)
      .first<{ id: string; role: string }>();
    if (!target || target.role !== 'manager') {
      return c.json({ error: 'Không tìm thấy tài khoản Manager.' }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = updateManagerSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Họ tên không hợp lệ.' }, 400);
    }

    const nowIso = new Date().toISOString();
    await c.env.DB.prepare('UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?')
      .bind(parsed.data.fullName, nowIso, targetId)
      .run();

    return c.json({ ok: true, fullName: parsed.data.fullName, message: 'Đã cập nhật họ tên Manager.' });
  });

  adminRoutes.patch('/managers/:id/lock', async (c) => {
    const admin = c.get('user')!;
    const targetId = c.req.param('id');

    const target = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?')
      .bind(targetId)
      .first<{ id: string; role: string }>();
    if (!target || target.role !== 'manager') {
      return c.json({ error: 'Không tìm thấy tài khoản Manager.' }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = lockAccountSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' }, 400);
    }

    const nowIso = new Date().toISOString();
    if (parsed.data.locked) {
      await c.env.DB.prepare(
        `UPDATE users SET is_locked = 1, lock_reason = ?, locked_by = ?, locked_at = ?, updated_at = ? WHERE id = ?`
      )
        .bind(parsed.data.reason!.trim(), admin.id, nowIso, nowIso, targetId)
        .run();
      await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetId).run();
      return c.json({ ok: true, message: 'Đã khóa tài khoản Manager và thu hồi phiên đăng nhập.' });
    }

    await c.env.DB.prepare(
      `UPDATE users SET is_locked = 0, lock_reason = NULL, locked_by = NULL, locked_at = NULL, updated_at = ? WHERE id = ?`
    )
      .bind(nowIso, targetId)
      .run();
    return c.json({ ok: true, message: 'Đã mở khóa tài khoản Manager.' });
  });

  adminRoutes.post('/managers/:id/reset-code', async (c) => {
    const admin = c.get('user')!;
    const targetId = c.req.param('id');
    const limited = await enforceRateRules(c, [
      {
        key: `limit:reset-issue:actor:${admin.id}`,
        limit: RATE_LIMIT_POLICIES.RESET_ISSUE_ACTOR_HOURLY_MAX,
        windowSeconds: 3600,
        message: 'Bạn đã cấp quá nhiều mã đặt lại trong 1 giờ. Vui lòng thử lại sau.',
      },
      {
        key: `limit:reset-issue:target:${targetId}`,
        limit: RATE_LIMIT_POLICIES.RESET_ISSUE_TARGET_HOURLY_MAX,
        windowSeconds: 3600,
        message: 'Tài khoản Manager này đã được cấp tối đa 5 mã đặt lại trong 1 giờ.',
      },
    ]);
    if (limited) return limited;

    const target = await c.env.DB.prepare('SELECT id, role FROM users WHERE id = ?')
      .bind(targetId)
      .first<{ id: string; role: string }>();
    if (!target || target.role !== 'manager') {
      return c.json({ error: 'Không tìm thấy tài khoản Manager.' }, 404);
    }

    const issued = await issueResetCodeForUser(c.env.DB, c.env, targetId, admin.id);
    return c.json({
      code: issued.code,
      expiresAt: issued.expiresAt,
      message: 'Đã cấp mã đặt lại mật khẩu 6 chữ số (hiệu lực 10 phút, dùng một lần).',
    });
  });

  adminRoutes.get('/support-contact', async (c) => {
    const row = await c.env.DB.prepare('SELECT value FROM system_settings WHERE key = ?')
      .bind('support_contact')
      .first<{ value: string }>();
    return c.json({ supportContact: row?.value || '' });
  });

  adminRoutes.put('/support-contact', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = supportContactSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' }, 400);
    }
    const nowIso = new Date().toISOString();
    await c.env.DB.prepare(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('support_contact', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
      .bind(parsed.data.supportContact, nowIso)
      .run();
    return c.json({
      ok: true,
      supportContact: parsed.data.supportContact,
      message: 'Đã lưu số hỗ trợ.',
    });
  });
}
