-- Migration 0013: Theo dõi tiến độ đọc tin nhắn theo từng tài khoản trong hội thoại
CREATE TABLE IF NOT EXISTS conversation_reads (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at TEXT NOT NULL,
  last_read_rowid INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conversation_reads_user
  ON conversation_reads(user_id, last_read_at);

-- Khởi tạo tiến độ đã đọc cho các hội thoại hiện có để tin cũ trước migration không bị đếm là chưa đọc
INSERT OR IGNORE INTO conversation_reads (conversation_id, user_id, last_read_at, last_read_rowid, updated_at)
SELECT
  c.id,
  c.buyer_id,
  COALESCE((SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id = c.id), c.updated_at),
  COALESCE((SELECT MAX(m.rowid) FROM messages m WHERE m.conversation_id = c.id), 0),
  c.updated_at
FROM conversations c;

INSERT OR IGNORE INTO conversation_reads (conversation_id, user_id, last_read_at, last_read_rowid, updated_at)
SELECT
  c.id,
  c.seller_id,
  COALESCE((SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id = c.id), c.updated_at),
  COALESCE((SELECT MAX(m.rowid) FROM messages m WHERE m.conversation_id = c.id), 0),
  c.updated_at
FROM conversations c;
