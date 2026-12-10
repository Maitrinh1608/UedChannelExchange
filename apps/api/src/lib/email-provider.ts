import type { Env } from '../types';
import type { EmailOtpPurpose } from './job-crypto';
import { isRedisConfigured } from './redis';

export interface EmailSendRequest {
  to: string;
  otp: string;
  dedupeKey: string;
  purpose?: EmailOtpPurpose;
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
  const raw = (env.EMAIL_DOMAIN || 'ued.udn.vn').trim().toLowerCase();
  // Bảo đảm miền cấu hình hợp lệ; mặc định cố định là ued.udn.vn
  if (raw !== 'ued.udn.vn') {
    return 'ued.udn.vn';
  }
  return raw;
}

export function buildSchoolEmail(env: Env, studentId: string): string {
  const cleanId = studentId.trim();
  return `${cleanId}@${getEmailDomain(env)}`;
}

export function isStrictSchoolEmail(email: string, domain = 'ued.udn.vn'): boolean {
  const parts = email.trim().toLowerCase().split('@');
  if (parts.length !== 2) return false;
  const [local, host] = parts;
  return /^[0-9]{6,20}$/.test(local) && host === domain.toLowerCase();
}

export function getEmailDailyQuota(env: Env): number {
  const parsed = Number.parseInt(env.EMAIL_DAILY_QUOTA || '90', 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 90;
  return Math.min(parsed, 450);
}

export function getEmailProvider(env: Env): 'gmail' | 'resend' {
  const explicit = env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (explicit === 'gmail') return 'gmail';
  if (explicit === 'resend') return 'resend';
  if (env.GMAIL_CLIENT_ID?.trim() && env.GMAIL_REFRESH_TOKEN?.trim()) {
    return 'gmail';
  }
  return 'resend';
}

function isValidFromAddress(from: string): boolean {
  return Boolean(
    from &&
      from.includes('@') &&
      !from.includes('.example') &&
      !from.startsWith('your-')
  );
}

export function isEmailProviderConfigured(env: Env): boolean {
  if (testEmailSender) {
    return true;
  }
  const from = env.EMAIL_FROM?.trim() || '';
  if (!isValidFromAddress(from)) {
    return false;
  }

  const provider = getEmailProvider(env);
  if (provider === 'gmail') {
    return Boolean(
      env.GMAIL_CLIENT_ID?.trim() &&
        env.GMAIL_CLIENT_SECRET?.trim() &&
        env.GMAIL_REFRESH_TOKEN?.trim()
    );
  }

  return Boolean(env.RESEND_API_KEY?.trim());
}

export function isEmailVerificationEnabled(env: Env): boolean {
  if (env.EMAIL_VERIFICATION_ENABLED !== 'true') {
    return false;
  }
  if (!isRedisConfigured(env)) {
    return false;
  }
  return isEmailProviderConfigured(env);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function utf8ToBase64(str: string): string {
  return bytesToBase64(new TextEncoder().encode(str));
}

function utf8ToBase64Url(str: string): string {
  return utf8ToBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function fetchGmailAccessToken(env: Env): Promise<
  | { ok: true; accessToken: string }
  | { ok: false; retryable: boolean; error: string }
> {
  const clientId = env.GMAIL_CLIENT_ID?.trim() || '';
  const clientSecret = env.GMAIL_CLIENT_SECRET?.trim() || '';
  const refreshToken = env.GMAIL_REFRESH_TOKEN?.trim() || '';

  if (!clientId || !clientSecret || !refreshToken) {
    return {
      ok: false,
      retryable: false,
      error: 'Thiếu thông tin OAuth Gmail (GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET / GMAIL_REFRESH_TOKEN).',
    };
  }

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  let tokenRes: Response;
  try {
    tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    return {
      ok: false,
      retryable: true,
      error: 'Lỗi mạng khi lấy token OAuth Google.',
    };
  }

  const tokenData = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    error?: string;
  } | null;

  if (!tokenRes.ok || !tokenData?.access_token) {
    const retryable = tokenRes.status === 429 || tokenRes.status >= 500;
    return {
      ok: false,
      retryable,
      error: `Không lấy được token OAuth Gmail (HTTP ${tokenRes.status}${tokenData?.error ? `: ${tokenData.error}` : ''}).`,
    };
  }

  return { ok: true, accessToken: tokenData.access_token };
}

async function sendViaGmailApi(
  env: Env,
  req: EmailSendRequest,
  subject: string,
  textBody: string
): Promise<EmailSendResult> {
  const from = env.EMAIL_FROM?.trim() || '';
  if (!isValidFromAddress(from)) {
    return {
      ok: false,
      retryable: false,
      error: 'Địa chỉ EMAIL_FROM chưa được cấu hình hợp lệ.',
    };
  }

  const tokenResult = await fetchGmailAccessToken(env);
  if (!tokenResult.ok) {
    return tokenResult;
  }

  const appName = env.APP_NAME?.trim() || 'Trạm trao đổi UED';
  const fromHeader = from.includes('<')
    ? from
    : `=?UTF-8?B?${utf8ToBase64(appName)}?= <${from}>`;
  const encodedSubject = `=?UTF-8?B?${utf8ToBase64(subject)}?=`;
  const encodedBody = utf8ToBase64(textBody);

  const rawMime = [
    `From: ${fromHeader}`,
    `To: ${req.to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodedBody,
  ].join('\r\n');

  const raw = utf8ToBase64Url(rawMime);

  let sendRes: Response;
  try {
    sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return {
      ok: false,
      retryable: true,
      error: 'Lỗi mạng khi gọi Gmail API.',
    };
  }

  if (sendRes.ok) {
    const data = (await sendRes.json().catch(() => null)) as { id?: string } | null;
    return { ok: true, messageId: data?.id || 'gmail-accepted' };
  }

  const retryable = sendRes.status === 429 || sendRes.status >= 500;
  return {
    ok: false,
    retryable,
    error: `Gmail API từ chối gửi thư (HTTP ${sendRes.status}).`,
  };
}

async function sendViaResendApi(
  env: Env,
  req: EmailSendRequest,
  subject: string,
  textBody: string
): Promise<EmailSendResult> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!apiKey || !from || !isValidFromAddress(from)) {
    return {
      ok: false,
      retryable: false,
      error: 'Dịch vụ gửi email chưa được cấu hình hoặc chưa xác minh tên miền gửi.',
    };
  }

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
        text: textBody,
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

function buildOtpEmailContent(
  purpose: EmailOtpPurpose,
  otp: string,
  appName: string
): { subject: string; textBody: string } {
  if (purpose === 'forgot_password') {
    return {
      subject: `[${appName}] Mã đặt lại mật khẩu: ${otp}`,
      textBody: [
        'Chào bạn,',
        '',
        `Mã xác nhận để đặt lại mật khẩu tài khoản sinh viên ${appName} của bạn là: ${otp}`,
        'Mã có hiệu lực trong 10 phút, dùng một lần và không chia sẻ cho người khác.',
        '',
        'Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.',
      ].join('\n'),
    };
  }

  if (purpose === 'profile_verify') {
    return {
      subject: `[${appName}] Mã xác nhận email trường: ${otp}`,
      textBody: [
        'Chào bạn,',
        '',
        `Mã xác nhận email trường cho tài khoản ${appName} của bạn là: ${otp}`,
        'Mã có hiệu lực trong 10 phút, dùng một lần và không chia sẻ cho người khác.',
        '',
        'Nếu bạn không thực hiện thao tác này trong Hồ sơ cá nhân, vui lòng bỏ qua email này.',
      ].join('\n'),
    };
  }

  return {
    subject: `[${appName}] Mã xác nhận đăng ký: ${otp}`,
    textBody: [
      'Chào bạn,',
      '',
      `Mã xác nhận đăng ký tài khoản sinh viên ${appName} của bạn là: ${otp}`,
      'Mã có hiệu lực trong 10 phút, dùng một lần và không chia sẻ cho người khác.',
      '',
      'Nếu bạn không yêu cầu đăng ký, vui lòng bỏ qua email này.',
    ].join('\n'),
  };
}

export async function sendOtpEmail(
  env: Env,
  req: EmailSendRequest
): Promise<EmailSendResult> {
  if (testEmailSender) {
    return testEmailSender(req);
  }

  const purpose: EmailOtpPurpose = req.purpose || 'register';
  const appName = env.APP_NAME?.trim() || 'Trạm trao đổi UED';
  const { subject, textBody } = buildOtpEmailContent(purpose, req.otp, appName);

  const provider = getEmailProvider(env);
  if (provider === 'gmail') {
    return sendViaGmailApi(env, req, subject, textBody);
  }
  return sendViaResendApi(env, req, subject, textBody);
}

export const sendRegistrationOtpEmail = sendOtpEmail;
