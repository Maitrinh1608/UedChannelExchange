-- Audit log for Manager/Admin password reset actions (issue_code, force_reset)
CREATE TABLE IF NOT EXISTS password_reset_audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('issue_code', 'force_reset')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_reset_audit_target
  ON password_reset_audit_logs (target_user_id, created_at DESC);
