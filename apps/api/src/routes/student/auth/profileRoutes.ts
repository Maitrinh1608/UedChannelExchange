import type { Hono } from 'hono';
import type { AppContextEnv } from '../../../types';
import { hashPassword, verifyPassword } from '../../../lib/crypto';
import { hashEmailOtp } from '../../../lib/job-crypto';
import {
  buildSchoolEmail,
  isEmailVerificationEnabled,
  isStrictSchoolEmail,
} from '../../../lib/email-provider';
import { enforceRateRules, getClientIp, RATE_LIMIT_POLICIES } from '../../../lib/rate-limit';
import { requireAuth } from '../../../lib/auth';
import {
  changePasswordSchema,
  updateProfileSchema,
  verifyProfileEmailSchema,
} from '../../../lib/validation';
import {
  enqueueStudentOtpEmailJob,
  enforceOtpSendLimits,
  GENERIC_EMAIL_OTP_ERROR,
  getOptionalExecutionCtx,
} from './authShared';

export function registerProfileRoutes(authRoutes: Hono<AppContextEnv>) {
  authRoutes.put('/profile', requireAuth, async (c) => {
    const user = c.get('user')!;
    const limited = await enforceRateRules(c, [
      {
        key: `limit:profile:${user.id}`,
        limit: RATE_LIMIT_POLICIES.WRITE_GENERAL_15M_MAX,
        windowSeconds: 15 * 60,
        message: 'Bạn cập nhật hồ sơ quá nhanh. Vui lòng thử lại sau ít phút.',
      },
    ]);
    if (limited) return limited;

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
    const cleanClassName = data.className?.trim() || null;
    const cleanMajorName = data.majorName?.trim() || null;
    const cleanPhone = data.phone?.trim() || null;
    const cleanEmail = data.email?.trim() || null;
    const avatarId =
      data.avatarAttachmentId !== undefined ? data.avatarAttachmentId : user.avatarAttachmentId;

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
       SET full_name = ?, class_name = ?, major_name = ?,
           phone = ?, has_zalo = ?, email = ?, avatar_attachment_id = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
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
    const sessionId = c.get('sessionId');
    const limited = await enforceRateRules(c, [
      {
        key: `limit:pwchange:${user.id}`,
        limit: RATE_LIMIT_POLICIES.WRITE_GENERAL_15M_MAX,
        windowSeconds: 15 * 60,
        message: 'Quá nhiều yêu cầu đổi mật khẩu. Vui lòng thử lại sau ít phút.',
      },
    ]);
    if (limited) return limited;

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
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(
        nextHash,
        nowIso,
        user.id
      ),
      ...(sessionId
        ? [
            c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').bind(
              user.id,
              sessionId
            ),
          ]
        : []),
    ]);

    return c.json({ message: 'Đã đổi mật khẩu thành công.' });
  });

  authRoutes.post('/profile/email-code', requireAuth, async (c) => {
    const user = c.get('user')!;
    if (user.role !== 'student') {
      return c.json({ error: 'Chỉ tài khoản sinh viên mới cần xác nhận email trường.' }, 403);
    }
    if (user.emailVerified) {
      return c.json({ error: 'Tài khoản này đã xác nhận email trường trước đó.' }, 400);
    }
    if (!isEmailVerificationEnabled(c.env)) {
      return c.json(
        { error: 'Chức năng gửi mã xác nhận qua email trường hiện đang tạm tắt trên hệ thống.' },
        503
      );
    }

    const studentId = user.studentId.trim();
    const schoolEmail = buildSchoolEmail(c.env, studentId);
    if (!isStrictSchoolEmail(schoolEmail)) {
      return c.json({ error: 'Mã sinh viên không phù hợp định dạng email trường.' }, 400);
    }
    const ip = getClientIp(c);

    const limited = await enforceOtpSendLimits(c, schoolEmail);
    if (limited) return limited;

    const enqueued = await enqueueStudentOtpEmailJob({
      env: c.env,
      executionCtx: getOptionalExecutionCtx(c),
      purpose: 'profile_verify',
      jobType: 'send_profile_verify_otp',
      userId: user.id,
      studentId,
      schoolEmail,
      ip,
    });

    if (!enqueued.ok) {
      return c.json({ error: enqueued.error }, 503);
    }

    return c.json(
      {
        jobId: enqueued.jobId,
        schoolEmail,
        status: enqueued.status,
        statusMessage: enqueued.statusMessage,
        expiresInMinutes: 10,
      },
      202
    );
  });

  authRoutes.post('/profile/verify-email', requireAuth, async (c) => {
    const user = c.get('user')!;
    if (user.role !== 'student') {
      return c.json({ error: 'Chỉ tài khoản sinh viên mới cần xác nhận email trường.' }, 403);
    }
    if (user.emailVerified) {
      return c.json({ error: 'Tài khoản này đã xác nhận email trường trước đó.' }, 400);
    }

    const ip = getClientIp(c);
    const limited = await enforceRateRules(c, [
      {
        key: `limit:profile-otp-verify:ip:${ip}`,
        limit: RATE_LIMIT_POLICIES.VERIFY_OTP_IP_MAX,
        windowSeconds: RATE_LIMIT_POLICIES.VERIFY_OTP_WINDOW_SEC,
        message: 'Quá nhiều lần thử xác minh mã email. Vui lòng thử lại sau ít phút.',
      },
    ]);
    if (limited) return limited;

    const body = await c.req.json().catch(() => null);
    const parsed = verifyProfileEmailSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || 'Mã xác nhận phải gồm đúng 6 chữ số.' },
        400
      );
    }

    const studentId = user.studentId.trim();
    const schoolEmail = buildSchoolEmail(c.env, studentId);
    const nowIso = new Date().toISOString();

    const codeRow = await c.env.DB.prepare(
      `SELECT id, code_hash, failed_attempts, expires_at
       FROM email_otp_codes
       WHERE purpose = 'profile_verify' AND user_id = ? AND student_id = ? AND school_email = ?
         AND used_at IS NULL AND revoked_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`
    )
      .bind(user.id, studentId, schoolEmail)
      .first<{ id: string; code_hash: string; failed_attempts: number; expires_at: string }>();

    if (!codeRow || codeRow.expires_at <= nowIso || codeRow.failed_attempts >= 5) {
      if (codeRow && codeRow.failed_attempts >= 5) {
        await c.env.DB.prepare(
          'UPDATE email_otp_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL'
        )
          .bind(nowIso, codeRow.id)
          .run();
      }
      return c.json({ error: GENERIC_EMAIL_OTP_ERROR }, 400);
    }

    const expectedHash = await hashEmailOtp(
      c.env,
      'profile_verify',
      studentId,
      codeRow.id,
      parsed.data.code
    );
    if (expectedHash !== codeRow.code_hash) {
      await c.env.DB.prepare(
        `UPDATE email_otp_codes
         SET failed_attempts = failed_attempts + 1,
             revoked_at = CASE WHEN failed_attempts + 1 >= 5 THEN ? ELSE revoked_at END
         WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND failed_attempts < 5`
      )
        .bind(nowIso, codeRow.id)
        .run();
      return c.json({ error: GENERIC_EMAIL_OTP_ERROR }, 400);
    }

    const consumeRes = await c.env.DB.prepare(
      `UPDATE email_otp_codes
       SET used_at = ?
       WHERE id = ? AND purpose = 'profile_verify' AND user_id = ? AND student_id = ?
         AND used_at IS NULL AND revoked_at IS NULL AND failed_attempts < 5`
    )
      .bind(nowIso, codeRow.id, user.id, studentId)
      .run();

    const changes = Number((consumeRes.meta as { changes?: number } | undefined)?.changes ?? 0);
    if (changes !== 1) {
      return c.json({ error: GENERIC_EMAIL_OTP_ERROR }, 409);
    }

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users
         SET email = ?, email_verified = 1, email_verified_at = ?, updated_at = ?
         WHERE id = ?`
      ).bind(schoolEmail, nowIso, nowIso, user.id),
      c.env.DB.prepare(
        `UPDATE email_otp_codes
         SET revoked_at = ?
         WHERE purpose = 'profile_verify' AND user_id = ? AND used_at IS NULL AND revoked_at IS NULL`
      ).bind(nowIso, user.id),
    ]);

    return c.json({
      message: 'Đã xác nhận email trường thành công.',
      user: {
        ...user,
        email: schoolEmail,
        emailVerified: true,
        emailVerifiedAt: nowIso,
      },
    });
  });
}
