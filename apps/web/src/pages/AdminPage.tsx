import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  Eye,
  EyeOff,
  FolderTree,
  KeyRound,
  Lock,
  MapPin,
  Plus,
  Save,
  SlidersHorizontal,
  Tags,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  api,
  type AdminOverviewData,
  type Category,
  type ItemConditionConfig,
  type ListingTypeConfig,
  type ManagerAccount,
  type PickupAreaConfig,
  type PricingRule,
} from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../lib/format';
import { ManagementShell, type SidebarNavItem } from '../components/ManagementShell';

export type AdminSection =
  | 'overview'
  | 'listing-types'
  | 'categories'
  | 'item-conditions'
  | 'pickup-areas'
  | 'managers';

const ADMIN_NAV_ITEMS: SidebarNavItem[] = [
  { to: '/admin/overview', label: 'Tổng quan', icon: <BarChart3 size={17} /> },
  { to: '/admin/listing-types', label: 'Loại bài đăng', icon: <Tags size={17} /> },
  { to: '/admin/categories', label: 'Danh mục đồ dùng', icon: <FolderTree size={17} /> },
  { to: '/admin/item-conditions', label: 'Tình trạng món đồ', icon: <SlidersHorizontal size={17} /> },
  { to: '/admin/pickup-areas', label: 'Khu vực giao nhận', icon: <MapPin size={17} /> },
  { to: '/admin/managers', label: 'Tài khoản Manager', icon: <Users size={17} /> },
];

