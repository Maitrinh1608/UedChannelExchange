import type { Env } from '../types';
import { generateId } from './crypto';
import {
  getEmailDailyQuota,
  sendRegistrationOtpEmail,
} from './email-provider';
import { decryptJobPayload, encryptJobPayload } from './job-crypto';
import { atomicIncrLimit } from './rate-limit';
import {
  isRedisConfigured,
  redisAcquireLock,
  redisPopJob,
  redisPushJob,
  redisReleaseLock,
} from './redis';

const QUEUE_KEY = 'queue:ued:background_jobs';

export interface RegistrationOtpJobPayload {
  codeId: string;
  studentId: string;
  schoolEmail: string;
  otp: string;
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
  }
) {
  const encryptedPayload = await encryptJobPayload(env, {
    codeId: params.codeId,
    studentId: params.studentId,
    schoolEmail: params.schoolEmail,
    otp: params.otp,
  } satisfies RegistrationOtpJobPayload);

  const dedupeKey = `reg-otp:${params.codeId}`;
  return db
    .prepare(
      `INSERT INTO background_jobs (
        id, job_type, dedupe_key, ref_id, encrypted_payload, status,
        attempts, max_attempts, next_attempt_at, expires_at, created_at, updated_at
      ) VALUES (?, 'send_registration_otp', ?, ?, ?, 'outbox', 0, 3, ?, ?, ?, ?)`
    )
    .bind(
      params.jobId,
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
  codeId: string
): Promise<{ queued: boolean }> {
  const nowIso = new Date().toISOString();
  if (!isRedisConfigured(env)) {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`
      ).bind('Hàng chờ Redis chưa khả dụng.', nowIso, jobId),
      env.DB.prepare(
        `UPDATE registration_email_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`
      ).bind(nowIso, codeId),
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
    // Không giữ outbox gửi dồn về sau khi Redis lỗi ở bước gửi OTP tức thời -> hủy mã & báo lỗi rõ để chọn OCR
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`
      ).bind(errMsg, nowIso, jobId),
      env.DB.prepare(
        `UPDATE registration_email_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`
      ).bind(nowIso, codeId),
    ]);
    console.warn(`[queue] Push failed for job=${jobId}, code cancelled: ${errMsg}`);
    return { queued: false };
  }
}

async function processSingleJob(env: Env, jobId: string): Promise<'accepted' | 'retrying' | 'failed' | 'cancelled' | 'skipped'> {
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

    if (claimed.job_type !== 'send_registration_otp') {
      await env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`
      )
        .bind('Loại tác vụ không được hỗ trợ.', nowIso, claimed.id)
        .run();
      return 'failed';
    }

    let payload: RegistrationOtpJobPayload;
    try {
      payload = await decryptJobPayload<RegistrationOtpJobPayload>(env, claimed.encrypted_payload);
    } catch {
      await env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`
      )
        .bind('Không giải mã được nội dung tác vụ.', nowIso, claimed.id)
        .run();
      return 'failed';
    }

    // Trước khi gửi, kiểm tra mã vẫn còn hiệu lực và chưa bị thay thế hoặc tiêu thụ
    const codeRow = await env.DB.prepare(
      `SELECT id, used_at, revoked_at, expires_at
       FROM registration_email_codes
       WHERE id = ?`
    )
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

    // Kiểm tra và cộng quota email toàn hệ thống trước khi thực sự gọi nhà cung cấp (tính cả retry!)
    const dayKey = `quota:email:${nowIso.slice(0, 10)}`;
    const dailyQuota = getEmailDailyQuota(env);
    const quotaCheck = await atomicIncrLimit(env, dayKey, 26 * 3600);
    if (quotaCheck.count > dailyQuota) {
      await env.DB.prepare(
        `UPDATE background_jobs SET status = 'failed', attempts = attempts + 1, last_error = ?, updated_at = ? WHERE id = ?`
      )
        .bind(
          'Đã hết lượt gửi mã hôm nay. Bạn có thể đăng ký ngay bằng cách đối chiếu thẻ sinh viên.',
          nowIso,
          claimed.id
        )
        .run();
      return 'failed';
    }

    const sendRes = await sendRegistrationOtpEmail(env, {
      to: payload.schoolEmail,
      otp: payload.otp,
      dedupeKey: claimed.dedupe_key,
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

  // 1. Dọn các job đã quá hạn hoặc khôi phục job bị kẹt trạng thái 'processing' quá 60s do consumer dừng giữa chừng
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

  // 2. Lấy job từ Redis queue nếu có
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

  // 3. Quét các job đến hạn từ D1 (retrying hoặc outbox còn lại)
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
