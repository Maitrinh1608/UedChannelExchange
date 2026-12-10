# Trạm trao đổi UED (`ued-channel-exchange`)

**Trạm trao đổi UED** là kênh thanh lý, tặng 0đ và tìm đồ dùng sinh hoạt dành cho sinh viên **Trường Đại học Sư phạm – Đại học Đà Nẵng (UED)**.
Repo mã nguồn giữ định danh kỹ thuật `UedChannelExchange` và URL triển khai `https://ued-channel-exchange.ued-channel-exchange.workers.dev`.

## Kiến trúc & Công nghệ (100% gói miễn phí)

- **Frontend (`apps/web/`)**: React, Vite, TypeScript, Tailwind CSS — giao diện tiếng Việt ưu tiên điện thoại (nền màu be & xanh dương).
- **Backend (`apps/api/`)**: Hono, TypeScript chạy trên **Cloudflare Workers Free**, deploy cùng một Worker và chung tên miền với frontend (`/api/*`).
- **Cơ sở dữ liệu (`apps/api/migrations/`)**: **Cloudflare D1 Free** lưu tài khoản (`student`, `manager`, `admin`), phiên đăng nhập, cấu hình hệ thống (loại bài đăng, danh mục, tình trạng món đồ, khu vực giao nhận), bài đăng, lịch sử duyệt, hội thoại, tin nhắn, báo cáo, mã OTP/đặt lại mật khẩu và metadata tệp đính kèm.
- **Lưu trữ tệp**: **Supabase Storage Free** với 2 bucket riêng tư (`ued-listing-images` và `ued-report-evidence`). Mọi tệp đều được kiểm tra quyền truy cập qua backend `/api/files/:id`.
- **Xác nhận sinh viên & Khôi phục mật khẩu qua email trường**: Sinh viên đăng ký và đặt lại mật khẩu bằng mã OTP 6 chữ số gửi tới địa chỉ `<mã sinh viên>@ued.udn.vn` thông qua **Upstash Redis Free** (hàng chờ + rate limit) và **Gmail API (OAuth2)** / Resend. Tài khoản cũ chưa xác nhận email trường có thể bổ sung xác nhận ngay trong trang Hồ sơ cá nhân (`/profile`).

---

## Vai trò & Đường dẫn chính

- **Khách truy cập**: `/` (Trang chủ), `/listings/:id` (Chi tiết bài đã duyệt), `/login`, `/register`.
- **Sinh viên (`student`)**: `/post` (Đăng tin), `/my-listings`, `/messages`, `/my-reports`, `/profile` (Hồ sơ cá nhân, ảnh đại diện, xác nhận email trường cho tài khoản cũ, đổi mật khẩu).
- **Manager (`manager`)**: `/manager` — Duyệt/từ chối bài đăng, xử lý báo cáo kèm minh chứng riêng tư, quản lý & khóa/mở khóa tài khoản sinh viên, cấu hình bài đăng.
- **Admin (`admin`)**: `/admin` — Tổng quan Dashboard, cấu hình Loại bài đăng, Danh mục đồ dùng, Tình trạng món đồ, Khu vực giao nhận, tạo/sửa/khóa/cấp mã đặt lại mật khẩu cho Manager và cấu hình SĐT/Zalo hỗ trợ.

---

## Cấu trúc thư mục

```text
UedChannelExchange/
├── apps/
│   ├── api/
│   │   ├── migrations/              # SQL migrations cho Cloudflare D1 (0001 -> 0013)
│   │   └── src/                     # Backend Hono + TypeScript
│   └── web/
│       ├── .env.example             # Biến môi trường mẫu của Vite (VITE_API_BASE=/api)
│       ├── public/                  # Tài nguyên tĩnh & _headers (Security Headers / CSP)
│       └── src/                     # Frontend React + Vite + TypeScript
├── docs/                            # Tài liệu đặc tả, đánh giá & checklist nghiệm thu (.md & Tram_trao_doi_UED_Tai_lieu_he_thong.docx)
├── scripts/
│   ├── create-admin.mjs             # Script tạo tài khoản Admin đầu tiên (nhập mật khẩu ẩn)
│   └── create-manager.mjs           # Script tạo tài khoản Manager qua CLI (tùy chọn)
├── tests/                           # Kiểm thử đơn vị & tích hợp API
├── wrangler.toml                    # Cấu hình Cloudflare Worker, Assets, D1 & Cron Trigger
├── .dev.vars.example                # Biến bí mật mẫu khi chạy Wrangler local
└── .github/workflows/deploy.yml     # CI kiểm tra build/test & tự động deploy
```

---

## Cài đặt và chạy Local

### 1. Cài đặt gói phụ thuộc

```bash
npm install
npm --prefix apps/web install
```

### 2. Cấu hình biến môi trường local

- **Worker local**: sao chép `.dev.vars.example` thành `.dev.vars` cạnh `wrangler.toml` (không commit `.dev.vars`).
- **Frontend Vite**: sao chép `apps/web/.env.example` thành `apps/web/.env` nếu cần chỉnh `VITE_API_BASE` (không commit `apps/web/.env`).

### 3. Chạy D1 migration & kiểm thử

```bash
npm run db:migrate:local
npm run typecheck
npm test
npm run build
```

