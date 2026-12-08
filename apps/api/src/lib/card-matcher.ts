/**
 * Quy tắc đối chiếu thẻ sinh viên Trường Đại học Sư phạm – Đại học Đà Nẵng.
 * - Chuẩn hóa chữ hoa/thường, dấu tiếng Việt, khoảng trắng và dấu gạch cho tên trường.
 * - Chỉ có "Đại học Đà Nẵng" thì KHÔNG đủ; phải có cả "Đại học Sư phạm" và "Đại học Đà Nẵng".
 * - Mã sinh viên phải khớp toàn bộ, giữ nguyên số 0 ở đầu, KHÔNG tự sửa ký tự OCR đọc sai.
 */

export interface CardMatchResult {
  matched: boolean;
  universityMatched: boolean;
  studentIdMatched: boolean;
  message: string;
}

export function normalizeVietnameseText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212\-–—_/:.,;|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function checkUniversityName(rawText: string): boolean {
  const normalized = normalizeVietnameseText(rawText);
  if (!normalized) return false;

  const hasSuPham =
    normalized.includes('truong dai hoc su pham') ||
    normalized.includes('dai hoc su pham');
  const hasDaNang = normalized.includes('dai hoc da nang');

  return hasSuPham && hasDaNang;
}

export function checkStudentIdExact(rawText: string, expectedStudentId: string): boolean {
  const target = expectedStudentId.trim();
  if (!target) return false;

  // Escape regex metacharacters without altering any character (preserving leading zeros & exact digits/letters)
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Require non-alphanumeric boundaries so a shorter ID does not falsely match inside a longer number
  const pattern = new RegExp(`(^|[^0-9A-Za-z])${escaped}([^0-9A-Za-z]|$)`);
  return pattern.test(rawText);
}

export function matchStudentCardText(rawText: string, expectedStudentId: string): CardMatchResult {
  const trimmedText = rawText.trim();
  if (trimmedText.length < 10) {
    return {
      matched: false,
      universityMatched: false,
      studentIdMatched: false,
      message:
        'Không đọc được đủ nội dung từ thẻ (ảnh có thể bị mờ, thiếu sáng hoặc tệp không chứa chữ). Vui lòng chụp lại rõ nét hoặc chọn tệp khác.',
    };
  }

  const universityMatched = checkUniversityName(trimmedText);
  const studentIdMatched = checkStudentIdExact(trimmedText, expectedStudentId);

  if (universityMatched && studentIdMatched) {
    return {
      matched: true,
      universityMatched: true,
      studentIdMatched: true,
      message: 'Đã đối chiếu thông tin thẻ',
    };
  }

  if (!universityMatched && !studentIdMatched) {
    return {
      matched: false,
      universityMatched: false,
      studentIdMatched: false,
      message:
        'Chưa khớp tên trường (cần đủ "Trường Đại học Sư phạm – Đại học Đà Nẵng") và chưa khớp mã sinh viên đã nhập. Vui lòng kiểm tra lại.',
    };
  }

  if (!universityMatched) {
    return {
      matched: false,
      universityMatched: false,
      studentIdMatched: true,
      message:
        'Mã sinh viên khớp nhưng chưa khớp tên trường "Trường Đại học Sư phạm – Đại học Đà Nẵng" (chỉ có "Đại học Đà Nẵng" là chưa đủ). Vui lòng kiểm tra lại mặt thẻ.',
    };
  }

  return {
    matched: false,
    universityMatched: true,
    studentIdMatched: false,
    message:
      'Tên trường khớp nhưng mã sinh viên trên thẻ chưa khớp chính xác với mã bạn đã nhập (giữ nguyên số 0 ở đầu). Vui lòng kiểm tra lại.',
  };
}
