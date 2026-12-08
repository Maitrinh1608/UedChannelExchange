import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';
import { api, type AttachmentItem } from '../lib/api';
import { FILE_LIMITS, REPORT_ISSUE_TYPES } from '../lib/constants';

interface ReportModalProps {
  listingId?: string | null;
  conversationId?: string | null;
  contextTitle: string;
  onClose: () => void;
  onSubmitted: () => void;
}

export function ReportModal({
  listingId,
  conversationId,
  contextTitle,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [issueType, setIssueType] = useState<string>(REPORT_ISSUE_TYPES[0]);
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<AttachmentItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    if (files.length + selected.length > FILE_LIMITS.EVIDENCE_MAX_COUNT) {
      setError(`Chỉ được đính kèm tối đa ${FILE_LIMITS.EVIDENCE_MAX_COUNT} tệp minh chứng.`);
      return;
    }

    setUploading(true);
    try {
      const uploaded: AttachmentItem[] = [];
      for (const file of selected) {
        const isVideo = file.type.startsWith('video/');
        const isImage = file.type.startsWith('image/');
        if (!isImage && !isVideo) {
          throw new Error('Chỉ hỗ trợ ảnh (JPG, PNG, WebP) hoặc video ngắn (MP4, WebM, MOV).');
        }
        const maxBytes = isVideo
          ? FILE_LIMITS.EVIDENCE_VIDEO_MAX_BYTES
          : FILE_LIMITS.EVIDENCE_IMAGE_MAX_BYTES;
        if (file.size > maxBytes) {
          throw new Error(
            isVideo
              ? `Video "${file.name}" vượt quá giới hạn 15 MB.`
              : `Ảnh "${file.name}" vượt quá giới hạn 5 MB.`
          );
        }
        const res = await api.uploadFile('evidence', file);
        uploaded.push(res.file);
      }
      setFiles((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tải tệp minh chứng thất bại.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (description.trim().length < 10) {
      setError('Vui lòng mô tả chi tiết vấn đề (ít nhất 10 ký tự).');
      return;
    }

    setSubmitting(true);
    try {
      await api.createReport({
        listingId: listingId || null,
        conversationId: conversationId || null,
        issueType,
        description: description.trim(),
        attachmentIds: files.map((f) => f.id),
      });
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi báo cáo.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="modal-card">
        <div className="row-between" style={{ marginBottom: '0.75rem' }}>
          <h3 id="report-title" style={{ margin: 0, color: '#123a6d' }}>
            Báo vấn đề
          </h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <p className="form-hint" style={{ marginTop: 0 }}>
          Đối tượng liên quan: <strong>{contextTitle}</strong>
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="report-issue-type">
              Loại vấn đề
            </label>
            <select
              id="report-issue-type"
              className="select"
              value={issueType}
              onChange={(e) => setIssueType(e.target.value)}
            >
              {REPORT_ISSUE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="report-desc">
              Mô tả chi tiết
            </label>
            <textarea
              id="report-desc"
              className="textarea"
              placeholder="Mô tả rõ tình trạng gặp phải (ví dụ: quạt cắm điện không quay, khác ảnh mô tả...)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Minh chứng (tùy chọn – tối đa {FILE_LIMITS.EVIDENCE_MAX_COUNT} tệp)
            </label>
            <p className="form-hint" style={{ margin: '0 0 0.45rem' }}>
              Hỗ trợ ảnh (tối đa 5 MB) hoặc video ngắn kiểm tra đồ (tối đa 15 MB). Chỉ bạn và
              Manager mới có quyền xem tệp minh chứng.
            </p>
            <label className="btn btn-outline btn-sm" style={{ width: 'fit-content' }}>
              <Upload size={15} />
              <span>{uploading ? 'Đang tải lên...' : 'Tải ảnh / video minh chứng'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                multiple
                onChange={handleFileUpload}
                disabled={uploading || files.length >= FILE_LIMITS.EVIDENCE_MAX_COUNT}
                style={{ display: 'none' }}
              />
            </label>

            {files.length > 0 && (
              <div style={{ marginTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {files.map((f) => (
                  <div
                    key={f.id}
                    className="row-between"
                    style={{
                      padding: '0.45rem 0.65rem',
                      border: '1px solid #ede5d4',
                      borderRadius: 8,
                      fontSize: '0.86rem',
                    }}
                  >
                    <span>
                      {f.fileName} ({f.mimeType.startsWith('video/') ? 'Video' : 'Ảnh'})
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setFiles((prev) => prev.filter((item) => item.id !== f.id))}
                    >
                      Gỡ
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting || uploading}>
              {submitting ? 'Đang gửi...' : 'Gửi báo cáo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
