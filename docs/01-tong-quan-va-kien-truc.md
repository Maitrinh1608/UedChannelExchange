# 1. Tổng quan và Kiến trúc Hệ thống

**Căn cứ đối chiếu**: Mã nguồn hiện tại trong workspace (`apps/web/`, `apps/api/`, `wrangler.toml`).

## 1.1. Bài toán, Mục tiêu và Phạm vi V1

### Bài toán và mục tiêu
Sinh viên Trường Đại học Sư phạm – Đại học Đà Nẵng (UED) có nhu cầu thanh lý đồ dùng cũ (quạt, bàn học, giáo trình, xe đạp), tặng đồ miễn phí `0đ` hoặc đăng tin tìm mua đồ quanh khu vực trường, KTX UED và Hòa Khánh. **Trạm trao đổi UED** cung cấp một kênh tập trung dành riêng cho cộng đồng UED với quy trình kiểm duyệt trước khi công khai, nhắn tin trực tiếp (có badge chưa đọc và tải lịch sử theo con trỏ), báo cáo vi phạm có minh chứng và xác nhận sinh viên qua email trường `@ued.udn.vn`.

### Phạm vi hiện tại (Đã thấy trong code)
- **Hỗ trợ**:
  - Ba quy tắc giá mở rộng: `sell_price` (Bán thanh lý nhập giá > 0đ), `free_zero` (Tặng 0đ), `wanted_budget` (Tìm đồ có ngân sách tùy chọn).
  - Giao nhận trực tiếp theo **khu vực giao nhận** (KTX UED, Cổng chính UED, Hòa Khánh Nam/Bắc, Liên Chiểu...); hai bên tự hẹn điểm giao cụ thể qua chat.
  - Kiểm duyệt bài đăng 100% trước khi công khai; quản lý báo cáo vấn đề kèm ảnh/video minh chứng riêng tư.
  - **Xác nhận sinh viên UED chỉ bằng Email trường (`<mã sinh viên>@ued.udn.vn`)** thông qua mã OTP 6 chữ số (qua Gmail API + Upstash Redis Outbox) cho cả luồng Đăng ký mới, Quên mật khẩu sinh viên và Xác nhận bổ sung trong Hồ sơ đối với tài khoản cũ.
- **Không làm trong V1**: Không có chức năng đổi đồ lấy đồ trực tiếp, thanh toán trực tuyến, đặt cọc, thu phí trung gian hay điều phối đơn vị vận chuyển. Đã gỡ bỏ hoàn toàn chức năng OCR / đọc ảnh / đọc PDF thẻ sinh viên.

### Đối tượng sử dụng
1. **Khách truy cập** (chưa đăng nhập).
2. **Sinh viên UED** (`role = 'student'`).
3. **Manager** (`role = 'manager'` — quản lý vận hành: duyệt bài, quản lý sinh viên, xử lý báo cáo và cấu hình bài đăng).
4. **Admin** (`role = 'admin'` — quản trị hệ thống: xem tổng quan toàn hệ thống, quản lý tài khoản Manager, cấu hình liên hệ hỗ trợ cho Manager và cấu hình bài đăng).

---

## 1.2. Kiến trúc Thực tế và Vai trò Từng Thành phần (100% Gói Miễn phí)

