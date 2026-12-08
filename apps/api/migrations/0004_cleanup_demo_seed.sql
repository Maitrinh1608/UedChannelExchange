-- 0004_cleanup_demo_seed.sql
-- Dọn sạch 5 bài đăng mẫu, ảnh mẫu và tài khoản mẫu từ migration 0002 & 0003 theo ID cụ thể.
-- Giữ nguyên 6 danh mục mặc định, toàn bộ tài khoản thật, bài thật, chat và báo cáo.
-- Nếu bài mẫu đã có cuộc trò chuyện hoặc báo cáo từ người dùng thật: ẩn bài khỏi trang công khai để giữ lịch sử.
-- Nếu bài mẫu không có dữ liệu người dùng liên quan: xóa ảnh seed và bài seed tương ứng.

UPDATE listings
SET moderation_status = 'rejected',
    rejection_reason = 'Dữ liệu demo đã được ẩn khỏi danh sách công khai',
    updated_at = CURRENT_TIMESTAMP
WHERE id IN ('demo-listing-1', 'demo-listing-2', 'demo-listing-3', 'demo-listing-4', 'demo-listing-5')
  AND (
    EXISTS (SELECT 1 FROM conversations c WHERE c.listing_id = listings.id)
    OR EXISTS (SELECT 1 FROM reports r WHERE r.listing_id = listings.id)
  );

DELETE FROM attachments
WHERE id IN ('demo-att-1', 'demo-att-2', 'demo-att-3', 'demo-att-4', 'demo-att-5')
  AND listing_id IN (
    SELECT l.id FROM listings l
    WHERE l.id IN ('demo-listing-1', 'demo-listing-2', 'demo-listing-3', 'demo-listing-4', 'demo-listing-5')
      AND NOT EXISTS (SELECT 1 FROM conversations c WHERE c.listing_id = l.id)
      AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.listing_id = l.id)
  );

DELETE FROM listings
WHERE id IN ('demo-listing-1', 'demo-listing-2', 'demo-listing-3', 'demo-listing-4', 'demo-listing-5')
  AND NOT EXISTS (SELECT 1 FROM conversations c WHERE c.listing_id = listings.id)
  AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.listing_id = listings.id);

DELETE FROM users
WHERE id IN ('demo-user-1', 'demo-user-2')
  AND NOT EXISTS (SELECT 1 FROM listings l WHERE l.author_id = users.id)
  AND NOT EXISTS (SELECT 1 FROM conversations c WHERE c.buyer_id = users.id OR c.seller_id = users.id)
  AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.sender_id = users.id)
  AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.reporter_id = users.id);
