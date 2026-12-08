import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { CardVerifier } from '../components/CardVerifier';
import type { CardMatchResult } from '../lib/cardOcr';

export function RegisterPage() {
  const { setUser } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [username, setUsername] = useState('');
  const [className, setClassName] = useState('');
  const [majorName, setMajorName] = useState('');
  const [phone, setPhone] = useState('');
  const [hasZalo, setHasZalo] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifiedBanner, setVerifiedBanner] = useState<string | null>(null);

  function validateFormBeforeRegister(): string | null {
    if (fullName.trim().length < 2) {
      return 'Vui lòng nhập họ tên đầy đủ (ít nhất 2 ký tự).';
    }
    if (!/^[0-9A-Za-z]{6,20}$/.test(studentId.trim())) {
      return 'Mã sinh viên cần gồm 6-20 ký tự chữ hoặc số, không có khoảng trắng.';
    }
    if (username.trim() && !/^[a-zA-Z0-9._-]{3,30}$/.test(username.trim())) {
      return 'Tên đăng nhập gồm 3-30 ký tự chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.';
    }
    if (password.length < 8) {
      return 'Mật khẩu cần ít nhất 8 ký tự.';
    }
    if (password !== confirmPassword) {
      return 'Xác nhận mật khẩu chưa khớp.';
    }
    return null;
  }

  async function handleCardVerified(match: CardMatchResult) {
    setError(null);
    const formErr = validateFormBeforeRegister();
    if (formErr) {
      setError(formErr);
      return;
    }

    const finalClassName = className.trim() || match.extractedClassName || '';
    const finalMajorName = majorName.trim() || match.extractedMajorName || '';
    if (!className.trim() && match.extractedClassName) {
      setClassName(match.extractedClassName);
    }
    if (!majorName.trim() && match.extractedMajorName) {
      setMajorName(match.extractedMajorName);
    }

    setVerifiedBanner(match.message);
    setSubmitting(true);
    try {
      const res = await api.register({
        fullName: fullName.trim(),
        studentId: studentId.trim(),
        username: username.trim() || undefined,
        className: finalClassName || undefined,
        majorName: finalMajorName || undefined,
        phone: phone.trim() || undefined,
        hasZalo,
        email: email.trim() || undefined,
        password,
        confirmPassword,
        cardVerified: true,
      });
      setUser(res.user);
      setVerifiedBanner('Đã đối chiếu thông tin thẻ – Đang chuyển về trang chủ...');
      setTimeout(() => navigate('/'), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng ký tài khoản thất bại.');
      setVerifiedBanner(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="narrow-container">
      <div className="card">
        <h1 className="page-heading">Đăng ký tài khoản sinh viên UED</h1>
        <p className="page-sub">
          Điền thông tin cá nhân và đối chiếu thẻ sinh viên Trường Đại học Sư phạm – Đại học Đà Nẵng
          ngay trong trình duyệt.
        </p>

        {error && <div className="alert alert-error">{error}</div>}
        {verifiedBanner && <div className="alert alert-success">{verifiedBanner}</div>}

        <div className="form-group">
          <label className="form-label" htmlFor="reg-fullname">
            Họ và tên *
          </label>
          <input
            id="reg-fullname"
            type="text"
            className="input"
            placeholder="Ví dụ: Nguyễn Minh Anh"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="reg-student-id">
            Mã sinh viên *
          </label>
          <input
            id="reg-student-id"
            type="text"
            inputMode="text"
            className="input"
            placeholder="Nhập đúng mã sinh viên (giữ nguyên số 0 ở đầu)"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            disabled={submitting}
            required
          />
          <span className="form-hint">
            Mã sinh viên chỉ dùng để đăng nhập và đối chiếu thẻ, không hiển thị công khai trên tin
            đăng hay trong chat.
          </span>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="reg-username">
            Tên đăng nhập (tùy chọn)
          </label>
          <input
            id="reg-username"
            type="text"
            className="input"
            placeholder="Ví dụ: minhanh.ued (có thể dùng để đăng nhập thay mã SV)"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={submitting}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-class">
              Lớp (tự điền từ thẻ nếu có)
            </label>
            <input
              id="reg-class"
              type="text"
              className="input"
              placeholder="Ví dụ: 24CNTT"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-major">
              Ngành / Khoa (tự điền từ thẻ)
            </label>
            <input
              id="reg-major"
              type="text"
              className="input"
              placeholder="Ví dụ: Công nghệ thông tin"
              value={majorName}
              onChange={(e) => setMajorName(e.target.value)}
              disabled={submitting}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-phone">
              Số điện thoại (tùy chọn)
            </label>
            <input
              id="reg-phone"
              type="tel"
              className="input"
              placeholder="Ví dụ: 0905xxxxxx"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={submitting}
            />
            <label className="checkbox-row" style={{ marginTop: '0.3rem' }}>
              <input
                type="checkbox"
                checked={hasZalo}
                onChange={(e) => setHasZalo(e.target.checked)}
                disabled={submitting}
              />
              <span>Số này có Zalo</span>
            </label>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-email">
              Email (tùy chọn)
            </label>
            <input
              id="reg-email"
              type="email"
              className="input"
              placeholder="Ví dụ: ten@ued.udn.vn"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="reg-password">
            Mật khẩu *
          </label>
          <div className="password-field">
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              className="input"
              placeholder="Ít nhất 8 ký tự"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
            <button
              type="button"
              className="password-toggle-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="reg-confirm">
            Xác nhận mật khẩu *
          </label>
          <div className="password-field">
            <input
              id="reg-confirm"
              type={showConfirmPassword ? 'text' : 'password'}
              className="input"
              placeholder="Nhập lại mật khẩu"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={submitting}
              required
            />
            <button
              type="button"
              className="password-toggle-btn"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={showConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
              title={showConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
            >
              {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <CardVerifier
          studentId={studentId}
          onVerified={handleCardVerified}
          disabled={submitting}
        />

        <p style={{ marginTop: '1rem', fontSize: '0.9rem', textAlign: 'center' }}>
          Đã có tài khoản? <Link to="/login">Đăng nhập ngay</Link>
        </p>
      </div>
    </div>
  );
}
