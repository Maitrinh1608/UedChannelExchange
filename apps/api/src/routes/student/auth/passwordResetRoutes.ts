import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppContextEnv } from '../../../types';
import { generateId, generateSessionToken, hashPassword, sha256Hex } from '../../../lib/crypto';
import { hashResetCode } from '../../../lib/reset-code';
import { hashEmailOtp } from '../../../lib/job-crypto';
import {
  buildSchoolEmail,
  isEmailVerificationEnabled,
  isStrictSchoolEmail,
} from '../../../lib/email-provider';
import { enforceRateRules, getClientIp, RATE_LIMIT_POLICIES } from '../../../lib/rate-limit';
import {
  confirmForgotPasswordSchema,
  passwordPolicySchema,
  sendForgotPasswordEmailCodeSchema,
  verifyForgotPasswordOtpSchema,
} from '../../../lib/validation';
import {
  enqueueStudentOtpEmailJob,
  enforceOtpSendLimits,
  GENERIC_EMAIL_OTP_ERROR,
  GENERIC_RESET_ERROR,
  getOptionalExecutionCtx,
} from './authShared';

const verifyResetCodeSchema = z.object({
  identifier: z.string().trim().min(1, 'Vui lòng nhập mã sinh viên hoặc mã tài khoản').max(40),
  code: z.string().trim().regex(/^\d{6}$/, 'Mã đặt lại phải gồm đúng 6 chữ số'),
});

const confirmResetPasswordSchema = z
  .object({
    resetToken: z.string().trim().min(16, 'Phiên đặt lại mật khẩu không hợp lệ'),
    newPassword: passwordPolicySchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Xác nhận mật khẩu mới không khớp',
    path: ['confirmPassword'],
  });

