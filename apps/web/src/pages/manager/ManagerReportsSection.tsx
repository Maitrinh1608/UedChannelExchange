import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ReportItem } from '../../lib/api';
import { formatDateTime, getReportStatusLabel } from '../../lib/format';

export function ManagerReportsSection() {
  const [reportFilter, setReportFilter] = useState('all');
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [reportEdits, setReportEdits] = useState<
    Record<string, { status: 'pending' | 'in_progress' | 'resolved'; note: string }>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.managerGetReports(reportFilter);
      setReports(res.reports);
      const initial: Record<
        string,
        { status: 'pending' | 'in_progress' | 'resolved'; note: string }
      > = {};
      for (const r of res.reports) {
        initial[r.id] = { status: r.status, note: r.resolutionNote || '' };
      }
      setReportEdits(initial);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách báo cáo.');
    } finally {
      setLoading(false);
    }
  }, [reportFilter]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function handleSaveReport(id: string) {
    setError(null);
    setNotice(null);
    const edit = reportEdits[id];
    if (!edit) return;
    try {
      const res = await api.managerUpdateReport(id, edit.status, edit.note);
      setNotice(res.message);
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật báo cáo thất bại.');
    }
  }

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="row" style={{ marginBottom: '0.85rem' }}>
        {(['all', 'pending', 'in_progress', 'resolved'] as const).map((st) => (
          <button
            key={st}
            type="button"
            className={`btn btn-sm ${reportFilter === st ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setReportFilter(st)}
          >
            {st === 'all' ? 'Tất cả' : getReportStatusLabel(st)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="empty-state">Đang tải danh sách báo cáo...</div>
      ) : reports.length === 0 ? (
        <div className="empty-state">Chưa có báo cáo nào.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {reports.map((rep) => {
            const edit = reportEdits[rep.id] || {
              status: rep.status,
              note: rep.resolutionNote || '',
            };
            return (
              <div key={rep.id} className="card">
                <div className="row-between" style={{ marginBottom: '0.45rem' }}>
                  <div>
                    <strong>{rep.issueType}</strong>
                    <span className="form-hint"> • Người gửi: {rep.reporterName}</span>
                  </div>
                  <span className="badge badge-pending">{getReportStatusLabel(rep.status)}</span>
                </div>

                {rep.listingId && (
                  <div className="form-hint" style={{ marginBottom: '0.4rem' }}>
                    Bài đăng:{' '}
                    <Link to={`/listings/${rep.listingId}`}>
                      {rep.listingTitle || rep.listingId}
                    </Link>
                  </div>
                )}

                <p style={{ margin: '0.35rem 0 0.65rem', whiteSpace: 'pre-wrap' }}>
                  {rep.description}
                </p>

                {rep.evidence.length > 0 && (
                  <div style={{ marginBottom: '0.75rem' }}>
                    <div className="form-hint" style={{ fontWeight: 600, marginBottom: '0.35rem' }}>
                      Tệp minh chứng riêng tư ({rep.evidence.length}):
                    </div>
                    <div className="row">
                      {rep.evidence.map((ev) =>
                        ev.mimeType.startsWith('video/') ? (
                          <video
                            key={ev.id}
                            src={ev.url}
                            controls
                            style={{ maxWidth: 280, maxHeight: 200, borderRadius: 8 }}
                          />
                        ) : (
                          <a key={ev.id} href={ev.url} target="_blank" rel="noreferrer">
                            <img
                              src={ev.url}
                              alt={ev.fileName}
                              style={{
                                width: 130,
                                height: 96,
                                objectFit: 'cover',
                                borderRadius: 8,
                                border: '1px solid #ede5d4',
                              }}
                            />
                          </a>
                        )
                      )}
                    </div>
                  </div>
                )}

                <div className="card-cream">
                  <div className="form-group">
                    <label className="form-label" htmlFor={`rep-status-${rep.id}`}>
                      Trạng thái xử lý
                    </label>
                    <select
                      id={`rep-status-${rep.id}`}
                      className="select"
                      value={edit.status}
                      onChange={(e) =>
                        setReportEdits((prev) => ({
                          ...prev,
                          [rep.id]: {
                            ...edit,
                            status: e.target.value as 'pending' | 'in_progress' | 'resolved',
                          },
                        }))
                      }
                    >
                      <option value="pending">Chờ xử lý</option>
                      <option value="in_progress">Đang xử lý</option>
                      <option value="resolved">Đã xử lý</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor={`rep-note-${rep.id}`}>
                      Nội dung kết quả xử lý (người gửi sẽ đọc được)
                    </label>
                    <textarea
                      id={`rep-note-${rep.id}`}
                      className="textarea"
                      style={{ minHeight: 70 }}
                      placeholder="Ghi rõ hướng xử lý hoặc kết luận..."
                      value={edit.note}
                      onChange={(e) =>
                        setReportEdits((prev) => ({
                          ...prev,
                          [rep.id]: { ...edit, note: e.target.value },
                        }))
                      }
                    />
                  </div>

                  <div className="row-between">
                    <span className="form-hint">Gửi lúc: {formatDateTime(rep.createdAt)}</span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleSaveReport(rep.id)}
                    >
                      Lưu kết quả xử lý
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
