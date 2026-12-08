import { describe, expect, it } from 'vitest';
import {
  checkStudentIdExact,
  checkUniversityName,
  matchStudentCardText,
  normalizeVietnameseText,
} from '../apps/api/src/lib/card-matcher';

describe('Student Card Matcher (UED)', () => {
  it('normalizes Vietnamese diacritics, casing, spaces, and dashes', () => {
    expect(normalizeVietnameseText('TRƯỜNG ĐẠI HỌC SƯ PHẠM – ĐẠI HỌC ĐÀ NẴNG')).toBe(
      'truong dai hoc su pham dai hoc da nang'
    );
    expect(normalizeVietnameseText('Đại học Sư phạm - Đại học Đà Nẵng')).toBe(
      'dai hoc su pham dai hoc da nang'
    );
  });

  it('rejects text that only contains "Đại học Đà Nẵng" without "Đại học Sư phạm"', () => {
    expect(checkUniversityName('ĐẠI HỌC ĐÀ NẴNG - KHOA CÔNG NGHỆ')).toBe(false);
    const res = matchStudentCardText('ĐẠI HỌC ĐÀ NẴNG\nMSV: 0001202601', '0001202601');
    expect(res.matched).toBe(false);
    expect(res.universityMatched).toBe(false);
    expect(res.studentIdMatched).toBe(true);
    expect(res.message).toContain('chưa khớp tên trường');
  });

  it('preserves leading zeros and does not auto-correct OCR character mistakes', () => {
    expect(checkStudentIdExact('MSV: 0001202601', '0001202601')).toBe(true);
    expect(checkStudentIdExact('MSV: O001202601', '0001202601')).toBe(false);
    expect(checkStudentIdExact('MSV: 000120260l', '0001202601')).toBe(false);
    expect(checkStudentIdExact('MSV: 1202601', '0001202601')).toBe(false);
    expect(checkStudentIdExact('MSV: 900012026018', '0001202601')).toBe(false);
  });

  it('matches when both university name and exact student ID are present', () => {
    const raw = `
      TRƯỜNG ĐẠI HỌC SƯ PHẠM – ĐẠI HỌC ĐÀ NẴNG
      THẺ SINH VIÊN MẪU (DEMO)
      Họ tên: Sinh viên Demo
      Mã sinh viên: 0001202601
    `;
    const res = matchStudentCardText(raw, '0001202601');
    expect(res.matched).toBe(true);
    expect(res.universityMatched).toBe(true);
    expect(res.studentIdMatched).toBe(true);
    expect(res.message).toBe('Đã đối chiếu thông tin thẻ');
  });

  it('reports blurry/unreadable short text clearly', () => {
    const res = matchStudentCardText('  ... ', '0001202601');
    expect(res.matched).toBe(false);
    expect(res.message).toContain('Không đọc được đủ nội dung');
  });

  it('reports specifically when student ID mismatches', () => {
    const raw = 'TRƯỜNG ĐẠI HỌC SƯ PHẠM - ĐẠI HỌC ĐÀ NẴNG\nMSV: 0001202699';
    const res = matchStudentCardText(raw, '0001202601');
    expect(res.matched).toBe(false);
    expect(res.universityMatched).toBe(true);
    expect(res.studentIdMatched).toBe(false);
    expect(res.message).toContain('mã sinh viên');
  });
});
