# UedChannelExchange

**UedChannelExchange** là kênh thanh lý, tặng 0đ và tìm đồ dùng sinh hoạt dành cho sinh viên **Trường Đại học Sư phạm – Đại học Đà Nẵng (UED)**.

## Kiến trúc & Công nghệ (100% gói miễn phí)

- **Frontend (`apps/web/`)**: React, Vite, TypeScript — giao diện tiếng Việt ưu tiên điện thoại (xanh lá đậm & nền kem).
- **Backend (`apps/api/`)**: Hono, TypeScript chạy trên **Cloudflare Workers Free**, deploy cùng một Worker và chung tên miền với frontend (`/api/*`).
- **Cơ sở dữ liệu (`apps/api/migrations/`)**: **Cloudflare D1 Free** lưu tài khoản, phiên đăng nhập, danh mục, bài đăng, lịch sử duyệt, hội thoại, tin nhắn, báo cáo và metadata tệp đính kèm.
- **Lưu trữ tệp**: **Supabase Storage Free** với 2 bucket riêng tư (`ued-listing-images` và `ued-report-evidence`). Mọi tệp đều được kiểm tra quyền truy cập qua backend `/api/files/:id`, không tạo URL công khai cho tệp minh chứng hoặc ảnh bài chưa duyệt.
- **Đối chiếu thẻ sinh viên**: **PDF.js** + **Tesseract.js** chạy hoàn toàn trong trình duyệt. Ảnh/PDF thẻ không gửi lên cloud, không lưu tệp, không ghi nội dung OCR vào log.

> **Lưu ý quan trọng về OCR phía trình duyệt (bản demo):**
> OCR bằng Tesseract.js và PDF.js phía trình duyệt là bước đối chiếu chữ tự động phục vụ bản demo. Kết quả này **không chứng thực thẻ thật** hay chứng minh người đăng ký là chủ thẻ, và có thể bị giả mạo nếu người dùng tự gửi yêu cầu API trực tiếp. Hệ thống **không** dùng kết quả OCR để cấp quyền quản trị (Manager) và không quảng cáo rằng danh tính đã được xác minh chính thức.

---

## Cấu trúc thư mục

```text
UedChannelExchange/
├── apps/
│   ├── api/
│   │   ├── migrations/              # SQL migrations cho Cloudflare D1
│   │   └── src/                     # Backend Hono + TypeScript
│   └── web/                         # Frontend React + Vite + TypeScript + OCR
├── scripts/
│   ├── create-manager.mjs           # Script tạo tài khoản Manager (riêng biệt)
│   └── generate-demo-cards.mjs      # Tạo bộ thẻ sinh viên mẫu DEMO
├── demo-assets/                     # Các tệp thẻ mẫu DEMO để kiểm thử
├── tests/                           # Kiểm thử đơn vị & tích hợp API
├── wrangler.toml                    # Cấu hình Cloudflare Worker, Assets & D1
├── .env.example                     # Biến môi trường mẫu (CI/CD & secrets)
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

### 2. Cấu hình biến local

Sao chép `.dev.vars.example` thành `.dev.vars` (tệp này đã được bỏ qua trong `.gitignore`):

```bash
cp .dev.vars.example .dev.vars
```

- Khi chưa nối Supabase, giữ `LOCAL_STORAGE_FALLBACK=true` trong `.dev.vars` để chạy thử upload/download đầy đủ trên máy local.
- Khi đã tạo Supabase Storage, điền `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`.

### 3. Chạy D1 migration local

```bash
npm run db:migrate:local
```

### 4. Tạo tài khoản Manager

Tài khoản Manager **không** thể tạo qua API đăng ký công khai. Dùng script riêng:

```bash
node scripts/create-manager.mjs --student-id MANAGER01 --name "Quản trị viên UED" --password "MatKhauManh@2026" --local
```

*(Thay `--local` bằng `--remote` để tạo Manager trên Cloudflare D1 production, hoặc `--sql-only` để xuất câu lệnh SQL.)*

### 5. Chạy ứng dụng local

```bash
# Cách 1: Build web và chạy chung trên 1 cổng Wrangler (giống production)
npm run dev

