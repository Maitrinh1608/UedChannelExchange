import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Lock, Plus, Save, Unlock } from 'lucide-react';
import { api, type ManagerAccount } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { PasswordField } from '../../components/auth/PasswordField';

export function AdminManagersSection() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [managers, setManagers] = useState<ManagerAccount[]>([]);
  const [mgrEditNames, setMgrEditNames] = useState<Record<string, string>>({});

  const [supportContact, setSupportContact] = useState('');
  const [savingSupport, setSavingSupport] = useState(false);

  const [mgrFullName, setMgrFullName] = useState('');
  const [mgrUsername, setMgrUsername] = useState('');
  const [mgrPassword, setMgrPassword] = useState('');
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

  const loadManagersData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mgrRes, supRes] = await Promise.all([
        api.adminGetManagers(),
        api.adminGetSupportContact(),
      ]);
      setManagers(mgrRes.managers);
      const nameMap: Record<string, string> = {};
      for (const m of mgrRes.managers) nameMap[m.id] = m.fullName;
      setMgrEditNames(nameMap);
      setSupportContact(supRes.supportContact || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu quản lý Manager.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadManagersData();
  }, [loadManagersData]);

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
      await loadManagersData();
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
      await loadManagersData();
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
      await loadManagersData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật khóa Manager thất bại.');
    }
  }

  if (loading && managers.length === 0) {
    return <div className="empty-state">Đang tải dữ liệu...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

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
          <PasswordField
            id="mgr-pw"
            name="mgr_create_password"
            label="Mật khẩu *"
            placeholder="Ít nhất 8 ký tự"
            value={mgrPassword}
            onChange={setMgrPassword}
            autoComplete="new-password"
            required
          />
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
  );
}
