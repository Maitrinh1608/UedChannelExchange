# 2. Mô tả Tác nhân và Ma trận Phân quyền

**Căn cứ đối chiếu**: Mã nguồn workspace hiện tại (`apps/web/src/App.tsx`, `apps/web/src/layout/`, `apps/api/src/lib/auth.ts`, `apps/api/src/routes/`).

## 2.1. Bố cục Giao diện (Layout) Theo Vai trò (Đã thấy trong code)

Thư mục `apps/web/src/layout/` tách riêng khung hiển thị cho từng nhóm vai trò:

| Vai trò sử dụng | Layout áp dụng | Header | Footer | Menu / Điều hướng hiển thị |
| --- | --- | --- | --- | --- |
| **Khách truy cập** | `PublicLayout` | `StudentHeader` | `StudentFooter` | Logo + tên `Trạm trao đổi UED`, `Trang chủ`, `Đăng tin` (bấm mở modal Đăng nhập → redirect `/post`), `Đăng nhập / Đăng ký`. |
| **Sinh viên (`student`)** | `PublicLayout` | `StudentHeader` | `StudentFooter` | `Trang chủ`, `Đăng tin` (`/post`), `Tin của tôi` (`/my-listings`), `Tin nhắn` (`/messages` kèm badge số tin chưa đọc khi `> 0`), `Báo cáo` (`/my-reports`), nút tài khoản (Avatar + Tên đầy đủ + menu: `Hồ sơ cá nhân`, `Đăng xuất`). |
| **Manager (`manager`) tại `/manager/*`** | `ManagerLayout` (`ManagementShell`) | `ManagerHeader` (nút Menu mobile, badge Manager, `Về trang chủ`, `Đăng xuất`) | `ManagerFooter` | Sidebar 2 nhóm: **Vận hành** (`Duyệt bài đăng`, `Sinh viên`, `Báo cáo & minh chứng`) và **Cấu hình bài đăng** (`Loại bài đăng`, `Danh mục đồ dùng`, `Tình trạng món đồ`, `Khu vực giao nhận`), kèm `Về trang chủ`, `Đăng xuất`. |
| **Admin (`admin`) tại `/admin/*`** | `AdminLayout` (`ManagementShell`) | `AdminHeader` (nút Menu mobile, badge Admin, `Về trang chủ`, `Đăng xuất`) | `AdminFooter` | Sidebar 6 mục: `Tổng quan`, `Loại bài đăng`, `Danh mục đồ dùng`, `Tình trạng món đồ`, `Khu vực giao nhận`, `Tài khoản Manager`, kèm `Về trang chủ`, `Đăng xuất`. |

> **Lưu ý khi Admin / Manager truy cập trang công khai (`/`, `/listings/:id`)**: `StudentHeader` ẩn các nút nghiệp vụ sinh viên (`Đăng tin`, `Tin của tôi`, `Tin nhắn`, `Báo cáo`) và chỉ hiển thị nút tài khoản với lối vào `Khu vực Quản trị` (Admin) hoặc `Khu vực Quản lý` (Manager) + `Đăng xuất`. Nếu Admin/Manager truy cập thẳng `/post`, `/my-listings`, `/messages`, `/my-reports`, component `StudentRoleNotice` chặn thao tác và gợi ý quay về cổng quản lý tương ứng.

---

## 2.2. Chi tiết Từng Tác nhân

### A. Khách truy cập (Chưa đăng nhập)
- **Mục tiêu sử dụng**: Tìm, lọc và xem các bài đăng đã được Manager duyệt công khai; đăng nhập hoặc tự đăng ký tài khoản sinh viên UED bằng email trường `@ued.udn.vn`, hoặc khôi phục mật khẩu qua email trường.
- **Màn hình nhìn thấy**: `/`, `/listings/:id`, `/login` (mở modal tab Đăng nhập), `/register` (mở modal tab Đăng ký).
- **Chức năng được thực hiện**: Tìm theo từ khóa, lọc theo loại bài/danh mục/khu vực/khoảng giá, xem chi tiết bài đã duyệt, mở/đóng modal Đăng nhập / Đăng ký / Quên mật khẩu, tự đăng ký sinh viên bằng OTP gửi tới `<mã sinh viên>@ued.udn.vn` (không có bước OCR thẻ và không có ô Tên đăng nhập).
- **Dữ liệu có thể xem / thay đổi**:
  - *Xem*: Danh sách và chi tiết bài có `moderation_status = 'approved'`, tên tác giả (`authorName`), ảnh bài đã duyệt, cấu hình công khai (`/api/config`). **Không thấy** `student_id` của người đăng, `rejection_reason`, bài `pending`/`rejected`, hội thoại hay báo cáo.
  - *Thay đổi*: Tạo bản ghi mới khi đăng ký sinh viên (`POST /api/auth/register`), yêu cầu gửi OTP đăng ký/quên mật khẩu tới email trường (`POST /api/auth/register/email-code`, `POST /api/auth/forgot-password/email-code`) hoặc đặt lại mật khẩu sau xác thực OTP.
