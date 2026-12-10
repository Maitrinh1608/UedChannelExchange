# 6. Checklist Nghiệm thu, Phát hiện Review và Bảng Truy vết

**Căn cứ đối chiếu**: Mã nguồn workspace hiện tại (`https://ued-channel-exchange.ued-channel-exchange.workers.dev`).

## 6.1. Kế hoạch Chuyển tiếp cho Tài khoản OCR Cũ (Ghi nhận dữ liệu Production)

Qua kiểm tra tổng hợp ẩn danh trên Cloudflare D1 production (không đọc dữ liệu cá nhân):
- Tổng số tài khoản sinh viên thật: **2** (`1` tài khoản đã xác nhận email trường `email_verified = 1`; **`1` tài khoản OCR cũ chưa xác nhận email `email_verified = 0`**; `0` tài khoản đang chờ đặt lại mật khẩu bắt buộc).
- **Hệ quả nếu khóa ngay API khôi phục cũ của Manager**: Sinh viên OCR cũ còn lại (`email_verified = 0`) chưa có đường tự dùng Quên mật khẩu qua email trường cho tới khi tự xác nhận địa chỉ `<mã sinh viên>@ued.udn.vn` trong trang `/profile`.
- **Phương án áp dụng an toàn trong bản cập nhật này**:
  1. Giữ nguyên dữ liệu, mật khẩu, bài đăng, chat và báo cáo của mọi tài khoản cũ (không tự đánh dấu `email_verified = 1`).
  2. Gỡ hoàn toàn nút `"Cấp mã đặt lại mật khẩu"` và `"Đặt lại mật khẩu ngay"` khỏi giao diện Manager (`/manager/students`), đồng thời khóa `403` trên API Manager đối với mọi sinh viên đã xác nhận email (`email_verified = 1`).
  3. Bổ sung mục **"Xác nhận email trường UED"** ngay trong `/profile` để sinh viên cũ đang đăng nhập tự xác nhận `<mã sinh viên>@ued.udn.vn` bằng OTP 6 số.
  4. Tạm giữ cờ `LEGACY_STUDENT_RESET_ENABLED = "true"` trên backend chỉ cho nhóm `email_verified = 0` trong giai đoạn chuyển tiếp; sau khi người dùng xác nhận đã chốt chuyển tiếp xong chỉ cần đổi `LEGACY_STUDENT_RESET_ENABLED = "false"` trong `wrangler.toml` mà không cần sửa code.

---

## 6.2. Checklist Kiểm thử Theo Từng Vai trò (Luồng chính & Ca biên)

