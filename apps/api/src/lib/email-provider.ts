import type { Env } from '../types';
import { isRedisConfigured } from './redis';

export interface EmailSendRequest {
  to: string;
  otp: string;
  dedupeKey: string;
}

export interface EmailSendResult {
  ok: boolean;
  messageId?: string;
  retryable?: boolean;
  error?: string;
}

export type EmailTestSender = (req: EmailSendRequest) => Promise<EmailSendResult>;

let testEmailSender: EmailTestSender | null = null;

export function setEmailTestSender(sender: EmailTestSender | null): void {
  testEmailSender = sender;
}

export function getEmailDomain(env: Env): string {
  return (env.EMAIL_DOMAIN || 'ued.udn.vn').trim().toLowerCase();
}

export function buildSchoolEmail(env: Env, studentId: string): string {
  return `${studentId.trim()}@${getEmailDomain(env)}`;
}

export function getEmailDailyQuota(env: Env): number {
  const parsed = Number.parseInt(env.EMAIL_DAILY_QUOTA || '90', 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 90;
  return Math.min(parsed, 100);
}

export function isEmailVerificationEnabled(env: Env): boolean {
  if (env.EMAIL_VERIFICATION_ENABLED !== 'true') {
    return false;
  }
  if (!isRedisConfigured(env)) {
    return false;
  }
  if (testEmailSender) {
    return true;
  }
  const hasKey = Boolean(env.RESEND_API_KEY?.trim());
  const from = env.EMAIL_FROM?.trim() || '';
  const hasVerifiedFrom = Boolean(from && from.includes('@') && !from.includes('.example'));
  return hasKey && hasVerifiedFrom;
}

export async function sendRegistrationOtpEmail(
  env: Env,
  req: EmailSendRequest
): Promise<EmailSendResult> {
  if (testEmailSender) {
    return testEmailSender(req);
  }

  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!apiKey || !from || from.includes('.example')) {
    return {
      ok: false,
      retryable: false,
      error: 'Dịch vụ gửi email chưa được cấu hình hoặc chưa xác minh tên miền gửi.',
    };
  }

  const subject = `[UedChannelExchange] Mã xác nhận đăng ký: ${req.otp}`;
  const text = [
    'Chào bạn,',
    '',
    `Mã xác nhận đăng ký tài khoản sinh viên UedChannelExchange của bạn là: ${req.otp}`,
    'Mã có hiệu lực trong 10 phút, dùng một lần và không chia sẻ cho người khác.',
    '',
    'Nếu bạn không yêu cầu đăng ký, vui lòng bỏ qua email này.',
  ].join('\n');

  let res: Response;
  try {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': req.dedupeKey,
      },
      body: JSON.stringify({
        from,
        to: [req.to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return {
      ok: false,
      retryable: true,
      error: 'Lỗi mạng khi kết nối nhà cung cấp email.',
    };
  }

  if (res.ok) {
    const data = (await res.json().catch(() => null)) as { id?: string } | null;
    return { ok: true, messageId: data?.id || 'accepted' };
  }

  const retryable = res.status === 429 || res.status >= 500;
  return {
    ok: false,
    retryable,
    error: `Nhà cung cấp email từ chối (HTTP ${res.status}).`,
  };
}
