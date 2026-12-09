import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import {
  api,
  type Category,
  type ItemConditionConfig,
  type ListingTypeConfig,
  type PickupAreaConfig,
  type PricingRule,
} from '../lib/api';

export type ConfigSectionKey =
  | 'listing-types'
  | 'categories'
  | 'item-conditions'
  | 'pickup-areas';

export function ListingConfigSection({ section }: { section: ConfigSectionKey }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [listingTypes, setListingTypes] = useState<ListingTypeConfig[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [itemConditions, setItemConditions] = useState<ItemConditionConfig[]>([]);
  const [pickupAreas, setPickupAreas] = useState<PickupAreaConfig[]>([]);

  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeRule, setNewTypeRule] = useState<PricingRule>('sell_price');
  const [newTypeOrder, setNewTypeOrder] = useState('10');

  const [newCatName, setNewCatName] = useState('');
  const [newCatOrder, setNewCatOrder] = useState('10');
  const [newCondName, setNewCondName] = useState('');
  const [newCondOrder, setNewCondOrder] = useState('10');
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaOrder, setNewAreaOrder] = useState('10');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (section === 'listing-types') {
        const res = await api.adminGetListingTypes();
        setListingTypes(res.listingTypes);
      } else if (section === 'categories') {
        const res = await api.adminGetCategories();
        setCategories(res.categories);
      } else if (section === 'item-conditions') {
        const res = await api.adminGetItemConditions();
        setItemConditions(res.itemConditions);
      } else {
        const res = await api.adminGetPickupAreas();
        setPickupAreas(res.pickupAreas);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu cấu hình.');
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => {
    setNotice(null);
    setError(null);
    void loadConfig();
  }, [loadConfig]);

  async function handleAddListingType(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminCreateListingType({
        displayName: newTypeName.trim(),
        pricingRule: newTypeRule,
        sortOrder: Number(newTypeOrder) || 10,
        isActive: true,
      });
      setNotice(res.message);
      setNewTypeName('');
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thêm loại bài đăng thất bại.');
    }
  }

  async function saveListingType(lt: ListingTypeConfig) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminUpdateListingType(lt.code, {
        displayName: lt.displayName,
        pricingRule: (lt.listingCount ?? 0) === 0 ? lt.pricingRule : undefined,
        sortOrder: lt.sortOrder,
        isActive: lt.isActive,
      });
      setNotice(res.message);
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lưu loại bài đăng thất bại.');
    }
  }

  async function deleteListingType(code: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminDeleteListingType(code);
      setNotice(res.message);
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa loại bài đăng.');
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminCreateCategory({
        name: newCatName.trim(),
        sortOrder: Number(newCatOrder) || 10,
        isActive: true,
      });
      setNotice(res.message);
      setNewCatName('');
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thêm danh mục thất bại.');
    }
  }

  async function saveCategory(cat: Category) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminUpdateCategory(cat.id, {
        name: cat.name,
        sortOrder: cat.sortOrder ?? 0,
        isActive: cat.isActive !== false,
      });
      setNotice(res.message);
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật danh mục thất bại.');
    }
  }

  async function deleteCategory(id: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminDeleteCategory(id);
      setNotice(res.message);
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa danh mục.');
    }
  }

  async function handleAddCondition(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminCreateItemCondition({
        name: newCondName.trim(),
        sortOrder: Number(newCondOrder) || 10,
        isActive: true,
      });
      setNotice(res.message);
      setNewCondName('');
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thêm tình trạng thất bại.');
    }
  }

  async function saveCondition(cond: ItemConditionConfig) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminUpdateItemCondition(cond.id, {
        name: cond.name,
        sortOrder: cond.sortOrder,
        isActive: cond.isActive,
      });
      setNotice(res.message);
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật tình trạng thất bại.');
    }
  }

  async function deleteCondition(id: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminDeleteItemCondition(id);
      setNotice(res.message);
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa tình trạng món đồ.');
    }
  }

  async function handleAddArea(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminCreatePickupArea({
        name: newAreaName.trim(),
        sortOrder: Number(newAreaOrder) || 10,
        isActive: true,
      });
      setNotice(res.message);
      setNewAreaName('');
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thêm khu vực thất bại.');
    }
  }

  async function saveArea(area: PickupAreaConfig) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminUpdatePickupArea(area.id, {
        name: area.name,
        sortOrder: area.sortOrder,
        isActive: area.isActive,
      });
      setNotice(res.message);
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật khu vực thất bại.');
    }
  }

  async function deleteArea(id: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminDeletePickupArea(id);
      setNotice(res.message);
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa khu vực.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {loading ? (
        <div className="empty-state">Đang tải dữ liệu...</div>
      ) : section === 'listing-types' ? (
        <>
          <form onSubmit={handleAddListingType} className="card-cream">
            <h2 style={{ margin: '0 0 0.5rem', fontSize: '1rem', color: '#123a6d' }}>
              Thêm loại bài đăng mới
            </h2>
            <div className="row" style={{ gap: '0.65rem', alignItems: 'flex-end' }}>
              <div style={{ flex: 1, minWidth: 180 }}>
                <label className="form-label">Tên hiển thị</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Cho mượn tài liệu"
                  value={newTypeName}
                  onChange={(e) => setNewTypeName(e.target.value)}
                  required
                />
              </div>
              <div style={{ minWidth: 185 }}>
                <label className="form-label">Quy tắc giá</label>
                <select
                  className="select"
                  value={newTypeRule}
                  onChange={(e) => setNewTypeRule(e.target.value as PricingRule)}
                >
                  <option value="sell_price">Giá bán (nhập giá &gt; 0đ)</option>
                  <option value="free_zero">Tặng miễn phí 0đ</option>
                  <option value="wanted_budget">Ngân sách tìm đồ</option>
                </select>
              </div>
              <div style={{ width: 90 }}>
                <label className="form-label">Thứ tự</label>
                <input
                  type="number"
                  className="input"
                  value={newTypeOrder}
                  onChange={(e) => setNewTypeOrder(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={15} /> Thêm
              </button>
            </div>
          </form>

          {listingTypes.map((lt) => {
            const hasListings = (lt.listingCount ?? 0) > 0;
            return (
              <div key={lt.code} className="card">
                <div className="row" style={{ gap: '0.75rem', alignItems: 'flex-end' }}>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <label className="form-label">
                      Tên hiển thị <span className="form-hint">({lt.listingCount ?? 0} bài)</span>
                    </label>
                    <input
                      type="text"
                      className="input"
                      value={lt.displayName}
                      onChange={(e) =>
                        setListingTypes((prev) =>
                          prev.map((x) =>
                            x.code === lt.code ? { ...x, displayName: e.target.value } : x
                          )
                        )
                      }
                    />
                  </div>
                  <div style={{ minWidth: 185 }}>
                    <label className="form-label">
                      Quy tắc giá {hasListings && <span className="form-hint">(đã khóa)</span>}
                    </label>
                    <select
                      className="select"
                      value={lt.pricingRule}
                      disabled={hasListings}
                      title={
                        hasListings
                          ? 'Loại bài đã có bài đăng tham chiếu nên khóa chỉnh sửa quy tắc giá'
                          : 'Chọn quy tắc giá'
                      }
                      onChange={(e) =>
                        setListingTypes((prev) =>
                          prev.map((x) =>
                            x.code === lt.code
                              ? { ...x, pricingRule: e.target.value as PricingRule }
                              : x
                          )
                        )
                      }
                    >
                      <option value="sell_price">Giá bán</option>
                      <option value="free_zero">Tặng miễn phí 0đ</option>
                      <option value="wanted_budget">Ngân sách tìm đồ</option>
                    </select>
                  </div>
                  <div style={{ width: 85 }}>
                    <label className="form-label">Thứ tự</label>
                    <input
                      type="number"
                      className="input"
                      value={lt.sortOrder}
                      onChange={(e) =>
                        setListingTypes((prev) =>
                          prev.map((x) =>
                            x.code === lt.code ? { ...x, sortOrder: Number(e.target.value) } : x
                          )
                        )
                      }
                    />
                  </div>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={lt.isActive}
                      onChange={(e) =>
                        setListingTypes((prev) =>
                          prev.map((x) =>
                            x.code === lt.code ? { ...x, isActive: e.target.checked } : x
                          )
                        )
                      }
                    />
                    <span>Đang bật</span>
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => saveListingType(lt)}
                  >
                    <Save size={14} /> Lưu
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={hasListings}
                    title={
                      hasListings
                        ? 'Đã có bài đăng tham chiếu — hãy tắt hiển thị thay vì xóa'
                        : 'Xóa loại bài đăng'
                    }
                    onClick={() => deleteListingType(lt.code)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </>
      ) : section === 'categories' ? (
        <>
          <form onSubmit={handleAddCategory} className="card-cream row" style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label className="form-label">Thêm danh mục mới</label>
              <input
                type="text"
                className="input"
                placeholder="Ví dụ: Dụng cụ thể thao"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                required
              />
            </div>
            <div style={{ width: 95 }}>
              <label className="form-label">Thứ tự</label>
              <input
                type="number"
                className="input"
                value={newCatOrder}
                onChange={(e) => setNewCatOrder(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={15} /> Thêm
            </button>
          </form>

          {categories.map((cat) => (
            <div key={cat.id} className="card">
              <div className="row" style={{ gap: '0.75rem', alignItems: 'flex-end' }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label className="form-label">
                    Tên danh mục <span className="form-hint">({cat.listingCount ?? 0} bài)</span>
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={cat.name}
                    onChange={(e) =>
                      setCategories((prev) =>
                        prev.map((x) => (x.id === cat.id ? { ...x, name: e.target.value } : x))
                      )
                    }
                  />
                </div>
                <div style={{ width: 90 }}>
                  <label className="form-label">Thứ tự</label>
                  <input
                    type="number"
                    className="input"
                    value={cat.sortOrder ?? 0}
                    onChange={(e) =>
                      setCategories((prev) =>
                        prev.map((x) =>
                          x.id === cat.id ? { ...x, sortOrder: Number(e.target.value) } : x
                        )
                      )
                    }
                  />
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={cat.isActive !== false}
                    onChange={(e) =>
                      setCategories((prev) =>
                        prev.map((x) => (x.id === cat.id ? { ...x, isActive: e.target.checked } : x))
                      )
                    }
                  />
                  <span>Đang bật</span>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => saveCategory(cat)}>
                  <Save size={14} /> Lưu
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={(cat.listingCount ?? 0) > 0}
                  title={(cat.listingCount ?? 0) > 0 ? 'Đang có bài đăng sử dụng' : 'Xóa danh mục'}
                  onClick={() => deleteCategory(cat.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </>
      ) : section === 'item-conditions' ? (
        <>
          <form onSubmit={handleAddCondition} className="card-cream row" style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label className="form-label">Thêm tình trạng món đồ mới</label>
              <input
                type="text"
                className="input"
                placeholder="Ví dụ: Mới 100% (nguyên hộp)"
                value={newCondName}
                onChange={(e) => setNewCondName(e.target.value)}
                required
              />
            </div>
            <div style={{ width: 95 }}>
              <label className="form-label">Thứ tự</label>
              <input
                type="number"
                className="input"
                value={newCondOrder}
                onChange={(e) => setNewCondOrder(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={15} /> Thêm
            </button>
          </form>

          {itemConditions.map((cond) => (
            <div key={cond.id} className="card">
              <div className="row" style={{ gap: '0.75rem', alignItems: 'flex-end' }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label className="form-label">
                    Tên tình trạng <span className="form-hint">({cond.listingCount ?? 0} bài)</span>
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={cond.name}
                    onChange={(e) =>
                      setItemConditions((prev) =>
                        prev.map((x) => (x.id === cond.id ? { ...x, name: e.target.value } : x))
                      )
                    }
                  />
                </div>
                <div style={{ width: 90 }}>
                  <label className="form-label">Thứ tự</label>
                  <input
                    type="number"
                    className="input"
                    value={cond.sortOrder}
                    onChange={(e) =>
                      setItemConditions((prev) =>
                        prev.map((x) =>
                          x.id === cond.id ? { ...x, sortOrder: Number(e.target.value) } : x
                        )
                      )
                    }
                  />
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={cond.isActive}
                    onChange={(e) =>
                      setItemConditions((prev) =>
                        prev.map((x) => (x.id === cond.id ? { ...x, isActive: e.target.checked } : x))
                      )
                    }
                  />
                  <span>Đang bật</span>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => saveCondition(cond)}>
                  <Save size={14} /> Lưu
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={(cond.listingCount ?? 0) > 0}
                  title={
                    (cond.listingCount ?? 0) > 0
                      ? 'Đang có bài đăng sử dụng — hãy tắt hiển thị thay vì xóa'
                      : 'Xóa tình trạng món đồ'
                  }
                  onClick={() => deleteCondition(cond.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          <form onSubmit={handleAddArea} className="card-cream row" style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label className="form-label">Thêm khu vực giao nhận mới</label>
              <input
                type="text"
                className="input"
                placeholder="Ví dụ: Chợ Hòa Khánh"
                value={newAreaName}
                onChange={(e) => setNewAreaName(e.target.value)}
                required
              />
            </div>
            <div style={{ width: 95 }}>
              <label className="form-label">Thứ tự</label>
              <input
                type="number"
                className="input"
                value={newAreaOrder}
                onChange={(e) => setNewAreaOrder(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={15} /> Thêm
            </button>
          </form>

          {pickupAreas.map((area) => (
            <div key={area.id} className="card">
              <div className="row" style={{ gap: '0.75rem', alignItems: 'flex-end' }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label className="form-label">
                    Tên khu vực <span className="form-hint">({area.listingCount ?? 0} bài)</span>
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={area.name}
                    onChange={(e) =>
                      setPickupAreas((prev) =>
                        prev.map((x) => (x.id === area.id ? { ...x, name: e.target.value } : x))
                      )
                    }
                  />
                </div>
                <div style={{ width: 90 }}>
                  <label className="form-label">Thứ tự</label>
                  <input
                    type="number"
                    className="input"
                    value={area.sortOrder}
                    onChange={(e) =>
                      setPickupAreas((prev) =>
                        prev.map((x) =>
                          x.id === area.id ? { ...x, sortOrder: Number(e.target.value) } : x
                        )
                      )
                    }
                  />
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={area.isActive}
                    onChange={(e) =>
                      setPickupAreas((prev) =>
                        prev.map((x) => (x.id === area.id ? { ...x, isActive: e.target.checked } : x))
                      )
                    }
                  />
                  <span>Đang bật</span>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => saveArea(area)}>
                  <Save size={14} /> Lưu
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={(area.listingCount ?? 0) > 0}
                  title={(area.listingCount ?? 0) > 0 ? 'Đang có bài đăng sử dụng' : 'Xóa khu vực'}
                  onClick={() => deleteArea(area.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
