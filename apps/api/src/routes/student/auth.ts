import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppContextEnv } from '../../types';
import { generateId, generateSessionToken, hashPassword, sha256Hex, verifyPassword } from '../../lib/crypto';
import { generateSixDigitCode, hashResetCode } from '../../lib/reset-code';
import { hashEmailOtp } from '../../lib/job-crypto';
import {
  buildSchoolEmail,
  getEmailDailyQuota,
  isEmailVerificationEnabled,
  isStrictSchoolEmail,
} from '../../lib/email-provider';
import {
  buildEncryptedOtpJobInsert,
  processBackgroundJobs,
  pushJobToRedisOrCancel,
  type OtpJobType,
} from '../../lib/background-jobs';
import {
  atomicGetLimit,
  enforceRateRules,
  getClientIp,
  RATE_LIMIT_POLICIES,
  rateLimitedResponse,
} from '../../lib/rate-limit';
import {
  checkLoginRateLimit,
  clearFailedLogins,
  createSession,
  destroySession,
  recordFailedLogin,
  requireAuth,
} from '../../lib/auth';
import {
  changePasswordSchema,
  confirmForgotPasswordSchema,
  loginSchema,
  passwordPolicySchema,
  registerSchema,
  sendForgotPasswordEmailCodeSchema,
  sendRegisterEmailCodeSchema,
  updateProfileSchema,
  verifyForgotPasswordOtpSchema,
  verifyProfileEmailSchema,
} from '../../lib/validation';

export const authRoutes = new Hono<AppContextEnv>();

const GENERIC_EMAIL_OTP_ERROR =
  'Mã xác nhận email không đúng, đã hết hạn hoặc vượt quá số lần thử.';
const GENERIC_RESET_ERROR =
  'Thông tin tài khoản hoặc mã 6 số không đúng, đã hết hạn hoặc vượt quá số lần thử.';

function formatEmailJobStatusMessage(status: string, lastError: string | null): string {
  if (status === 'accepted') {
    return 'Gmail đã chấp nhận gửi email. Vui lòng kiểm tra hộp thư trường (kể cả mục Spam/Junk).';
  }
  if (status === 'failed') {
    return lastError || 'Không thể gửi email lúc này. Vui lòng thử lại sau ít phút.';
  }
  if (status === 'cancelled') {
    return 'Yêu cầu gửi mã này đã được thay thế hoặc hết hạn.';
  }
  if (status === 'processing' || status === 'retrying') {
    return 'Đang gửi mã xác nhận tới email trường...';
  }
  return 'Đã xếp hàng chờ gửi mã tới email trường.';
}

async function enqueueStudentOtpEmailJob(params: {
  env: AppContextEnv['Bindings'];
  executionCtx?: { waitUntil: (promise: Promise<unknown>) => void };
  purpose: 'forgot_password' | 'profile_verify';
  jobType: Extract<OtpJobType, 'send_forgot_password_otp' | 'send_profile_verify_otp'>;
  userId: string;
  studentId: string;
  schoolEmail: string;
  ip: string;
}): Promise<
  | { ok: true; jobId: string; status: string; statusMessage: string }
  | { ok: false; error: string }
