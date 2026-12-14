# 5. Bảo mật, Triển khai và Vận hành

**Căn cứ đối chiếu**: Mã nguồn workspace hiện tại (`apps/api/src/index.ts`, `apps/api/src/lib/`, `apps/web/public/_headers`, `wrangler.toml`, `.dev.vars.example`).

## 5.1. Phiên đăng nhập, Cookie và Thu hồi Phiên (Đã thấy trong code)

| Thuộc tính | Sinh viên (`student`) | Nhân sự quản lý (`admin` / `manager`) |
| --- | --- | --- |
| **Tên Cookie** | `ued_session` | `ued_session` |
| **Thuộc tính Cookie** | `HttpOnly`, `SameSite=Lax`, `Secure` (khi HTTPS) | `HttpOnly`, `SameSite=Lax`, `Secure` (khi HTTPS) |
| **Lưu trữ token** | Băm `SHA-256` (`sessions.token_hash`) | Băm `SHA-256` (`sessions.token_hash`) |
| **Thời hạn tối đa** | 24 giờ (`STUDENT_MAX_TTL_MS = 86.400.000 ms`), không set `Max-Age` (session cookie — đóng trình duyệt là hết phiên) | 8 giờ (`STAFF_MAX_TTL_MS = 28.800.000 ms`), không set `Max-Age` (session cookie) |
| **Idle timeout** | **60 phút** (`STUDENT_IDLE_TTL_MS`), chỉ gia hạn `last_active_at` khi có request tương tác; các endpoint polling passive (`/api/auth/me`, `/api/health`, `/api/conversations/unread-count`, `/api/conversations`, `GET /api/conversations/:id/messages`) không kéo dài phiên. | **30 phút** (`STAFF_IDLE_TTL_MS`), chỉ gia hạn `last_active_at` khi có request tương tác; các endpoint polling passive không kéo dài phiên. |
| **Thu hồi phiên tức thì** | - Bấm Đăng xuất (`POST /api/auth/logout`)<br/>- Bị Manager khóa<br/>- Đặt lại mật khẩu thành công qua OTP email trường (`POST /forgot-password/confirm`)<br/>- Đổi mật khẩu (xóa mọi phiên khác `id != currentSessionId`) | - Bấm Đăng xuất<br/>- Bị Admin khóa tài khoản<br/>- Đặt lại mật khẩu thành công qua mã 6 số |

---

## 5.2. Kiểm tra CSRF/Origin, Security Headers và An toàn Tệp

1. **Chống CSRF trên API ghi (`apps/api/src/index.ts`)**:
   - Mọi request `POST`, `PUT`, `PATCH`, `DELETE` tới `/api/*`:
     - Nếu `Sec-Fetch-Site: cross-site` → trả `403`.
     - Nếu có `Origin` (hoặc `Referer` khi thiếu `Origin`) không khớp `requestUrl.origin` hay `ALLOWED_ORIGINS` (ngoại trừ cặp `localhost` ↔ `127.0.0.1` khi chạy local proxy) → trả `403`.
