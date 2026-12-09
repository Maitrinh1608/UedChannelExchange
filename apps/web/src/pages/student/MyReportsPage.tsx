import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, type ReportItem } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, getReportStatusLabel } from '../../lib/format';
import { StudentRoleNotice } from '../../components/StudentRoleGuard';

export function MyReportsPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login?redirect=/my-reports', { replace: true });
      return;
    }
    if (user && user.role === 'student') {
      api
        .getMyReports()
        .then((res) => setReports(res.reports))
        .catch((err) => setError(err instanceof Error ? err.message : 'Không tải được báo cáo.'))
        .finally(() => setLoading(false));
    } else if (user) {
      setLoading(false);
    }
  }, [authLoading, user, navigate]);

  if (authLoading || loading) {
    return <div className="empty-state">Đang tải danh sách báo cáo của bạn...</div>;
  }
  if (user && user.role !== 'student') {
    return <StudentRoleNotice user={user} />;
  }

  return (
    <div>
      <h1 className="page-heading">Báo cáo của tôi</h1>
      <p className="page-sub">
        Theo dõi tiến độ xử lý và phản hồi từ Manager cho các vấn đề bạn đã gửi.
      </p>

      {error && <div className="alert alert-error">{error}</div>}

      {reports.length === 0 ? (
        <div className="empty-state">
          Bạn chưa gửi báo cáo vấn đề nào. Khi cần hỗ trợ, hãy bấm "Báo vấn đề" trên bài đăng hoặc
          trong cuộc trò chuyện liên quan.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {reports.map((rep) => (
            <div key={rep.id} className="card">
              <div className="row-between" style={{ marginBottom: '0.45rem' }}>
                <strong>{rep.issueType}</strong>
                <span
                  className={`badge ${
                    rep.status === 'resolved'
                      ? 'badge-approved'
                      : rep.status === 'in_progress'
                        ? 'badge-wanted'
                        : 'badge-pending'
                  }`}
                >
                  {getReportStatusLabel(rep.status)}
                </span>
              </div>

              {rep.listingId && (
                <div className="form-hint" style={{ marginBottom: '0.4rem' }}>
                  Bài đăng liên quan:{' '}
                  <Link to={`/listings/${rep.listingId}`}>{rep.listingTitle || rep.listingId}</Link>
                </div>
              )}

              <p style={{ margin: '0.35rem 0 0.6rem', whiteSpace: 'pre-wrap' }}>
                {rep.description}
              </p>

              {rep.evidence.length > 0 && (
                <div style={{ marginBottom: '0.65rem' }}>
                  <div className="form-hint" style={{ fontWeight: 600, marginBottom: '0.35rem' }}>
                    Minh chứng đính kèm ({rep.evidence.length}):
                  </div>
                  <div className="row">
                    {rep.evidence.map((ev) =>
                      ev.mimeType.startsWith('video/') ? (
                        <video
                          key={ev.id}
                          src={ev.url}
                          controls
                          style={{ maxWidth: 260, maxHeight: 180, borderRadius: 8 }}
                        />
                      ) : (
                        <a key={ev.id} href={ev.url} target="_blank" rel="noreferrer">
                          <img
                            src={ev.url}
                            alt={ev.fileName}
                            style={{
                              width: 120,
                              height: 90,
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

              {rep.resolutionNote && (
                <div className="alert alert-success" style={{ marginBottom: '0.4rem' }}>
                  <strong>Kết quả xử lý từ Manager:</strong> {rep.resolutionNote}
                </div>
              )}

              <div className="form-hint">
                Gửi lúc: {formatDateTime(rep.createdAt)}
                {rep.handledAt ? ` • Cập nhật xử lý: ${formatDateTime(rep.handledAt)}` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
