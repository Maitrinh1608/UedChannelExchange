import type { Env } from '../types';
import { generateId, sha256Hex } from './crypto';

const CODE_EXPIRY_MS = 10 * 60 * 1000; // 10 phút

function getServerSecret(env: Env): string {
  return env.RESET_CODE_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || 'ued-channel-exchange-reset-secret';
}

export function generateSixDigitCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1_000_000).padStart(6, '0');
}

export async function hashResetCode(
  env: Env,
  userId: string,
  codeId: string,
  code: string
): Promise<string> {
  const secret = getServerSecret(env);
  return sha256Hex(`${secret}:${userId}:${codeId}:${code}`);
}

export async function issueResetCodeForUser(
  db: D1Database,
  env: Env,
  targetUserId: string,
  issuedByUserId: string
): Promise<{ code: string; expiresAt: string }> {
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + CODE_EXPIRY_MS).toISOString();
  const codeId = generateId();
  const auditId = generateId();
  const code = generateSixDigitCode();
  const codeHash = await hashResetCode(env, targetUserId, codeId, code);

  await db.batch([
    // Vô hiệu hóa các mã cũ còn hiệu lực trước khi cấp mã mới
    db
      .prepare(
        `UPDATE password_reset_codes
         SET revoked_at = ?
         WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL`
      )
      .bind(nowIso, targetUserId),
    db
      .prepare(
        `INSERT INTO password_reset_codes (
          id, user_id, code_hash, issued_by, failed_attempts, expires_at, created_at
        ) VALUES (?, ?, ?, ?, 0, ?, ?)`
      )
      .bind(codeId, targetUserId, codeHash, issuedByUserId, expiresAt, nowIso),
    db
      .prepare(
        `INSERT INTO password_reset_audit_logs (
          id, actor_id, target_user_id, action_type, created_at
        ) VALUES (?, ?, ?, 'issue_code', ?)`
      )
      .bind(auditId, issuedByUserId, targetUserId, nowIso),
  ]);

  return { code, expiresAt };
}

export async function forceResetStudentPassword(
  db: D1Database,
  env: Env,
  targetUserId: string,
  issuedByUserId: string
): Promise<{ code: string; expiresAt: string }> {
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + CODE_EXPIRY_MS).toISOString();
  const codeId = generateId();
  const auditId = generateId();
  const code = generateSixDigitCode();
  const codeHash = await hashResetCode(env, targetUserId, codeId, code);

  // Thực hiện đồng bộ trong 1 batch transaction: nếu cấp mã lỗi, trạng thái tài khoản giữ nguyên
  await db.batch([
    db
      .prepare(
        `UPDATE users
         SET password_hash = 'PASSWORD_RESET_REQUIRED', updated_at = ?
         WHERE id = ? AND role = 'student'`
      )
      .bind(nowIso, targetUserId),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetUserId),
    db
      .prepare(
        `UPDATE password_reset_codes
         SET revoked_at = ?
         WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL`
      )
      .bind(nowIso, targetUserId),
    db
      .prepare(
        `INSERT INTO password_reset_codes (
          id, user_id, code_hash, issued_by, failed_attempts, expires_at, created_at
        ) VALUES (?, ?, ?, ?, 0, ?, ?)`
      )
      .bind(codeId, targetUserId, codeHash, issuedByUserId, expiresAt, nowIso),
    db
      .prepare(
        `INSERT INTO password_reset_audit_logs (
          id, actor_id, target_user_id, action_type, created_at
        ) VALUES (?, ?, ?, 'force_reset', ?)`
      )
      .bind(auditId, issuedByUserId, targetUserId, nowIso),
  ]);

  return { code, expiresAt };
}
