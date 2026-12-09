import type { Env } from '../types';
import { sha256Hex } from './crypto';

function getRegistrationOtpSecret(env: Env): string {
  return (
    env.REGISTRATION_OTP_SECRET ||
    env.QUEUE_ENCRYPTION_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    'ued-channel-exchange-reg-otp-secret'
  );
}

function getQueueEncryptionSecret(env: Env): string {
  return (
    env.QUEUE_ENCRYPTION_KEY ||
    env.REGISTRATION_OTP_SECRET ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    'ued-channel-exchange-queue-aes-secret'
  );
}

export type EmailOtpPurpose = 'register' | 'forgot_password' | 'profile_verify';

export async function hashEmailOtp(
  env: Env,
  purpose: EmailOtpPurpose,
  studentId: string,
  codeId: string,
  code: string
): Promise<string> {
  const secret = getRegistrationOtpSecret(env);
  return sha256Hex(`${purpose}:${secret}:${studentId}:${codeId}:${code}`);
}

export async function hashRegistrationOtp(
  env: Env,
  studentId: string,
  codeId: string,
  code: string
): Promise<string> {
  return hashEmailOtp(env, 'register', studentId, codeId, code);
}

async function importAesKey(env: Env): Promise<CryptoKey> {
  const secretBytes = new TextEncoder().encode(getQueueEncryptionSecret(env));
  const digest = await crypto.subtle.digest('SHA-256', secretBytes);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptJobPayload(env: Env, payload: unknown): Promise<string> {
  const key = await importAesKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    plain as unknown as BufferSource
  );
  return `${toBase64(iv)}.${toBase64(new Uint8Array(encrypted))}`;
}

export async function decryptJobPayload<T = Record<string, unknown>>(
  env: Env,
  token: string
): Promise<T> {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new Error('Payload hàng chờ không hợp lệ.');
  }
  const key = await importAesKey(env);
  const iv = fromBase64(parts[0]);
  const cipher = fromBase64(parts[1]);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    cipher as unknown as BufferSource
  );
  const jsonText = new TextDecoder().decode(decrypted);
  return JSON.parse(jsonText) as T;
}
