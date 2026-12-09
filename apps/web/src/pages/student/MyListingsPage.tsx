import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Edit3, PlusCircle, Trash2 } from 'lucide-react';
import { api, type Listing } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { StudentRoleNotice } from '../../components/StudentRoleGuard';
import {
  formatDateTime,
  formatVnd,
  getFulfillmentLabel,
  getListingTypeLabel,
  getModerationLabel,
  inferPricingRule,
} from '../../lib/format';

export function MyListingsPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMine = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMyListings();
      setListings(res.listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách tin của bạn.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login?redirect=/my-listings', { replace: true });
      return;
    }
    if (user && user.role === 'student') {
      void loadMine();
    } else if (user) {
      setLoading(false);
    }
  }, [authLoading, user, navigate, loadMine]);

  async function handleFulfillment(id: string, nextStatus: 'available' | 'reserved' | 'completed') {
    setNotice(null);
    setError(null);
    try {
      await api.updateFulfillment(id, nextStatus);
      setListings((prev) =>
        prev.map((l) => (l.id === id ? { ...l, fulfillmentStatus: nextStatus } : l))
      );
      setNotice('Đã cập nhật trạng thái giao nhận.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật thất bại.');
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Bạn có chắc muốn xóa bài đăng này không?')) return;
    setError(null);
    try {
      await api.deleteListing(id);
      setListings((prev) => prev.filter((l) => l.id !== id));
      setNotice('Đã xóa bài đăng.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xóa bài đăng thất bại.');
    }
  }

  if (authLoading || loading) {
    return <div className="empty-state">Đang tải tin đăng của bạn...</div>;
  }
  if (user && user.role !== 'student') {
    return <StudentRoleNotice user={user} />;
  }

  return (
    <div>
      <div className="row-between" style={{ marginBottom: '1rem' }}>
        <div>
          <h1 className="page-heading">Tin của tôi</h1>
          <p className="page-sub" style={{ marginBottom: 0 }}>
            Theo dõi trạng thái duyệt, lý do từ chối (nếu có) và cập nhật tình trạng giao nhận.
          </p>
        </div>
        <Link to="/post" className="btn btn-primary">
          <PlusCircle size={16} />
          Đăng tin mới
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {listings.length === 0 ? (
        <div className="empty-state">
          <p style={{ margin: '0 0 0.75rem', fontWeight: 600 }}>Bạn chưa đăng tin nào.</p>
          <Link to="/post" className="btn btn-primary">
            Đăng tin đầu tiên
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {listings.map((item) => {
            const rule = inferPricingRule(item.type, item.pricingRule);
            return (
            <div key={item.id} className="card">
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div className="row" style={{ marginBottom: '0.4rem' }}>
                    <span className={`badge badge-${rule === 'free_zero' ? 'giveaway' : rule === 'wanted_budget' ? 'wanted' : 'sell'}`}>
                      {getListingTypeLabel(item.type, item.typeName)}
                    </span>
                    <span className={`badge badge-${item.moderationStatus}`}>
                      {getModerationLabel(item.moderationStatus)}
                    </span>
                    <span className={`badge badge-${item.fulfillmentStatus}`}>
                      {getFulfillmentLabel(item.fulfillmentStatus, item.type, rule)}
                    </span>
                  </div>

                  <Link
                    to={`/listings/${item.id}`}
                    style={{ fontWeight: 700, fontSize: '1.05rem', color: '#1d251f' }}
                  >
                    {item.title}
                  </Link>

                  <div className="form-hint" style={{ marginTop: 4 }}>
                    {rule === 'sell_price'
                      ? formatVnd(item.price)
                      : rule === 'free_zero'
                        ? '0đ'
                        : item.budget
                          ? `Ngân sách: ${formatVnd(item.budget)}`
                          : 'Tìm đồ'}{' '}
                    • {item.pickupArea} • Cập nhật {formatDateTime(item.updatedAt)}
                  </div>

                  {item.moderationStatus === 'rejected' && item.rejectionReason && (
                    <div className="alert alert-error" style={{ marginTop: '0.65rem', marginBottom: 0 }}>
                      <strong>Lý do từ chối từ Manager:</strong> {item.rejectionReason}
                    </div>
                  )}
                </div>

                <div className="row">
                  <Link to={`/listings/${item.id}/edit`} className="btn btn-outline btn-sm">
                    <Edit3 size={14} />
                    {item.moderationStatus === 'rejected' ? 'Sửa & Gửi lại' : 'Sửa'}
                  </Link>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleDelete(item.id)}
                  >
                    <Trash2 size={14} />
                    Xóa
                  </button>
                </div>
              </div>

              <div
                className="row"
                style={{
                  marginTop: '0.75rem',
                  paddingTop: '0.65rem',
                  borderTop: '1px solid #ede5d4',
                }}
              >
                <span className="form-hint" style={{ fontWeight: 600 }}>
                  Trạng thái giao nhận:
                </span>
                <button
                  type="button"
                  className={`btn btn-sm ${item.fulfillmentStatus === 'available' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => handleFulfillment(item.id, 'available')}
                >
                  {rule === 'wanted_budget' ? 'Đang tìm' : 'Còn đồ'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${item.fulfillmentStatus === 'reserved' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => handleFulfillment(item.id, 'reserved')}
                >
                  Đã hẹn
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${item.fulfillmentStatus === 'completed' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => handleFulfillment(item.id, 'completed')}
                >
                  {rule === 'wanted_budget' ? 'Đã tìm được' : 'Đã giao'}
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
