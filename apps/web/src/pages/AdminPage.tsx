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
  Unlock,
  Users,
} from 'lucide-react';
import {
  api,
  type AdminOverviewData,
  type ManagerAccount,
} from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../lib/format';
import { ManagementShell, type SidebarNavItem } from '../components/ManagementShell';
import { ListingConfigSection } from '../components/ListingConfigSection';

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

  const [managers, setManagers] = useState<ManagerAccount[]>([]);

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
      } else if (section === 'managers') {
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
    if (user?.role === 'admin' && (section === 'overview' || section === 'managers')) {
      void loadSection();
    } else {
      setLoading(false);
    }
  }, [user, section, loadSection]);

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
      ) : section === 'listing-types' ||
        section === 'categories' ||
        section === 'item-conditions' ||
        section === 'pickup-areas' ? (
        <ListingConfigSection section={section} />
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
