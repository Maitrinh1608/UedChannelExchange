-- UedChannelExchange Seed Data (0002_seed_categories_and_demo.sql)
-- Chứa danh mục mặc định và 5 bài đăng mẫu gắn nhãn "Dữ liệu demo" (không dùng thông tin sinh viên thật).

INSERT OR IGNORE INTO categories (id, slug, name, sort_order) VALUES
  ('cat-books', 'giao-trinh-sach', 'Giáo trình & Sách học tập', 1),
  ('cat-appliances', 'do-dien-gia-dung', 'Quạt, đèn & Đồ điện gia dụng', 2),
  ('cat-furniture', 'noi-that-phong-tro', 'Bàn học, kệ & Đồ phòng trọ', 3),
  ('cat-transport', 'phuong-tien', 'Xe đạp & Phương tiện', 4),
  ('cat-daily', 'do-dung-ca-nhan', 'Đồ dùng sinh hoạt & Cá nhân', 5),
  ('cat-other', 'khac', 'Khác', 6);

-- Tài khoản mẫu DEMO (chỉ để gắn tác giả cho 5 bài đăng demo, không dùng thông tin thật)
INSERT OR IGNORE INTO users (
  id, student_id, full_name, password_hash, role, card_verified, card_verified_at, is_demo, created_at, updated_at
) VALUES
  ('demo-user-1', '00000001DEMO', 'Sinh viên Demo Minh Anh', 'DEMO_ACCOUNT_DISABLED', 'student', 1, '2026-01-10T08:00:00.000Z', 1, '2026-01-10T08:00:00.000Z', '2026-01-10T08:00:00.000Z'),
  ('demo-user-2', '00000002DEMO', 'Sinh viên Demo Quốc Bảo', 'DEMO_ACCOUNT_DISABLED', 'student', 1, '2026-01-10T08:05:00.000Z', 1, '2026-01-10T08:05:00.000Z', '2026-01-10T08:05:00.000Z');

-- 5 bài đăng mẫu gắn nhãn Dữ liệu demo (is_demo = 1)
INSERT OR IGNORE INTO listings (
  id, author_id, type, title, category_id, description, item_condition, pickup_area,
  price, budget, moderation_status, fulfillment_status, is_demo, created_at, updated_at
) VALUES
  (
    'demo-listing-1',
    'demo-user-1',
    'sell',
    'Quạt đứng Senko 3 cấp độ gió (còn chạy êm)',
    'cat-appliances',
    'Mình sắp chuyển trọ nên thanh lý lại quạt đứng Senko đã dùng 1 năm. Gió mát, quay đều, không kêu to. Có thể thử điện trực tiếp khi nhận tại khu vực KTX UED.',
    'Còn tốt',
    'KTX UED',
    180000,
    NULL,
    'approved',
    'available',
    1,
    '2026-01-12T09:00:00.000Z',
    '2026-01-12T09:00:00.000Z'
  ),
  (
    'demo-listing-2',
    'demo-user-2',
    'sell',
    'Bàn học gấp gọn gỗ ép + đèn bàn LED chống cận',
    'cat-furniture',
    'Combo bàn học gấp gọn kích thước 60x40cm và đèn bàn LED 3 chế độ sáng. Mặt bàn sạch đẹp, chân chắc chắn, phù hợp cho bạn ở KTX hoặc phòng trọ nhỏ.',
    'Mới 99%',
    'Hòa Khánh Nam',
    150000,
    NULL,
    'approved',
    'available',
    1,
    '2026-01-12T10:30:00.000Z',
    '2026-01-12T10:30:00.000Z'
  ),
  (
    'demo-listing-3',
    'demo-user-1',
    'giveaway',
    'Tặng bộ giáo trình Tâm lý học đại cương & Giáo dục học',
    'cat-books',
    'Mình học xong môn đại cương nên tặng lại cho các bạn khóa dưới cần ôn tập. Sách có ghi chú nhẹ bằng bút chì ở vài chương nhưng còn đầy đủ trang.',
    'Đã qua sử dụng',
    'Cổng chính UED (Tôn Đức Thắng)',
    0,
    NULL,
    'approved',
    'available',
    1,
    '2026-01-13T07:45:00.000Z',
    '2026-01-13T07:45:00.000Z'
  ),
  (
    'demo-listing-4',
    'demo-user-2',
    'giveaway',
    'Tặng kệ nhựa 3 tầng đựng đồ nhà tắm / sách vở',
    'cat-daily',
    'Kệ nhựa màu kem 3 tầng còn rất chắc, dễ tháo lắp để chở bằng xe máy. Mình dư dùng nên tặng miễn phí 0đ cho bạn sinh viên nào cần.',
    'Còn tốt',
    'Hòa Khánh Bắc',
    0,
    NULL,
    'approved',
    'reserved',
    1,
    '2026-01-13T14:20:00.000Z',
    '2026-01-13T14:20:00.000Z'
  ),
  (
    'demo-listing-5',
    'demo-user-1',
    'wanted',
    'Cần tìm xe đạp mini đi học quanh khu vực Liên Chiểu',
    'cat-transport',
    'Mình là sinh viên năm nhất đang cần tìm một chiếc xe đạp mini đi học từ trọ Hòa Khánh đến trường UED. Mong muốn xe còn phanh tốt, có giỏ càng tốt.',
    NULL,
    'Liên Chiểu',
    NULL,
    600000,
    'approved',
    'available',
    1,
    '2026-01-14T08:15:00.000Z',
    '2026-01-14T08:15:00.000Z'
  );
