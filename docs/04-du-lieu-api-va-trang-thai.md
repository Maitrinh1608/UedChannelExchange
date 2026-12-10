# 4. Mô hình Dữ liệu, API và Sơ đồ Trạng thái / Tuần tự

**Căn cứ đối chiếu**: Mã nguồn workspace (`apps/api/migrations/0001`–`0013`, `apps/api/src/`).

## 4.1. Phân bổ Dữ liệu Giữa D1, Supabase Storage và Upstash Redis

| Nơi lưu trữ | Dữ liệu lưu / xử lý | Đặc điểm & Thời hạn |
| --- | --- | --- |
| **Cloudflare D1 Free** (`ued-channel-exchange-db`) | 23 bảng gồm bảng nghiệp vụ (`users`, `sessions`, `listing_types`, `categories`, `item_conditions`, `pickup_areas`, `listings`, `moderation_logs`, `conversations`, `messages`, `conversation_reads`, `reports`, `attachments`, `system_settings`), bảng đặt lại mật khẩu nhân sự/cũ (`password_reset_codes`, `password_reset_tokens`, `password_reset_audit_logs`), bảng OTP email (`registration_email_codes`, `email_otp_codes`, `email_otp_reset_tokens`), outbox `background_jobs` (payload AES-GCM), `rate_limits` và `login_attempts` (legacy). | Lưu bền vững dữ liệu chính, tiến độ đọc hội thoại, hàng chờ outbox và fallback rate limit nguyên tử. |
| **Supabase Storage Free** (2 Private Buckets) | - `ued-listing-images`: ảnh món đồ (`listing`) và ảnh đại diện (`avatar`).<br/>- `ued-report-evidence`: ảnh/video ngắn minh chứng báo cáo (`evidence`). | Chỉ truy cập từ Worker bằng `SUPABASE_SERVICE_ROLE_KEY`; người dùng đọc qua `/api/files/:id`. |
| **Upstash Redis Free** (REST `/pipeline`) | - Bộ đếm rate limit & cooldown có TTL (`limit:login:*`, `limit:otp:*`, `limit:reg:*`, `limit:listing:*`, `limit:chat:*`, `limit:upload:*`, `limit:report:*`).<br/>- Hạn mức email ngày (`quota:email:YYYY-MM-DD`, TTL 26h).<br/>- Hàng chờ `queue:ued:background_jobs` (chỉ chứa `jobId`).<br/>- Khóa phân tán consumer `lock:job:<jobId>` (`PX 30000`). | Dữ liệu ngắn hạn tự hết hạn theo TTL. Không chứa OTP dạng rõ, mật khẩu hay token phiên. |

---

## 4.2. Tổng hợp Các bảng Cloudflare D1 (`0001` → `0013`)

