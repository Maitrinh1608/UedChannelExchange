import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Trash2, Upload } from 'lucide-react';
import { api, type AttachmentItem, type Category, type ItemConditionConfig, type ListingTypeConfig, type PickupAreaConfig } from '../../lib/api';
import { FILE_LIMITS } from '../../lib/constants';
import { useAuth } from '../../context/AuthContext';
import { StudentRoleNotice } from '../../components/StudentRoleGuard';
import { inferPricingRule } from '../../lib/format';

export function PostListingPage() {
  const { id: editId } = useParams<{ id: string }>();
  const isEdit = Boolean(editId);
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [listingTypes, setListingTypes] = useState<ListingTypeConfig[]>([
    { code: 'sell', displayName: 'Bán thanh lý', pricingRule: 'sell_price', sortOrder: 1, isActive: true },
    { code: 'giveaway', displayName: 'Tặng 0đ', pricingRule: 'free_zero', sortOrder: 2, isActive: true },
    { code: 'wanted', displayName: 'Tìm đồ', pricingRule: 'wanted_budget', sortOrder: 3, isActive: true },
  ]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [itemConditions, setItemConditions] = useState<ItemConditionConfig[]>([]);
  const [pickupAreas, setPickupAreas] = useState<PickupAreaConfig[]>([]);
  const [type, setType] = useState<string>('sell');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [itemCondition, setItemCondition] = useState<string>('');
  const [pickupArea, setPickupArea] = useState<string>('');
  const [price, setPrice] = useState('');
  const [budget, setBudget] = useState('');
  const [images, setImages] = useState<AttachmentItem[]>([]);

  const [loadingInit, setLoadingInit] = useState(isEdit);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate(`/login?redirect=${encodeURIComponent(isEdit ? `/listings/${editId}/edit` : '/post')}`, {
        replace: true,
      });
    }
  }, [authLoading, user, navigate, isEdit, editId]);

  useEffect(() => {
    api
      .getConfig()
      .then((res) => {
        setListingTypes(res.listingTypes);
        setCategories(res.categories);
        setItemConditions(res.itemConditions || []);
        setPickupAreas(res.pickupAreas);
        if (!isEdit) {
          const firstType = res.listingTypes.find((lt) => lt.isActive);
          if (firstType) setType(firstType.code);
          const firstCat = res.categories.find((c) => c.isActive !== false);
          if (firstCat) setCategoryId((prev) => prev || firstCat.id);
          const firstCond = (res.itemConditions || []).find((c) => c.isActive);
          if (firstCond) setItemCondition((prev) => prev || firstCond.name);
          const firstArea = res.pickupAreas.find((a) => a.isActive);
          if (firstArea) setPickupArea((prev) => prev || firstArea.name);
        }
      })
      .catch(() => undefined);
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit || !editId || !user) return;
    setLoadingInit(true);
    api
      .getListing(editId)
      .then((res) => {
        const l = res.listing;
        setType(l.type);
        setTitle(l.title);
        setCategoryId(l.categoryId);
        setDescription(l.description);
        setItemCondition(l.itemCondition || '');
        setPickupArea(l.pickupArea);
        setPrice(l.price != null ? String(l.price) : '');
        setBudget(l.budget != null ? String(l.budget) : '');
        setImages(l.images);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Không tải được bài đăng để sửa.');
      })
      .finally(() => setLoadingInit(false));
  }, [isEdit, editId, user]);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    if (images.length + selected.length > FILE_LIMITS.LISTING_MAX_COUNT) {
      setError(`Mỗi bài đăng chỉ được tải tối đa ${FILE_LIMITS.LISTING_MAX_COUNT} ảnh.`);
      return;
    }

    setUploading(true);
    try {
      const uploaded: AttachmentItem[] = [];
      for (const file of selected) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          throw new Error(`Ảnh "${file.name}" không đúng định dạng (chỉ hỗ trợ JPG, PNG, WebP).`);
        }
        if (file.size > FILE_LIMITS.LISTING_MAX_BYTES) {
          throw new Error(`Ảnh "${file.name}" vượt quá giới hạn 2 MB.`);
        }
        const res = await api.uploadFile('listing', file);
        uploaded.push(res.file);
      }
      setImages((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tải ảnh thất bại.');
    } finally {
      setUploading(false);
    }
  }

  const selectedTypeObj = listingTypes.find((lt) => lt.code === type);
  const activeRule = inferPricingRule(type, selectedTypeObj?.pricingRule);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if ((activeRule === 'sell_price' || activeRule === 'free_zero') && images.length < 1) {
      setError('Bài đăng loại này cần ít nhất 1 ảnh món đồ.');
      return;
    }

    const parsedPrice = activeRule === 'sell_price' ? Number(price) : activeRule === 'free_zero' ? 0 : null;
    if (activeRule === 'sell_price' && (!Number.isFinite(parsedPrice) || (parsedPrice ?? 0) <= 0)) {
      setError('Vui lòng nhập giá bán lớn hơn 0đ.');
      return;
    }

    const parsedBudget =
      activeRule === 'wanted_budget' && budget.trim() !== '' ? Number(budget) : null;

    const payload = {
      type,
      title: title.trim(),
      categoryId,
      description: description.trim(),
      itemCondition: activeRule === 'wanted_budget' ? null : itemCondition,
      pickupArea,
      price: parsedPrice,
      budget: parsedBudget,
      attachmentIds: images.map((img) => img.id),
    };

    setSubmitting(true);
    try {
      if (isEdit && editId) {
        await api.updateListing(editId, payload);
      } else {
        await api.createListing(payload);
      }
      navigate('/my-listings');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi bài đăng.');
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading || loadingInit) {
    return <div className="empty-state">Đang chuẩn bị biểu mẫu...</div>;
  }
  if (user && user.role !== 'student') {
    return <StudentRoleNotice user={user} />;
  }

  return (
    <div className="narrow-container">
      <div className="card">
        <h1 className="page-heading">{isEdit ? 'Chỉnh sửa bài đăng' : 'Đăng tin mới'}</h1>
        <p className="page-sub">
          {isEdit
            ? 'Sau khi lưu chỉnh sửa, bài đăng sẽ chuyển về trạng thái Chờ duyệt để Manager kiểm tra nội dung mới.'
            : 'Bài đăng sẽ được Manager duyệt nhanh trước khi hiển thị công khai trên UedChannelExchange.'}
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Loại bài đăng</label>
            <div className="tabs" style={{ marginBottom: 0 }}>
              {listingTypes
                .filter((lt) => lt.isActive || (isEdit && lt.code === type))
                .map((lt) => (
                  <button
                    key={lt.code}
                    type="button"
                    className={`tab-btn${type === lt.code ? ' active' : ''}`}
                    onClick={() => setType(lt.code)}
                  >
                    {lt.displayName}
                  </button>
                ))}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="post-title">
              {activeRule === 'wanted_budget' ? 'Tên món đồ cần tìm' : 'Tiêu đề bài đăng'}
            </label>
            <input
              id="post-title"
              type="text"
              className="input"
              placeholder={
                activeRule === 'wanted_budget'
                  ? 'Ví dụ: Cần tìm quạt đứng mini còn chạy tốt'
                  : 'Ví dụ: Thanh lý bàn học gấp gọn còn mới'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="post-category">
              Danh mục
            </label>
            <select
              id="post-category"
              className="select"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              required
            >
              {categories
                .filter((cat) => cat.isActive !== false || (isEdit && cat.id === categoryId))
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {cat.isActive === false ? ' (đã tắt)' : ''}
                  </option>
                ))}
            </select>
          </div>

          {activeRule !== 'wanted_budget' && (
            <div className="form-group">
              <label className="form-label" htmlFor="post-condition">
                Tình trạng món đồ
              </label>
              <select
                id="post-condition"
                className="select"
                value={itemCondition}
                onChange={(e) => setItemCondition(e.target.value)}
                required
              >
                {itemConditions
                  .filter((c) => c.isActive || (isEdit && c.name === itemCondition))
                  .map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                      {!c.isActive ? ' (đã tắt)' : ''}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {activeRule === 'sell_price' && (
            <div className="form-group">
              <label className="form-label" htmlFor="post-price">
                Giá thanh lý (VNĐ)
              </label>
              <input
                id="post-price"
                type="number"
                min={1000}
                step={1000}
                className="input"
                placeholder="Ví dụ: 150000"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
              />
            </div>
          )}

          {activeRule === 'free_zero' && (
            <div className="alert alert-info">
              Loại bài này sẽ tự động hiển thị mức giá <strong>0đ</strong>.
            </div>
          )}

          {activeRule === 'wanted_budget' && (
            <div className="form-group">
              <label className="form-label" htmlFor="post-budget">
                Ngân sách dự kiến (VNĐ – không bắt buộc)
              </label>
              <input
                id="post-budget"
                type="number"
                min={0}
                step={10000}
                className="input"
                placeholder="Để trống nếu linh hoạt"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="post-area">
              Khu vực giao nhận
            </label>
            <select
              id="post-area"
              className="select"
              value={pickupArea}
              onChange={(e) => setPickupArea(e.target.value)}
              required
            >
              {pickupAreas
                .filter((a) => a.isActive || (isEdit && a.name === pickupArea))
                .map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                    {!a.isActive ? ' (đã tắt)' : ''}
                  </option>
                ))}
            </select>
            <span className="form-hint">
              Chỉ hiển thị khu vực chung. Hai bên tự hẹn điểm giao nhận cụ thể trong chat.
            </span>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="post-desc">
              Mô tả chi tiết
            </label>
            <textarea
              id="post-desc"
              className="textarea"
              placeholder="Mô tả rõ tình trạng, kích thước, thời gian sử dụng hoặc yêu cầu cụ thể..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Ảnh món đồ {activeRule === 'wanted_budget' ? '(tùy chọn)' : '(bắt buộc ít nhất 1 ảnh)'} – tối đa{' '}
              {FILE_LIMITS.LISTING_MAX_COUNT} ảnh, mỗi ảnh ≤ 2 MB
            </label>

            <label className="btn btn-outline btn-sm" style={{ width: 'fit-content' }}>
              <Upload size={15} />
              <span>{uploading ? 'Đang tải ảnh...' : 'Chọn ảnh tải lên'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleImageUpload}
                disabled={uploading || images.length >= FILE_LIMITS.LISTING_MAX_COUNT}
                style={{ display: 'none' }}
              />
            </label>

            {images.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                  gap: '0.6rem',
                  marginTop: '0.7rem',
                }}
              >
                {images.map((img) => (
                  <div
                    key={img.id}
                    style={{
                      position: 'relative',
                      border: '1px solid #ede5d4',
                      borderRadius: 8,
                      overflow: 'hidden',
                    }}
                  >
                    <img
                      src={img.url}
                      alt={img.fileName}
                      style={{ width: '100%', height: 90, objectFit: 'cover' }}
                    />
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setImages((prev) => prev.filter((item) => item.id !== img.id))}
                      style={{ position: 'absolute', top: 4, right: 4, padding: '0.25rem' }}
                      aria-label="Xóa ảnh"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || uploading}
            style={{ width: '100%' }}
          >
            {submitting ? 'Đang gửi bài...' : isEdit ? 'Lưu thay đổi & Gửi duyệt lại' : 'Gửi bài để duyệt'}
          </button>
        </form>
      </div>
    </div>
  );
}
