-- Migration 0012: Mã OTP qua email trường cho Quên mật khẩu sinh viên và Xác nhận email trong Hồ sơ
CREATE TABLE IF NOT EXISTS email_otp_codes (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('forgot_password', 'profile_verify')),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL,
  school_email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  revoked_at TEXT,
  request_ip TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_otp_lookup
  ON email_otp_codes(purpose, student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_otp_user
  ON email_otp_codes(user_id, purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS email_otp_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_id TEXT NOT NULL REFERENCES email_otp_codes(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_otp_reset_tokens_user
  ON email_otp_reset_tokens(user_id);
