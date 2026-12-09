-- Email trường verification status on users + OTP codes + D1 Outbox/Jobs + Atomic D1 rate-limit fallback

ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN email_verified_at TEXT;

CREATE TABLE IF NOT EXISTS registration_email_codes (
  id TEXT PRIMARY KEY,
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

CREATE INDEX IF NOT EXISTS idx_reg_email_codes_student
  ON registration_email_codes (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reg_email_codes_active
  ON registration_email_codes (used_at, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS background_jobs (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  ref_id TEXT,
  encrypted_payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'outbox'
    CHECK (status IN ('outbox', 'queued', 'processing', 'accepted', 'retrying', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_attempt_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  provider_message_id TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_background_jobs_due
  ON background_jobs (status, next_attempt_at);

CREATE INDEX IF NOT EXISTS idx_background_jobs_ref
  ON background_jobs (ref_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at_ms INTEGER NOT NULL
);