- **Quyền truy cập & kết quả đầu ra**: Khi bấm `Đăng tin` hoặc `Nhắn tin` từ trạng thái khách, hệ thống mở modal Đăng nhập và sau khi đăng nhập đúng vai trò `student` sẽ tiếp tục mở `/post` hoặc tạo/mở hội thoại chat.

### B. Sinh viên (`role = 'student'`)
- **Mục tiêu sử dụng**: Đăng bài thanh lý/tặng/tìm đồ, theo dõi duyệt bài và giao nhận, chat trao đổi với người đăng/người mua, gửi báo cáo vấn đề kèm minh chứng, quản lý hồ sơ cá nhân và tự khôi phục mật khẩu qua email trường.
- **Màn hình nhìn thấy**: `/`, `/listings/:id`, `/post`, `/listings/:id/edit`, `/my-listings`, `/messages`, `/messages/:conversationId`, `/my-reports`, `/profile`.
- **Chức năng được thực hiện**:
  - Đăng ký & đăng nhập bằng `student_id` (6–20 chữ số, giữ nguyên `0` đầu) + mật khẩu.
  - Khôi phục mật khẩu bằng OTP 6 số gửi tới `<studentId>@ued.udn.vn` trong modal `Quên mật khẩu?`.
  - Tài khoản cũ chưa xác nhận email (`emailVerified = false`) có thể xác nhận bổ sung địa chỉ `<studentId>@ued.udn.vn` bằng OTP ngay trong trang `/profile`.
  - Tạo, sửa, xóa bài của mình; tải lên tối đa 4 ảnh/bài (`<= 2 MB/ảnh`); cập nhật trạng thái giao nhận (`available` / `reserved` / `completed`).
  - Nhắn tin 1-1 gắn với bài đã duyệt (tái sử dụng hội thoại cho cùng cặp `listing_id + buyer_id`, không tự chat với bài của chính mình).
  - Gửi báo cáo sự cố kèm tối đa 3 tệp minh chứng ảnh (`<= 5 MB`) hoặc video (`<= 15 MB`); xem tiến độ và ghi chú xử lý từ Manager.
  - Cập nhật hồ sơ (họ tên, lớp, ngành, SĐT/Zalo, email liên hệ, avatar — `studentId` chỉ đọc) và đổi mật khẩu (thu hồi mọi phiên khác trên thiết bị khác).
- **Dữ liệu có thể xem / thay đổi**: Bài viết của bản thân (kể cả `pending`/`rejected` và `rejection_reason`), các hội thoại mình là `buyer_id` hoặc `seller_id`, các báo cáo mình là `reporter_id` và tệp minh chứng mình tải lên.
- **Quyền truy cập**: Bị chặn (`403`) ở toàn bộ `/api/manager/*`, `/api/admin/*`, bài chưa duyệt của người khác, hội thoại của người khác và tệp minh chứng của người khác. Nếu tài khoản bị khóa (`is_locked = 1`), phiên hiện tại bị xóa ngay khi kiểm tra middleware `attachAuthMiddleware`.

### C. Manager (`role = 'manager'`)
- **Mục tiêu sử dụng**: Kiểm duyệt nội dung bài đăng, quản lý/khóa-mở khóa tài khoản sinh viên, xử lý báo cáo vi phạm và quản trị 4 nhóm cấu hình bài đăng.
- **Màn hình nhìn thấy**:
  - Nhóm Vận hành: `/manager/listings`, `/manager/students`, `/manager/reports`.
  - Nhóm Cấu hình bài đăng: `/manager/listing-types`, `/manager/categories`, `/manager/item-conditions`, `/manager/pickup-areas`.
