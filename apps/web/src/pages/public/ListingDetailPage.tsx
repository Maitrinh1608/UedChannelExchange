import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Edit3, Flag, MapPin, MessageSquare, Tag, User as UserIcon } from 'lucide-react';
import { api, type Listing } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import {
  formatDateTime,
  formatVnd,
  getFulfillmentLabel,
  getListingTypeLabel,
  getModerationLabel,
  inferPricingRule,
} from '../../lib/format';
import { ReportModal } from '../../components/ReportModal';

export function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, openAuthModal } = useAuth();
  const navigate = useNavigate();

  const [listing, setListing] = useState<Listing | null>(null);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [startingChat, setStartingChat] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);

  const loadListing = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getListing(id);
      setListing(res.listing);
      setSelectedImageIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tìm thấy bài đăng.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadListing();
  }, [loadListing]);

  async function startChatFlow() {
    if (!listing) return;
    setActionError(null);
    setStartingChat(true);
    try {
      const res = await api.startConversation(listing.id);
      navigate(`/messages/${res.conversationId}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể mở cuộc trò chuyện.');
    } finally {
      setStartingChat(false);
    }
  }

  async function handleStartChat(e: React.MouseEvent<HTMLButtonElement>) {
    if (!listing) return;
    if (!user) {
      openAuthModal({
        tab: 'login',
        triggerEl: e.currentTarget,
        onStudentSuccess: () => {
          void startChatFlow();
        },
      });
      return;
    }
    if (user.role !== 'student') {
      setActionError('Chỉ tài khoản sinh viên mới có thể nhắn tin trao đổi.');
      return;
    }
    await startChatFlow();
  }

  async function handleFulfillmentChange(nextStatus: 'available' | 'reserved' | 'completed') {
    if (!listing) return;
    setActionError(null);
    try {
      await api.updateFulfillment(listing.id, nextStatus);
      setListing({ ...listing, fulfillmentStatus: nextStatus });
      setActionSuccess('Đã cập nhật trạng thái giao nhận.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
    }
  }

  if (loading) {
    return <div className="empty-state">Đang tải chi tiết bài đăng...</div>;
  }

  if (error || !listing) {
    return (
      <div className="card">
        <div className="alert alert-error">{error || 'Bài đăng không tồn tại.'}</div>
        <Link to="/" className="btn btn-secondary">
          <ArrowLeft size={16} />
          Quay lại Trang chủ
        </Link>
      </div>
    );
  }

  const isOwner = user?.id === listing.authorId;
  const activeImage = listing.images[selectedImageIdx];
  const rule = inferPricingRule(listing.type, listing.pricingRule);

  return (
    <div>
      <div style={{ marginBottom: '0.75rem' }}>
        <Link to="/" className="btn btn-secondary btn-sm">
          <ArrowLeft size={15} />
          Quay lại danh sách
        </Link>
      </div>

      {listing.moderationStatus !== 'approved' && (
        <div
          className={`alert ${
            listing.moderationStatus === 'rejected' ? 'alert-error' : 'alert-warning'
          }`}
        >
          <strong>Trạng thái kiểm duyệt: {getModerationLabel(listing.moderationStatus)}.</strong>{' '}
          {listing.moderationStatus === 'pending'
            ? 'Bài đăng này đang chờ Manager duyệt và chưa hiển thị công khai.'
            : `Lý do từ chối: ${listing.rejectionReason || 'Chưa có lý do cụ thể.'}`}
        </div>
      )}

      {actionError && <div className="alert alert-error">{actionError}</div>}
      {actionSuccess && <div className="alert alert-success">{actionSuccess}</div>}

      <div className="detail-grid">
        <div className="card">
          <div className="gallery-main">
            {activeImage && !brokenImages[activeImage.id] ? (
              <img
                src={activeImage.url}
                alt={listing.title}
                onError={() =>
                  setBrokenImages((prev) => ({ ...prev, [activeImage.id]: true }))
                }
              />
            ) : (
              <div style={{ color: '#637066', textAlign: 'center', padding: '1rem' }}>
                {activeImage
                  ? 'Không thể tải ảnh lúc này (ảnh dự phòng)'
                  : 'Bài đăng không kèm ảnh minh họa'}
              </div>
            )}
          </div>
          {listing.images.length > 1 && (
            <div className="gallery-thumbs">
              {listing.images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  className={`gallery-thumb-btn${idx === selectedImageIdx ? ' active' : ''}`}
                  onClick={() => setSelectedImageIdx(idx)}
                >
                  <img src={img.url} alt={`${listing.title} - ảnh ${idx + 1}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="row" style={{ marginBottom: '0.5rem' }}>
            <span className={`badge badge-${rule === 'free_zero' ? 'giveaway' : rule === 'wanted_budget' ? 'wanted' : 'sell'}`}>
              {getListingTypeLabel(listing.type, listing.typeName)}
            </span>
            <span className={`badge badge-${listing.fulfillmentStatus}`}>
              {getFulfillmentLabel(listing.fulfillmentStatus, listing.type, rule)}
            </span>
            {listing.isDemo && <span className="badge badge-demo">Dữ liệu demo</span>}
          </div>

          <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.3rem', color: '#1d251f' }}>
            {listing.title}
          </h1>

          <div className="listing-price" style={{ fontSize: '1.35rem', marginBottom: '0.85rem' }}>
            {rule === 'free_zero'
              ? '0đ (Tặng miễn phí)'
              : rule === 'sell_price'
                ? formatVnd(listing.price)
                : listing.budget
                  ? `Ngân sách dự kiến: ${formatVnd(listing.budget)}`
                  : 'Tìm đồ (Ngân sách linh hoạt)'}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.92rem', marginBottom: '1rem' }}>
            <div className="row">
              <MapPin size={16} color="#1b4f91" />
              <span>
                <strong>Khu vực giao nhận:</strong> {listing.pickupArea} (trao đổi điểm hẹn cụ thể trong chat)
              </span>
            </div>
            <div className="row">
              <Tag size={16} color="#1b4f91" />
              <span>
                <strong>Danh mục:</strong> {listing.categoryName}
                {listing.itemCondition ? ` • Tình trạng: ${listing.itemCondition}` : ''}
              </span>
            </div>
            <div className="row">
              <UserIcon size={16} color="#1b4f91" />
              <span>
                <strong>Người đăng:</strong> {listing.authorName}
              </span>
            </div>
            <div className="form-hint">Đăng lúc: {formatDateTime(listing.createdAt)}</div>
          </div>

          <div style={{ borderTop: '1px solid #ede5d4', paddingTop: '0.85rem', marginBottom: '1rem' }}>
            <h2 style={{ margin: '0 0 0.4rem', fontSize: '1rem', color: '#123a6d' }}>Mô tả chi tiết</h2>
            <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{listing.description}</p>
          </div>

          {isOwner ? (
            <div className="card-cream">
              <div style={{ fontWeight: 700, marginBottom: '0.5rem', fontSize: '0.92rem' }}>
                Quản lý bài đăng của bạn
              </div>
              <div className="row" style={{ marginBottom: '0.65rem' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${listing.fulfillmentStatus === 'available' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => handleFulfillmentChange('available')}
                >
                  {rule === 'wanted_budget' ? 'Đang tìm' : 'Còn đồ'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${listing.fulfillmentStatus === 'reserved' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => handleFulfillmentChange('reserved')}
                >
                  Đã hẹn
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${listing.fulfillmentStatus === 'completed' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => handleFulfillmentChange('completed')}
                >
                  {rule === 'wanted_budget' ? 'Đã tìm được' : 'Đã giao'}
                </button>
              </div>
              <Link to={`/listings/${listing.id}/edit`} className="btn btn-outline btn-sm">
                <Edit3 size={15} />
                Chỉnh sửa bài đăng
              </Link>
            </div>
          ) : (
            <div className="row">
              {listing.moderationStatus === 'approved' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleStartChat}
                  disabled={startingChat}
                  style={{ flex: 1 }}
                >
                  <MessageSquare size={17} />
                  <span>{startingChat ? 'Đang mở chat...' : 'Nhắn tin'}</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                onClick={(e) => {
                  if (!user) {
                    openAuthModal({
                      tab: 'login',
                      triggerEl: e.currentTarget,
                      onStudentSuccess: () => setShowReportModal(true),
                    });
                    return;
                  }
                  if (user.role !== 'student') {
                    setActionError('Chỉ tài khoản sinh viên mới có thể gửi báo cáo.');
                    return;
                  }
                  setShowReportModal(true);
                }}
              >
                <Flag size={16} />
                <span>Báo vấn đề</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {showReportModal && (
        <ReportModal
          listingId={listing.id}
          contextTitle={listing.title}
          onClose={() => setShowReportModal(false)}
          onSubmitted={() => {
            setShowReportModal(false);
            setActionSuccess('Đã gửi báo cáo vấn đề thành công. Bạn có thể theo dõi tại mục Báo cáo.');
          }}
        />
      )}
    </div>
  );
}
