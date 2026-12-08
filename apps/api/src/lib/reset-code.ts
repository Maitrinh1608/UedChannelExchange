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
  const code = generateSixDigitCode();
  const codeHash = await hashResetCode(env, targetUserId, codeId, code);

  // Vô hiệu hóa các mã cũ còn hiệu lực trước khi cấp mã mới
  await db
    .prepare(
      `UPDATE password_reset_codes
       SET revoked_at = ?
       WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL`
    )
    .bind(nowIso, targetUserId)
    .run();

  await db
    .prepare(
      `INSERT INTO password_reset_codes (
        id, user_id, code_hash, issued_by, failed_attempts, expires_at, created_at
      ) VALUES (?, ?, ?, ?, 0, ?, ?)`
    )
    .bind(codeId, targetUserId, codeHash, issuedByUserId, expiresAt, nowIso)
    .run();

  return { code, expiresAt };
}
