export const PICKUP_AREAS = [
  'KTX UED',
  'Cổng chính UED (Tôn Đức Thắng)',
  'Hòa Khánh Nam',
  'Hòa Khánh Bắc',
  'Liên Chiểu',
  'Khu vực gần trường',
] as const;

export const ITEM_CONDITIONS = [
  'Mới 99%',
  'Còn tốt',
  'Đã qua sử dụng',
  'Cần sửa nhẹ',
] as const;

export const REPORT_ISSUE_TYPES = [
  'Hàng không đúng mô tả',
  'Thiết bị hỏng / không hoạt động',
  'Nghi ngờ lừa đảo',
  'Nội dung không phù hợp',
  'Khác',
] as const;

export const FILE_LIMITS = {
  LISTING_MAX_COUNT: 4,
  LISTING_MAX_BYTES: 2 * 1024 * 1024,
  EVIDENCE_MAX_COUNT: 3,
  EVIDENCE_IMAGE_MAX_BYTES: 5 * 1024 * 1024,
  EVIDENCE_VIDEO_MAX_BYTES: 15 * 1024 * 1024,
  CARD_MAX_BYTES: 10 * 1024 * 1024,
} as const;