2. **Security Headers (Đã siết chặt sau khi gỡ OCR/Camera)**:
   - API (`apps/api/src/index.ts`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (ngoại trừ `/api/files/*`), `Cache-Control: no-store`.
   - SPA Assets (`apps/web/public/_headers`): đặt `Permissions-Policy: camera=(), microphone=(), geolocation=()` và CSP chặt `default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` (đã gỡ hoàn toàn `'wasm-unsafe-eval'`, `blob:` script/worker và các CDN bên ngoài).
3. **Mật khẩu, Mã OTP & Mã hóa Job**:
   - Mật khẩu băm bằng `PBKDF2-SHA256` 100.000 vòng với salt 16 byte ngẫu nhiên, so sánh bằng `timingSafeEqual` (`crypto.ts`).
   - Mã OTP email trường được băm tách miền theo mục đích (`purpose` ∈ `{register, forgot_password, profile_verify}`, `studentId`, `codeId`) bằng `REGISTRATION_OTP_SECRET`; mã đặt lại nhân sự băm bằng `RESET_CODE_SECRET`. Không ghi OTP hay mật khẩu vào log/response.
   - Payload hàng chờ gửi email (`background_jobs.encrypted_payload`) được mã hóa **AES-GCM** (IV 12 byte ngẫu nhiên + khóa dẫn xuất SHA-256 từ `QUEUE_ENCRYPTION_KEY`); queue Redis chỉ giữ `jobId`.
4. **Quyền đọc tệp & giới hạn kích thước (`validation.ts`, `files.ts`)**:
   - Ảnh bài đăng & ảnh đại diện: `JPG`, `PNG`, `WebP`, tối đa **2 MB/ảnh**, tối đa **4 ảnh/bài**.
   - Minh chứng báo cáo: ảnh `JPG`/`PNG`/`WebP` tối đa **5 MB** hoặc video `MP4`/`WebM`/`MOV` tối đa **15 MB**, tối đa **3 tệp/báo cáo**.
   - `/api/files/:id`: kiểm tra `purpose === 'evidence'` chỉ cho người gửi/uploader hoặc Manager; `purpose === 'listing'` chỉ công khai khi bài đã `approved`, nếu `pending`/`rejected` chỉ chủ bài hoặc Manager mở được. Phản hồi luôn kèm `X-Content-Type-Options: nosniff`.

---

## 5.3. Bảng Hạn mức Rate Limit & Quota Email

| Thao tác / Endpoint | Khóa áp dụng | Giới hạn & Cửa sổ | HTTP & Header | Ghi chú cấu hình |
| --- | --- | --- | --- | --- |
| Đăng nhập (`POST /api/auth/login`) | Theo mã tài khoản (`login:id:*`) & IP (`login:ip:*`) | **5 lần sai / 15 phút** (ID)<br/>**30 lần sai / 15 phút** (IP) | `429` + `Retry-After` | Dùng Redis Lua nguyên tử + fallback D1 `rate_limits`. |
| Đăng ký (`POST /api/auth/register`) | Theo `studentId` & IP | **10 lượt / 15 phút** (MSV)<br/>**25 lượt / 15 phút** (IP) | `429` + `Retry-After` | Không khóa chặt theo riêng IP để tránh ảnh hưởng Wi-Fi ký túc xá. |
| Gửi mã email (`register`, `forgot-password`, `profile`) | Email cooldown, Email/giờ, IP/giờ & Quota ngày | **1 lượt / 60s / email**<br/>**3 lượt / giờ / email**<br/>**15 lượt / giờ / IP**<br/>**90 lượt / ngày** (`EMAIL_DAILY_QUOTA`) | `429` + `Retry-After` | Áp dụng chung bộ khóa `limit:otp:*` và quota ngày tính cả retry gửi lại. |
| Xác minh OTP (`register`, `forgot-password/verify`, `profile/verify-email`, `reset-password/verify`) | Theo mã (trong D1) & IP | **5 lần sai / mỗi mã** (khóa mã nguyên tử trong D1) + **20 lượt / 15 phút / IP** | `400` / `429` + `Retry-After` | `WHERE failed_attempts < 5` chống race condition đồng thời; không lộ tài khoản tồn tại. |
| Cấp mã reset bởi Admin (và legacy Manager nếu bật) | Theo người cấp & tài khoản đích | **20 mã / giờ / actor**<br/>**5 mã / giờ / target** | `429` + `Retry-After` | — |
| Tạo bài đăng mới (`POST /api/listings`) | Theo `user.id` | **5 bài mới / giờ** | `429` + `Retry-After` | Không áp lên `GET /api/listings`. |
| Sửa / Xóa bài, Cập nhật giao nhận, Hồ sơ, Đổi MK | Theo `user.id` | **30 lượt / 15 phút** | `429` + `Retry-After` | Bao gồm cả `DELETE /api/listings/:id`. |
| Nhắn tin (`POST /api/conversations/:id/messages`) | Theo `user.id` | **30 tin / phút** | `429` + `Retry-After` | — |
| Tạo hội thoại (`POST /api/conversations`) | Theo `user.id` | **20 lượt / giờ** | `429` + `Retry-After` | — |
| Tải tệp (`POST /api/files/upload`) | Theo `user.id` | **20 tệp / giờ** | `429` + `Retry-After` | — |
| Gửi báo cáo (`POST /api/reports`) | Theo `user.id` | **5 báo cáo / giờ** | `429` + `Retry-After` | — |

---

## 5.4. Xử lý Sự cố Dịch vụ Ngoài & Danh mục Biến Cấu hình

### Ứng xử khi dịch vụ gián đoạn
- **Upstash Redis lỗi**: Rate limit tự động fallback sang bảng `rate_limits` trong D1 (không bỏ qua giới hạn). Riêng bước gửi OTP email trả `503` (*"Hệ thống gửi mã qua email tạm thời gián đoạn. Vui lòng thử lại sau ít phút."*), hủy ngay mã vừa tạo để không gửi dồn khi Redis phục hồi.
- **Gmail API lỗi / Hết quota**: Lỗi `429`/`5xx` đẩy job sang `retrying` (backoff `15s`, `30s`, tối đa 3 lần); lỗi `invalid_grant`/`4xx` hoặc vượt `EMAIL_DAILY_QUOTA = 90` chuyển `failed` và hiển thị *"Đã hết lượt gửi mã hôm nay. Vui lòng quay lại vào ngày mai."* (không quay lại OCR).
- **Supabase Storage Free Paused / Hạn mức**: Trả `503` hoặc `507` giải thích rõ nguyên nhân; D1 vẫn phục vụ đăng nhập, xem text bài viết và chat.

### Biến môi trường và Nơi cấu hình

| Tên biến | Phân loại | Nơi đặt Production | Nơi đặt Local |
| --- | --- | --- | --- |
| `APP_NAME`, `SUPABASE_LISTING_BUCKET`, `SUPABASE_EVIDENCE_BUCKET`, `EMAIL_PROVIDER`, `EMAIL_DOMAIN`, `EMAIL_VERIFICATION_ENABLED`, `EMAIL_DAILY_QUOTA`, `LEGACY_STUDENT_RESET_ENABLED` | Cấu hình công khai | `wrangler.toml` (`[vars]`) | `.dev.vars` (mặc định đặt `EMAIL_VERIFICATION_ENABLED=false`) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `EMAIL_FROM`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | Secret đang có trên Production | Cloudflare Worker Secrets | `.dev.vars` (không commit) |
| `REGISTRATION_OTP_SECRET`, `QUEUE_ENCRYPTION_KEY`, `RESET_CODE_SECRET`, `CRON_SECRET`, `RESEND_API_KEY`, `ALLOWED_ORIGINS` | Secret bổ sung / tùy chọn | Cloudflare Worker Secrets | `.dev.vars` (không commit) |
| `VITE_API_BASE` | Biến build Frontend | Build-time (`apps/web/.env*`, mặc định `/api`) | `apps/web/.env` |

---

## 5.5. Vận hành, Migration, Deploy và Đọc `/api/health`

- **Lệnh kiểm thử & build** (trên PowerShell dùng `npm.cmd`, `npx.cmd`):
  - `npm.cmd run typecheck`: kiểm tra TypeScript ở `apps/api`, `tests` và `apps/web`.
  - `npm.cmd test`: chạy Vitest (`tests/validation-and-text.test.ts` + `tests/api.test.ts`).
  - `npm.cmd run build`: build frontend `apps/web/dist` và chạy `typecheck`.
- **Migration & Deploy**:
  - Chạy `npx.cmd wrangler d1 migrations apply ued-channel-exchange-db --remote` **trước** `npm.cmd run deploy` khi có file SQL mới trong `apps/api/migrations/` (hiện có `0001` → `0013`).
- **Cách đọc `GET /api/health`**:
  - `ok: true`, `storageMode: "supabase"`, `redisConfigured: true`, `redisReachable: true`, `emailProvider: "gmail"`, `emailProviderConfigured: true`, `emailVerificationEnabled: true`, `emailDomain: "ued.udn.vn"`.
