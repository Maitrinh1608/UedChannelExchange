-- 0005_user_profile_fields.sql
-- Bổ sung trường hồ sơ cá nhân cho sinh viên: tên đăng nhập, lớp, ngành (khớp từ thẻ sinh viên), SĐT, Zalo, email và ảnh đại diện.

ALTER TABLE users ADD COLUMN username TEXT;
ALTER TABLE users ADD COLUMN class_name TEXT;
ALTER TABLE users ADD COLUMN major_name TEXT;
ALTER TABLE users ADD COLUMN phone TEXT;
ALTER TABLE users ADD COLUMN has_zalo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN avatar_attachment_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_unique
  ON users(username) WHERE username IS NOT NULL;

-- Mở rộng CHECK constraint của attachments.purpose để hỗ trợ thêm 'avatar' (giữ nguyên toàn bộ dữ liệu hiện có)
CREATE TABLE attachments_new (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('listing', 'evidence', 'avatar')),
  listing_id TEXT REFERENCES listings(id) ON DELETE CASCADE,
  report_id TEXT REFERENCES reports(id) ON DELETE CASCADE,
  uploader_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bucket TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  local_data_base64 TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO attachments_new (
  id, purpose, listing_id, report_id, uploader_id, bucket, storage_key,
  file_name, mime_type, size_bytes, local_data_base64, created_at
)
SELECT
  id, purpose, listing_id, report_id, uploader_id, bucket, storage_key,
  file_name, mime_type, size_bytes, local_data_base64, created_at
FROM attachments;

DROP TABLE attachments;
ALTER TABLE attachments_new RENAME TO attachments;

CREATE INDEX IF NOT EXISTS idx_attachments_listing ON attachments(listing_id);
CREATE INDEX IF NOT EXISTS idx_attachments_report ON attachments(report_id);
