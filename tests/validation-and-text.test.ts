import { describe, expect, it } from 'vitest';
import { normalizeVietnameseText, toSlug } from '../apps/api/src/lib/text';
import { buildSchoolEmail, isStrictSchoolEmail } from '../apps/api/src/lib/email-provider';
import { registerSchema, studentIdSchema } from '../apps/api/src/lib/validation';
import type { Env } from '../apps/api/src/types';

describe('Text helpers, school email domain & registration validation', () => {
  it('normalizes Vietnamese diacritics and generates safe slugs', () => {
    expect(normalizeVietnameseText('TRƯỜNG ĐẠI HỌC SƯ PHẠM – ĐẠI HỌC ĐÀ NẴNG')).toBe(
      'truong dai hoc su pham dai hoc da nang'
    );
    expect(toSlug('Đồ dùng học tập & Giáo trình')).toBe('do-dung-hoc-tap-giao-trinh');
    expect(toSlug('KTX Khu B - Hòa Khánh')).toBe('ktx-khu-b-hoa-khanh');
  });

  it('preserves leading zeros and enforces strict ued.udn.vn domain without arbitrary client email', () => {
    const fakeEnv = { EMAIL_DOMAIN: 'sub.ued.udn.vn' } as unknown as Env;
    expect(buildSchoolEmail(fakeEnv, '0000123456')).toBe('0000123456@ued.udn.vn');
    expect(isStrictSchoolEmail('0000123456@ued.udn.vn')).toBe(true);
    expect(isStrictSchoolEmail('0000123456@sub.ued.udn.vn')).toBe(false);
    expect(isStrictSchoolEmail('0000123456@ued.udn.vn.evil.com')).toBe(false);
    expect(isStrictSchoolEmail('abc12345@ued.udn.vn')).toBe(false);
  });

  it('validates studentId digit lengths (6-20 digits) and OTP 6 digits with leading zeros', () => {
    expect(studentIdSchema.safeParse('012345').success).toBe(true);
    expect(studentIdSchema.safeParse('0000123456').success).toBe(true);
    expect(studentIdSchema.safeParse('3120260001').success).toBe(true);
    expect(studentIdSchema.safeParse('SV123456').success).toBe(false);
    expect(studentIdSchema.safeParse('12345').success).toBe(false);

    const okReg = registerSchema.safeParse({
      fullName: 'Nguyễn Minh Anh',
      studentId: '0000123456',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      emailCode: '004219',
    });
    expect(okReg.success).toBe(true);

    const badReg = registerSchema.safeParse({
      fullName: 'Nguyễn Minh Anh',
      studentId: '0000123456',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      emailCode: '12345',
    });
    expect(badReg.success).toBe(false);
  });
});
