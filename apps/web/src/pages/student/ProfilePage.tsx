import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Eye, EyeOff, KeyRound, Save } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { FILE_LIMITS } from '../../lib/constants';

export function ProfilePage() {
  const { user, loading: authLoading, setUser } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [className, setClassName] = useState('');
  const [majorName, setMajorName] = useState('');
  const [phone, setPhone] = useState('');
  const [hasZalo, setHasZalo] = useState(false);
  const [email, setEmail] = useState('');
  const [avatarAttachmentId, setAvatarAttachmentId] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login?redirect=/profile', { replace: true });
      return;
    }
    if (user) {
      setFullName(user.fullName || '');
      setClassName(user.className || '');
      setMajorName(user.majorName || '');
      setPhone(user.phone || '');
      setHasZalo(Boolean(user.hasZalo));
      setEmail(user.email || '');
      setAvatarAttachmentId(user.avatarAttachmentId);
      setAvatarUrl(user.avatarUrl);
      setAvatarError(false);
    }
  }, [authLoading, user, navigate]);

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setProfileError(null);
    setProfileSuccess(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setProfileError('Ảnh đại diện chỉ hỗ trợ JPG, PNG hoặc WebP.');
      return;
    }
    if (file.size > FILE_LIMITS.LISTING_MAX_BYTES) {
      setProfileError('Ảnh đại diện tối đa 2 MB.');
      return;
    }

    setUploadingAvatar(true);
    try {
      const res = await api.uploadFile('avatar', file);
      setAvatarAttachmentId(res.file.id);
      setAvatarUrl(res.file.url);
      setAvatarError(false);
      setProfileSuccess('Đã tải ảnh đại diện. Nhấn "Lưu hồ sơ" để áp dụng.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Tải ảnh đại diện thất bại.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        fullName: fullName.trim(),
        className: className.trim() || null,
        majorName: majorName.trim() || null,
        phone: phone.trim() || null,
        hasZalo,
        email: email.trim() || null,
        avatarAttachmentId,
      });
      setUser(res.user);
      setProfileSuccess(res.message);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Cập nhật hồ sơ thất bại.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);
    setSavingPassword(true);
    try {
      const res = await api.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setPasswordSuccess(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.');
    } finally {
      setSavingPassword(false);
    }
  }

  if (authLoading || !user) {
    return <div className="empty-state">Đang tải hồ sơ cá nhân...</div>;
  }

  const initials = (user.fullName || 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="narrow-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card">
        <h1 className="page-heading">Hồ sơ cá nhân</h1>
        <p className="page-sub">
          Cập nhật ảnh đại diện, lớp/ngành và thông tin liên hệ của bạn.
        </p>

        {profileError && <div className="alert alert-error">{profileError}</div>}
        {profileSuccess && <div className="alert alert-success">{profileSuccess}</div>}

        <div className="row" style={{ marginBottom: '1rem', gap: '1rem' }}>
          <div className="avatar-preview">
            {avatarUrl && !avatarError ? (
              <img
                src={avatarUrl}
                alt={user.fullName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                onError={() => setAvatarError(true)}
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>

          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{user.fullName}</div>
            <div className="form-hint" style={{ marginBottom: '0.5rem' }}>
              Mã sinh viên (riêng tư): <strong>{user.studentId}</strong> • Vai trò:{' '}
              {user.role === 'manager' ? 'Manager' : 'Sinh viên UED'}
            </div>
            {user.role === 'student' && (
              <div className="row" style={{ marginBottom: '0.55rem', gap: '0.4rem' }}>
                {user.emailVerified && (
                  <span className="badge badge-approved">Đã xác nhận email trường</span>
                )}
                {user.cardVerified && (
                  <span className="badge badge-wanted">Đã đối chiếu thông tin thẻ</span>
                )}
              </div>
            )}
            <label className="btn btn-outline btn-sm" style={{ width: 'fit-content' }}>
              <Camera size={15} />
              <span>{uploadingAvatar ? 'Đang tải ảnh...' : 'Tải ảnh đại diện'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarUpload}
                disabled={uploadingAvatar}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>

        <form onSubmit={handleSaveProfile}>
          <div className="form-group">
            <label className="form-label" htmlFor="prof-student-id">
              Mã sinh viên (chỉ đọc)
            </label>
            <input
              id="prof-student-id"
              type="text"
              className="input"
              value={user.studentId}
              readOnly
              disabled
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="prof-fullname">
              Họ và tên *
            </label>
            <input
              id="prof-fullname"
              type="text"
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="prof-class">
                Lớp (khớp thẻ sinh viên)
              </label>
              <input
                id="prof-class"
                type="text"
                className="input"
                placeholder="Ví dụ: 24CNTT"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="prof-major">
                Ngành / Khoa
              </label>
              <input
                id="prof-major"
                type="text"
                className="input"
                placeholder="Ví dụ: Công nghệ thông tin"
                value={majorName}
                onChange={(e) => setMajorName(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="prof-phone">
                Số điện thoại
              </label>
              <input
                id="prof-phone"
                type="tel"
                className="input"
                placeholder="Ví dụ: 0905xxxxxx"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <label className="checkbox-row" style={{ marginTop: '0.35rem' }}>
                <input
                  type="checkbox"
                  checked={hasZalo}
                  onChange={(e) => setHasZalo(e.target.checked)}
                />
                <span>Số này có Zalo</span>
              </label>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="prof-email">
                Email
              </label>
              <input
                id="prof-email"
                type="email"
                className="input"
                placeholder="Ví dụ: ten@ued.udn.vn"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={savingProfile || uploadingAvatar}>
            <Save size={16} />
            <span>{savingProfile ? 'Đang lưu...' : 'Lưu hồ sơ'}</span>
          </button>
        </form>
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <KeyRound size={20} color="#123a6d" />
          <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#123a6d' }}>Đổi mật khẩu</h2>
        </div>

        {passwordError && <div className="alert alert-error">{passwordError}</div>}
        {passwordSuccess && <div className="alert alert-success">{passwordSuccess}</div>}

        <form onSubmit={handleChangePassword}>
          <div className="form-group">
            <label className="form-label" htmlFor="pw-current">
              Mật khẩu hiện tại
            </label>
            <div className="password-field">
              <input
                id="pw-current"
                type={showCurrent ? 'text' : 'password'}
                className="input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowCurrent((p) => !p)}
                aria-label={showCurrent ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'}
              >
                {showCurrent ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="pw-new">
              Mật khẩu mới (ít nhất 8 ký tự)
            </label>
            <div className="password-field">
              <input
                id="pw-new"
                type={showNew ? 'text' : 'password'}
                className="input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowNew((p) => !p)}
                aria-label={showNew ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
              >
                {showNew ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="pw-confirm">
              Xác nhận mật khẩu mới
            </label>
            <div className="password-field">
              <input
                id="pw-confirm"
                type={showConfirm ? 'text' : 'password'}
                className="input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowConfirm((p) => !p)}
                aria-label={showConfirm ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
              >
                {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-outline" disabled={savingPassword}>
            {savingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
          </button>
        </form>
      </div>
    </div>
  );
}
