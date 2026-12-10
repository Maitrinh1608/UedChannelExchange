# Bộ tài liệu Mô tả, Rà soát và Nghiệm thu Hệ thống Trạm trao đổi UED

- **Hệ thống**: **Trạm trao đổi UED** (mã định danh kỹ thuật/Cloudflare Worker: `ued-channel-exchange`) — Kênh thanh lý, tặng 0đ và tìm đồ dùng sinh hoạt dành cho sinh viên Trường Đại học Sư phạm – Đại học Đà Nẵng (UED).
- **URL Production**: https://ued-channel-exchange.ued-channel-exchange.workers.dev
- **Phiên bản đối chiếu**: Đổi tên hiển thị thành **Trạm trao đổi UED**, nâng cấp tin nhắn chưa đọc (`0013_conversation_reads.sql`), phân trang con trỏ lịch sử chat và cuộn thông minh (`Có tin nhắn mới`), hoàn tất chuyển đổi Email trường (`@ued.udn.vn`) và đóng `LEGACY_STUDENT_RESET_ENABLED="false"`.
- **Tình trạng đối chiếu**: Repo không có `AGENTS.md`. Toàn bộ mô tả và ma trận trong bộ tài liệu này được đối chiếu trực tiếp với mã nguồn FE/BE, schema D1 `0001` → `0013`, cấu hình `wrangler.toml` và kiểm thử tự động trong workspace hiện tại.

---

## Quy ước 4 mức bằng chứng xuyên suốt tài liệu

| Mức bằng chứng | Ý nghĩa |
| --- | --- |
| **Đã thấy trong code** | Đọc trực tiếp trong mã nguồn FE/BE/migration/cấu hình trong workspace hiện tại. |
| **Đã có test** | Được kiểm chứng bằng unit/integration test (`npm.cmd test`: Vitest `tests/`) và/hoặc Playwright E2E trên trình duyệt (`Desktop` + `Mobile`). |
| **Đã xác minh trên production** | Đã kiểm tra thực tế trên `https://ued-channel-exchange.ued-channel-exchange.workers.dev` (`/api/health`, `/api/config`, HTTP 200 SPA + modal `/register`). Lưu ý: HTTP 200 trên route SPA chỉ xác nhận trang được phục vụ, không thay thế kiểm thử luồng ghi dữ liệu thật. |
| **Chưa xác minh** | Chưa chạy thử trực tiếp trên hộp thư `@ued.udn.vn` thật trên production (đang chờ người dùng tự nhập mã sinh viên kiểm soát để nghiệm thu gửi thư) hoặc các thao tác ghi dữ liệu Manager/Admin trực tiếp trên D1 production. |

---

## Mục lục bộ tài liệu trong `docs/`

| STT | Tài liệu | Nội dung chính |
| --- | --- | --- |
| 0 | [README.md](README.md) | Phạm vi phiên bản, quy ước 4 mức bằng chứng, mục lục và hướng dẫn đọc. |
| 1 | [01-tong-quan-va-kien-truc.md](01-tong-quan-va-kien-truc.md) | Bài toán, phạm vi V1, stack miễn phí, sơ đồ kiến trúc tổng thể và tích hợp dịch vụ ngoài. |
| 2 | [02-tac-nhan-va-phan-quyen.md](02-tac-nhan-va-phan-quyen.md) | Mô tả chi tiết 4 tác nhân (Khách, Sinh viên, Manager, Admin), layout/menu theo vai trò và ma trận phân quyền UI/API. |
| 3 | [03-use-case-va-luong-thuc-thi.md](03-use-case-va-luong-thuc-thi.md) | Mục lục và đặc tả đầy đủ 22 Use Case (`UC-GUEST-*`, `UC-STU-*`, `UC-MGR-*`, `UC-ADM-*`) gắn route, API, bảng D1 và test. |
| 4 | [04-du-lieu-api-va-trang-thai.md](04-du-lieu-api-va-trang-thai.md) | Mô hình dữ liệu D1 (`0001`–`0013`), Supabase Storage, Upstash Redis, sơ đồ trạng thái, sơ đồ tuần tự và danh mục API chi tiết. |
| 5 | [05-bao-mat-trien-khai-va-van-hanh.md](05-bao-mat-trien-khai-va-van-hanh.md) | Phiên đăng nhập, cookie, CSRF/Origin, security headers/CSP chặt chẽ, rate limit, quota email, biến môi trường và quy trình migrate/deploy. |
| 6 | [06-checklist-nghiem-thu-va-phat-hien.md](06-checklist-nghiem-thu-va-phat-hien.md) | Checklist kiểm thử theo vai trò (`TC-01`–`TC-09`), smoke test sau deploy, phương án chuyển tiếp tài khoản cũ, phát hiện review và bảng truy vết. |
| Word | [Tram_trao_doi_UED_Tai_lieu_he_thong.docx](Tram_trao_doi_UED_Tai_lieu_he_thong.docx) | Bản Word tổng hợp toàn bộ nội dung trên kèm mục lục tự động, đánh số trang và sơ đồ đã render dạng ảnh PNG. |

---

## Cách đọc nhanh theo mục tiêu

- **Người mới tìm hiểu hệ thống**: đọc lần lượt `01-tong-quan-va-kien-truc.md` → `02-tac-nhan-va-phan-quyen.md` → `03-use-case-va-luong-thuc-thi.md`.
- **Người rà soát code (Reviewer)**: đối chiếu `03-use-case-va-luong-thuc-thi.md`, `04-du-lieu-api-va-trang-thai.md`, `05-bao-mat-trien-khai-va-van-hanh.md` và mục Phát hiện trong `06-checklist-nghiem-thu-va-phat-hien.md`.
- **Người kiểm thử / nghiệm thu (QA/PM)**: sử dụng trực tiếp các bảng checklist, smoke test và bảng truy vết trong `06-checklist-nghiem-thu-va-phat-hien.md`.
