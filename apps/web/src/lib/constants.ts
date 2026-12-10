export const APP_DISPLAY_NAME = 'Trạm trao đổi UED';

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
} as const;
