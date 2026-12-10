import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  api,
  type AttachmentItem,
  type Category,
  type ItemConditionConfig,
  type ListingTypeConfig,
  type PickupAreaConfig,
} from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { StudentRoleNotice } from '../../components/StudentRoleGuard';
import { inferPricingRule } from '../../lib/format';
import { ListingPricingFields } from './listing/ListingPricingFields';
import { ListingImageUploader } from './listing/ListingImageUploader';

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
            : 'Bài đăng sẽ được Manager duyệt nhanh trước khi hiển thị công khai trên Trạm trao đổi UED.'}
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

          <ListingPricingFields
            activeRule={activeRule}
            isEdit={isEdit}
            itemConditions={itemConditions}
            itemCondition={itemCondition}
            price={price}
            budget={budget}
            onConditionChange={setItemCondition}
            onPriceChange={setPrice}
            onBudgetChange={setBudget}
          />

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

          <ListingImageUploader
            activeRule={activeRule}
            images={images}
            uploading={uploading}
            onUploadingChange={setUploading}
            onAddImages={(uploaded) => setImages((prev) => [...prev, ...uploaded])}
            onRemoveImage={(id) => setImages((prev) => prev.filter((item) => item.id !== id))}
            onError={setError}
          />

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || uploading}
            style={{ width: '100%' }}
          >
            {submitting
              ? 'Đang gửi bài...'
              : isEdit
                ? 'Lưu thay đổi & Gửi duyệt lại'
                : 'Gửi bài để duyệt'}
          </button>
        </form>
      </div>
    </div>
  );
}