> {
  const { env, executionCtx, purpose, jobType, userId, studentId, schoolEmail, ip } = params;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + 10 * 60 * 1000).toISOString();
  const codeId = generateId();
  const jobId = generateId();
  const otp = generateSixDigitCode();
  const codeHash = await hashEmailOtp(env, purpose, studentId, codeId, otp);

  const jobInsertStmt = await buildEncryptedOtpJobInsert(env.DB, env, {
    jobId,
    codeId,
    studentId,
    schoolEmail,
    otp,
    expiresAt,
    nowIso,
    jobType,
  });

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE email_otp_codes
       SET revoked_at = ?
       WHERE purpose = ? AND user_id = ? AND used_at IS NULL AND revoked_at IS NULL`
    ).bind(nowIso, purpose, userId),
    env.DB.prepare(
      `UPDATE background_jobs
       SET status = 'cancelled', last_error = ?, updated_at = ?
       WHERE ref_id IN (
         SELECT id FROM email_otp_codes WHERE purpose = ? AND user_id = ?
       )
         AND status IN ('outbox', 'queued', 'retrying')`
    ).bind('Đã cấp mã xác nhận mới thay thế.', nowIso, purpose, userId),
    env.DB.prepare(
      `INSERT INTO email_otp_codes (
        id, purpose, user_id, student_id, school_email, code_hash,
        failed_attempts, expires_at, request_ip, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).bind(codeId, purpose, userId, studentId, schoolEmail, codeHash, expiresAt, ip, nowIso),
    jobInsertStmt,
  ]);

  const pushed = await pushJobToRedisOrCancel(env, jobId, codeId, 'email_otp_codes');
  if (!pushed.queued) {
    return {
      ok: false,
      error: 'Hệ thống gửi mã qua email tạm thời gián đoạn. Vui lòng thử lại sau ít phút.',
    };
  }

  try {
    executionCtx?.waitUntil(processBackgroundJobs(env, 5));
    if (!executionCtx) {
      await processBackgroundJobs(env, 5);
    }
  } catch {
    await processBackgroundJobs(env, 5);
  }

  const latestJob = await env.DB.prepare(
    'SELECT status, last_error FROM background_jobs WHERE id = ?'
  )
    .bind(jobId)
    .first<{ status: string; last_error: string | null }>();

  const status = latestJob?.status || 'queued';
  return {
    ok: true,
    jobId,
    status,
    statusMessage: formatEmailJobStatusMessage(status, latestJob?.last_error || null),
  };
}

authRoutes.get('/me', (c) => {
  const user = c.get('user');
  return c.json({ user });
});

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
        error: 'Chức năng gửi mã xác nhận qua email trường hiện đang tạm tắt trên hệ thống. Vui lòng thử lại sau.',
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

  const limited = await enforceRateRules(c, [
    {
      key: `limit:otp:ip:${ip}`,
      limit: RATE_LIMIT_POLICIES.OTP_IP_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã gửi quá nhiều yêu cầu mã xác nhận. Vui lòng thử lại sau ít phút.',
    },
    {
      key: `limit:otp:cooldown:${schoolEmail}`,
      limit: 1,
      windowSeconds: RATE_LIMIT_POLICIES.OTP_COOLDOWN_SEC,
      message: 'Vui lòng chờ đủ 60 giây trước khi gửi lại mã cho email này.',
    },
    {
      key: `limit:otp:hour:${schoolEmail}`,
      limit: RATE_LIMIT_POLICIES.OTP_EMAIL_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Địa chỉ email này đã đạt tối đa 3 lượt gửi mã trong 1 giờ. Vui lòng thử lại sau.',
    },
  ]);
  if (limited) return limited;

  const todayKey = `quota:email:${new Date().toISOString().slice(0, 10)}`;
  const dailyQuota = getEmailDailyQuota(c.env);
  const quotaState = await atomicGetLimit(c.env, todayKey);
  if (quotaState.count >= dailyQuota) {
    return rateLimitedResponse(
      c,
      'Đã hết lượt gửi mã hôm nay. Vui lòng quay lại vào ngày mai.',
      quotaState.ttlSeconds || 3600
    );
  }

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
    // Môi trường test / Node không có ExecutionContext -> chạy ngay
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

  // Kiểm tra trùng mã sinh viên (giữ nguyên chuỗi, kể cả số 0 ở đầu)
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE student_id = ?')
    .bind(studentId)
    .first<{ id: string }>();

  if (existing) {
    return c.json(
      { error: 'Mã sinh viên này đã được đăng ký tài khoản. Vui lòng đăng nhập hoặc dùng Quên mật khẩu.' },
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
      avatarUrl: userRow.avatar_attachment_id ? `/api/files/${userRow.avatar_attachment_id}` : null,
      role: userRow.role,
      cardVerified: userRow.card_verified === 1,
      cardVerifiedAt: userRow.card_verified_at,
      emailVerified: userRow.email_verified === 1,
      emailVerifiedAt: userRow.email_verified_at,
    },
  });
});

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