### 4. Tạo tài khoản Admin đầu tiên

Mật khẩu được nhập qua lời nhắc ẩn trực tiếp trong terminal (không có mật khẩu mặc định):

```bash
# Trên production (Cloudflare D1 remote)
npm run admin:create -- --student-id ADMIN01 --name "Quản trị hệ thống UED" --remote

# Hoặc trên local
npm run admin:create -- --student-id ADMIN01 --name "Quản trị hệ thống UED" --local
```

Sau khi đăng nhập bằng tài khoản Admin tại `/login`, mở mục **Quản trị** (`/admin`) để tạo tài khoản Manager và cấu hình danh mục/khu vực.

---

## Triển khai Cloudflare & Supabase Free

### 1. Cấu hình Supabase Storage Free (2 Private bucket)

1. Tạo project miễn phí trên [Supabase](https://supabase.com) và tạo **2 Private bucket**:
   - `ued-listing-images` (ảnh bài đăng & ảnh đại diện)
   - `ued-report-evidence` (ảnh/video minh chứng báo cáo)
2. Đặt secrets cho Cloudflare Worker (không đưa vào frontend hay Git):

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```

### 2. Chạy migration và Deploy

```bash
npm run db:migrate:remote
npm run deploy
```

### 3. Đổi sang một Cloudflare D1 database khác (khi cần)

1. Sửa `database_name` và `database_id` trong `wrangler.toml`, **giữ nguyên `binding = "DB"`**.
2. Cập nhật tên database trong các lệnh `db:migrate:*` của `package.json`, `scripts/create-admin.mjs`, `scripts/create-manager.mjs` và `.github/workflows/deploy.yml` nếu đang ghi tên database cũ.
3. Chạy `npm run db:migrate:remote` **trước khi** chạy `npm run deploy`.
4. *Lưu ý*: đổi sang D1 mới sẽ bắt đầu từ database trống; nếu muốn giữ dữ liệu hiện có, cần export/import dữ liệu riêng trước khi chuyển.

---

## Kiểm tra & khôi phục Supabase Free trước buổi demo

Dự án **Supabase Free** có thể bị tự động tạm dừng (*paused*) sau khoảng 7 ngày ít hoạt động:

1. Cloudflare D1 vẫn lưu tài khoản, bài đăng, chat và báo cáo nên đăng nhập và nhắn tin vẫn hoạt động.
2. Trước buổi demo, vào [Supabase Dashboard](https://supabase.com/dashboard) — nếu thấy trạng thái **Paused**, nhấn **Restore project** và chờ 1–2 phút.
3. Mở `/api/health` trên Worker để xác nhận `"storageMode": "supabase"`.

---

## Upstash Redis Free, hàng chờ Gmail OTP & Rate Limit

- **Hàng chờ & Outbox**: Mã OTP 6 chữ số (đăng ký, quên mật khẩu sinh viên, xác nhận email trong hồ sơ) gửi tới `<mã sinh viên>@ued.udn.vn` được ghi vào bảng D1 `background_jobs` (mã hóa AES-GCM bằng `QUEUE_ENCRYPTION_KEY`) và đẩy vào hàng chờ Upstash Redis (`LPUSH`). Consumer chạy qua Cloudflare Cron Trigger (`* * * * *`) và `executionCtx.waitUntil`, dùng khóa phân tán Redis + kiểm tra `used_at` / `revoked_at` / `expires_at` trước khi gửi.
- **Khóa bí mật Cloudflare Secrets**:
  - `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` (Upstash Redis Free)
  - Gmail API (`EMAIL_PROVIDER=gmail`, scope `https://www.googleapis.com/auth/gmail.send`): `EMAIL_FROM`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`
  - (Tuỳ chọn thay thế nếu dùng Resend: `RESEND_API_KEY` & `EMAIL_FROM`)
  - `REGISTRATION_OTP_SECRET`, `QUEUE_ENCRYPTION_KEY`, `RESET_CODE_SECRET`, `CRON_SECRET`
- **Biến cấu hình công khai (`wrangler.toml` / `.dev.vars.example`)**:
  - `APP_NAME = "Trạm trao đổi UED"`, `EMAIL_PROVIDER = "gmail"`, `EMAIL_DOMAIN = "ued.udn.vn"`, `EMAIL_VERIFICATION_ENABLED = "true"`, `EMAIL_DAILY_QUOTA = "90"`.
  - `LEGACY_STUDENT_RESET_ENABLED = "false"`: đã đóng API reset sinh viên qua Manager sau khi hoàn tất chuyển tiếp sang email trường.
  - **Chạy local (`.dev.vars`)**: mặc định đặt `EMAIL_VERIFICATION_ENABLED=false` để tránh vô tình gửi email thật; chỉ bật `true` trên máy khi đã điền đủ biến Redis và Gmail.
- **Rate limit & bảo mật**: áp dụng bộ đếm nguyên tử có TTL trên Redis (dự phòng bằng bảng `rate_limits` trên D1 khi Redis gián đoạn), trả HTTP `429` kèm `Retry-After`. Kiểm tra CSRF/Origin cho các API ghi và áp dụng CSP chặt chẽ trong `apps/web/public/_headers` (không bật `wasm-unsafe-eval`, CDN ngoài hay `camera`).
