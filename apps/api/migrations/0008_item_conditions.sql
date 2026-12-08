-- 0008_item_conditions.sql
-- Chuyển danh sách Tình trạng món đồ (trước đây ở ITEM_CONDITIONS) vào Cloudflare D1 để Admin quản lý.

CREATE TABLE IF NOT EXISTS item_conditions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO item_conditions (id, name, sort_order, is_active, created_at, updated_at) VALUES
  ('cond-moi-99', 'Mới 99%', 1, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z'),
  ('cond-con-tot', 'Còn tốt', 2, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z'),
  ('cond-da-qua-su-dung', 'Đã qua sử dụng', 3, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z'),
  ('cond-can-sua-nhe', 'Cần sửa nhẹ', 4, 1, '2026-01-10T00:00:00.000Z', '2026-01-10T00:00:00.000Z');