| Mã Test | Use Case | Phân loại | Dữ liệu chuẩn bị & Đường dẫn | Các bước thực hiện | Kết quả mong đợi | Trạng thái & Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- |
| `TC-01` | `UC-GUEST-01` | Luồng chính | Có bài đã duyệt; `/` | Mở `/`, tìm từ khóa, lọc theo loại/danh mục/khu vực/giá. | Chỉ hiện bài `approved`, không lộ `studentId`. Reload `/` hoạt động. | **Đã có test** (`tests/api.test.ts` #1, #3) |
| `TC-02` | `UC-GUEST-02` | Luồng chính & Biên | Link `/listings/:id`, `/login`, `/register`, ảnh bài `pending` | Bấm `Đăng tin`/`Nhắn tin` khi chưa login; mở `/login`/`/register` rồi đóng bằng `Esc`; mở ảnh bài `pending`. | Mở đúng tab; `Esc` trả focus; bài `pending` trả `404`/`403`. | **Đã có test** (`api.test.ts` #3, `e2e.mjs` #2, #3) |
| `TC-03` | `UC-STU-01` | Luồng chính | MSV chỉ số (giữ `0` đầu, vd `0000123457`); `/register` | Gõ tiếng Việt ô Họ tên, nhập MSV, xem ô chỉ đọc `<MSV>@ued.udn.vn`, bấm `Gửi mã`, đổi MSV rồi gửi lại, nhập OTP 6 số và đăng ký. | Không nhảy focus; không còn nút/chữ OCR; đổi MSV xóa OTP/trạng thái cũ; job chuyển `queued` → `accepted`; tạo user `emailVerified=true`. | **Đã có test** (`api.test.ts` #2, #14, #17; `e2e.mjs` #1); Gửi thật trên production: **Chưa xác minh** |
| `TC-04` | `UC-STU-01` | Ca biên | MSV có chữ (`SV123`), OTP sai 5 lần, đăng ký đồng thời, Redis lỗi, hết 90/ngày | Thử MSV không hợp lệ; thử cooldown 60s; nhập sai OTP 5 lần đồng thời; đăng ký đồng thời cùng 1 OTP; thử lúc Redis lỗi & hết 90/ngày. | MSV chữ bị `400`; cooldown `429 + Retry-After`; quá 5 lần sai khóa mã; đồng thời chỉ 1 thành công (`201`/`409`); Redis lỗi `503`, hết quota `429` (không gợi ý OCR). | **Đã có test** (`validation-and-text.test.ts`, `api.test.ts` #14, #15) |
| `TC-05` | `UC-STU-02` | Luồng chính & Biên | SV đã xác nhận email trường; modal `Quên mật khẩu?` | Nhập MSV → xem `<MSV>@ued.udn.vn` → bấm `Gửi mã qua email trường` → kiểm tra phiên/MK cũ → nhập OTP → đặt MK mới → đăng nhập lại. | OTP đăng ký không dùng được cho quên MK (và ngược lại); phiên/MK cũ còn hiệu lực tới lúc bấm Lưu MK mới; lưu xong thu hồi toàn bộ sessions (giữ `is_locked`); MSV lạ vẫn trả `202`. | **Đã có test** (`api.test.ts` #18; `e2e.mjs` #7) |
| `TC-06` | `UC-STU-05` | Luồng chính & Chuyển tiếp | SV cũ `emailVerified=0`, SV thường; `/profile` | SV cũ vào `/profile`, bấm `Gửi mã xác nhận`, nhập OTP 6 số → cập nhật avatar/tên/SĐT → đổi mật khẩu. | SV cũ chuyển sang `Đã xác nhận email trường`; `studentId` chỉ đọc; vai trò phân biệt đúng `Admin` / `Manager` / `Sinh viên UED`; đổi MK thu hồi phiên khác. | **Đã có test** (`api.test.ts` #2, #18; `e2e.mjs` #8) |
| `TC-07` | `UC-STU-06..09` | Luồng chính & Biên | `/post`, `/my-listings`, `/messages`, `/my-reports` | Đăng Bán/Tặng/Tìm đúng quy tắc giá; đổi giao nhận tách khỏi duyệt; thử xóa nhanh (`DELETE /listings/:id`); chat 1-1: kiểm tra badge chưa đọc trên header & danh sách hội thoại, tải 25 tin gần nhất, cuộn lên tải lịch sử cũ không nhảy vị trí, nhận tin mới khi đang đọc lịch sử hiện `"Có tin nhắn mới"`, người ngoài gọi `unread`/`read`/cursor bị `403`; báo cáo minh chứng riêng tư. | `approved` mới hiện công khai; badge chỉ hiện khi `unread > 0` và xóa sau khi đọc; lịch sử tải theo con trỏ không trùng/đảo thứ tự; người ngoài chat/minh chứng bị `403`; vượt rate limit trả `429 + Retry-After`. | **Đã có test** (`api.test.ts` #3, #4, #7, #9, #16; E2E chat hai tài khoản) |
| `TC-08` | `UC-MGR-01..06` | Luồng chính & Biên | `/manager/*` | Duyệt/Từ chối bài; tìm/lọc SV không dấu; khóa SV; mở `/manager/students` kiểm tra không còn nút cấp/reset MK SV; thử API `/reset-code` cho SV đã `emailVerified=1`. | Duyệt/khóa đúng quyền; UI `/manager/students` không còn nút đặt lại MK SV; API Manager trả `403` cho SV đã xác nhận email; cấu hình 4 nhóm đồng bộ với Admin. | **Đã có test** (`api.test.ts` #5, #6, #8, #11, #12, #13; `e2e.mjs` #6) |
| `TC-09` | `UC-ADM-01..04` | Luồng chính & Biên | `/admin/*` | Xem Dashboard, tạo Manager tự sinh mã, sửa tên/khóa/cấp mã reset cho Manager, lưu Zalo hỗ trợ, idle timeout 30 phút. | Mã `mgr-*` đăng nhập được; Admin bị `403` ở `/api/manager/*`; idle/logout thu hồi phiên ngay. | **Đã có test** (`api.test.ts` #2, #8, #9, #10; `e2e.mjs` #4, #5) |

---

## 6.3. Checklist Kiểm tra Nhanh Sau Deploy (Smoke Test Production)

| STT | Hạng mục kiểm tra | Tính chất | Cách kiểm tra | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| 1 | Trang chủ & Header bảo mật | Chỉ đọc | Mở `https://ued-channel-exchange.ued-channel-exchange.workers.dev/` (Desktop & Mobile) | HTTP 200, `<title>` và giao diện hiển thị `"Trạm trao đổi UED"`, CSP không chứa `wasm-unsafe-eval`/CDN, `Permissions-Policy: camera=()`. | Xác minh sau deploy |
| 2 | `/api/health` & `/api/config` | Chỉ đọc | `GET /api/health`, `GET /api/config` | `ok: true`, `appName: "Trạm trao đổi UED"`, `storageMode: "supabase"`, `redisConfigured: true`, `redisReachable: true`, `emailProvider: "gmail"`, `emailProviderConfigured: true`, `emailVerificationEnabled: true`. | Xác minh sau deploy |
| 3 | Giao diện `/register` & `Quên mật khẩu?` | Chỉ đọc | Mở `/register` và modal `Quên mật khẩu?` | Chỉ còn luồng Email trường `<MSV>@ued.udn.vn`, không còn nút OCR hay hướng dẫn đối chiếu thẻ. | Xác minh sau deploy |
| 4 | Gửi OTP thật tới hộp thư `@ued.udn.vn` | **Có ghi dữ liệu** | Người dùng tự nhập MSV chưa có tài khoản → `Gửi mã` → mở hộp thư `@ued.udn.vn` | Nhận OTP 6 số từ `EMAIL_FROM`, tạo tài khoản `emailVerified=true`, thử được Quên mật khẩu qua email. | Chờ người dùng nghiệm thu thực tế |

---

## 6.4. Tình trạng Các Phát hiện Review Trước đây & Ghi chú Mới

| Mã | Trạng thái hiện tại | Chi tiết đối chiếu trong code |
| --- | --- | --- |
| `F-01` | **Đã khắc phục** | Đã bổ sung `enforceRateRules` (`30 lượt / 15 phút`) cho `DELETE /api/listings/:id` trong `apps/api/src/routes/public/listings.ts`. |
| `F-02` | **Đã khắc phục** | Đã cập nhật `README.md` ở gốc repo đồng bộ hoàn toàn với migrations `0001`–`0013`, thương hiệu `Trạm trao đổi UED`, luồng email-only, route `/admin/*` & `/manager/*` và `conversation_reads`. |
| `F-03` | **Giữ khuyến nghị vận hành** | Khuyến nghị đặt 4 secret tách riêng (`REGISTRATION_OTP_SECRET`, `QUEUE_ENCRYPTION_KEY`, `RESET_CODE_SECRET`, `CRON_SECRET`) trên Cloudflare Worker Secrets khi xoay khóa. |
| `F-04` | **Đang chờ nghiệm thu thật** | Gửi email thật tới hộp thư `@ued.udn.vn` trên production đang dừng chờ người dùng tự nhập mã sinh viên do mình kiểm soát. |
| `F-05` | **Giữ nhận xét thiết kế** | `HomePage.tsx` tiếp tục lọc `.filter(isActive)` ở dropdown Danh mục & Khu vực trong khi Loại bài giữ nhãn `(đã tắt)`. |
| `F-06` | **Đã khắc phục** | `ProfilePage.tsx` đã phân biệt rõ 3 vai trò (`admin`, `manager`, `student`) khi hiển thị thông tin cá nhân. |
| `F-07` | **Giữ khuyến nghị phiên bản sau** | `GET /api/listings` vẫn dùng `LIKE ?` phân biệt dấu và `LIMIT 60`. |

---

## 6.5. Bảng Truy vết Đầu – Cuối (Traceability Matrix)

| Tác nhân | Use Case | UI Route | API Endpoint | Bảng D1 / Storage / Redis | Mã Test |
| --- | --- | --- | --- | --- | --- |
| Khách | `UC-GUEST-01..02` | `/`, `/listings/:id`, `/login`, `/register` | `GET /api/{config,listings,listings/:id,files/:id}` | `listings`, `categories`, `listing_types`, `item_conditions`, `pickup_areas`, `attachments` | `TC-01`, `TC-02` |
| Sinh viên | `UC-STU-01` | `/register` (Modal) | `POST /api/auth/register/email-code`, `GET .../email-status/:jobId`, `POST /api/auth/register` | `registration_email_codes`, `background_jobs`, `users`, `sessions`, Redis, Gmail API | `TC-03`, `TC-04` |
| Sinh viên | `UC-STU-02` | Modal `Quên mật khẩu?` | `POST /api/auth/forgot-password/{email-code,verify,confirm}` | `email_otp_codes`, `email_otp_reset_tokens`, `background_jobs`, `users`, `sessions` | `TC-05` |
| SV / MGR / ADM | `UC-STU-03` | `/login` (Modal) | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | `users`, `sessions`, Redis / D1 `rate_limits` | `TC-06` |
| Manager (+ SV cũ) | `UC-STU-04` | Modal `Quên mật khẩu?` (nhánh Quản trị) | `POST /api/auth/reset-password/{verify,confirm}` | `password_reset_codes`, `password_reset_tokens`, `users`, `sessions` | `TC-08`, `TC-09` |
| Sinh viên | `UC-STU-05` | `/profile` | `PUT /api/auth/{profile,password}`, `POST /api/auth/profile/{email-code,verify-email}`, `POST /api/files/upload` | `users`, `email_otp_codes`, `attachments`, Supabase | `TC-06` |
| Sinh viên | `UC-STU-06..09` | `/post`, `/my-listings`, `/messages`, `/my-reports` | `/api/listings*`, `/api/conversations*`, `/api/reports*`, `/api/files*` | `listings`, `conversations`, `messages`, `conversation_reads`, `reports`, `attachments`, Supabase | `TC-07` |
| Manager | `UC-MGR-01..06` | `/manager/*` | `/api/manager/*`, `/api/admin/{listing-types,categories,item-conditions,pickup-areas}*` | `listings`, `moderation_logs`, `users`, `reports`, config tables | `TC-08` |
| Admin | `UC-ADM-01..04` | `/admin/*` | `/api/admin/{overview,managers*,support-contact,listing-types*,categories*,item-conditions*,pickup-areas*}` | `users`, `system_settings`, `password_reset_codes`, `password_reset_audit_logs` | `TC-09` |