// ─── XÁC NHẬN EMAIL TRƯỜNG TRONG HỒ SƠ (CHO TÀI KHOẢN OCR CŨ) ───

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

  const limited = await enforceRateRules(c, [
    {
      key: `limit:otp:ip:${ip}`,
      limit: RATE_LIMIT_POLICIES.OTP_IP_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã gửi quá nhiều yêu cầu mã xác nhận. Vui lòng thử lại sau ít phút.',
    },
    {
      key: `limit:otp:cooldown:${schoolEmail}`,
      limit: 1,
      windowSeconds: RATE_LIMIT_POLICIES.OTP_COOLDOWN_SEC,
      message: 'Vui lòng chờ đủ 60 giây trước khi gửi lại mã cho email này.',
    },
    {
      key: `limit:otp:hour:${schoolEmail}`,
      limit: RATE_LIMIT_POLICIES.OTP_EMAIL_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Địa chỉ email này đã đạt tối đa 3 lượt gửi mã trong 1 giờ. Vui lòng thử lại sau.',
    },
  ]);
  if (limited) return limited;

  const todayKey = `quota:email:${new Date().toISOString().slice(0, 10)}`;
  const dailyQuota = getEmailDailyQuota(c.env);
  const quotaState = await atomicGetLimit(c.env, todayKey);
  if (quotaState.count >= dailyQuota) {
    return rateLimitedResponse(
      c,
      'Đã hết lượt gửi mã hôm nay. Vui lòng quay lại vào ngày mai.',
      quotaState.ttlSeconds || 3600
    );
  }

  const enqueued = await enqueueStudentOtpEmailJob({
    env: c.env,
    executionCtx: (() => {
      try {
        return c.executionCtx;
      } catch {
        return undefined;
      }
    })(),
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

  const expectedHash = await hashEmailOtp(c.env, 'profile_verify', studentId, codeRow.id, parsed.data.code);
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

// ─── QUÊN MẬT KHẨU SINH VIÊN QUA EMAIL TRƯỜNG ───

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
        error: 'Chức năng gửi mã đặt lại mật khẩu qua email trường hiện đang tạm tắt trên hệ thống.',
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

  const limited = await enforceRateRules(c, [
    {
      key: `limit:otp:ip:${ip}`,
      limit: RATE_LIMIT_POLICIES.OTP_IP_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Bạn đã gửi quá nhiều yêu cầu mã xác nhận. Vui lòng thử lại sau ít phút.',
    },
    {
      key: `limit:otp:cooldown:${schoolEmail}`,
      limit: 1,
      windowSeconds: RATE_LIMIT_POLICIES.OTP_COOLDOWN_SEC,
      message: 'Vui lòng chờ đủ 60 giây trước khi gửi lại mã cho email này.',
    },
    {
      key: `limit:otp:hour:${schoolEmail}`,
      limit: RATE_LIMIT_POLICIES.OTP_EMAIL_HOURLY_MAX,
      windowSeconds: 3600,
      message: 'Địa chỉ email này đã đạt tối đa 3 lượt gửi mã trong 1 giờ. Vui lòng thử lại sau.',
    },
  ]);
  if (limited) return limited;

  const todayKey = `quota:email:${new Date().toISOString().slice(0, 10)}`;
  const dailyQuota = getEmailDailyQuota(c.env);
  const quotaState = await atomicGetLimit(c.env, todayKey);
  if (quotaState.count >= dailyQuota) {
    return rateLimitedResponse(
      c,
      'Đã hết lượt gửi mã hôm nay. Vui lòng quay lại vào ngày mai.',
      quotaState.ttlSeconds || 3600
    );
  }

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
    executionCtx: (() => {
      try {
        return c.executionCtx;
      } catch {
        return undefined;
      }
    })(),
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

  const expectedHash = await hashEmailOtp(c.env, 'forgot_password', studentId, codeRow.id, parsed.data.code);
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

// ─── ĐẶT LẠI MẬT KHẨU BẰNG MÃ 6 SỐ DO QUẢN TRỊ CẤP (MANAGER + CHUYỂN TIẾP TÀI KHOẢN OCR CŨ) ───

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

  // Cấp phiên ngắn hạn (5 phút) chỉ dành riêng cho bước đặt lại mật khẩu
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

authRoutes.post('/logout', async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});
