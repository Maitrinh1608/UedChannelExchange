import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import { FILE_LIMITS } from './constants';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface CardMatchResult {
  matched: boolean;
  universityMatched: boolean;
  studentIdMatched: boolean;
  method: 'pdf-text' | 'pdf-ocr' | 'image-ocr';
  message: string;
  extractedClassName?: string | null;
  extractedMajorName?: string | null;
}

export interface ProgressUpdate {
  percent: number;
  status: string;
}

function normalizeVietnameseText(input: string): string {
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

function checkUniversityName(rawText: string): boolean {
  const normalized = normalizeVietnameseText(rawText);
  if (!normalized) return false;
  const hasSuPham =
    normalized.includes('truong dai hoc su pham') ||
    normalized.includes('dai hoc su pham');
  const hasDaNang = normalized.includes('dai hoc da nang');
  return hasSuPham && hasDaNang;
}

function checkStudentIdExact(rawText: string, expectedStudentId: string): boolean {
  const target = expectedStudentId.trim();
  if (!target) return false;
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(^|[^0-9A-Za-z])${escaped}([^0-9A-Za-z]|$)`);
  return pattern.test(rawText);
}

function extractCardClassAndMajor(rawText: string): {
  extractedClassName: string | null;
  extractedMajorName: string | null;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let extractedClassName: string | null = null;
  let extractedMajorName: string | null = null;

  for (const line of lines) {
    if (!extractedClassName) {
      const mClass = line.match(/(?:l[ớơo]p(?:\s*sh)?|class)\s*[:\-–]\s*([^\n,;]{2,40})/i);
      if (mClass?.[1]) extractedClassName = mClass[1].trim();
    }
    if (!extractedMajorName) {
      const mMajor = line.match(/(?:ng[àa]nh(?:\s*h[ọo]c)?|khoa|major)\s*[:\-–]\s*([^\n,;]{2,80})/i);
      if (mMajor?.[1]) extractedMajorName = mMajor[1].trim();
    }
  }

  return { extractedClassName, extractedMajorName };
}

export function evaluateCardText(
  rawText: string,
  expectedStudentId: string,
  method: 'pdf-text' | 'pdf-ocr' | 'image-ocr'
): CardMatchResult {
  const trimmed = rawText.trim();
  if (trimmed.length < 10) {
    return {
      matched: false,
      universityMatched: false,
      studentIdMatched: false,
      method,
      message:
        'Không đọc được đủ chữ trên thẻ (ảnh có thể bị mờ, thiếu sáng hoặc tệp bị lỗi). Vui lòng chụp lại rõ nét hơn hoặc chọn tệp khác.',
    };
  }

  const universityMatched = checkUniversityName(trimmed);
  const studentIdMatched = checkStudentIdExact(trimmed, expectedStudentId);

  if (universityMatched && studentIdMatched) {
    const { extractedClassName, extractedMajorName } = extractCardClassAndMajor(trimmed);
    return {
      matched: true,
      universityMatched: true,
      studentIdMatched: true,
      method,
      message: 'Đã đối chiếu thông tin thẻ',
      extractedClassName,
      extractedMajorName,
    };
  }

  if (!universityMatched && !studentIdMatched) {
    return {
      matched: false,
      universityMatched: false,
      studentIdMatched: false,
      method,
      message:
        'Chưa khớp tên trường ("Trường Đại học Sư phạm – Đại học Đà Nẵng") và chưa khớp mã sinh viên đã nhập. Vui lòng kiểm tra lại.',
    };
  }

  if (!universityMatched) {
    return {
      matched: false,
      universityMatched: false,
      studentIdMatched: true,
      method,
      message:
        'Mã sinh viên khớp nhưng chưa khớp tên trường "Trường Đại học Sư phạm – Đại học Đà Nẵng" (chỉ có "Đại học Đà Nẵng" là chưa đủ).',
    };
  }

  return {
    matched: false,
    universityMatched: true,
    studentIdMatched: false,
    method,
    message:
      'Tên trường khớp nhưng mã sinh viên trên thẻ chưa khớp chính xác với mã đã nhập (giữ nguyên số 0 ở đầu). Vui lòng kiểm tra lại.',
  };
}

async function runBrowserOcr(
  source: File | HTMLCanvasElement,
  onProgress: (update: ProgressUpdate) => void
): Promise<string> {
  onProgress({ percent: 15, status: 'Đang khởi tạo bộ đọc OCR trong trình duyệt...' });
  const worker = await createWorker('vie+eng', 1, {
    logger: (m) => {
      if (m.status === 'loading tesseract core' || m.status === 'loading language traineddata') {
        onProgress({
          percent: Math.min(55, 15 + Math.round((m.progress || 0) * 40)),
          status: 'Đang tải dữ liệu ngôn ngữ tiếng Việt...',
        });
      } else if (m.status === 'recognizing text') {
        onProgress({
          percent: Math.min(98, 55 + Math.round((m.progress || 0) * 43)),
          status: `Đang đọc chữ trên thẻ (${Math.round((m.progress || 0) * 100)}%)...`,
        });
      }
    },
  });

  try {
    const result = await worker.recognize(source);
    return result.data.text || '';
  } finally {
    await worker.terminate();
  }
}

export async function verifyCardImageFile(
  file: File,
  expectedStudentId: string,
  onProgress: (update: ProgressUpdate) => void
): Promise<CardMatchResult> {
  if (file.size > FILE_LIMITS.CARD_MAX_BYTES) {
    throw new Error('Ảnh thẻ quá lớn (tối đa 10 MB). Vui lòng chọn ảnh nhỏ hơn.');
  }
  if (!file.type.startsWith('image/')) {
    throw new Error('Tệp không phải định dạng ảnh hợp lệ (JPG, PNG, WebP).');
  }

  // Kiểm tra ảnh có mở được không để phát hiện tệp lỗi
  const previewUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Không thể đọc ảnh này (tệp có thể bị lỗi).'));
      img.src = previewUrl;
    });
  } finally {
    URL.revokeObjectURL(previewUrl);
  }

  const text = await runBrowserOcr(file, onProgress);
  onProgress({ percent: 100, status: 'Hoàn tất đối chiếu.' });
  // KHÔNG ghi nội dung OCR vào console/log
  return evaluateCardText(text, expectedStudentId, 'image-ocr');
}

export interface LoadedPdfInfo {
  doc: pdfjsLib.PDFDocumentProxy;
  numPages: number;
}

export async function loadPdfForCard(file: File): Promise<LoadedPdfInfo> {
  if (file.size > FILE_LIMITS.CARD_MAX_BYTES) {
    throw new Error('Tệp PDF quá lớn (tối đa 10 MB). Vui lòng chọn tệp nhỏ hơn.');
  }
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Vui lòng chọn đúng tệp định dạng PDF.');
  }

  const buffer = await file.arrayBuffer();
  try {
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const doc = await loadingTask.promise;
    return { doc, numPages: doc.numPages };
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
    if (name === 'PasswordException') {
      throw new Error('Tệp PDF này đang bị khóa bằng mật khẩu. Vui lòng mở khóa PDF hoặc chụp ảnh thẻ.');
    }
    throw new Error('Không thể mở tệp PDF (tệp có thể bị lỗi hoặc không đúng định dạng).');
  }
}

export async function renderPdfPagePreview(
  doc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number
): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1.2 });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ dựng trang PDF.');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/png');
}

export async function verifyPdfPage(
  doc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  expectedStudentId: string,
  onProgress: (update: ProgressUpdate) => void
): Promise<CardMatchResult> {
  onProgress({ percent: 15, status: `Đang đọc lớp chữ từ trang ${pageNumber} của PDF...` });
  const page = await doc.getPage(pageNumber);

  // Bước 1: Đọc lớp chữ (text layer) trước bằng PDF.js
  const textContent = await page.getTextContent();
  const extractedText = textContent.items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (extractedText.length >= 15) {
    onProgress({ percent: 100, status: 'Đã đọc xong lớp chữ PDF.' });
    return evaluateCardText(extractedText, expectedStudentId, 'pdf-text');
  }

  // Bước 2: Nếu PDF là bản scan / không có chữ đọc được → render trang sang canvas rồi chạy OCR
  onProgress({
    percent: 25,
    status: 'PDF không có lớp chữ (bản scan). Đang chuyển trang sang ảnh để chạy OCR...',
  });

  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ dựng ảnh từ PDF.');
  }
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: ctx, viewport }).promise;

  const ocrText = await runBrowserOcr(canvas, onProgress);
  onProgress({ percent: 100, status: 'Hoàn tất đối chiếu PDF scan.' });
  return evaluateCardText(ocrText, expectedStudentId, 'pdf-ocr');
}
