import type { Context } from 'hono';
import type { AppContextEnv } from '../../../types';
import { generateId } from '../../../lib/crypto';
import { generateSixDigitCode } from '../../../lib/reset-code';
import { hashEmailOtp } from '../../../lib/job-crypto';
import { getEmailDailyQuota } from '../../../lib/email-provider';
import {
  buildEncryptedOtpJobInsert,
  processBackgroundJobs,
  pushJobToRedisOrCancel,
  type OtpJobType,
} from '../../../lib/background-jobs';
import {
  atomicGetLimit,
  enforceRateRules,
  getClientIp,
  RATE_LIMIT_POLICIES,
  rateLimitedResponse,
} from '../../../lib/rate-limit';

export const GENERIC_EMAIL_OTP_ERROR =
  'Mã xác nhận email không đúng, đã hết hạn hoặc vượt quá số lần thử.';
export const GENERIC_RESET_ERROR =
  'Thông tin tài khoản hoặc mã 6 số không đúng, đã hết hạn hoặc vượt quá số lần thử.';

export function formatEmailJobStatusMessage(status: string, lastError: string | null): string {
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

export async function enforceOtpSendLimits(
  c: Context<AppContextEnv>,
  schoolEmail: string
): Promise<Response | null> {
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
  return null;
}

export function getOptionalExecutionCtx(c: Context<AppContextEnv>) {
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
}

export async function enqueueStudentOtpEmailJob(params: {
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