| Thành phần | Công nghệ / Dịch vụ | Vai trò thực tế trong code | Trạng thái xác minh |
| --- | --- | --- | --- |
| **Frontend SPA** | React 19 + Vite 6 + TypeScript + Tailwind CSS v4 | Giao diện tiếng Việt ưu tiên mobile (nền be `#f4ece0`, xanh dương `#123a6d`/`#2563eb`), phân tách layout theo vai trò (`PublicLayout`, `AdminLayout`, `ManagerLayout`), build vào `apps/web/dist` và phục vụ qua Cloudflare Worker Assets. | Đã thấy trong code, Đã xác minh trên production |
| **Backend API** | Hono 4 + TypeScript trên Cloudflare Workers Free | Phục vụ `/api/*` trên cùng tên miền với SPA, thực thi xác thực phiên cookie, CSRF/Origin, rate limit, phân quyền và xử lý cron job nền. Entry: `apps/api/src/index.ts`. | Đã thấy trong code, Đã xác minh trên production |
| **Cơ sở dữ liệu chính** | Cloudflare D1 Free (`ued-channel-exchange-db`) | SQLite quản lý tài khoản, phiên đăng nhập, danh mục/loại bài/tình trạng/khu vực, bài đăng, log duyệt, hội thoại, tin nhắn, báo cáo, metadata tệp đính kèm, mã OTP đăng ký (`registration_email_codes`), mã OTP quên mật khẩu & hồ sơ (`email_otp_codes`), mã reset Manager (`password_reset_codes`), outbox `background_jobs` và fallback `rate_limits`. | Đã thấy trong code, Đã xác minh trên production |
| **Kho lưu trữ tệp** | Supabase Storage Free (2 Private Bucket) | Lưu ảnh bài đăng & ảnh đại diện (`ued-listing-images`) và ảnh/video minh chứng báo cáo (`ued-report-evidence`). Mọi lượt đọc tệp đi qua backend `/api/files/:id` kiểm tra quyền, không mở public URL Supabase. | Đã thấy trong code, Đã xác minh trên production (`/api/health`: `storageMode: "supabase"`) |
| **Hàng chờ & Rate Limit** | Upstash Redis Free (REST `/pipeline`) | Đếm bộ đếm rate limit nguyên tử bằng script Lua (`INCR + EXPIRE`), lưu hàng chờ job gửi email (`LPUSH`/`RPOP`) và khóa phân tán consumer (`SET NX PX`). Tự dự phòng bằng D1 `rate_limits` khi Redis lỗi (trừ bước gửi OTP tức thời trả 503 và hủy OTP để tránh gửi dồn). | Đã thấy trong code, Đã xác minh trên production (`redisReachable: true`) |
| **Gửi Email OTP** | Gmail API (OAuth2 scope `gmail.send`) / Resend (tùy biến `EMAIL_PROVIDER`) | Gửi mã OTP 6 chữ số tới `<mã sinh viên>@ued.udn.vn` cho cả 3 mục đích (`register`, `forgot_password`, `profile_verify`) trong consumer nền bằng OAuth2 `refresh_token` → `access_token` và RFC 2822 base64url MIME. Giới hạn bảo vệ quota ngày (`EMAIL_DAILY_QUOTA=90`). | Đã thấy trong code, Đã có test (`tests/api.test.ts` #14, #15, #17, #18); Gửi thật trên production: **Chưa xác minh** |

---

## 1.3. Sơ đồ Kiến trúc và Đường đi của Dữ liệu

```mermaid
flowchart LR
    User["Trình duyệt người dùng<br/>(Khách / Sinh viên / Manager / Admin)"]
    Assets["Cloudflare Worker Assets<br/>(SPA React + Tailwind + _headers CSP)"]
    API["Cloudflare Worker API (Hono)<br/>CSRF/Origin + Auth Middleware + Cron"]
    D1[("Cloudflare D1 Free<br/>Dữ liệu chính + OTP + Outbox + RateLimit Fallback")]
    Redis[("Upstash Redis Free (REST)<br/>Hàng chờ LPUSH/RPOP + Lock + RateLimit")]
    Supa[("Supabase Storage Free<br/>Private Buckets (Ảnh / Video)")]
    Gmail["Google OAuth2 & Gmail API<br/>(scope: gmail.send)"]

    User -- "HTTPS cùng tên miền (CSP chặt, không CDN/WASM)" --> Assets
    User -- "Fetch /api/* (Cookie HttpOnly)" --> API
    API -- "SQL tham số hóa" --> D1
    API -- "REST /pipeline (Lua + Lock)" --> Redis
    API -- "Upload / Download có kiểm quyền" --> Supa
    API -- "Consumer (waitUntil / Cron 1 phút)<br/>Giải mã AES-GCM OTP & Gửi thư" --> Gmail
```

---

## 1.4. Các Dịch vụ Tích hợp Bên ngoài

> **Lưu ý về vai trò tích hợp**: Supabase Storage, Upstash Redis và Gmail API là **hạ tầng tích hợp** phía backend. Chúng chỉ tham gia trực tiếp như hệ thống ngoài trong các use case có tải tệp (`UC-STU-05`, `UC-STU-06`, `UC-STU-09`), xếp hàng/gửi OTP (`UC-STU-01`, `UC-STU-04`, `UC-STU-05B`) hoặc đếm rate limit.

1. **Supabase Storage Free** (`apps/api/src/lib/storage.ts`):
   - Khi `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` hợp lệ, Worker upload qua `/storage/v1/object/<bucket>/<key>` và đọc qua `/storage/v1/object/authenticated/<bucket>/<key>` bằng service role key.
   - Khi thiếu cấu hình Supabase và `LOCAL_STORAGE_FALLBACK=true` (trong test/dev local), tệp được mã hóa Base64 lưu tạm vào cột `attachments.local_data_base64`.
   - Nếu Supabase Free bị tạm dừng (*Paused* sau 7 ngày không hoạt động) hoặc quá hạn mức, backend trả HTTP `503` hoặc `507` với thông báo tiếng Việt rõ ràng.
2. **Upstash Redis Free** (`apps/api/src/lib/redis.ts`):
   - Giao tiếp qua HTTP REST `<UPSTASH_REDIS_REST_URL>/pipeline` với `Authorization: Bearer <token>` và timeout `4000ms`.
   - Khi Redis gián đoạn: rate limit thông thường tự chuyển sang bảng D1 `rate_limits`; riêng luồng gửi mã OTP email trả `503` và hủy mã ngay để tránh mất lượt ngầm hoặc gửi dồn khi Redis phục hồi.
3. **Google OAuth2 & Gmail API** (`apps/api/src/lib/email-provider.ts`):
   - Hoạt động khi `EMAIL_PROVIDER=gmail`, `EMAIL_VERIFICATION_ENABLED=true` và có đủ `EMAIL_FROM`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` trên Worker Secrets.
   - Hệ thống ép chặt tên miền gửi OTP chỉ nhận `ued.udn.vn` (`isStrictSchoolEmail`), dựng từ `studentId` dạng chỉ số (`6–20` chữ số, giữ nguyên `0` đầu) chứ không chấp nhận địa chỉ email tùy ý từ trình duyệt.
   - Lỗi `429`/`5xx` được đánh dấu `retryable` để backoff (`15s`, `30s`); lỗi xác thực vĩnh viễn (`invalid_grant`, `4xx`) đánh dấu `failed`.