- **Chức năng được thực hiện**:
  - Xem bài `pending`/`approved`/`rejected`/`all`, duyệt công khai hoặc từ chối (bắt buộc nhập lý do >= 5 ký tự), ghi log vào `moderation_logs`.
  - Tìm kiếm sinh viên (hỗ trợ tiếng Việt có/không dấu, giữ `0` đầu cho `studentId`), lọc kết hợp theo trạng thái/lớp/ngành/ngày đăng ký, khóa/mở khóa tài khoản sinh viên (khi khóa phải nhập lý do >= 5 ký tự và thu hồi toàn bộ phiên).
  - **Thay đổi về đặt lại mật khẩu sinh viên**: Các nút `"Cấp mã đặt lại mật khẩu"` và `"Đặt lại mật khẩu ngay"` đã được **gỡ khỏi giao diện `/manager/students`**. Ở backend, hai API `/api/manager/students/:id/{reset-code,force-reset-password}` **chặn `403` đối với sinh viên đã xác nhận email** và được kiểm soát bởi cờ chuyển tiếp `LEGACY_STUDENT_RESET_ENABLED` (`"true"` tạm thời cho tài khoản OCR cũ `email_verified = 0`, sẽ đổi sang `"false"` sau khi chốt chuyển tiếp).
  - Xem báo cáo & mở tệp minh chứng riêng tư; cập nhật trạng thái (`pending` → `in_progress` → `resolved`) và ghi `resolution_note`.
  - Thêm/sửa/sắp xếp/bật-tắt/xóa (nếu chưa dùng) ở 4 nhóm cấu hình bài đăng: Loại bài đăng, Danh mục đồ dùng, Tình trạng món đồ, Khu vực giao nhận.
- **Quyền truy cập & giới hạn**: API bảo vệ bằng `requireManager` (`/api/manager/*`) và `requireStaff` (cho 4 nhóm cấu hình trong `/api/admin/*`). **Bị chặn (`403`)** ở `/api/admin/overview`, `/api/admin/managers*`, `/api/admin/support-contact`; không được tác động lên tài khoản Manager khác hoặc Admin; không đăng bài, chat hay gửi báo cáo với vai trò sinh viên.

### D. Admin (`role = 'admin'`)
- **Mục tiêu sử dụng**: Giám sát chỉ số tổng quan toàn hệ thống, quản lý tài khoản Manager (bao gồm cấp mã đặt lại mật khẩu cho Manager), cấu hình liên hệ hỗ trợ cho Manager và cấu hình dữ liệu bài đăng.
- **Màn hình nhìn thấy**: `/admin/overview`, `/admin/listing-types`, `/admin/categories`, `/admin/item-conditions`, `/admin/pickup-areas`, `/admin/managers`.
- **Chức năng được thực hiện**:
  - Xem Dashboard tổng quan (`Tổng sinh viên`, `Manager`, `Bài đăng`, `Báo cáo chưa xử lý`) và biểu đồ chuỗi ngày (`7 ngày`, `30 ngày`, `Tùy chọn ngày` tối đa 90 ngày).
  - Tạo tài khoản Manager mới (backend tự sinh `student_id` duy nhất dạng `mgr-<slug>`, hiển thị 1 lần kèm nút Sao chép), đổi họ tên Manager, khóa/mở khóa Manager (thu hồi toàn bộ phiên khi khóa), cấp mã 6 số đặt lại mật khẩu cho Manager.
  - Cấu hình chuỗi `Zalo / SĐT hỗ trợ` cho nhánh khôi phục tài khoản Manager (`PUT /api/admin/support-contact`).
  - Thêm/sửa/sắp xếp/bật-tắt/xóa (nếu chưa dùng) 4 nhóm cấu hình bài đăng dùng chung với Manager.
