import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ShieldCheck, X } from 'lucide-react';
import { api, type Listing, type ReportItem } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  formatDateTime,
  formatVnd,
  getListingTypeLabel,
  getModerationLabel,
  getReportStatusLabel,
} from '../lib/format';

export function ManagerPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'listings' | 'reports'>('listings');
  const [listingFilter, setListingFilter] = useState('pending');
  const [reportFilter, setReportFilter] = useState('all');

  const [listings, setListings] = useState<Listing[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [reportEdits, setReportEdits] = useState<
    Record<string, { status: 'pending' | 'in_progress' | 'resolved'; note: string }>
  >({});

  useEffect(() => {
    if (!authLoading && (!user || user.role !== 'manager')) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'listings') {
        const res = await api.managerGetListings(listingFilter);
        setListings(res.listings);
      } else {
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
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu quản lý.');
    } finally {
      setLoading(false);
    }
  }, [tab, listingFilter, reportFilter]);

  useEffect(() => {
    if (user?.role === 'manager') {
      void loadData();
    }
  }, [user, loadData]);

  async function handleReview(id: string, decision: 'approved' | 'rejected') {
    setError(null);
    setNotice(null);
    const reason = rejectReasons[id]?.trim() || '';
    if (decision === 'rejected' && reason.length < 5) {
      setError('Vui lòng nhập lý do từ chối rõ ràng (ít nhất 5 ký tự) trước khi bấm Từ chối.');
      return;
    }
    try {
      const res = await api.managerReviewListing(id, decision, reason);
      setNotice(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thao tác duyệt bài thất bại.');
    }
  }

  async function handleSaveReport(id: string) {
    setError(null);
    setNotice(null);
    const edit = reportEdits[id];
    if (!edit) return;
    try {
      const res = await api.managerUpdateReport(id, edit.status, edit.note);
      setNotice(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật báo cáo thất bại.');
    }
  }

  if (authLoading || !user || user.role !== 'manager') {
    return <div className="empty-state">Đang kiểm tra quyền Manager...</div>;
  }

  return (
    <div>
      <div className="row" style={{ marginBottom: '0.35rem' }}>
        <ShieldCheck size={24} color="#14532d" />
        <h1 className="page-heading" style={{ margin: 0 }}>
          Trang Quản lý (Manager)
        </h1>
      </div>
      <p className="page-sub">
        Duyệt bài đăng sinh viên trước khi công khai và xử lý báo cáo kèm minh chứng riêng tư.
      </p>

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn${tab === 'listings' ? ' active' : ''}`}
          onClick={() => setTab('listings')}
        >
          Duyệt bài đăng
        </button>
        <button
          type="button"
          className={`tab-btn${tab === 'reports' ? ' active' : ''}`}
          onClick={() => setTab('reports')}
        >
          Xử lý báo cáo
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {tab === 'listings' ? (
        <div>
          <div className="row" style={{ marginBottom: '0.85rem' }}>
            {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${listingFilter === st ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setListingFilter(st)}
              >
                {st === 'pending'
                  ? 'Chờ duyệt'
                  : st === 'approved'
                    ? 'Đã duyệt'
                    : st === 'rejected'
                      ? 'Đã từ chối'
                      : 'Tất cả'}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="empty-state">Đang tải danh sách bài đăng...</div>
          ) : listings.length === 0 ? (
            <div className="empty-state">Không có bài đăng nào trong mục này.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {listings.map((item) => (
                <div key={item.id} className="card">
                  <div className="row-between" style={{ marginBottom: '0.5rem' }}>
                    <div className="row">
                      <span className={`badge badge-${item.type}`}>
                        {getListingTypeLabel(item.type)}
                      </span>
                      <span className={`badge badge-${item.moderationStatus}`}>
                        {getModerationLabel(item.moderationStatus)}
                      </span>
                    </div>
                    <span className="form-hint">{formatDateTime(item.updatedAt)}</span>
                  </div>

                  <h3 style={{ margin: '0 0 0.3rem' }}>
                    <Link to={`/listings/${item.id}`}>{item.title}</Link>
                  </h3>
                  <div className="form-hint" style={{ marginBottom: '0.5rem' }}>
                    Người đăng: <strong>{item.authorName}</strong> • Danh mục: {item.categoryName} •
                    Khu vực: {item.pickupArea} •{' '}
                    {item.type === 'sell'
                      ? formatVnd(item.price)
                      : item.type === 'giveaway'
                        ? '0đ'
                        : item.budget
                          ? `Ngân sách ${formatVnd(item.budget)}`
                          : 'Tìm đồ'}
                  </div>

                  <p style={{ margin: '0 0 0.7rem', whiteSpace: 'pre-wrap' }}>{item.description}</p>

                  {item.images.length > 0 && (
                    <div className="row" style={{ marginBottom: '0.75rem' }}>
                      {item.images.map((img) => (
                        <a key={img.id} href={img.url} target="_blank" rel="noreferrer">
                          <img
                            src={img.url}
                            alt={img.fileName}
                            style={{
                              width: 110,
                              height: 84,
                              objectFit: 'cover',
                              borderRadius: 8,
                              border: '1px solid #ede5d4',
                            }}
                          />
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="card-cream">
                    <div className="form-group" style={{ marginBottom: '0.6rem' }}>
                      <label className="form-label" htmlFor={`reject-${item.id}`}>
                        Lý do từ chối (bắt buộc nếu từ chối)
                      </label>
                      <input
                        id={`reject-${item.id}`}
                        type="text"
                        className="input"
                        placeholder="Ví dụ: Ảnh mờ chưa rõ tình trạng món đồ, vui lòng chụp lại..."
                        value={rejectReasons[item.id] ?? item.rejectionReason ?? ''}
                        onChange={(e) =>
                          setRejectReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                      />
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleReview(item.id, 'approved')}
                      >
                        <Check size={15} />
                        Duyệt công khai
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleReview(item.id, 'rejected')}
                      >
                        <X size={15} />
                        Từ chối bài
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div>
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

                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveReport(rep.id)}
                      >
                        Lưu kết quả xử lý
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
