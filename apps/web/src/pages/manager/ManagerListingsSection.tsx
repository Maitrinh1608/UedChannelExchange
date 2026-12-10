import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { api, type Listing } from '../../lib/api';
import {
  formatDateTime,
  formatVnd,
  getListingTypeLabel,
  getModerationLabel,
  inferPricingRule,
} from '../../lib/format';

export function ManagerListingsSection() {
  const [listingFilter, setListingFilter] = useState('pending');
  const [listings, setListings] = useState<Listing[]>([]);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.managerGetListings(listingFilter);
      setListings(res.listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách bài đăng.');
    } finally {
      setLoading(false);
    }
  }, [listingFilter]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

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
      await loadListings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thao tác duyệt bài thất bại.');
    }
  }

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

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
          {listings.map((item) => {
            const rule = inferPricingRule(item.type, item.pricingRule);
            return (
              <div key={item.id} className="card">
                <div className="row-between" style={{ marginBottom: '0.5rem' }}>
                  <div className="row">
                    <span
                      className={`badge badge-${rule === 'free_zero' ? 'giveaway' : rule === 'wanted_budget' ? 'wanted' : 'sell'}`}
                    >
                      {getListingTypeLabel(item.type, item.typeName)}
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
                  {rule === 'sell_price'
                    ? formatVnd(item.price)
                    : rule === 'free_zero'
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
            );
          })}
        </div>
      )}
    </div>
  );
}
