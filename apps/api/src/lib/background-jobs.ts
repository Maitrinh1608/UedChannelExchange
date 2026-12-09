import type { Env } from '../types';
import { generateId } from './crypto';
import { getEmailDailyQuota, sendOtpEmail } from './email-provider';
import { decryptJobPayload, encryptJobPayload, type EmailOtpPurpose } from './job-crypto';
import { atomicIncrLimit } from './rate-limit';
import {
  isRedisConfigured,
  redisAcquireLock,
  redisPopJob,
  redisPushJob,
  redisReleaseLock,
} from './redis';

const QUEUE_KEY = 'queue:ued:background_jobs';

export type OtpJobType =
  | 'send_registration_otp'
  | 'send_forgot_password_otp'
  | 'send_profile_verify_otp';

const JOB_TYPE_META: Record<
  OtpJobType,
  { purpose: EmailOtpPurpose; table: 'registration_email_codes' | 'email_otp_codes'; dedupePrefix: string }
> = {
  send_registration_otp: {
    purpose: 'register',
    table: 'registration_email_codes',
    dedupePrefix: 'reg-otp',
  },
  send_forgot_password_otp: {
    purpose: 'forgot_password',
    table: 'email_otp_codes',
    dedupePrefix: 'forgot-otp',
  },
  send_profile_verify_otp: {
    purpose: 'profile_verify',
    table: 'email_otp_codes',
    dedupePrefix: 'profile-otp',
  },
};

export interface OtpJobPayload {
  codeId: string;
  studentId: string;
  schoolEmail: string;
  otp: string;
  purpose?: EmailOtpPurpose;
}

interface BackgroundJobRow {
  id: string;
  job_type: string;
  dedupe_key: string;
  ref_id: string | null;
  encrypted_payload: string;
  status: 'outbox' | 'queued' | 'processing' | 'accepted' | 'retrying' | 'failed' | 'cancelled';
  attempts: number;
  max_attempts: number;
  next_attempt_at: string;
  expires_at: string;
  provider_message_id: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export async function buildEncryptedOtpJobInsert(
  db: D1Database,
  env: Env,
  params: {
    jobId: string;
    codeId: string;
    studentId: string;
    schoolEmail: string;
    otp: string;
    expiresAt: string;
    nowIso: string;
    jobType?: OtpJobType;
  }
) {
  const jobType: OtpJobType = params.jobType || 'send_registration_otp';
  const meta = JOB_TYPE_META[jobType];

  const encryptedPayload = await encryptJobPayload(env, {
    codeId: params.codeId,
    studentId: params.studentId,
    schoolEmail: params.schoolEmail,
    otp: params.otp,
    purpose: meta.purpose,
  } satisfies OtpJobPayload);

  const dedupeKey = `${meta.dedupePrefix}:${params.codeId}`;
  return db
    .prepare(
      `INSERT INTO background_jobs (
        id, job_type, dedupe_key, ref_id, encrypted_payload, status,
        attempts, max_attempts, next_attempt_at, expires_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'outbox', 0, 3, ?, ?, ?, ?)`
    )
    .bind(
      params.jobId,
      jobType,
      dedupeKey,
      params.codeId,
      encryptedPayload,
      params.nowIso,
      params.expiresAt,
      params.nowIso,
      params.nowIso
    );
}

export async function pushJobToRedisOrCancel(
  env: Env,
  jobId: string,
  codeId: string,
  codeTable: 'registration_email_codes' | 'email_otp_codes' = 'registration_email_codes'
): Promise<{ queued: boolean }> {
  const nowIso = new Date().toISOString();
  const revokeSql =
    codeTable === 'email_otp_codes'
      ? `UPDATE email_otp_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`
      : `UPDATE registration_email_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`;

  if (!isRedisConfigured(env)) {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`
      ).bind('Hàng chờ Redis chưa khả dụng.', nowIso, jobId),
      env.DB.prepare(revokeSql).bind(nowIso, codeId),
    ]);
    return { queued: false };
  }

  try {
    await redisPushJob(env, QUEUE_KEY, jobId);
    await env.DB.prepare(
      `UPDATE background_jobs SET status = 'queued', updated_at = ? WHERE id = ? AND status = 'outbox'`
    )
      .bind(nowIso, jobId)
      .run();
    return { queued: true };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'Không thể xếp hàng gửi email vào Redis.';
    // Hủy mã chờ gửi ngay nếu đẩy hàng chờ Redis lỗi để không phát sinh gửi dồn khi phục hồi
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`
      ).bind(errMsg, nowIso, jobId),
      env.DB.prepare(revokeSql).bind(nowIso, codeId),
    ]);
    console.warn(`[queue] Push failed for job=${jobId}, code cancelled: ${errMsg}`);
    return { queued: false };
  }
}

