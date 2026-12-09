-- 0009_session_activity.sql
-- Bổ sung last_active_at cho bảng sessions để kiểm tra hết phiên do không hoạt động (idle timeout) cho Admin/Manager.

ALTER TABLE sessions ADD COLUMN last_active_at TEXT;

UPDATE sessions SET last_active_at = created_at WHERE last_active_at IS NULL;
