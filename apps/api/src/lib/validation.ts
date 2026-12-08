import { z } from 'zod';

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
  LISTING_MAX_BYTES: 2 * 1024 * 1024, // 2 MB / image
  EVIDENCE_MAX_COUNT: 3,
  EVIDENCE_IMAGE_MAX_BYTES: 5 * 1024 * 1024, // 5 MB / image
  EVIDENCE_VIDEO_MAX_BYTES: 15 * 1024 * 1024, // 15 MB / short video
} as const;

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Họ tên cần ít nhất 2 ký tự').max(80, 'Họ tên tối đa 80 ký tự'),
    studentId: z
      .string()
      .trim()
      .regex(/^[0-9A-Za-z]{6,20}$/, 'Mã sinh viên gồm 6-20 ký tự chữ hoặc số, không có khoảng trắng'),
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9._-]{3,30}$/, 'Tên đăng nhập gồm 3-30 ký tự chữ, số, ., _, -')
      .optional()
      .or(z.literal('')),
    className: z.string().trim().max(60).optional().or(z.literal('')),
    majorName: z.string().trim().max(100).optional().or(z.literal('')),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9+\s.-]{8,16}$/, 'Số điện thoại không hợp lệ')
      .optional()
      .or(z.literal('')),
    hasZalo: z.boolean().optional().default(false),
    email: z.string().trim().email('Email không hợp lệ').max(120).optional().or(z.literal('')),
    password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự').max(128, 'Mật khẩu quá dài'),
    confirmPassword: z.string(),
    cardVerified: z.literal(true, {
      errorMap: () => ({ message: 'Cần hoàn tất đối chiếu thẻ sinh viên trước khi đăng ký' }),
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Xác nhận mật khẩu không khớp',
    path: ['confirmPassword'],
  });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên cần ít nhất 2 ký tự').max(80, 'Họ tên tối đa 80 ký tự'),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._-]{3,30}$/, 'Tên đăng nhập gồm 3-30 ký tự chữ, số, ., _, -')
    .nullable()
    .optional()
    .or(z.literal('')),
  className: z.string().trim().max(60).nullable().optional().or(z.literal('')),
  majorName: z.string().trim().max(100).nullable().optional().or(z.literal('')),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\s.-]{8,16}$/, 'Số điện thoại không hợp lệ')
    .nullable()
    .optional()
    .or(z.literal('')),
  hasZalo: z.boolean().optional().default(false),
  email: z.string().trim().email('Email không hợp lệ').max(120).nullable().optional().or(z.literal('')),
  avatarAttachmentId: z.string().uuid().nullable().optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
    newPassword: z.string().min(8, 'Mật khẩu mới cần ít nhất 8 ký tự').max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Xác nhận mật khẩu mới không khớp',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  studentId: z.string().trim().min(1, 'Vui lòng nhập mã sinh viên hoặc tên đăng nhập').max(40),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128),
});

export const listingInputSchema = z
  .object({
    type: z.enum(['sell', 'giveaway', 'wanted']),
    title: z.string().trim().min(5, 'Tiêu đề cần ít nhất 5 ký tự').max(120, 'Tiêu đề tối đa 120 ký tự'),
    categoryId: z.string().trim().min(1, 'Vui lòng chọn danh mục'),
    description: z
      .string()
      .trim()
      .min(10, 'Mô tả cần ít nhất 10 ký tự')
      .max(2000, 'Mô tả tối đa 2000 ký tự'),
    itemCondition: z.string().trim().max(40).nullable().optional(),
    pickupArea: z.string().trim().min(2, 'Vui lòng chọn khu vực giao nhận').max(80),
    price: z.number().int().min(0).max(50_000_000).nullable().optional(),
    budget: z.number().int().min(0).max(50_000_000).nullable().optional(),
    attachmentIds: z.array(z.string().uuid()).max(FILE_LIMITS.LISTING_MAX_COUNT).default([]),
  })
  .superRefine((val, ctx) => {
    if (val.type === 'sell') {
      if (val.price == null || val.price <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['price'],
          message: 'Tin bán thanh lý cần nhập giá lớn hơn 0đ',
        });
      }
      if (!val.itemCondition) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['itemCondition'],
          message: 'Vui lòng chọn tình trạng món đồ',
        });
      }
      if (val.attachmentIds.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['attachmentIds'],
          message: 'Tin bán thanh lý cần ít nhất 1 ảnh món đồ',
        });
      }
    }

    if (val.type === 'giveaway') {
      if (!val.itemCondition) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['itemCondition'],
          message: 'Vui lòng chọn tình trạng món đồ',
        });
      }
      if (val.attachmentIds.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['attachmentIds'],
          message: 'Tin tặng 0đ cần ít nhất 1 ảnh món đồ',
        });
      }
    }
  });

export const fulfillmentUpdateSchema = z.object({
  fulfillmentStatus: z.enum(['available', 'reserved', 'completed']),
});

export const moderationDecisionSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.decision === 'rejected' && (!val.reason || val.reason.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'Khi từ chối bài đăng, vui lòng nhập lý do rõ ràng (ít nhất 5 ký tự)',
      });
    }
  });

export const createConversationSchema = z.object({
  listingId: z.string().trim().min(1, 'Thiếu mã bài đăng'),
});

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, 'Nội dung tin nhắn không được để trống').max(1500, 'Tin nhắn tối đa 1500 ký tự'),
});

export const createReportSchema = z
  .object({
    listingId: z.string().trim().min(1).nullable().optional(),
    conversationId: z.string().trim().min(1).nullable().optional(),
    issueType: z.string().trim().min(2, 'Vui lòng chọn loại vấn đề').max(100),
    description: z
      .string()
      .trim()
      .min(10, 'Vui lòng mô tả chi tiết vấn đề (ít nhất 10 ký tự)')
      .max(2000, 'Mô tả tối đa 2000 ký tự'),
    attachmentIds: z.array(z.string().uuid()).max(FILE_LIMITS.EVIDENCE_MAX_COUNT).default([]),
  })
  .refine((val) => Boolean(val.listingId || val.conversationId), {
    message: 'Báo cáo cần gắn với một bài đăng hoặc cuộc trò chuyện cụ thể',
  });

export const updateReportStatusSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'resolved']),
  resolutionNote: z.string().trim().max(1500).optional(),
});

export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return cleaned || 'file';
}