async function processSingleJob(
  env: Env,
  jobId: string
): Promise<'accepted' | 'retrying' | 'failed' | 'cancelled' | 'skipped'> {
  const ownerToken = generateId();
  const lockKey = `lock:job:${jobId}`;

  if (isRedisConfigured(env)) {
    let locked = false;
    try {
      locked = await redisAcquireLock(env, lockKey, ownerToken, 30_000);
    } catch {
      return 'skipped';
    }
    if (!locked) {
      return 'skipped';
    }
  }

  try {
    const nowIso = new Date().toISOString();
    const claimed = await env.DB.prepare(
      `UPDATE background_jobs
       SET status = 'processing', updated_at = ?
       WHERE id = ? AND status IN ('outbox', 'queued', 'retrying')
       RETURNING *`
    )
      .bind(nowIso, jobId)
      .first<BackgroundJobRow>();

    if (!claimed) {
      return 'skipped';
    }

    if (claimed.expires_at <= nowIso) {
      await env.DB.prepare(
        `UPDATE background_jobs SET status = 'cancelled', last_error = ?, updated_at = ? WHERE id = ?`
      )
        .bind('Tác vụ gửi mã đã hết hạn.', nowIso, claimed.id)
        .run();
      return 'cancelled';
    }

    const meta = JOB_TYPE_META[claimed.job_type as OtpJobType];
    if (!meta) {
      await env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`
      )
        .bind('Loại tác vụ không được hỗ trợ.', nowIso, claimed.id)
        .run();
      return 'failed';
    }

    let payload: OtpJobPayload;
    try {
      payload = await decryptJobPayload<OtpJobPayload>(env, claimed.encrypted_payload);
    } catch {
      await env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`
      )
        .bind('Không giải mã được nội dung tác vụ.', nowIso, claimed.id)
        .run();
      return 'failed';
    }

    const codeCheckSql =
      meta.table === 'email_otp_codes'
        ? `SELECT id, used_at, revoked_at, expires_at FROM email_otp_codes WHERE id = ?`
        : `SELECT id, used_at, revoked_at, expires_at FROM registration_email_codes WHERE id = ?`;

    const codeRow = await env.DB.prepare(codeCheckSql)
      .bind(payload.codeId)
      .first<{ id: string; used_at: string | null; revoked_at: string | null; expires_at: string }>();

    if (!codeRow || codeRow.used_at || codeRow.revoked_at || codeRow.expires_at <= nowIso) {
      await env.DB.prepare(
        `UPDATE background_jobs SET status = 'cancelled', last_error = ?, updated_at = ? WHERE id = ?`
      )
        .bind('Mã xác nhận đã bị thay thế, đã sử dụng hoặc hết hạn trước khi gửi.', nowIso, claimed.id)
        .run();
      return 'cancelled';
    }

    // Kiểm tra và cộng quota email toàn hệ thống trước khi thực sự gọi nhà cung cấp (tính cả retry)
    const dayKey = `quota:email:${nowIso.slice(0, 10)}`;
    const dailyQuota = getEmailDailyQuota(env);
    const quotaCheck = await atomicIncrLimit(env, dayKey, 26 * 3600);
    if (quotaCheck.count > dailyQuota) {
      await env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', attempts = attempts + 1, last_error = ?, updated_at = ? WHERE id = ?`
      )
        .bind('Đã hết lượt gửi mã hôm nay. Vui lòng thử lại vào ngày mai.', nowIso, claimed.id)
        .run();
      return 'failed';
    }

    const sendRes = await sendOtpEmail(env, {
      to: payload.schoolEmail,
      otp: payload.otp,
      dedupeKey: claimed.dedupe_key,
      purpose: payload.purpose || meta.purpose,
    });

    const doneIso = new Date().toISOString();
    const nextAttempts = claimed.attempts + 1;

    if (sendRes.ok) {
      await env.DB.prepare(
        `UPDATE background_jobs
         SET status = 'accepted', attempts = ?, provider_message_id = ?, last_error = NULL, updated_at = ?
         WHERE id = ?`
      )
        .bind(nextAttempts, sendRes.messageId || 'accepted', doneIso, claimed.id)
        .run();
      return 'accepted';
    }

    if (sendRes.retryable && nextAttempts < claimed.max_attempts) {
      const backoffSec = 15 * Math.pow(2, claimed.attempts); // 15s, 30s
      const nextAttemptAt = new Date(Date.now() + backoffSec * 1000).toISOString();
      await env.DB.prepare(
        `UPDATE background_jobs
         SET status = 'retrying', attempts = ?, next_attempt_at = ?, last_error = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(nextAttempts, nextAttemptAt, sendRes.error || 'Tạm lỗi gửi email.', doneIso, claimed.id)
        .run();
      return 'retrying';
    }

    await env.DB.prepare(
      `UPDATE background_jobs
       SET status = 'failed', attempts = ?, last_error = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(nextAttempts, sendRes.error || 'Gửi email thất bại.', doneIso, claimed.id)
      .run();
    return 'failed';
  } finally {
    if (isRedisConfigured(env)) {
      await redisReleaseLock(env, lockKey, ownerToken);
    }
  }
}

