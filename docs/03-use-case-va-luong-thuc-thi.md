# 3. Danh mục Use Case và Luồng Thực thi

**Căn cứ đối chiếu**: Mã nguồn workspace hiện tại (`apps/web/`, `apps/api/`).

## 3.1. Bảng Mục lục Use Case theo Tác nhân

| Mã UC | Tên Use Case | Tác nhân chính | Mức bằng chứng |
| --- | --- | --- | --- |
| `UC-GUEST-01` | Xem, tìm kiếm và lọc danh sách bài đăng công khai | Khách truy cập | Đã thấy trong code, Đã có test |
| `UC-GUEST-02` | Xem chi tiết bài đăng và chuyển hướng từ hành động cần đăng nhập | Khách truy cập | Đã thấy trong code, Đã có test |
| `UC-STU-01` | Đăng ký tài khoản Sinh viên qua Email trường (`@ued.udn.vn`) | Sinh viên | Đã thấy trong code, Đã có test (API #2, #14, #15, #17; E2E #1); Gửi thật: Chưa xác minh |
| `UC-STU-02` | Quên mật khẩu Sinh viên qua Email trường (`@ued.udn.vn`) | Sinh viên | Đã thấy trong code, Đã có test (API #18; E2E #7); Gửi thật: Chưa xác minh |
| `UC-STU-03` | Đăng nhập và Đăng xuất (Sinh viên & Nhân sự quản lý) | Sinh viên / Manager / Admin | Đã thấy trong code, Đã có test |
| `UC-STU-04` | Quên mật khẩu Manager bằng mã 6 số do Admin cấp (và chuyển tiếp tài khoản cũ) | Manager / SV cũ (`email_verified=0`) | Đã thấy trong code, Đã có test (API #8, #13) |
| `UC-STU-05` | Xem & cập nhật hồ sơ cá nhân, ảnh đại diện, đổi mật khẩu & xác nhận email trường bổ sung | Sinh viên | Đã thấy trong code, Đã có test (API #2, #18; E2E #8) |
| `UC-STU-06` | Tạo bài đăng mới, tải ảnh và gửi duyệt | Sinh viên | Đã thấy trong code, Đã có test (API #3, E2E #6) |
| `UC-STU-07` | Quản lý bài đăng của tôi (xem lý do từ chối, sửa & gửi duyệt lại, đổi trạng thái giao nhận, xóa) | Sinh viên | Đã thấy trong code, Đã có test (API #3, #7, #9) |
| `UC-STU-08` | Tạo hội thoại, nhắn tin trao đổi 1-1 | Sinh viên | Đã thấy trong code, Đã có test (API #4, #16) |
| `UC-STU-09` | Gửi báo cáo vấn đề kèm ảnh/video minh chứng và theo dõi kết quả | Sinh viên | Đã thấy trong code, Đã có test (API #4, #16) |
| `UC-MGR-01` | Kiểm duyệt bài đăng (Duyệt công khai / Từ chối có lý do) | Manager | Đã thấy trong code, Đã có test (API #3, E2E #6) |
| `UC-MGR-02` | Tìm kiếm, lọc và xem danh sách Sinh viên | Manager | Đã thấy trong code, Đã có test (API #11, E2E #6) |
| `UC-MGR-03` | Khóa và Mở khóa tài khoản Sinh viên | Manager | Đã thấy trong code, Đã có test (API #6) |
| `UC-MGR-04` | (Chuyển tiếp có kiểm soát) Hỗ trợ đặt lại mật khẩu tài khoản OCR cũ qua API Manager | Manager | Đã thấy trong code, Đã có test (API #13 — UI đã gỡ nút, chặn `403` cho SV đã xác nhận email) |
| `UC-MGR-05` | Xem báo cáo, mở minh chứng riêng tư và cập nhật tiến độ xử lý | Manager | Đã thấy trong code, Đã có test (API #4) |
| `UC-MGR-06` | Quản lý 4 nhóm Cấu hình bài đăng (dùng chung với Admin) | Manager / Admin | Đã thấy trong code, Đã có test (API #5, #7, #9, #12) |
| `UC-ADM-01` | Xem Dashboard Tổng quan và thống kê theo khoảng ngày | Admin | Đã thấy trong code, Đã có test (API #10, E2E #4) |
| `UC-ADM-02` | Tạo mới (tự sinh mã) và sửa họ tên tài khoản Manager | Admin | Đã thấy trong code, Đã có test (API #2, #9, E2E #4) |
| `UC-ADM-03` | Khóa/Mở khóa và Cấp mã đặt lại mật khẩu cho Manager | Admin | Đã thấy trong code, Đã có test (API #8) |
| `UC-ADM-04` | Cấu hình thông tin liên hệ hỗ trợ (Zalo / SĐT cho Manager) | Admin | Đã thấy trong code, Đã có test (API #8) |

---

## 3.2. Đặc tả Chi tiết Use Case

### Nhóm 1: Khách truy cập (`UC-GUEST-*`)

#### `UC-GUEST-01`: Xem, tìm kiếm và lọc danh sách bài đăng công khai
- **Tác nhân chính**: Khách truy cập (hoặc người dùng bất kỳ ở `/`).
- **Luồng chính**:
  1. Trình duyệt mở `/`, gọi song song `GET /api/config` và `GET /api/listings`.
  2. Backend truy vấn bảng `listings` với điều kiện cố định `l.moderation_status = 'approved'`, tối đa `60` bài mới nhất (`ORDER BY l.created_at DESC`).
  3. Khách tìm từ khóa hoặc lọc theo loại bài, danh mục, khu vực, khoảng giá, tình trạng giao nhận.
- **Ngoại lệ**: Khi chưa có bài hoặc ảnh lỗi, hiển thị trạng thái trống / fallback chung.
- **Liên kết**: `HomePage.tsx`, `GET /api/config`, `GET /api/listings`; Test: `tests/api.test.ts` #1, #3.

#### `UC-GUEST-02`: Xem chi tiết bài đăng và chuyển hướng từ hành động cần đăng nhập
- **Tác nhân chính**: Khách truy cập.
- **Luồng chính**:
  1. Tại `/listings/:id`, gọi `GET /api/listings/:id`; bài `approved` trả đủ thông tin & ảnh `/api/files/:id`.
  2. Khách bấm `Nhắn tin` hoặc `Đăng tin` → mở `AuthModal` tab `Đăng nhập`. Sau khi đăng nhập `student`, tiếp tục vào `/post` hoặc tạo/mở chat.
- **Ngoại lệ**: Bài `pending`/`rejected` trả `404` và ảnh trả `403` cho khách.
- **Liên kết**: `ListingDetailPage.tsx`, `AuthModal.tsx`; Test: `tests/api.test.ts` #3, `e2e.mjs` #2, #3.

---

### Nhóm 2: Sinh viên (`UC-STU-*`)

#### `UC-STU-01`: Đăng ký tài khoản Sinh viên qua Email trường (`@ued.udn.vn`)
- **Tác nhân chính**: Sinh viên chưa có tài khoản.
- **Tích hợp ngoài**: Upstash Redis Free (hàng chờ & rate limit), Google OAuth2 & Gmail API (`gmail.send`).
- **Mục tiêu**: Xác nhận sở hữu hộp thư `<mã sinh viên>@ued.udn.vn` bằng OTP 6 chữ số để tạo tài khoản `student`.
- **Dữ liệu đầu vào**: `fullName` (2–80 ký tự), `studentId` (`6–20` chữ số `/^[0-9]{6,20}$/`, giữ số `0` đầu), `className`/`majorName`/`phone`/`hasZalo` (tùy chọn), `password` (`8–128` ký tự), `confirmPassword`, `emailCode` (6 chữ số).
- **Luồng chính**:
  1. Sinh viên nhập họ tên, mã sinh viên (`studentId`) và mật khẩu; UI tự điền ô chỉ đọc `<studentId>@ued.udn.vn`. Nếu đổi `studentId` sau khi đã gửi OTP, UI tự xóa OTP, trạng thái gửi và cooldown cũ để tránh nhầm dữ liệu.
  2. Bấm `"Gửi mã"` → `POST /api/auth/register/email-code` chỉ truyền `{ studentId }`.
  3. Backend kiểm tra `isEmailVerificationEnabled`, các rate limit (`15/giờ/IP`, `60s cooldown/email`, `3/giờ/email`) và quota ngày (`< 90`).
  4. Backend tự dựng `schoolEmail = buildSchoolEmail(env, studentId)` (miền cứng `ued.udn.vn`). Nếu `studentId` đã có tài khoản → trả `202` trung tính (chống dò tài khoản) và không gửi mail.
  5. Nếu `studentId` chưa tồn tại: sinh OTP 6 số, hash bằng `hashEmailOtp(env, 'register', studentId, codeId, otp)`, mã hóa AES-GCM payload job bằng `QUEUE_ENCRYPTION_KEY`. Thực hiện D1 `batch` vô hiệu OTP cũ, hủy job chờ cũ, chèn `registration_email_codes` (hạn 10 phút) và `background_jobs` (`status = 'outbox'`).
  6. Đẩy `jobId` vào Redis (`LPUSH`), đổi status thành `'queued'`, kích hoạt `processBackgroundJobs()` qua `waitUntil` và trả `202`. UI hiển thị rõ `"Đã xếp hàng..."` và poll `GET /api/auth/register/email-status/:jobId` tới khi thành `"Gmail đã chấp nhận gửi email"` (`accepted`).
  7. Sinh viên nhập OTP 6 số và bấm `"Xác nhận mã & Hoàn tất đăng ký"` → `POST /api/auth/register`.
  8. Backend xác thực OTP từ `registration_email_codes` (mục đích `'register'`), đánh dấu `used_at` nguyên tử (`WHERE used_at IS NULL AND revoked_at IS NULL AND failed_attempts < 5`), tạo user `role = 'student'`, `email_verified = 1`, `card_verified = 0`, `email = schoolEmail`, cấp session cookie và trả `201`.
- **Ngoại lệ**:
  - Hết quota `90`/ngày → `429` + `"Đã hết lượt gửi mã hôm nay. Vui lòng quay lại vào ngày mai."`.
  - Redis lỗi / tính năng tạm tắt → `503`, hủy mã ngay (không gửi dồn khi phục hồi).
  - Nhập sai OTP 5 lần hoặc request đồng thời → khóa mã nguyên tử; đăng ký đồng thời chỉ 1 thành công (`201`/`409`).
- **Liên kết**: `AuthModal.tsx`, `auth.ts`, `background-jobs.ts`, `email-provider.ts`, `job-crypto.ts`; Test: `tests/api.test.ts` #2, #14, #15, #17, `e2e.mjs` #1.

#### `UC-STU-02`: Quên mật khẩu Sinh viên qua Email trường (`@ued.udn.vn`)
- **Tác nhân chính**: Sinh viên đã xác nhận email trường (`role = 'student' AND email_verified = 1`).
- **Tích hợp ngoài**: Upstash Redis Free, Google OAuth2 & Gmail API (`gmail.send`).
- **Mục tiêu**: Tự đặt lại mật khẩu bằng OTP 6 chữ số gửi tới `<studentId>@ued.udn.vn` mà không làm mất mật khẩu/phiên hiện tại cho tới khi hoàn tất lưu mật khẩu mới.
- **Luồng chính**:
  1. Tại tab Đăng nhập, bấm `"Quên mật khẩu?"` (mặc định mở nhánh **Sinh viên qua email trường**).
  2. Nhập `studentId` (`6–20` chữ số) → UI hiển thị `<studentId>@ued.udn.vn` chỉ đọc → bấm `"Gửi mã qua email trường"` → `POST /api/auth/forgot-password/email-code`.
  3. Backend kiểm tra rate limit + quota ngày; chỉ gửi email nếu tìm thấy tài khoản `role = 'student' AND email_verified = 1` (trả `202` trung tính trong mọi trường hợp để không lộ tài khoản tồn tại hay chưa xác nhận email).
  4. OTP được lưu trong `email_otp_codes` (`purpose = 'forgot_password'`, hash tách domain theo purpose) và gửi qua job `send_forgot_password_otp` trong `background_jobs`. **Mật khẩu cũ và phiên đang đăng nhập vẫn giữ nguyên.**
  5. Sinh viên nhập OTP 6 số và bấm `"Xác nhận mã"` → `POST /api/auth/forgot-password/verify`. Nếu khớp, backend tạo `email_otp_reset_tokens` ngắn hạn 5 phút và trả `resetToken` (vẫn chưa thu hồi phiên cũ).
  6. Sinh viên nhập & xác nhận mật khẩu mới (`8–128` ký tự) → `POST /api/auth/forgot-password/confirm`.
  7. Backend tiêu thụ nguyên tử `email_otp_reset_tokens`, cập nhật `users.password_hash`, đánh dấu `used_at` cho mã OTP, thu hồi toàn bộ mã forgot-password còn lại, xóa toàn bộ `sessions` của sinh viên (**giữ nguyên `is_locked`**) và đưa về màn Đăng nhập.
- **Ngoại lệ**:
  - Mã đăng ký (`register`) không dùng được ở `/forgot-password/verify` và ngược lại (khác bảng + khác domain hash theo `purpose`).
  - Sai OTP 5 lần tự thu hồi mã.
- **Liên kết**: `AuthModal.tsx`, `auth.ts` (`/forgot-password/*`), `0012_email_otp_codes.sql`; Test: `tests/api.test.ts` #18, `e2e.mjs` #7.

#### `UC-STU-03`: Đăng nhập và Đăng xuất
- **Tác nhân chính**: Sinh viên, Manager, Admin.
- **Luồng chính**:
  1. Đăng nhập (`POST /api/auth/login`): rate limit `5 lần sai / 15 phút` theo mã tài khoản & `30 lần sai / 15 phút` theo IP.
  2. Sinh viên chỉ tra theo `student_id`; Manager/Admin tra theo `student_id` hoặc `username`.
  3. Cấp cookie `ued_session` (`HttpOnly`, `SameSite=Lax`, `Secure` trên HTTPS; SV 14 ngày, Admin/Manager idle 30 phút / max 8 giờ).
  4. Đăng xuất (`POST /api/auth/logout`): xóa phiên D1 + xóa cookie + cập nhật UI ngay.
- **Liên kết**: `AuthModal.tsx`, `auth.ts`, `apps/api/src/lib/auth.ts`; Test: `tests/api.test.ts` #2, #6, #10, #16.

#### `UC-STU-04`: Quên mật khẩu Manager bằng mã 6 số từ Admin (và chuyển tiếp tài khoản cũ)
- **Tác nhân chính**: Manager (hoặc sinh viên cũ chưa xác nhận email `email_verified = 0` trong giai đoạn chuyển tiếp khi `LEGACY_STUDENT_RESET_ENABLED = "true"`).
- **Luồng chính**:
  1. Trong modal `Quên mật khẩu?`, chọn `"Tài khoản Manager / Hỗ trợ đặc biệt? Dùng mã 6 số từ Quản trị"`. Hiện Zalo/SĐT do Admin cấu hình (nếu có).
  2. Nhập mã tài khoản và mã 6 số → `POST /api/auth/reset-password/verify` (tra `password_reset_codes`; từ chối `admin` và từ chối sinh viên đã `email_verified = 1`).
  3. Nhập & xác nhận mật khẩu mới → `POST /api/auth/reset-password/confirm` → cập nhật `password_hash`, tiêu thụ mã và xóa toàn bộ `sessions` (giữ `is_locked`).
- **Liên kết**: `AuthModal.tsx`, `auth.ts` (`/reset-password/*`); Test: `tests/api.test.ts` #8, #13.

#### `UC-STU-05`: Hồ sơ cá nhân, Đổi mật khẩu & Xác nhận email trường bổ sung
- **Tác nhân chính**: Sinh viên (API `PUT /profile`, `PUT /password` dùng `requireAuth`; API `/profile/email-code`, `/profile/verify-email` yêu cầu `role = 'student'`).
- **Luồng chính**:
  1. Xem `studentId` chỉ đọc, vai trò (`Sinh viên UED` / `Manager` / `Quản trị viên (Admin)`), avatar, thông tin lớp/ngành/SĐT/Zalo/email và đổi mật khẩu (thu hồi phiên khác).
  2. **Đối với sinh viên cũ (`!user.emailVerified`)**: Khối **"Xác nhận email trường UED"** hiển thị địa chỉ chỉ đọc `<studentId>@ued.udn.vn`, nút `"Gửi mã xác nhận"` (`POST /api/auth/profile/email-code`), ô nhập OTP 6 số và nút `"Xác nhận email trường"` (`POST /api/auth/profile/verify-email`). Khi xác nhận thành công, `email_verified = 1`, `email = <studentId>@ued.udn.vn`, badge chuyển thành `"Đã xác nhận email trường"` và sinh viên tự dùng được luồng Quên mật khẩu qua email.
- **Liên kết**: `ProfilePage.tsx`, `auth.ts`; Test: `tests/api.test.ts` #2, #18, `e2e.mjs` #8.

#### `UC-STU-06` đến `UC-STU-09`: Đăng bài, Quản lý bài của tôi, Chat 1-1 và Báo cáo minh chứng
- **Chi tiết giữ nguyên theo quy tắc V1**:
  - `UC-STU-06`: `/post` → `POST /api/listings` (tối đa 5 bài/giờ, 4 ảnh `<= 2 MB`, kiểm tra `pricingRule` & cấu hình đang bật).
  - `UC-STU-07`: `/my-listings`, `/listings/:id/edit` → `PUT /listings/:id` (về `pending`), `PATCH .../fulfillment` (`available`/`reserved`/`completed`), `DELETE /listings/:id` (đã gắn rate limit `30/15 phút`).
  - `UC-STU-08`: `/messages` → `POST /conversations` (tái sử dụng theo `listing_id + buyer_id`), `GET /conversations` (sắp theo hoạt động mới nhất + `unreadCount`/`hasUnread`/`totalUnreadCount`), `GET /conversations/unread-count` (badge trên header), `GET /conversations/:id/messages?limit=&before=&after=&markRead=` (tải 25 tin mới nhất, phân trang con trỏ bằng `rowid` khi cuộn lên đầu mà giữ vị trí đọc, polling `after=` tự cuộn nếu ở cuối hoặc hiện nút `"Có tin nhắn mới"` nếu đang đọc lịch sử), `POST /conversations/:id/read` (cập nhật `conversation_reads`), `POST .../messages` (`30 tin/phút`). Kiểm tra chặt quyền tham gia hội thoại (`403` cho người ngoài).
  - `UC-STU-09`: `/my-reports` → `POST /files/upload` (`evidence`: ảnh `<= 5 MB`, video `<= 15 MB`, tối đa 3 tệp) → `POST /reports` (`5/giờ`).

---

### Nhóm 3 & 4: Manager (`UC-MGR-*`) và Admin (`UC-ADM-*`)

- `UC-MGR-01`: Duyệt / Từ chối bài đăng (`POST /api/manager/listings/:id/review`, log `moderation_logs`).
- `UC-MGR-02`: Tìm kiếm không dấu & lọc kết hợp Sinh viên trên `/manager/students` (`GET /api/manager/students`).
- `UC-MGR-03`: Khóa (`reason >= 5`, xóa sessions) / Mở khóa Sinh viên (`PATCH /api/manager/students/:id/lock`).
- `UC-MGR-04`: **(Chuyển tiếp có kiểm soát)** API `/api/manager/students/:id/{reset-code,force-reset-password}` đã gỡ nút khỏi UI và chặn `403` cho sinh viên `email_verified = 1`; chỉ mở tạm cho tài khoản OCR cũ `email_verified = 0` khi `LEGACY_STUDENT_RESET_ENABLED = "true"`.
- `UC-MGR-05`: Xem báo cáo, mở minh chứng riêng tư & cập nhật trạng thái xử lý (`PATCH /api/manager/reports/:id`).
- `UC-MGR-06`: Quản lý 4 nhóm Cấu hình bài đăng dùng chung giữa Manager (`/manager/*`) và Admin (`/admin/*`) qua `requireStaff`.
- `UC-ADM-01`: Dashboard Tổng quan (`/admin/overview`, `GET /api/admin/overview`).
- `UC-ADM-02`: Tạo mới (tự sinh mã `mgr-<slug>`) và đổi tên Manager (`/admin/managers`).
- `UC-ADM-03`: Khóa/Mở khóa và Cấp mã 6 số đặt lại mật khẩu cho Manager.
- `UC-ADM-04`: Cấu hình SĐT/Zalo hỗ trợ cho khôi phục tài khoản Manager (`PUT /api/admin/support-contact`).