export function AdminPage({ section }: { section: AdminSection }) {
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [rangeMode, setRangeMode] = useState<'7d' | '30d' | 'custom'>('7d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [listingTypes, setListingTypes] = useState<ListingTypeConfig[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [itemConditions, setItemConditions] = useState<ItemConditionConfig[]>([]);
  const [pickupAreas, setPickupAreas] = useState<PickupAreaConfig[]>([]);
  const [managers, setManagers] = useState<ManagerAccount[]>([]);

  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeRule, setNewTypeRule] = useState<PricingRule>('sell_price');
  const [newTypeOrder, setNewTypeOrder] = useState('10');

  const [newCatName, setNewCatName] = useState('');
  const [newCatOrder, setNewCatOrder] = useState('10');
  const [newCondName, setNewCondName] = useState('');
  const [newCondOrder, setNewCondOrder] = useState('10');
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaOrder, setNewAreaOrder] = useState('10');

  const [mgrEditNames, setMgrEditNames] = useState<Record<string, string>>({});

  const [supportContact, setSupportContact] = useState('');
  const [savingSupport, setSavingSupport] = useState(false);

  const [mgrFullName, setMgrFullName] = useState('');
  const [mgrUsername, setMgrUsername] = useState('');
  const [mgrPassword, setMgrPassword] = useState('');
  const [showMgrPw, setShowMgrPw] = useState(false);
  const [creatingMgr, setCreatingMgr] = useState(false);
  const [createdManager, setCreatedManager] = useState<{
    studentId: string;
    fullName: string;
    username: string | null;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [mgrLockReasons, setMgrLockReasons] = useState<Record<string, string>>({});
  const [issuedMgrReset, setIssuedMgrReset] = useState<Record<string, { code: string; expiresAt: string }>>({});
  const [copiedResetId, setCopiedResetId] = useState<string | null>(null);

  const loadSection = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (section === 'overview') {
        const res = await api.adminGetOverview({
          range: rangeMode,
          from: rangeMode === 'custom' ? customFrom : undefined,
          to: rangeMode === 'custom' ? customTo : undefined,
        });
        setOverview(res);
        if (!customFrom && !customTo) {
          setCustomFrom(res.range.from);
          setCustomTo(res.range.to);
        }
      } else if (section === 'listing-types') {
        const res = await api.adminGetListingTypes();
        setListingTypes(res.listingTypes);
      } else if (section === 'categories') {
        const res = await api.adminGetCategories();
        setCategories(res.categories);
      } else if (section === 'item-conditions') {
        const res = await api.adminGetItemConditions();
        setItemConditions(res.itemConditions);
      } else if (section === 'pickup-areas') {
        const res = await api.adminGetPickupAreas();
        setPickupAreas(res.pickupAreas);
      } else {
        const [mgrRes, supRes] = await Promise.all([
          api.adminGetManagers(),
          api.adminGetSupportContact(),
        ]);
        setManagers(mgrRes.managers);
        const nameMap: Record<string, string> = {};
        for (const m of mgrRes.managers) nameMap[m.id] = m.fullName;
        setMgrEditNames(nameMap);
        setSupportContact(supRes.supportContact || '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu quản trị.');
    } finally {
      setLoading(false);
    }
  }, [section, rangeMode, customFrom, customTo]);

  useEffect(() => {
    setNotice(null);
    setError(null);
    if (user?.role === 'admin') {
      void loadSection();
    }
  }, [user, loadSection]);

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
      await loadSection();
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
      await loadSection();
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
      await loadSection();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa loại bài đăng.');
    }
  }

  async function handleSaveSupportContact(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingSupport(true);
    try {
      const res = await api.adminUpdateSupportContact(supportContact.trim());
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lưu số hỗ trợ thất bại.');
    } finally {
      setSavingSupport(false);
    }
  }

  async function handleIssueManagerResetCode(managerId: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminIssueManagerResetCode(managerId);
      setIssuedMgrReset((prev) => ({
        ...prev,
        [managerId]: { code: res.code, expiresAt: res.expiresAt },
      }));
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cấp mã đặt lại mật khẩu.');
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
      await loadSection();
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
      await loadSection();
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
      await loadSection();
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
      await loadSection();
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
      await loadSection();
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
      await loadSection();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa khu vực.');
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
      await loadSection();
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
      await loadSection();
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
      await loadSection();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa tình trạng món đồ.');
    }
  }

  async function handleUpdateManagerName(managerId: string) {
    setError(null);
    setNotice(null);
    const fullName = (mgrEditNames[managerId] || '').trim();
    if (fullName.length < 2) {
      setError('Họ tên Manager cần ít nhất 2 ký tự.');
      return;
    }
    try {
      const res = await api.adminUpdateManager(managerId, { fullName });
      setNotice(res.message);
      await loadSection();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật họ tên Manager thất bại.');
    }
  }

  async function handleCreateManager(e: React.FormEvent) {
    e.preventDefault();
    if (creatingMgr) return;
    setError(null);
    setNotice(null);
    setCreatedManager(null);
    setCopiedCode(false);
    setCreatingMgr(true);
    try {
      const res = await api.adminCreateManager({
        fullName: mgrFullName.trim(),
        username: mgrUsername.trim() || undefined,
        password: mgrPassword,
      });
      setNotice(res.message);
      setCreatedManager({
        studentId: res.studentId,
        fullName: res.fullName,
        username: res.username,
      });
      setMgrFullName('');
      setMgrUsername('');
      setMgrPassword('');
      await loadSection();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tạo tài khoản Manager thất bại.');
    } finally {
      setCreatingMgr(false);
    }
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setError('Không thể sao chép tự động. Vui lòng bôi đen mã để sao chép.');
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
      await loadSection();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật khóa Manager thất bại.');
    }
  }

  const sectionHeading =
    section === 'overview'
      ? 'Tổng quan hệ thống'
      : section === 'listing-types'
        ? 'Loại bài đăng'
        : section === 'categories'
          ? 'Danh mục đồ dùng'
          : section === 'item-conditions'
            ? 'Tình trạng món đồ'
            : section === 'pickup-areas'
              ? 'Khu vực giao nhận'
              : 'Tài khoản Manager';

  return (
    <ManagementShell
      requiredRole="admin"
      portalTitle="Quản trị hệ thống"
      navItems={ADMIN_NAV_ITEMS}
    >
      <h1 className="page-heading">{sectionHeading}</h1>
      <p className="page-sub">
        Cấu hình dữ liệu hệ thống UedChannelExchange và quản lý tài khoản Manager.
      </p>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {loading ? (
        <div className="empty-state">Đang tải dữ liệu...</div>
      ) : section === 'overview' && overview ? (
        <div>
          <div className="form-hint" style={{ fontWeight: 700, marginBottom: '0.5rem' }}>
            Tổng hiện tại trên hệ thống
          </div>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Sinh viên</div>
              <div className="kpi-value">{overview.students.total}</div>
              <div className="kpi-sub">
                Hoạt động: <strong>{overview.students.active}</strong> • Bị khóa:{' '}
                <strong>{overview.students.locked}</strong>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Tài khoản Manager</div>
              <div className="kpi-value">{overview.managers.total}</div>
              <div className="kpi-sub">
                Hoạt động: <strong>{overview.managers.active}</strong> • Bị khóa:{' '}
                <strong>{overview.managers.locked}</strong>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Bài đăng</div>
              <div className="kpi-value">{overview.listings.total}</div>
              <div className="kpi-sub">
                Chờ duyệt: <strong>{overview.listings.pending}</strong> • Đã công khai:{' '}
                <strong>{overview.listings.approved}</strong>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Báo cáo chưa xử lý</div>
              <div className="kpi-value">{overview.reports.unresolved}</div>
              <div className="kpi-sub">
                Chờ xử lý: <strong>{overview.reports.pending}</strong> • Đang xử lý:{' '}
                <strong>{overview.reports.inProgress}</strong>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="row-between" style={{ marginBottom: '0.75rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem', color: '#123a6d' }}>
                  Phát sinh trong khoảng chọn ({overview.range.from} → {overview.range.to})
                </h2>
                <div className="form-hint" style={{ marginTop: 2 }}>
                  Bài đăng mới: <strong>{overview.periodTotals.newListings}</strong> • Sinh viên
                  đăng ký mới: <strong>{overview.periodTotals.newStudents}</strong>
                </div>
              </div>

              <div className="row">
                <button
                  type="button"
                  className={`btn btn-sm ${rangeMode === '7d' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setRangeMode('7d')}
                >
                  7 ngày
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${rangeMode === '30d' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setRangeMode('30d')}
                >
                  30 ngày
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${rangeMode === 'custom' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setRangeMode('custom')}
                >
                  Tùy chọn ngày
                </button>
              </div>
            </div>

            {rangeMode === 'custom' && (
              <div className="row card-cream" style={{ marginBottom: '0.85rem', alignItems: 'flex-end' }}>
                <div>
                  <label className="form-label">Từ ngày</label>
                  <input
                    type="date"
                    className="input"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Đến ngày</label>
                  <input
                    type="date"
                    className="input"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadSection()}>
                  Áp dụng
                </button>
              </div>
            )}

            <div className="row" style={{ gap: '1rem', fontSize: '0.84rem', marginBottom: '0.35rem' }}>
              <span className="row" style={{ gap: '0.35rem' }}>
                <span style={{ width: 12, height: 12, background: '#1b4f91', borderRadius: 3, display: 'inline-block' }} />
                Bài đăng mới
              </span>
              <span className="row" style={{ gap: '0.35rem' }}>
                <span style={{ width: 12, height: 12, background: '#d97706', borderRadius: 3, display: 'inline-block' }} />
                Sinh viên đăng ký mới
              </span>
            </div>

            {overview.periodTotals.newListings === 0 && overview.periodTotals.newStudents === 0 ? (
              <div className="empty-state" style={{ marginTop: '0.6rem' }}>
                Chưa có bài đăng hoặc sinh viên đăng ký mới trong khoảng thời gian đã chọn (0).
              </div>
            ) : (
              <div className="chart-scroll">
                <div className="chart-bars">
                  {(() => {
                    const maxVal = Math.max(
                      1,
                      ...overview.series.map((s) => Math.max(s.newListings, s.newStudents))
                    );
                    return overview.series.map((pt) => {
                      const hListings = Math.max(2, Math.round((pt.newListings / maxVal) * 124));
                      const hStudents = Math.max(2, Math.round((pt.newStudents / maxVal) * 124));
                      return (
                        <div
                          key={pt.date}
                          className="chart-day"
                          title={`${pt.date}: ${pt.newListings} bài mới, ${pt.newStudents} sinh viên mới`}
                        >
                          <div className="chart-pair">
                            <div className="chart-bar listings" style={{ height: pt.newListings ? hListings : 2 }} />
                            <div className="chart-bar students" style={{ height: pt.newStudents ? hStudents : 2 }} />
                          </div>
                          <span className="chart-day-label">{pt.date.slice(5)}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : section === 'listing-types' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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
        </div>
      ) : section === 'categories' ? (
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
      ) : section === 'item-conditions' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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
        </div>
      ) : section === 'pickup-areas' ? (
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
          <form onSubmit={handleSaveSupportContact} className="card-cream row" style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <label className="form-label" htmlFor="admin-support-contact">
                Zalo / SĐT hỗ trợ Quên mật khẩu (hiển thị cho người dùng trong modal Quên mật khẩu)
              </label>
              <input
                id="admin-support-contact"
                type="text"
                className="input"
                placeholder="Để trống nếu chưa cấu hình số hỗ trợ công khai"
                value={supportContact}
                onChange={(e) => setSupportContact(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingSupport}>
              <Save size={14} /> {savingSupport ? 'Đang lưu...' : 'Lưu số hỗ trợ'}
            </button>
          </form>

          <form onSubmit={handleCreateManager} className="card">
            <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem', color: '#123a6d' }}>
              Tạo tài khoản Manager mới
            </h2>
            <p className="form-hint" style={{ marginTop: 0 }}>
              Mã đăng nhập Manager sẽ được hệ thống tự sinh duy nhất khi lưu.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.65rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="mgr-fullname">
                  Họ tên hiển thị *
                </label>
                <input
                  id="mgr-fullname"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Quản lý KTX UED"
                  value={mgrFullName}
                  onChange={(e) => setMgrFullName(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="mgr-username">
                  Tên đăng nhập (tùy chọn)
                </label>
                <input
                  id="mgr-username"
                  type="text"
                  className="input"
                  placeholder="manager.ktx"
                  value={mgrUsername}
                  onChange={(e) => setMgrUsername(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="mgr-pw">
                  Mật khẩu *
                </label>
                <div className="password-field">
                  <input
                    id="mgr-pw"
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
                    aria-label={showMgrPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showMgrPw ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={creatingMgr}>
              <Plus size={15} /> {creatingMgr ? 'Đang tạo...' : 'Tạo Manager'}
            </button>

            {createdManager && (
              <div className="alert alert-info" style={{ marginTop: '0.85rem', marginBottom: 0 }}>
                <div style={{ fontWeight: 700 }}>
                  Thông tin đăng nhập cho Manager ({createdManager.fullName}):
                </div>
                <div className="code-copy-box">
                  <div>
                    <span className="form-hint">Mã đăng nhập: </span>
                    <strong style={{ fontSize: '1rem' }}>{createdManager.studentId}</strong>
                    {createdManager.username && createdManager.username !== createdManager.studentId && (
                      <span className="form-hint"> (hoặc @{createdManager.username})</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => handleCopyCode(createdManager.studentId)}
                  >
                    {copiedCode ? (
                      <>
                        <Check size={14} /> Đã sao chép
                      </>
                    ) : (
                      <>
                        <Copy size={14} /> Sao chép
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </form>

          {managers.length === 0 ? (
            <div className="empty-state">
              Chưa có tài khoản Manager nào. Hãy tạo tài khoản Manager đầu tiên ở biểu mẫu trên.
            </div>
          ) : (
            managers.map((m) => (
              <div key={m.id} className="card">
                <div className="row-between" style={{ marginBottom: '0.45rem' }}>
                  <div>
                    <strong>{m.fullName}</strong>{' '}
                    <span className="form-hint">• Mã đăng nhập: <code>{m.studentId}</code></span>
                    {m.username && m.username !== m.studentId && (
                      <span className="form-hint"> • Tên đăng nhập: @{m.username}</span>
                    )}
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
                  <div className="row" style={{ marginBottom: '0.65rem', alignItems: 'flex-end' }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <label className="form-label" htmlFor={`mgr-edit-name-${m.id}`}>
                        Sửa thông tin (Họ tên hiển thị)
                      </label>
                      <input
                        id={`mgr-edit-name-${m.id}`}
                        type="text"
                        className="input"
                        value={mgrEditNames[m.id] ?? m.fullName}
                        onChange={(e) =>
                          setMgrEditNames((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleUpdateManagerName(m.id)}
                    >
                      <Save size={14} /> Lưu thông tin
                    </button>
                  </div>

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
                  <div className="row">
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
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleIssueManagerResetCode(m.id)}
                    >
                      <KeyRound size={14} /> Cấp mã đặt lại mật khẩu
                    </button>
                  </div>

                  {issuedMgrReset[m.id] && (
                    <div className="alert alert-info" style={{ marginTop: '0.65rem', marginBottom: 0 }}>
                      <div>
                        <strong>Mã 6 số đặt lại mật khẩu</strong> (hiệu lực đến{' '}
                        {formatDateTime(issuedMgrReset[m.id].expiresAt)}, dùng 1 lần):
                      </div>
                      <div className="code-copy-box">
                        <strong style={{ fontSize: '1.15rem', letterSpacing: '0.15em' }}>
                          {issuedMgrReset[m.id].code}
                        </strong>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={async () => {
                            await navigator.clipboard.writeText(issuedMgrReset[m.id].code).catch(() => undefined);
                            setCopiedResetId(m.id);
                            window.setTimeout(() => setCopiedResetId(null), 2000);
                          }}
                        >
                          {copiedResetId === m.id ? (
                            <>
                              <Check size={14} /> Đã sao chép
                            </>
                          ) : (
                            <>
                              <Copy size={14} /> Sao chép
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </ManagementShell>
  );
}
