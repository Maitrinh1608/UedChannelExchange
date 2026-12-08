-- 0007_extensible_listing_types_and_reset_codes.sql
-- 1. Mở rộng listing_types cho phép Admin thêm/sửa/xóa loại bài theo 3 quy tắc giá cố định (sell_price, free_zero, wanted_budget).
-- 2. Gỡ ràng buộc CHECK cứng trên listings.type để hỗ trợ loại bài động, giữ nguyên dữ liệu cũ.
-- 3. Thêm system_settings (lưu số hỗ trợ Zalo/SĐT do Admin cấu hình) và password_reset_codes / password_reset_tokens.

PRAGMA foreign_keys = OFF;

-- Tái tạo bảng listing_types với cột pricing_rule và không khóa cứng code IN (...)
CREATE TABLE listing_types_new (
  code TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  pricing_rule TEXT NOT NULL DEFAULT 'sell_price' CHECK (pricing_rule IN ('sell_price', 'free_zero', 'wanted_budget')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

INSERT INTO listing_types_new (code, display_name, pricing_rule, sort_order, is_active, updated_at)
SELECT
  code,
  display_name,
  CASE code
    WHEN 'giveaway' THEN 'free_zero'
    WHEN 'wanted' THEN 'wanted_budget'
    ELSE 'sell_price'
  END,
  sort_order,
  is_active,
  updated_at
FROM listing_types;

DROP TABLE listing_types;
ALTER TABLE listing_types_new RENAME TO listing_types;

-- Tái tạo bảng listings bỏ CHECK (type IN (...)) để nhận loại bài động
CREATE TABLE listings_new (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  description TEXT NOT NULL,
  item_condition TEXT,
  pickup_area TEXT NOT NULL,
  price INTEGER,
  budget INTEGER,
  moderation_status TEXT NOT NULL DEFAULT 'pending' CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  fulfillment_status TEXT NOT NULL DEFAULT 'available' CHECK (fulfillment_status IN ('available', 'reserved', 'completed')),
  rejection_reason TEXT,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO listings_new (
  id, author_id, type, title, category_id, description, item_condition, pickup_area,
  price, budget, moderation_status, fulfillment_status, rejection_reason, reviewed_by, reviewed_at,
  is_demo, created_at, updated_at
)
SELECT
  id, author_id, type, title, category_id, description, item_condition, pickup_area,
  price, budget, moderation_status, fulfillment_status, rejection_reason, reviewed_by, reviewed_at,
  is_demo, created_at, updated_at
FROM listings;

DROP TABLE listings;
ALTER TABLE listings_new RENAME TO listings;

CREATE INDEX IF NOT EXISTS idx_listings_moderation_created ON listings(moderation_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_author ON listings(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_type_category ON listings(type, category_id);

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  issued_by TEXT NOT NULL REFERENCES users(id),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reset_codes_user ON password_reset_codes(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_id TEXT NOT NULL REFERENCES password_reset_codes(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reset_tokens_user ON password_reset_tokens(user_id);
