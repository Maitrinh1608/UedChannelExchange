import type { Context, Hono } from 'hono';
import type { AppContextEnv } from '../../../types';
import { generateId, hashPassword } from '../../../lib/crypto';
import { generateSixDigitCode } from '../../../lib/reset-code';
import { hashEmailOtp } from '../../../lib/job-crypto';
import {
  buildSchoolEmail,
  isEmailVerificationEnabled,
  isStrictSchoolEmail,
} from '../../../lib/email-provider';
import {
  buildEncryptedOtpJobInsert,
  processBackgroundJobs,
  pushJobToRedisOrCancel,
} from '../../../lib/background-jobs';
import { enforceRateRules, getClientIp, RATE_LIMIT_POLICIES } from '../../../lib/rate-limit';
import { createSession } from '../../../lib/auth';
import { registerSchema, sendRegisterEmailCodeSchema } from '../../../lib/validation';
import {
  enforceOtpSendLimits,
  formatEmailJobStatusMessage,
  GENERIC_EMAIL_OTP_ERROR,
} from './authShared';

async function handleGetEmailStatus(c: Context<AppContextEnv>) {
  const jobId = c.req.param('jobId');
  const job = await c.env.DB.prepare(
    'SELECT id, status, last_error, updated_at FROM background_jobs WHERE id = ?'
  )
    .bind(jobId)
    .first<{ id: string; status: string; last_error: string | null; updated_at: string }>();

  if (!job) {
    return c.json({ error: 'Không tìm thấy trạng thái gửi email.' }, 404);
  }

  return c.json({
    jobId: job.id,
    status: job.status,
    statusMessage: formatEmailJobStatusMessage(job.status, job.last_error),
    updatedAt: job.updated_at,
  });
}

