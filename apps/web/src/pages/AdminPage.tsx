import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Plus, Save, Settings, Trash2, Unlock } from 'lucide-react';
import {
  api,
  type Category,
  type ListingTypeConfig,
  type ManagerAccount,
  type PickupAreaConfig,
} from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../lib/format';

export function AdminPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'types' | 'categories' | 'areas' | 'managers'>('types');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [listingTypes, setListingTypes] = useState<ListingTypeConfig[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pickupAreas, setPickupAreas] = useState<PickupAreaConfig[]>([]);
  const [managers, setManagers] = useState<ManagerAccount[]>([]);

  const [newCatName, setNewCatName] = useState('');
  const [newCatOrder, setNewCatOrder] = useState('10');
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaOrder, setNewAreaOrder] = useState('10');

  const [mgrStudentId, setMgrStudentId] = useState('');
  const [mgrFullName, setMgrFullName] = useState('');
  const [mgrUsername, setMgrUsername] = useState('');
  const [mgrPassword, setMgrPassword] = useState('');
  const [showMgrPw, setShowMgrPw] = useState(false);
  const [mgrLockReasons, setMgrLockReasons] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!authLoading && (!user || user.role !== 'admin')) {
      navigate('/', { replace: true });
    }
  }, [authLoading, user, navigate]);

  const loadTab = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'types') {
        const res = await api.adminGetListingTypes();
        setListingTypes(res.listingTypes);
      } else if (tab === 'categories') {
        const res = await api.adminGetCategories();
        setCategories(res.categories);
      } else if (tab === 'areas') {
        const res = await api.adminGetPickupAreas();
        setPickupAreas(res.pickupAreas);
      } else {
        const res = await api.adminGetManagers();
        setManagers(res.managers);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu quản trị.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadTab();
    }
  }, [user, loadTab]);

  async function saveListingType(lt: ListingTypeConfig) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminUpdateListingType(lt.code, {
        displayName: lt.displayName,
        sortOrder: lt.sortOrder,
        isActive: lt.isActive,
      });
      setNotice(res.message);
      await loadTab();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lưu loại bài đăng thất bại.');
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
      await loadTab();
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
      await loadTab();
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
      await loadTab();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa danh mục.');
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
      await loadTab();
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
      await loadTab();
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
      await loadTab();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa khu vực.');
    }
  }

  async function handleCreateManager(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminCreateManager({
        studentId: mgrStudentId.trim(),
        fullName: mgrFullName.trim(),
        username: mgrUsername.trim() || undefined,
        password: mgrPassword,
      });
      setNotice(res.message);
      setMgrStudentId('');
      setMgrFullName('');
      setMgrUsername('');
      setMgrPassword('');
      await loadTab();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tạo tài khoản Manager thất bại.');
    }
  }

  async function handleToggleManagerLock(m: ManagerAccount) {
    setError(null);
    setNotice(null);
    const nextLocked = !m.isLocked;
    const reason = (mgrLockReasons[m.id] || '').trim();
    if (nextLocked && reason.length < 5) {
      setError('Vui lòng nhập lý do khóa Manager (ít nhất 5 ký tự).');
      return;
    }
    try {
      const res = await api.adminLockManager(m.id, nextLocked, reason || undefined);
      setNotice(res.message);
      await loadTab();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật khóa Manager thất bại.');
    }
  }

  if (authLoading || !user || user.role !== 'admin') {
    return <div className="empty-state">Đang kiểm tra quyền Quản trị (Admin)...</div>;
  }

  return (
    <div>
      <div className="row" style={{ marginBottom: '0.35rem' }}>
        <Settings size={24} color="#123a6d" />
        <h1 className="page-heading" style={{ margin: 0 }}>
          Trang Quản trị (Admin)
        </h1>
      </div>
      <p className="page-sub">
        Cấu hình Loại bài đăng, Danh mục đồ dùng, Khu vực giao nhận và quản lý tài khoản Manager.
      </p>

      <div className="tabs">
        <button type="button" className={`tab-btn${tab === 'types' ? ' active' : ''}`} onClick={() => setTab('types')}>
          Loại bài đăng
        </button>
        <button type="button" className={`tab-btn${tab === 'categories' ? ' active' : ''}`} onClick={() => setTab('categories')}>
          Danh mục đồ dùng
        </button>
        <button type="button" className={`tab-btn${tab === 'areas' ? ' active' : ''}`} onClick={() => setTab('areas')}>
          Khu vực giao nhận
        </button>
        <button type="button" className={`tab-btn${tab === 'managers' ? ' active' : ''}`} onClick={() => setTab('managers')}>
          Tài khoản Manager
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {loading ? (
        <div className="empty-state">Đang tải dữ liệu...</div>
      ) : tab === 'types' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <p className="form-hint" style={{ margin: 0 }}>
            Giữ cố định 3 mã nội bộ (<code>sell</code>, <code>giveaway</code>, <code>wanted</code>) để bảo toàn quy tắc giá, 0đ và ngân sách.
          </p>
          {listingTypes.map((lt) => (
            <div key={lt.code} className="card">
              <div className="row" style={{ gap: '0.75rem', alignItems: 'flex-end' }}>
                <div style={{ minWidth: 90 }}>
                  <div className="form-label">Mã nội bộ</div>
                  <code>{lt.code}</code>
                </div>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <label className="form-label">Tên hiển thị</label>
                  <input
                    type="text"
                    className="input"
                    value={lt.displayName}
                    onChange={(e) =>
                      setListingTypes((prev) =>
                        prev.map((x) => (x.code === lt.code ? { ...x, displayName: e.target.value } : x))
                      )
                    }
                  />
                </div>
                <div style={{ width: 90 }}>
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
                        prev.map((x) => (x.code === lt.code ? { ...x, isActive: e.target.checked } : x))
                      )
                    }
                  />
                  <span>Đang bật</span>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => saveListingType(lt)}>
                  <Save size={14} /> Lưu
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : tab === 'categories' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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
        </div>
      ) : tab === 'areas' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <form onSubmit={handleCreateManager} className="card">
            <h2 style={{ margin: '0 0 0.65rem', fontSize: '1.05rem', color: '#123a6d' }}>
              Tạo tài khoản Manager mới
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.65rem' }}>
              <div className="form-group">
                <label className="form-label">Mã tài khoản *</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Ví dụ: MANAGER01"
                  value={mgrStudentId}
                  onChange={(e) => setMgrStudentId(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Họ tên hiển thị *</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Quản lý UED"
                  value={mgrFullName}
                  onChange={(e) => setMgrFullName(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Tên đăng nhập (tùy chọn)</label>
                <input
                  type="text"
                  className="input"
                  placeholder="manager.ued"
                  value={mgrUsername}
                  onChange={(e) => setMgrUsername(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Mật khẩu *</label>
                <div className="password-field">
                  <input
                    type={showMgrPw ? 'text' : 'password'}
                    className="input"
                    placeholder="Ít nhất 8 ký tự"
                    value={mgrPassword}
                    onChange={(e) => setMgrPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowMgrPw((p) => !p)}
                    aria-label="Hiện/ẩn mật khẩu"
                  >
                    {showMgrPw ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={15} /> Tạo Manager
            </button>
          </form>

          {managers.length === 0 ? (
            <div className="empty-state">Chưa có tài khoản Manager nào. Hãy tạo tài khoản Manager đầu tiên ở biểu mẫu trên.</div>
          ) : (
            managers.map((m) => (
              <div key={m.id} className="card">
                <div className="row-between" style={{ marginBottom: '0.45rem' }}>
                  <div>
                    <strong>{m.fullName}</strong>{' '}
                    <span className="form-hint">• Mã: {m.studentId}</span>
                    {m.username && <span className="form-hint"> • @{m.username}</span>}
                  </div>
                  <span className={`badge ${m.isLocked ? 'badge-rejected' : 'badge-approved'}`}>
                    {m.isLocked ? 'Đang bị khóa' : 'Đang hoạt động'}
                  </span>
                </div>
                <div className="form-hint" style={{ marginBottom: '0.5rem' }}>
                  Tạo lúc: {formatDateTime(m.createdAt)}
                </div>
                {m.isLocked && (
                  <div className="alert alert-error" style={{ marginBottom: '0.6rem' }}>
                    <strong>Lý do khóa:</strong> {m.lockReason}
                    {m.lockedByName ? ` • Bởi: ${m.lockedByName}` : ''}
                    {m.lockedAt ? ` • Lúc: ${formatDateTime(m.lockedAt)}` : ''}
                  </div>
                )}
                <div className="card-cream">
                  {!m.isLocked && (
                    <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                      <label className="form-label">Lý do khóa Manager</label>
                      <input
                        type="text"
                        className="input"
                        placeholder="Nhập lý do rõ ràng..."
                        value={mgrLockReasons[m.id] || ''}
                        onChange={(e) =>
                          setMgrLockReasons((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    className={`btn btn-sm ${m.isLocked ? 'btn-primary' : 'btn-danger'}`}
                    onClick={() => handleToggleManagerLock(m)}
                  >
                    {m.isLocked ? (
                      <>
                        <Unlock size={14} /> Mở khóa Manager
                      </>
                    ) : (
                      <>
                        <Lock size={14} /> Khóa Manager
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