export async function processBackgroundJobs(
  env: Env,
  maxJobs = 10
): Promise<{
  processed: number;
  accepted: number;
  retrying: number;
  failed: number;
  cancelled: number;
}> {
  const nowIso = new Date().toISOString();
  const staleIso = new Date(Date.now() - 60_000).toISOString();

  await env.DB.prepare(
    `UPDATE background_jobs
     SET status = 'cancelled', last_error = 'Quá hạn xử lý.', updated_at = ?
     WHERE status IN ('outbox', 'queued', 'retrying', 'processing') AND expires_at <= ?`
  )
    .bind(nowIso, nowIso)
    .run();

  await env.DB.prepare(
    `UPDATE background_jobs
     SET status = CASE WHEN attempts + 1 >= max_attempts THEN 'failed' ELSE 'retrying' END,
         attempts = attempts + 1,
         last_error = 'Consumer trước đó bị gián đoạn giữa chừng.',
         updated_at = ?
     WHERE status = 'processing' AND updated_at <= ? AND expires_at > ?`
  )
    .bind(nowIso, staleIso, nowIso)
    .run();

  const seenIds = new Set<string>();
  const summary = { processed: 0, accepted: 0, retrying: 0, failed: 0, cancelled: 0 };

  if (isRedisConfigured(env)) {
    for (let i = 0; i < maxJobs; i++) {
      let jobId: string | null = null;
      try {
        jobId = await redisPopJob(env, QUEUE_KEY);
      } catch {
        break;
      }
      if (!jobId) break;
      if (seenIds.has(jobId)) continue;
      seenIds.add(jobId);

      const outcome = await processSingleJob(env, jobId);
      if (outcome !== 'skipped') {
        summary.processed++;
        summary[outcome]++;
      }
    }
  }

  const remainingSlots = Math.max(0, maxJobs - summary.processed);
  if (remainingSlots > 0) {
    const dueRows = await env.DB.prepare(
      `SELECT id FROM background_jobs
       WHERE status IN ('retrying', 'outbox') AND next_attempt_at <= ? AND expires_at > ?
       ORDER BY created_at ASC
       LIMIT ?`
    )
      .bind(nowIso, nowIso, remainingSlots)
      .all<{ id: string }>();

    for (const row of dueRows.results || []) {
      if (seenIds.has(row.id)) continue;
      seenIds.add(row.id);
      const outcome = await processSingleJob(env, row.id);
      if (outcome !== 'skipped') {
        summary.processed++;
        summary[outcome]++;
      }
    }
  }

  return summary;
}