export function registerRegisterRoutes(authRoutes: Hono<AppContextEnv>) {
  authRoutes.post('/register/email-code', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = sendRegisterEmailCodeSchema.safeParse(body);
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
            'Chức năng gửi mã xác nhận qua email trường hiện đang tạm tắt trên hệ thống. Vui lòng thử lại sau.',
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

    // Không tiết lộ tài khoản đã tồn tại hay chưa trong luồng gửi mã
    const existing = await c.env.DB.prepare('SELECT id FROM users WHERE student_id = ?')
      .bind(studentId)
      .first<{ id: string }>();

    if (existing) {
      return c.json(
        {
          jobId: null,
          schoolEmail,
          status: 'queued',
          statusMessage:
            'Nếu mã sinh viên hợp lệ và chưa có tài khoản, yêu cầu gửi mã đã được tiếp nhận. Vui lòng kiểm tra hộp thư trường (kể cả Spam/Junk).',
          expiresInMinutes: 10,
        },
        202
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + 10 * 60 * 1000).toISOString();
    const codeId = generateId();
    const jobId = generateId();
    const otp = generateSixDigitCode();
    const codeHash = await hashEmailOtp(c.env, 'register', studentId, codeId, otp);

    const jobInsertStmt = await buildEncryptedOtpJobInsert(c.env.DB, c.env, {
      jobId,
      codeId,
      studentId,
      schoolEmail,
      otp,
      expiresAt,
      nowIso,
      jobType: 'send_registration_otp',
    });

    // Giao dịch nguyên tử: vô hiệu mã cũ + hủy job chờ gửi cũ + lưu mã mới + ghi outbox được mã hóa
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE registration_email_codes
         SET revoked_at = ?
         WHERE student_id = ? AND used_at IS NULL AND revoked_at IS NULL`
      ).bind(nowIso, studentId),
      c.env.DB.prepare(
        `UPDATE background_jobs
         SET status = 'cancelled', last_error = ?, updated_at = ?
         WHERE ref_id IN (SELECT id FROM registration_email_codes WHERE student_id = ?)
           AND status IN ('outbox', 'queued', 'retrying')`
      ).bind('Đã cấp mã xác nhận mới thay thế.', nowIso, studentId),
      c.env.DB.prepare(
        `INSERT INTO registration_email_codes (
          id, student_id, school_email, code_hash, failed_attempts, expires_at, request_ip, created_at
        ) VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
      ).bind(codeId, studentId, schoolEmail, codeHash, expiresAt, ip, nowIso),
      jobInsertStmt,
    ]);

    const pushed = await pushJobToRedisOrCancel(c.env, jobId, codeId, 'registration_email_codes');
    if (!pushed.queued) {
      return c.json(
        {
          error: 'Hệ thống gửi mã qua email tạm thời gián đoạn. Vui lòng thử lại sau ít phút.',
        },
        503
      );
    }

    try {
      c.executionCtx.waitUntil(processBackgroundJobs(c.env, 5));
    } catch {
      await processBackgroundJobs(c.env, 5);
    }

    const latestJob = await c.env.DB.prepare(
      'SELECT status, last_error FROM background_jobs WHERE id = ?'
    )
      .bind(jobId)
      .first<{ status: string; last_error: string | null }>();

    const status = latestJob?.status || 'queued';
    return c.json(
      {
        jobId,
        schoolEmail,
        status,
        statusMessage: formatEmailJobStatusMessage(status, latestJob?.last_error || null),
        expiresInMinutes: 10,
      },
      202
    );
  });

  authRoutes.get('/register/email-status/:jobId', handleGetEmailStatus);
  authRoutes.get('/email-status/:jobId', handleGetEmailStatus);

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
      className,
      majorName,
      phone,
      hasZalo,
      emailCode,
    } = parsed.data;

    const ip = getClientIp(c);
    const limited = await enforceRateRules(c, [
      {
        key: `limit:reg:sid:${studentId}`,
        limit: RATE_LIMIT_POLICIES.REGISTER_SID_MAX,
        windowSeconds: RATE_LIMIT_POLICIES.REGISTER_SID_WINDOW_SEC,
        message: 'Mã sinh viên này đang có quá nhiều lượt thử đăng ký. Vui lòng thử lại sau ít phút.',
      },
      {
        key: `limit:reg:ip:${ip}`,
        limit: RATE_LIMIT_POLICIES.REGISTER_IP_MAX,
        windowSeconds: RATE_LIMIT_POLICIES.REGISTER_IP_WINDOW_SEC,
        message: 'Quá nhiều lượt thử đăng ký từ kết nối hiện tại. Vui lòng thử lại sau ít phút.',
      },
    ]);
    if (limited) return limited;

    const cleanClassName = className?.trim() || null;
    const cleanMajorName = majorName?.trim() || null;
    const cleanPhone = phone?.trim() || null;
    const schoolEmail = buildSchoolEmail(c.env, studentId);
    if (!isStrictSchoolEmail(schoolEmail)) {
      return c.json({ error: 'Địa chỉ email trường không hợp lệ.' }, 400);
    }

    const nowIso = new Date().toISOString();
    const codeRow = await c.env.DB.prepare(
      `SELECT id, code_hash, failed_attempts, expires_at
       FROM registration_email_codes
       WHERE student_id = ? AND school_email = ? AND used_at IS NULL AND revoked_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`
    )
      .bind(studentId, schoolEmail)
      .first<{ id: string; code_hash: string; failed_attempts: number; expires_at: string }>();

    if (!codeRow || codeRow.expires_at <= nowIso || codeRow.failed_attempts >= 5) {
      if (codeRow && codeRow.failed_attempts >= 5) {
        await c.env.DB.prepare(
          'UPDATE registration_email_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL'
        )
          .bind(nowIso, codeRow.id)
          .run();
      }
      return c.json({ error: GENERIC_EMAIL_OTP_ERROR }, 400);
    }

    const expectedHash = await hashEmailOtp(c.env, 'register', studentId, codeRow.id, emailCode);
    if (expectedHash !== codeRow.code_hash) {
      await c.env.DB.prepare(
        `UPDATE registration_email_codes
         SET failed_attempts = failed_attempts + 1,
             revoked_at = CASE WHEN failed_attempts + 1 >= 5 THEN ? ELSE revoked_at END
         WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND failed_attempts < 5`
      )
        .bind(nowIso, codeRow.id)
        .run();
      return c.json({ error: GENERIC_EMAIL_OTP_ERROR }, 400);
    }

    const existing = await c.env.DB.prepare('SELECT id FROM users WHERE student_id = ?')
      .bind(studentId)
      .first<{ id: string }>();

    if (existing) {
      return c.json(
        {
          error:
            'Mã sinh viên này đã được đăng ký tài khoản. Vui lòng đăng nhập hoặc dùng Quên mật khẩu.',
        },
        409
      );
    }

    const id = generateId();
    const passwordHash = await hashPassword(password);

    // API đăng ký công khai CHỈ được tạo tài khoản role = 'student' và bắt buộc xác nhận email trường
    try {
      const consumeRes = await c.env.DB.prepare(
        `UPDATE registration_email_codes
         SET used_at = ?
         WHERE id = ? AND student_id = ? AND used_at IS NULL AND revoked_at IS NULL AND failed_attempts < 5`
      )
        .bind(nowIso, codeRow.id, studentId)
        .run();

      const changes = Number((consumeRes.meta as { changes?: number } | undefined)?.changes ?? 0);
      if (changes !== 1) {
        return c.json({ error: GENERIC_EMAIL_OTP_ERROR }, 409);
      }

      await c.env.DB.prepare(
        `INSERT INTO users (
          id, student_id, username, full_name, class_name, major_name, phone, has_zalo, email,
          avatar_attachment_id, password_hash, role, card_verified, card_verified_at,
          email_verified, email_verified_at, is_demo, created_at, updated_at
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL, ?, 'student', 0, NULL, 1, ?, 0, ?, ?)`
      )
        .bind(
          id,
          studentId,
          fullName,
          cleanClassName,
          cleanMajorName,
          cleanPhone,
          hasZalo ? 1 : 0,
          schoolEmail,
          passwordHash,
          nowIso,
          nowIso,
          nowIso
        )
        .run();

      await c.env.DB.prepare(
        `UPDATE registration_email_codes
         SET revoked_at = ?
         WHERE student_id = ? AND used_at IS NULL AND revoked_at IS NULL`
      )
        .bind(nowIso, studentId)
        .run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE') || msg.includes('SQLITE_CONSTRAINT')) {
        return c.json({ error: 'Mã sinh viên này đã tồn tại trong hệ thống.' }, 409);
      }
      throw err;
    }

    await createSession(c, id, 'student');

    return c.json(
      {
        message: 'Đã xác nhận email trường và tạo tài khoản thành công.',
        user: {
          id,
          studentId,
          username: null,
          fullName,
          className: cleanClassName,
          majorName: cleanMajorName,
          phone: cleanPhone,
          hasZalo: Boolean(hasZalo),
          email: schoolEmail,
          avatarAttachmentId: null,
          avatarUrl: null,
          role: 'student' as const,
          cardVerified: false,
          cardVerifiedAt: null,
          emailVerified: true,
          emailVerifiedAt: nowIso,
        },
      },
      201
    );
  });
}
