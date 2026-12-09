/**
 * Chuẩn hóa chuỗi tiếng Việt không dấu, chữ thường, gom khoảng trắng để tìm kiếm và tạo slug.
 */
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

export function toSlug(name: string, fallback = 'muc-moi'): string {
  const slug = normalizeVietnameseText(name)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || fallback;
}