| Bảng | Migration nguồn | Khóa chính & Ràng buộc chính | Vai trò |
| --- | --- | --- | --- |
| `users` | `0001`, `0005`, `0006`, `0011` | `id` PK; `student_id` UNIQUE; `username` UNIQUE (partial); `role` IN (`student`, `manager`, `admin`) | Tài khoản, trạng thái khóa, `email_verified`, giữ nguyên `card_verified` lịch sử. |
| `sessions` | `0001`, `0009` | `id` PK; `user_id` FK→`users`; `token_hash` UNIQUE | Phiên đăng nhập server-side + `last_active_at` cho idle timeout nhân sự. |
| `listing_types` | `0006`, `0007` | `code` PK; `pricing_rule` IN (`sell_price`, `free_zero`, `wanted_budget`) | Cấu hình loại bài đăng động theo 3 quy tắc giá. |
| `categories` | `0001`, `0002`, `0006` | `id` PK; `slug` UNIQUE | 6 danh mục mặc định + danh mục Admin/Manager thêm. |
| `item_conditions` | `0008` | `id` PK; `name` UNIQUE | Tình trạng món đồ (`Mới 99%`, `Còn tốt`, ...). |
| `pickup_areas` | `0006` | `id` PK; `name` UNIQUE | Khu vực giao nhận (`KTX UED`, `Hòa Khánh Nam`, ...). |
| `listings` | `0001`, `0004`, `0007` | `id` PK; `author_id` FK→`users`; `category_id` FK→`categories`; `moderation_status`, `fulfillment_status` | Tin đăng mua/tặng/tìm đồ tách riêng trạng thái duyệt và giao nhận. |
| `moderation_logs` | `0001` | `id` PK; `listing_id` FK→`listings`; `manager_id` FK→`users` | Lịch sử các quyết định duyệt/từ chối bài đăng. |
| `conversations` | `0001` | `id` PK; `UNIQUE(listing_id, buyer_id)` | Hội thoại 1-1 duy nhất cho mỗi cặp bài đăng + người hỏi. |
| `messages` | `0001` | `id` PK; `conversation_id` FK→`conversations`; `sender_id` FK→`users` | Tin nhắn chat (cursor theo `rowid`, polling mỗi 4s). |
| `conversation_reads` | `0013` | `PK(conversation_id, user_id)`; FK→`conversations`, `users`; `last_read_rowid` | Theo dõi vị trí tin nhắn đã đọc cuối cùng theo từng tài khoản. |
| `reports` | `0001` | `id` PK; `reporter_id` FK→`users`; `status` IN (`pending`, `in_progress`, `resolved`) | Báo cáo vấn đề và kết quả xử lý của Manager. |
| `attachments` | `0001`, `0003`, `0004`, `0005` | `id` PK; `purpose` IN (`listing`, `evidence`, `avatar`); `uploader_id` FK | Metadata tệp trên Supabase (hoặc `local_data_base64` khi local fallback). |
| `system_settings` | `0007` | `key` PK | Lưu `support_contact` do Admin cấu hình. |
| `password_reset_codes` | `0007` | `id` PK; `user_id` FK→`users`; `issued_by` FK→`users` | Mã 6 số đặt lại mật khẩu cho Manager (và chuyển tiếp tài khoản cũ). |
| `password_reset_tokens` | `0007` | `id` PK; `token_hash` UNIQUE; `code_id` FK→`password_reset_codes` | Phiên ngắn hạn 5 phút sau khi xác minh mã `password_reset_codes`. |
| `password_reset_audit_logs` | `0010` | `id` PK; `actor_id` FK; `target_user_id` FK; `action_type` | Nhật ký lịch sử cấp mã và đặt lại mật khẩu (giữ lịch sử đã ghi). |
| `registration_email_codes` | `0011` | `id` PK; `student_id`, `school_email`, `code_hash` | Mã 6 số xác nhận đăng ký email trường (hạn 10 phút, tối đa 5 lần sai). |
| `email_otp_codes` | `0012` | `id` PK; `purpose` IN (`forgot_password`, `profile_verify`); `user_id` FK; `student_id`, `school_email`, `code_hash` | Mã 6 số qua email trường cho Quên mật khẩu sinh viên & Xác nhận email trong Hồ sơ. |
| `email_otp_reset_tokens` | `0012` | `id` PK; `token_hash` UNIQUE; `code_id` FK→`email_otp_codes` | Phiên ngắn hạn 5 phút dành riêng cho luồng Quên mật khẩu sinh viên qua Email. |
| `background_jobs` | `0011` | `id` PK; `dedupe_key` UNIQUE; `encrypted_payload`, `status` | Outbox + trạng thái hàng chờ gửi email (`send_registration_otp`, `send_forgot_password_otp`, `send_profile_verify_otp`). |
| `rate_limits` | `0011` | `key` PK; `count`, `reset_at_ms` | Bộ đếm TTL nguyên tử trên D1 dự phòng khi Redis lỗi/chưa cấu hình. |

---

