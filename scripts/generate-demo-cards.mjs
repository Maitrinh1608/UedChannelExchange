#!/usr/bin/env node
/**
 * Tạo bộ thẻ sinh viên mẫu ghi rõ DEMO trong thư mục demo-assets/ để kiểm thử:
 * - demo-card-text.pdf: PDF có lớp chữ hợp lệ (giữ số 0 ở đầu: 0001202601)
 * - demo-card-multipage.pdf: PDF 2 trang (trang 1 hướng dẫn, trang 2 là mặt thẻ DEMO)
 * - demo-card-wrong-school.pdf: PDF chỉ ghi "Dai hoc Da Nang" (không có "Dai hoc Su pham")
 * - demo-card-mismatch-id.pdf: PDF đúng tên trường nhưng sai mã sinh viên (0001202699)
 * - demo-card-valid.svg: Ảnh mẫu DEMO có thể mở/chụp màn hình hoặc chuyển sang PNG để thử OCR ảnh
 */

import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('demo-assets');
fs.mkdirSync(outDir, { recursive: true });

function escapePdfText(text) {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildSimplePdf(pagesLines) {
  const objects = [];
  const addObj = (content) => {
    objects.push(content);
    return objects.length;
  };

  const fontObjId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageObjIds = [];

  for (const lines of pagesLines) {
    let stream = 'BT\n/F1 14 Tf\n50 750 Td\n22 TL\n';
    for (const line of lines) {
      stream += `(${escapePdfText(line)}) Tj T*\n`;
    }
    stream += 'ET\n';

    const contentObjId = addObj(
      `<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}endstream`
    );
    const pageObjId = addObj(
      `<< /Type /Page /Parent PAGES_REF /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>`
    );
    pageObjIds.push(pageObjId);
  }

  const pagesObjId = addObj(
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`
  );

  for (const id of pageObjIds) {
    objects[id - 1] = objects[id - 1].replace('PAGES_REF', `${pagesObjId} 0 R`);
  }

  const catalogObjId = addObj(`<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObjId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

fs.writeFileSync(
  path.join(outDir, 'demo-card-text.pdf'),
  buildSimplePdf([
    [
      'THE SINH VIEN MAU - DU LIEU DEMO',
      'TRUONG DAI HOC SU PHAM - DAI HOC DA NANG',
      'Ho va ten: Sinh vien Demo Kiem Thu',
      'Ma sinh vien (MSV): 0001202601',
      'Khoa: Tin hoc (DEMO)',
      'Luu y: Day la the mau DEMO de kiem thu UedChannelExchange.',
    ],
  ])
);

fs.writeFileSync(
  path.join(outDir, 'demo-card-multipage.pdf'),
  buildSimplePdf([
    [
      'TRANG 1 - TRANG BIA (KHONG CHUA THE SINH VIEN)',
      'Hay chon Trang 2 trong giao dien de doi chieu the DEMO.',
    ],
    [
      'THE SINH VIEN MAU - DU LIEU DEMO (TRANG 2)',
      'TRUONG DAI HOC SU PHAM - DAI HOC DA NANG',
      'Ho va ten: Sinh vien Demo Da Trang',
      'Ma sinh vien: 0001202602',
    ],
  ])
);

fs.writeFileSync(
  path.join(outDir, 'demo-card-wrong-school.pdf'),
  buildSimplePdf([
    [
      'THE SINH VIEN MAU - DEMO SAI TEN TRUONG',
      'DAI HOC DA NANG',
      'Ho va ten: Sinh vien Demo',
      'Ma sinh vien: 0001202601',
      'Ghi chu: Chi co Dai hoc Da Nang la KHONG du.',
    ],
  ])
);

fs.writeFileSync(
  path.join(outDir, 'demo-card-mismatch-id.pdf'),
  buildSimplePdf([
    [
      'THE SINH VIEN MAU - DEMO SAI MA SINH VIEN',
      'TRUONG DAI HOC SU PHAM - DAI HOC DA NANG',
      'Ho va ten: Sinh vien Demo',
      'Ma sinh vien: 0001202699',
    ],
  ])
);

const demoCardSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="520" viewBox="0 0 840 520">
  <rect width="840" height="520" rx="24" fill="#faf7f0" stroke="#14532d" stroke-width="6"/>
  <rect width="840" height="125" rx="20" fill="#14532d"/>
  <text x="420" y="54" fill="#ffffff" font-family="Arial, sans-serif" font-size="28" font-weight="bold" text-anchor="middle">TRUONG DAI HOC SU PHAM - DAI HOC DA NANG</text>
  <text x="420" y="96" fill="#dcfce7" font-family="Arial, sans-serif" font-size="22" font-weight="bold" text-anchor="middle">THE SINH VIEN MAU (DEMO - KHONG PHAI THE THAT)</text>
  <rect x="44" y="165" width="170" height="220" rx="12" fill="#e6dfd1" stroke="#166534" stroke-width="3"/>
  <text x="129" y="285" fill="#14532d" font-family="Arial, sans-serif" font-size="24" font-weight="bold" text-anchor="middle">DEMO</text>
  <text x="255" y="220" fill="#1d251f" font-family="Arial, sans-serif" font-size="26" font-weight="bold">Ho va ten: Sinh vien Demo UED</text>
  <text x="255" y="280" fill="#14532d" font-family="Arial, sans-serif" font-size="32" font-weight="bold">MSV: 0001202601</text>
  <text x="255" y="340" fill="#3d4a40" font-family="Arial, sans-serif" font-size="22">Lop: 24CNTT - DEMO</text>
  <text x="255" y="425" fill="#637066" font-family="Arial, sans-serif" font-size="18">Tai lieu mau dung cho kiem thu OCR UedChannelExchange</text>
</svg>`;

fs.writeFileSync(path.join(outDir, 'demo-card-valid.svg'), demoCardSvg, 'utf8');

console.log('Đã tạo bộ thẻ sinh viên mẫu DEMO tại thư mục demo-assets/.');