# Cách 2: Chạy song song API (8787) và Vite HMR (5173)
npm run dev:api
npm run dev:web
```

### 6. Kiểm tra mã nguồn và chạy test

```bash
npm run typecheck
npm test
npm run build
```

---

## Thiết lập hạ tầng miễn phí & Triển khai Cloudflare

### 1. Đăng nhập Cloudflare & tạo D1 database

```bash
npx wrangler login
npx wrangler d1 create ued-channel-exchange-db
```

Lấy `database_id` từ kết quả lệnh trên và thay vào trường `database_id` trong tệp `wrangler.toml`.

Chạy migration lên D1 production:

```bash
npm run db:migrate:remote
```

Tạo tài khoản Manager trên D1 production:

```bash
node scripts/create-manager.mjs --student-id MANAGER01 --name "Quản trị viên UED" --password "<MAT_KHAU_MANH>" --remote
```

### 2. Tạo Supabase Storage Free (2 bucket riêng tư)

1. Tạo một project miễn phí trên [Supabase](https://supabase.com).
2. Vào **Storage → New bucket** và tạo **2 bucket riêng tư** (tắt tùy chọn *Public bucket*):
   - `ued-listing-images` (ảnh bài đăng)
   - `ued-report-evidence` (ảnh/video minh chứng báo cáo)
3. Vào **Project Settings → API**, lấy `Project URL` và `service_role` key.
4. Đặt secrets cho Cloudflare Worker (không commit lên Git):

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```

### 3. Deploy lên Cloudflare Workers Free

```bash
npm run deploy
```

Worker sẽ được triển khai tại URL công khai miễn phí:
`https://ued-channel-exchange.<cloudflare-subdomain>.workers.dev`

### 4. Tự động deploy qua GitHub Actions

Trong repository GitHub → **Settings → Secrets and variables → Actions**, thêm 2 secret giới hạn quyền (Cloudflare API Token chỉ cấp quyền `Workers Scripts:Edit` và `D1:Edit`):
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Khi push lên nhánh `main`, workflow `.github/workflows/deploy.yml` sẽ tự động:
1. Kiểm tra `typecheck`, `npm test`, `build`.
2. Chạy `wrangler d1 migrations apply ued-channel-exchange-db --remote` trước khi deploy.
3. Deploy phiên bản mới bằng `wrangler deploy`.

---

## Kiểm tra & khôi phục Supabase Free trước buổi demo

Dự án **Supabase Free** có thể bị tự động tạm dừng (*paused*) sau khoảng 7 ngày không có truy cập:

1. **Dữ liệu không bị mất**: Cloudflare D1 vẫn lưu toàn bộ tài khoản, bài đăng, trạng thái duyệt, cuộc trò chuyện, tin nhắn và báo cáo, nên ứng dụng vẫn đăng nhập, tìm kiếm và nhắn tin bình thường.
2. **Cách kiểm tra trước demo**:
   - Đăng nhập [Supabase Dashboard](https://supabase.com/dashboard) và kiểm tra trạng thái project.
   - Nếu thấy trạng thái **Paused**, bấm **Restore project** và chờ 1–2 phút để Storage hoạt động lại.
   - Mở `https://ued-channel-exchange.<cloudflare-subdomain>.workers.dev/api/health` để xác nhận `"storageMode": "supabase"` và thử tải lên 1 ảnh mẫu.

---

## Bộ dữ liệu & thẻ mẫu DEMO

- 5 bài đăng mẫu được seed sẵn từ `apps/api/migrations/0002_seed_categories_and_demo.sql` và gắn nhãn **`Dữ liệu demo`**.
- Thư mục `demo-assets/` (tạo lại bằng `npm run demo:cards`) chứa các tệp thẻ sinh viên mẫu ghi rõ **DEMO**:
  - `demo-card-text.pdf`: PDF có lớp chữ hợp lệ (`0001202601`).
  - `demo-card-multipage.pdf`: PDF 2 trang (chọn Trang 2 với mã `0001202602`).
  - `demo-card-wrong-school.pdf`: PDF chỉ có "Đại học Đà Nẵng" (bị từ chối đúng quy tắc).
  - `demo-card-mismatch-id.pdf`: PDF sai mã sinh viên (`0001202699`).
  - `demo-card-valid.svg`: Thẻ mẫu DEMO để chụp/kiểm thử OCR ảnh.
