-- 0006_admin_and_system_config.sql
-- 1. Mở rộng vai trò users thêm 'admin' và bổ sung trạng thái khóa tài khoản (is_locked, lock_reason, locked_by, locked_at).
-- 2. Tạo bảng cấu hình hệ thống do Admin quản lý: listing_types, pickup_areas và bổ sung is_active cho categories.

PRAGMA foreign_keys = OFF;

CREATE TABLE users_new (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL UNIQUE,
  username TEXT,
  full_name TEXT NOT NULL,
  class_name TEXT,
  major_name TEXT,
  phone TEXT,
  has_zalo INTEGER NOT NULL DEFAULT 0,
  email TEXT,
  avatar_attachment_id TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'manager', 'admin')),
  card_verified INTEGER NOT NULL DEFAULT 0,
  card_verified_at TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  is_locked INTEGER NOT NULL DEFAULT 0,
  lock_reason TEXT,
  locked_by TEXT REFERENCES users_new(id),
  locked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO users_new (
  id, student_id, username, full_name, class_name, major_name, phone, has_zalo, email,
  avatar_attachment_id, password_hash, role, card_verified, card_verified_at, is_demo,
  is_locked, lock_reason, locked_by, locked_at, created_at, updated_at
)
SELECT
  id, student_id, username, full_name, class_name, major_name, phone, has_zalo, email,
  avatar_attachment_id, password_hash, role, card_verified, card_verified_at, is_demo,
  0, NULL, NULL, NULL, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_unique
  ON users(username) WHERE username IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_role_locked ON users(role, is_locked);

PRAGMA foreign_keys = ON;

-- Thêm cột is_active cho bảng categories hiện có
ALTER TABLE categories ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;

-- Bảng cấu hình 3 loại bài đăng cố định (giữ mã nội bộ sell / giveaway / wanted)
CREATE TABLE IF NOT EXISTS listing_types (
  code TEXT PRIMARY KEY CHECK (code IN ('sell', 'giveaway', 'wanted')),
  display_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO listing_types (code, display_name, sort_order, is_active, updated_at) VALUES
  ('sell', 'Bán thanh lý', 1, 1, '2026-01-10T00:00:00.000Z'),
  ('giveaway', 'Tặng 0đ', 2, 1, '2026-01-10T00:00:00.000Z'),
  ('wanted', 'Tìm đồ', 3, 1, '2026-01-10T00:00:00.000Z');

-- Bảng cấu hình khu vực giao nhận (giữ nguyên giá trị hiện có của bài thật)
CREATE TABLE IF NOT EXISTS pickup_areas (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO pickup_areas (id, name, sort_order, is_active, created_at, updated_at) VALUES
  ('area-ktx-ued', 'KTX UED', 1, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z'),
  ('area-cong-chinh', 'Cổng chính UED (Tôn Đức Thắng)', 2, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z'),
  ('area-hk-nam', 'Hòa Khánh Nam', 3, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z'),
  ('area-hk-bac', 'Hòa Khánh Bắc', 4, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z'),
  ('area-lien-chieu', 'Liên Chiểu', 5, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z'),
  ('area-gan-truong', 'Khu vực gần trường', 6, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z');
