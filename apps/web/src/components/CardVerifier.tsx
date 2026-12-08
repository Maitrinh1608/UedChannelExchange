import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, FileText, Image as ImageIcon, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  loadPdfForCard,
  renderPdfPagePreview,
  verifyCardImageFile,
  verifyPdfPage,
  type CardMatchResult,
  type LoadedPdfInfo,
} from '../lib/cardOcr';

interface CardVerifierProps {
  studentId: string;
  onVerified: (result: CardMatchResult) => void;
  disabled?: boolean;
}

export function CardVerifier({ studentId, onVerified, disabled }: CardVerifierProps) {
  const [mode, setMode] = useState<'image' | 'pdf'>('image');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);

  const [pdfInfo, setPdfInfo] = useState<LoadedPdfInfo | null>(null);
  const [pdfFileName, setPdfFileName] = useState<string>('');
  const [selectedPage, setSelectedPage] = useState<number>(1);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ percent: number; status: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CardMatchResult | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  useEffect(() => {
    let cancelled = false;
    if (pdfInfo) {
      renderPdfPagePreview(pdfInfo.doc, selectedPage)
        .then((url) => {
          if (!cancelled) setPdfPreviewUrl(url);
        })
        .catch(() => {
          if (!cancelled) setPdfPreviewUrl(null);
        });
    } else {
      setPdfPreviewUrl(null);
    }
    return () => {
      cancelled = true;
    };
  }, [pdfInfo, selectedPage]);

  function resetCurrentInput() {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(null);
    setImagePreviewUrl(null);
    setPdfInfo(null);
    setPdfFileName('');
    setSelectedPage(1);
    setPdfPreviewUrl(null);
    setError(null);
    setResult(null);
    setProgress(null);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  }

  function handleImageSelected(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setResult(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  }

  function handleOpenCamera() {
    setError(null);
    if (!cameraInputRef.current) return;
    try {
      cameraInputRef.current.click();
    } catch {
      setError(
        'Trình duyệt không thể mở camera trực tiếp. Bạn hãy dùng nút "Chọn ảnh có sẵn" bên cạnh.'
      );
    }
  }

  async function handlePdfSelected(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setResult(null);
    setPdfInfo(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setProcessing(true);
      setProgress({ percent: 10, status: 'Đang mở tệp PDF trong trình duyệt...' });
      const loaded = await loadPdfForCard(file);
      setPdfInfo(loaded);
      setPdfFileName(file.name);
      setSelectedPage(1);
      setProgress(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đọc tệp PDF.');
      setProgress(null);
    } finally {
      setProcessing(false);
    }
  }

  async function handleRunVerification() {
    setError(null);
    setResult(null);

    if (!studentId.trim()) {
      setError('Vui lòng nhập Mã sinh viên ở biểu mẫu phía trên trước khi đối chiếu thẻ.');
      return;
    }

    try {
      setProcessing(true);
      let match: CardMatchResult;
      if (mode === 'image') {
        if (!imageFile) {
          setError('Vui lòng chụp hoặc chọn ảnh mặt trước thẻ sinh viên.');
          setProcessing(false);
          return;
        }
        match = await verifyCardImageFile(imageFile, studentId, setProgress);
      } else {
        if (!pdfInfo) {
          setError('Vui lòng chọn tệp PDF thẻ sinh viên.');
          setProcessing(false);
          return;
        }
        match = await verifyPdfPage(pdfInfo.doc, selectedPage, studentId, setProgress);
      }

      setResult(match);
      if (match.matched) {
        onVerified(match);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đọc thẻ sinh viên. Vui lòng thử lại với ảnh rõ nét hoặc tệp PDF khác.'
      );
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="card-cream" style={{ marginTop: '1rem' }}>
      <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.02rem', color: '#123a6d' }}>
        Bước 2: Đối chiếu thẻ sinh viên UED
      </h3>
      <p style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', color: '#182433' }}>
        Hướng dẫn: Chụp rõ mặt thẻ có tên trường và mã sinh viên. Nếu dùng ảnh chụp màn hình, hãy
        cắt sát viền thẻ trước khi tải lên.
      </p>
      <p className="form-hint" style={{ margin: '0 0 0.6rem' }}>
        Ảnh và PDF được đọc trên thiết bị của bạn, không được gửi lên máy chủ.
      </p>

      <div className="tabs" style={{ marginTop: '0.4rem' }}>
        <button
          type="button"
          className={`tab-btn${mode === 'image' ? ' active' : ''}`}
          onClick={() => {
            setMode('image');
            setError(null);
            setResult(null);
          }}
          disabled={processing || disabled}
        >
          <Camera size={15} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          Chụp / Chọn ảnh thẻ
        </button>
        <button
          type="button"
          className={`tab-btn${mode === 'pdf' ? ' active' : ''}`}
          onClick={() => {
            setMode('pdf');
            setError(null);
            setResult(null);
          }}
          disabled={processing || disabled}
        >
          <FileText size={15} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          Tải thẻ PDF
        </button>
      </div>

      {mode === 'image' ? (
        <div>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleImageSelected}
            style={{ display: 'none' }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageSelected}
            style={{ display: 'none' }}
          />

          <div className="row" style={{ marginBottom: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleOpenCamera}
              disabled={processing || disabled}
            >
              <Camera size={16} />
              Chụp ảnh thẻ (Camera sau)
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => galleryInputRef.current?.click()}
              disabled={processing || disabled}
            >
              <ImageIcon size={16} />
              Chọn ảnh từ thiết bị
            </button>
            {imageFile && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={resetCurrentInput}
                disabled={processing || disabled}
              >
                <RefreshCw size={15} />
                Chụp / Chọn lại
              </button>
            )}
          </div>

          {imagePreviewUrl && (
            <div style={{ marginBottom: '0.75rem' }}>
              <img
                src={imagePreviewUrl}
                alt="Xem trước ảnh thẻ sinh viên"
                style={{
                  maxHeight: 240,
                  borderRadius: 10,
                  border: '1px solid #ddd2bc',
                  margin: '0 auto',
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <div>
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={handlePdfSelected}
            style={{ display: 'none' }}
          />

          <div className="row" style={{ marginBottom: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => pdfInputRef.current?.click()}
              disabled={processing || disabled}
            >
              <FileText size={16} />
              Chọn tệp PDF thẻ sinh viên
            </button>
            {pdfInfo && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={resetCurrentInput}
                disabled={processing || disabled}
              >
                <RefreshCw size={15} />
                Chọn PDF khác
              </button>
            )}
          </div>

          {pdfInfo && (
            <div style={{ marginBottom: '0.75rem' }}>
              <div className="form-hint" style={{ marginBottom: '0.45rem' }}>
                Đã mở tệp: <strong>{pdfFileName}</strong> ({pdfInfo.numPages} trang)
              </div>

              {pdfInfo.numPages > 1 && (
                <div className="form-group" style={{ maxWidth: 260 }}>
                  <label className="form-label" htmlFor="pdf-page-select">
                    Chọn trang chứa mặt thẻ sinh viên
                  </label>
                  <select
                    id="pdf-page-select"
                    className="select"
                    value={selectedPage}
                    onChange={(e) => setSelectedPage(Number(e.target.value))}
                    disabled={processing || disabled}
                  >
                    {Array.from({ length: pdfInfo.numPages }, (_, i) => i + 1).map((p) => (
                      <option key={p} value={p}>
                        Trang {p}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {pdfPreviewUrl && (
                <img
                  src={pdfPreviewUrl}
                  alt={`Xem trước trang ${selectedPage}`}
                  style={{
                    maxHeight: 240,
                    borderRadius: 10,
                    border: '1px solid #ddd2bc',
                    margin: '0 auto',
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}

      {progress && (
        <div style={{ margin: '0.75rem 0' }}>
          <div className="row-between" style={{ fontSize: '0.84rem', color: '#1b4f91' }}>
            <span>{progress.status}</span>
            <strong>{progress.percent}%</strong>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {result && (
        <div
          className={`alert ${result.matched ? 'alert-success' : 'alert-warning'}`}
          role="status"
        >
          <div className="row" style={{ alignItems: 'flex-start' }}>
            {result.matched ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}
            <div>
              <strong>{result.message}</strong>
              {!result.matched && (
                <div style={{ fontSize: '0.84rem', marginTop: 4 }}>
                  Kiểm tra: Tên trường ({result.universityMatched ? 'Khớp' : 'Chưa khớp'}) • Mã
                  sinh viên ({result.studentIdMatched ? 'Khớp' : 'Chưa khớp'}). Bạn có thể chụp/chọn
                  lại để thử lại.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        className="btn btn-primary"
        onClick={handleRunVerification}
        disabled={processing || disabled || (mode === 'image' ? !imageFile : !pdfInfo)}
        style={{ width: '100%' }}
      >
        {processing ? 'Đang đọc và đối chiếu thẻ...' : 'Đối chiếu thẻ & Hoàn tất đăng ký'}
      </button>
    </div>
  );
}