## 4.3. Sơ đồ Quan hệ Thực thể Rút gọn (ER)

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "has"
    USERS ||--o{ LISTINGS : "authors"
    USERS ||--o{ REPORTS : "submits"
    USERS ||--o{ EMAIL_OTP_CODES : "verifies_via"
    USERS ||--o{ PASSWORD_RESET_CODES : "staff_resets"
    EMAIL_OTP_CODES ||--o| EMAIL_OTP_RESET_TOKENS : "grants"
    EMAIL_OTP_CODES ||--o| BACKGROUND_JOBS : "dispatches"
    REGISTRATION_EMAIL_CODES ||--o| BACKGROUND_JOBS : "dispatches"
    CATEGORIES ||--o{ LISTINGS : "classifies"
    LISTING_TYPES ||--o{ LISTINGS : "rules"
    LISTINGS ||--o{ MODERATION_LOGS : "logged_by"
    LISTINGS ||--o{ CONVERSATIONS : "discussed_in"
    LISTINGS ||--o{ ATTACHMENTS : "has_images"
    CONVERSATIONS ||--o{ MESSAGES : "contains"
    REPORTS ||--o{ ATTACHMENTS : "has_evidence"
```

---

## 4.4. Các Sơ đồ Trạng thái

### 4.4.1. Kiểm duyệt Bài đăng (`listings.moderation_status`) & Giao nhận (`listings.fulfillment_status`)

```mermaid
stateDiagram-v2
    state "Kiểm duyệt (moderation_status)" as MOD {
        [*] --> pending : "Sinh viên tạo bài"
        pending --> approved : "Manager duyệt (POST /review)"
        pending --> rejected : "Manager từ chối có lý do"
        rejected --> pending : "Sinh viên sửa & gửi lại (PUT /listings/:id)"
        approved --> pending : "Sinh viên sửa nội dung (PUT /listings/:id)"
    }

    state "Giao nhận (fulfillment_status)" as FUL {
        [*] --> available : "Mặc định (Còn đồ / Đang tìm)"
        available --> reserved : "Chủ bài hẹn giao (PATCH /fulfillment)"
        reserved --> available : "Chủ bài hủy hẹn / mở lại"
        reserved --> completed : "Chủ bài đánh dấu Đã giao / Đã tìm được"
        available --> completed : "Chủ bài đánh dấu hoàn tất trực tiếp"
    }
```

### 4.4.2. Trạng thái Báo cáo (`reports.status`) & Job Gửi Email (`background_jobs.status`)

```mermaid
stateDiagram-v2
    state "Báo cáo (reports.status)" as REP {
        [*] --> pending : "Sinh viên gửi báo cáo"
        pending --> in_progress : "Manager cập nhật Đang xử lý"
        in_progress --> resolved : "Manager ghi kết quả Đã xử lý"
        pending --> resolved : "Manager xử lý dứt điểm ngay"
    }

    state "Hàng chờ Email OTP (background_jobs.status)" as JOB {
        [*] --> outbox : "Ghi cùng OTP trong D1"
        outbox --> queued : "Redis LPUSH thành công"
        outbox --> failed : "Redis lỗi (hủy luôn OTP)"
        queued --> processing : "Consumer khóa Redis & claim"
        processing --> accepted : "Gmail/Resend chấp nhận"
        processing --> retrying : "Lỗi tạm thời 429/5xx (backoff 15s, 30s)"
        retrying --> processing : "Cron / Consumer thử lại"
        processing --> failed : "Hết max_attempts, 4xx hoặc hết quota 90/ngày"
        processing --> cancelled : "OTP đã dùng, bị thay thế hoặc quá hạn"
    }
```

---

## 4.5. Sơ đồ Tuần tự Các Luồng Trọng tâm

### 4.5.1. Đăng ký Sinh viên qua Email trường (`UC-STU-01`)

```mermaid
sequenceDiagram
    actor SV as Sinh viên
    participant FE as AuthModal (React)
    participant API as Worker Hono (/api/auth)
    participant D1 as Cloudflare D1
    participant R as Upstash Redis
    participant G as Google OAuth + Gmail API

    SV->>FE: Nhập MSV (vd 0000123456), bấm "Gửi mã"
    FE->>API: POST /register/email-code { studentId }
    API->>R: Kiểm tra Rate limit (IP, 60s cooldown, 3/h) & Quota (90/ngày)
    API->>D1: Batch hủy mã/job cũ + lưu registration_email_codes & background_jobs(outbox AES-GCM)
    API->>R: LPUSH jobId
    alt Redis lỗi
        R-->>API: Lỗi kết nối
        API->>D1: Đặt job='failed' & revoked_at=now
        API-->>FE: 503 Thông báo tạm gián đoạn, thử lại sau
    else Xếp hàng thành công
        API-->>FE: 202 { jobId, status: 'queued' }
        API->>R: waitUntil Consumer lấy jobId & SET NX PX lock
        API->>D1: Claim 'processing', kiểm tra mã hiệu lực & cộng quota ngày
        API->>G: POST oauth2/token -> POST gmail/v1/users/me/messages/send
        G-->>API: 200 { id: messageId }
        API->>D1: Cập nhật background_jobs status='accepted'
        FE->>API: Poll GET /register/email-status/:jobId
        API-->>FE: { status: 'accepted' }
    end
    SV->>FE: Nhập OTP 6 số từ hộp thư + mật khẩu -> Gửi
    FE->>API: POST /register { studentId, emailCode, ... }
    API->>D1: Kiểm tra hash OTP, UPDATE used_at nguyên tử & INSERT users(email_verified=1)
    API-->>FE: 201 + Cookie ued_session
```

### 4.5.2. Sinh viên Quên mật khẩu qua Email trường (`UC-STU-02`)

```mermaid
sequenceDiagram
    actor SV as Sinh viên
    participant UI as AuthModal (Quên mật khẩu?)
    participant API as Worker (/api/auth/forgot-password)
    participant D1 as Cloudflare D1
    participant R as Upstash Redis
    participant G as Gmail API

    SV->>UI: Nhập MSV, bấm "Gửi mã qua email trường"
    UI->>API: POST /forgot-password/email-code { studentId }
    API->>R: Kiểm tra Rate limit + Quota ngày (90/ngày)
    API->>D1: Nếu role='student' & email_verified=1 -> chèn email_otp_codes('forgot_password') + job
    API->>G: Gửi OTP 6 số tới <studentId>@ued.udn.vn (giữ nguyên MK & session cũ)
    API-->>UI: 202 (Trung tính, không lộ tài khoản tồn tại)
    SV->>UI: Nhập OTP 6 số & bấm "Xác nhận mã"
    UI->>API: POST /forgot-password/verify { studentId, code }
    API->>D1: Kiểm tra hash theo purpose='forgot_password' -> INSERT email_otp_reset_tokens (5 phút)
    API-->>UI: 200 { resetToken }
    SV->>UI: Nhập & xác nhận mật khẩu mới
    UI->>API: POST /forgot-password/confirm { resetToken, newPassword, confirmPassword }
    API->>D1: Batch: Update password_hash, đánh dấu used_at, thu hồi OTP cũ, DELETE sessions (giữ is_locked)
    API-->>UI: 200 Thành công -> về tab Đăng nhập
```

### 4.5.3. Duyệt bài đăng (`UC-MGR-01`) & Báo cáo kèm Minh chứng (`UC-STU-09`, `UC-MGR-05`)

```mermaid
sequenceDiagram
    actor SV as Sinh viên
    actor MGR as Manager
    participant API as Worker Hono
    participant D1 as Cloudflare D1
    participant SUPA as Supabase Private Buckets

    SV->>API: POST /api/files/upload (purpose='evidence', ảnh/video)
    API->>SUPA: Upload vào bucket 'ued-report-evidence'
    API->>D1: Lưu attachments(report_id=NULL, uploader_id=SV)
    SV->>API: POST /api/reports { issueType, description, attachmentIds }
    API->>D1: Lưu reports(pending) & gắn report_id cho attachments
    MGR->>API: GET /api/manager/reports
    MGR->>API: GET /api/files/:attId (xem minh chứng)
    API->>API: Kiểm tra role==='manager' || reporter_id===user.id
    API->>SUPA: Tải tệp authenticated -> stream về Manager
    MGR->>API: PATCH /api/manager/reports/:id { status: 'resolved', resolutionNote }
    API->>D1: Cập nhật reports & handled_by
```

---

## 4.6. Danh mục API Theo Nhóm

### 4.6.1. Xác thực, Quên mật khẩu & Hồ sơ (`/api/auth/*`)

| Method & Path | Vai trò | Đầu vào chính | Đầu ra / Mã lỗi xác minh |
| --- | --- | --- | --- |
| `GET /api/auth/me` | Công khai | Cookie `ued_session` | `200 { user \| null }` |
| `POST /api/auth/register/email-code` | Công khai | `{ studentId }` (6–20 số) | `202 { jobId, schoolEmail, status }`; `400`, `429`, `503` |
| `GET /api/auth/register/email-status/:jobId` & `/email-status/:jobId` | Công khai | Param `jobId` | `200 { status, statusMessage }`; `404` |
| `POST /api/auth/register` | Công khai | `{ fullName, studentId, password, confirmPassword, emailCode, ... }` | `201 { user }` + Cookie; `400`, `409`, `429` |
| `POST /api/auth/forgot-password/email-code` | Công khai | `{ studentId }` (6–20 số) | `202 { jobId, schoolEmail, status }`; `400`, `429`, `503` |
| `POST /api/auth/forgot-password/verify` | Công khai | `{ studentId, code }` | `200 { resetToken }`; `400`, `429` |
| `POST /api/auth/forgot-password/confirm` | Công khai | `{ resetToken, newPassword, confirmPassword }` | `200 { message }`; `400`, `409` |
| `POST /api/auth/profile/email-code` | Sinh viên (`!emailVerified`) | Cookie | `202 { jobId, schoolEmail, status }`; `400`, `401`, `403`, `429`, `503` |
| `POST /api/auth/profile/verify-email` | Sinh viên (`!emailVerified`) | `{ code }` (6 số) | `200 { message, user }`; `400`, `401`, `403`, `409`, `429` |
| `POST /api/auth/login` | Công khai | `{ studentId, password }` | `200 { user }` + Cookie; `400`, `401`, `403`, `429` |
| `PUT /api/auth/profile` | Đã đăng nhập | `{ fullName, className, majorName, phone, hasZalo, email, avatarAttachmentId }` | `200 { user }`; `400`, `401`, `429` |
| `PUT /api/auth/password` | Đã đăng nhập | `{ currentPassword, newPassword, confirmPassword }` | `200 { message }`; `400`, `401`, `429` |
| `POST /api/auth/reset-password/verify` | Công khai (Manager & chuyển tiếp cũ) | `{ identifier, code }` | `200 { resetToken }`; `400`, `429` |
| `POST /api/auth/reset-password/confirm` | Công khai (Manager & chuyển tiếp cũ) | `{ resetToken, newPassword, confirmPassword }` | `200 { message }`; `400`, `409` |
| `POST /api/auth/logout` | Công khai | Cookie `ued_session` | `200 { ok: true }` |

### 4.6.2. Công khai, Bài đăng, Tệp, Chat, Báo cáo, Manager & Admin

- `/api/health`, `/api/config`, `/api/categories`, `/api/listings*`, `DELETE /api/listings/:id` (đã gắn rate limit `30/15 phút`), `/api/files/upload`, `/api/files/:id`.
- `/api/conversations`, `/api/conversations/unread-count`, `/api/conversations/:id/messages` (hỗ trợ `?limit=&before=&after=&markRead=`), `POST /api/conversations/:id/read`, `/api/reports*`.
- `/api/manager/{listings*,reports*,students*,students/:id/lock}` (bộ API `/students/:id/reset-code` và `/force-reset-password` trả `403` cho SV đã xác nhận email, chỉ chạy khi `LEGACY_STUDENT_RESET_ENABLED="true"` cho SV cũ chưa xác nhận email).
- `/api/admin/{overview,managers*,support-contact}` (`requireAdmin`) và `/api/admin/{listing-types,categories,item-conditions,pickup-areas}*` (`requireStaff`).
- `/api/internal/jobs/drain` (`Admin` hoặc `X-Cron-Secret`).