export function registerPasswordResetRoutes(authRoutes: Hono<AppContextEnv>) {
  authRoutes.post('/forgot-password/email-code', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = sendForgotPasswordEmailCodeSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || 'Mã sinh viên không hợp lệ.' },
        400
      );
    }

    if (!isEmailVerificationEnabled(c.env)) {
      return c.json(
        {
          error:
            'Chức năng gửi mã đặt lại mật khẩu qua email trường hiện đang tạm tắt trên hệ thống.',
        },
        503
      );
    }

    const studentId = parsed.data.studentId.trim();
    const schoolEmail = buildSchoolEmail(c.env, studentId);
    if (!isStrictSchoolEmail(schoolEmail)) {
      return c.json({ error: 'Địa chỉ email trường không hợp lệ.' }, 400);
    }
    const ip = getClientIp(c);

    const limited = await enforceOtpSendLimits(c, schoolEmail);
    if (limited) return limited;

    const userRow = await c.env.DB.prepare(
      'SELECT id, role, email_verified FROM users WHERE student_id = ?'
    )
      .bind(studentId)
      .first<{ id: string; role: string; email_verified: number }>();

    // Không tiết lộ tài khoản tồn tại hay chưa xác nhận email
    if (!userRow || userRow.role !== 'student' || userRow.email_verified !== 1) {
      return c.json(
        {
          jobId: null,
          schoolEmail,
          status: 'queued',
          statusMessage:
            'Nếu mã sinh viên hợp lệ và đã xác nhận email trường, yêu cầu gửi mã đặt lại mật khẩu đã được tiếp nhận. Vui lòng kiểm tra hộp thư trường (kể cả Spam/Junk).',
          expiresInMinutes: 10,
        },
        202
      );
    }

    const enqueued = await enqueueStudentOtpEmailJob({
      env: c.env,
      executionCtx: getOptionalExecutionCtx(c),
      purpose: 'forgot_password',
      jobType: 'send_forgot_password_otp',
      userId: userRow.id,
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

  authRoutes.post('/forgot-password/verify', async (c) => {
    const ip = getClientIp(c);
    const limited = await enforceRateRules(c, [
      {
        key: `limit:forgot-verify:ip:${ip}`,
        limit: RATE_LIMIT_POLICIES.VERIFY_OTP_IP_MAX,
        windowSeconds: RATE_LIMIT_POLICIES.VERIFY_OTP_WINDOW_SEC,
        message: 'Quá nhiều lần thử xác minh mã đặt lại mật khẩu. Vui lòng thử lại sau ít phút.',
      },
    ]);
    if (limited) return limited;

    const body = await c.req.json().catch(() => null);
    const parsed = verifyForgotPasswordOtpSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || GENERIC_EMAIL_OTP_ERROR },
        400
      );
    }

    const studentId = parsed.data.studentId.trim();
    const schoolEmail = buildSchoolEmail(c.env, studentId);
    const userRow = await c.env.DB.prepare(
      'SELECT id, role, email_verified FROM users WHERE student_id = ?'
    )
      .bind(studentId)
      .first<{ id: string; role: string; email_verified: number }>();

    if (!userRow || userRow.role !== 'student' || userRow.email_verified !== 1) {
      return c.json({ error: GENERIC_EMAIL_OTP_ERROR }, 400);
    }

    const codeRow = await c.env.DB.prepare(
      `SELECT id, code_hash, failed_attempts, expires_at
       FROM email_otp_codes
       WHERE purpose = 'forgot_password' AND user_id = ? AND student_id = ? AND school_email = ?
         AND used_at IS NULL AND revoked_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`
    )
      .bind(userRow.id, studentId, schoolEmail)
      .first<{ id: string; code_hash: string; failed_attempts: number; expires_at: string }>();

    const nowIso = new Date().toISOString();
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
      'forgot_password',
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

    const resetToken = generateSessionToken();
    const tokenHash = await sha256Hex(resetToken);
    const tokenExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    await c.env.DB.prepare(
      `INSERT INTO email_otp_reset_tokens (id, user_id, code_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(generateId(), userRow.id, codeRow.id, tokenHash, tokenExpiresAt, nowIso)
      .run();

    return c.json({ resetToken });
  });

  authRoutes.post('/forgot-password/confirm', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = confirmForgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || 'Dữ liệu đặt lại mật khẩu không hợp lệ.' },
        400
      );
    }

    const tokenHash = await sha256Hex(parsed.data.resetToken);
    const nowIso = new Date().toISOString();

    const tokenRow = await c.env.DB.prepare(
      `SELECT t.id AS token_id, t.user_id, t.code_id, t.expires_at,
              c.used_at AS code_used_at, c.revoked_at AS code_revoked_at, c.purpose AS code_purpose
       FROM email_otp_reset_tokens t
       JOIN email_otp_codes c ON c.id = t.code_id
       WHERE t.token_hash = ? AND t.used_at IS NULL`
    )
      .bind(tokenHash)
      .first<{
        token_id: string;
        user_id: string;
        code_id: string;
        expires_at: string;
        code_used_at: string | null;
        code_revoked_at: string | null;
        code_purpose: string;
      }>();

    if (
      !tokenRow ||
      tokenRow.code_purpose !== 'forgot_password' ||
      tokenRow.expires_at <= nowIso ||
      tokenRow.code_used_at !== null ||
      tokenRow.code_revoked_at !== null
    ) {
      return c.json(
        { error: 'Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng thực hiện lại.' },
        400
      );
    }

    const nextHash = await hashPassword(parsed.data.newPassword);

    const consumeToken = await c.env.DB.prepare(
      'UPDATE email_otp_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL'
    )
      .bind(nowIso, tokenRow.token_id)
      .run();
    const tokenChanges = Number((consumeToken.meta as { changes?: number } | undefined)?.changes ?? 0);
    if (tokenChanges !== 1) {
      return c.json(
        { error: 'Phiên đặt lại mật khẩu đã được sử dụng. Vui lòng thực hiện lại.' },
        409
      );
    }

    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(
        nextHash,
        nowIso,
        tokenRow.user_id
      ),
      c.env.DB.prepare(
        'UPDATE email_otp_codes SET used_at = ? WHERE id = ? AND used_at IS NULL'
      ).bind(nowIso, tokenRow.code_id),
      c.env.DB.prepare(
        `UPDATE email_otp_codes
         SET revoked_at = ?
         WHERE user_id = ? AND purpose = 'forgot_password' AND used_at IS NULL AND revoked_at IS NULL`
      ).bind(nowIso, tokenRow.user_id),
      c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(tokenRow.user_id),
    ]);

    return c.json({
      message: 'Đã đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.',
    });
  });

  // Đặt lại mật khẩu bằng mã 6 số do Quản trị cấp (Manager + chuyển tiếp tài khoản OCR cũ)
  authRoutes.post('/reset-password/verify', async (c) => {
    const ip = getClientIp(c);
    const limited = await enforceRateRules(c, [
      {
        key: `limit:reset-verify:ip:${ip}`,
        limit: RATE_LIMIT_POLICIES.VERIFY_OTP_IP_MAX,
        windowSeconds: RATE_LIMIT_POLICIES.VERIFY_OTP_WINDOW_SEC,
        message: 'Quá nhiều lần thử xác minh mã đặt lại mật khẩu. Vui lòng thử lại sau ít phút.',
      },
    ]);
    if (limited) return limited;

    const body = await c.req.json().catch(() => null);
    const parsed = verifyResetCodeSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || GENERIC_RESET_ERROR }, 400);
    }

    const { identifier, code } = parsed.data;
    const userRow = await c.env.DB.prepare(
      `SELECT id, role, email_verified FROM users WHERE student_id = ? OR (username = ? AND role != 'student')`
    )
      .bind(identifier, identifier)
      .first<{ id: string; role: string; email_verified: number }>();

    const allowLegacyStudent =
      userRow?.role === 'student' &&
      userRow.email_verified === 0 &&
      c.env.LEGACY_STUDENT_RESET_ENABLED === 'true';

    if (!userRow || userRow.role === 'admin' || (userRow.role === 'student' && !allowLegacyStudent)) {
      return c.json({ error: GENERIC_RESET_ERROR }, 400);
    }

    const codeRow = await c.env.DB.prepare(
      `SELECT id, code_hash, failed_attempts, expires_at
       FROM password_reset_codes
       WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`
    )
      .bind(userRow.id)
      .first<{ id: string; code_hash: string; failed_attempts: number; expires_at: string }>();

    const nowIso = new Date().toISOString();
    if (!codeRow || codeRow.expires_at <= nowIso || codeRow.failed_attempts >= 5) {
      if (codeRow && codeRow.failed_attempts >= 5) {
        await c.env.DB.prepare(
          'UPDATE password_reset_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL'
        )
          .bind(nowIso, codeRow.id)
          .run();
      }
      return c.json({ error: GENERIC_RESET_ERROR }, 400);
    }

    const expectedHash = await hashResetCode(c.env, userRow.id, codeRow.id, code);
    if (expectedHash !== codeRow.code_hash) {
      await c.env.DB.prepare(
        `UPDATE password_reset_codes
         SET failed_attempts = failed_attempts + 1,
             revoked_at = CASE WHEN failed_attempts + 1 >= 5 THEN ? ELSE revoked_at END
         WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND failed_attempts < 5`
      )
        .bind(nowIso, codeRow.id)
        .run();
      return c.json({ error: GENERIC_RESET_ERROR }, 400);
    }

    const resetToken = generateSessionToken();
    const tokenHash = await sha256Hex(resetToken);
    const tokenExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    await c.env.DB.prepare(
      `INSERT INTO password_reset_tokens (id, user_id, code_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(generateId(), userRow.id, codeRow.id, tokenHash, tokenExpiresAt, nowIso)
      .run();

    return c.json({ resetToken });
  });

  authRoutes.post('/reset-password/confirm', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = confirmResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || 'Dữ liệu đặt lại mật khẩu không hợp lệ.' },
        400
      );
    }

    const tokenHash = await sha256Hex(parsed.data.resetToken);
    const nowIso = new Date().toISOString();

    const tokenRow = await c.env.DB.prepare(
      `SELECT t.id AS token_id, t.user_id, t.code_id, t.expires_at,
              c.used_at AS code_used_at, c.revoked_at AS code_revoked_at
       FROM password_reset_tokens t
       JOIN password_reset_codes c ON c.id = t.code_id
       WHERE t.token_hash = ? AND t.used_at IS NULL`
    )
      .bind(tokenHash)
      .first<{
        token_id: string;
        user_id: string;
        code_id: string;
        expires_at: string;
        code_used_at: string | null;
        code_revoked_at: string | null;
      }>();

    if (
      !tokenRow ||
      tokenRow.expires_at <= nowIso ||
      tokenRow.code_used_at !== null ||
      tokenRow.code_revoked_at !== null
    ) {
      return c.json(
        { error: 'Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng thực hiện lại.' },
        400
      );
    }

    const nextHash = await hashPassword(parsed.data.newPassword);

    const consumeToken = await c.env.DB.prepare(
      'UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL'
    )
      .bind(nowIso, tokenRow.token_id)
      .run();
    const tokenChanges = Number((consumeToken.meta as { changes?: number } | undefined)?.changes ?? 0);
    if (tokenChanges !== 1) {
      return c.json(
        { error: 'Phiên đặt lại mật khẩu đã được sử dụng. Vui lòng thực hiện lại.' },
        409
      );
    }

    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(
        nextHash,
        nowIso,
        tokenRow.user_id
      ),
      c.env.DB.prepare(
        'UPDATE password_reset_codes SET used_at = ? WHERE id = ? AND used_at IS NULL'
      ).bind(nowIso, tokenRow.code_id),
      c.env.DB.prepare(
        `UPDATE password_reset_codes SET revoked_at = ? WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL`
      ).bind(nowIso, tokenRow.user_id),
      c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(tokenRow.user_id),
    ]);

    return c.json({
      message: 'Đã đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.',
    });
  });
}