- **Quyền truy cập & giới hạn**: Bảo vệ bởi `requireAdmin` ở `/overview`, `/managers*`, `/support-contact` và `requireStaff` ở 4 nhóm cấu hình. **Bị chặn (`403`)** ở `/api/manager/*`, cũng như không được đăng bài, chat hoặc gửi báo cáo (`requireStudent`). Không tồn tại API công khai hay màn hình để sửa/xóa tài khoản Admin khác (tạo Admin dùng `scripts/create-admin.mjs`).

---

## 2.3. Ma trận Phân quyền Tổng hợp (Đối chiếu UI & API)

| Chức năng / Nhóm tài nguyên | Khách | Sinh viên | Manager | Admin | Điều kiện / Ghi chú trong code |
| --- | :---: | :---: | :---: | :---: | --- |
| Xem bài đã duyệt (`/`, `/listings/:id`, `GET /api/listings`) | Có | Có | Có | Có | Chỉ bài `moderation_status = 'approved'`. |
| Xem bài `pending`/`rejected` (`GET /api/listings/:id`) | Không (`404`) | Chỉ bài của mình | Có | Không (`404`) | `listings.ts`: `isOwner \|\| isManager`. |
| Xem ảnh bài đăng (`GET /api/files/:id`, `purpose='listing'`) | Chỉ khi bài `approved` | Bài `approved` hoặc ảnh của mình | Có | Chỉ khi bài `approved` hoặc ảnh mình up | `files.ts`: kiểm tra quyền theo bài & người đăng. |
| Đăng ký & gửi OTP đăng ký email trường | Có | Không phù hợp (`409` nếu trùng mã) | Không | Không | `POST /api/auth/register` bắt buộc `emailCode` hợp lệ và chỉ tạo `role='student'`. |
| Quên mật khẩu Sinh viên qua Email trường | Có | Có | Dùng luồng mã 6 số do Admin cấp | CLI `create-admin.mjs` | `/forgot-password/*` chỉ áp dụng cho `role='student' AND email_verified=1`. |
| Xác nhận email trường trong Hồ sơ (`/profile`) | Không (`401`) | Có (khi `!emailVerified`) | Không (`403`) | Không (`403`) | `POST /api/auth/profile/{email-code,verify-email}` dành riêng cho SV cũ chưa xác nhận email. |
| Tạo bài / Sửa bài / Đổi trạng thái giao nhận | Không | Có (của mình) | Không (`403` tạo bài) | Không (`403` tạo bài) | Tạo bài dùng `requireStudent`; Sửa & đổi trạng thái kiểm tra `author_id === user.id`. |
| Xóa bài đăng (`DELETE /api/listings/:id`) | Không (`401`) | Chỉ bài của mình | Có (API cho phép) | Không (`403`) | Gắn rate limit `30/15 phút`. |
| Chat & Báo cáo vấn đề (`/messages`, `/my-reports`) | Không | Có (của mình) | Không (`403` tạo) | Không (`403` tạo) | `conversations.ts` & `reports.ts` chặn người thứ ba bằng `403`. |
| Xem ảnh/video minh chứng (`GET /api/files/:id`, `purpose='evidence'`) | Không (`401`) | Chỉ `uploader_id` hoặc `reporter_id` | Có | Không (`403`) | `files.ts`: bảo vệ minh chứng riêng tư. |
| Duyệt bài, quản lý sinh viên, xử lý báo cáo (`/manager/*`) | Không | Không (`403`) | Có | Không (`403`) | `manager.ts` khóa cứng bằng `requireManager`. |
| Cấp mã / Đặt lại MK sinh viên bởi Manager | Không | Không (`403`) | Chỉ tài khoản cũ (`email_verified=0`) khi cờ chuyển tiếp bật | Không (`403`) | UI đã gỡ nút; API trả `403` với sinh viên đã xác nhận email. |
| Cấu hình 4 nhóm bài đăng (`listing-types`, `categories`, `item-conditions`, `pickup-areas`) | Không (chỉ đọc `/api/config`) | Không (`403`) | Có (`/manager/*`) | Có (`/admin/*`) | `admin.ts` dùng `requireStaff` cho 4 nhóm cấu hình. |
| Dashboard tổng quan, Tài khoản Manager, SĐT hỗ trợ | Không | Không (`403`) | Không (`403`) | Có (`/admin/*`) | `admin.ts` khóa cứng bằng `requireAdmin`. |
