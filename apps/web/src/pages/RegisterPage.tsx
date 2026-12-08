import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { CardVerifier } from '../components/CardVerifier';
import type { CardMatchResult } from '../lib/cardOcr';

export function RegisterPage() {
  const { setUser } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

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

    setVerifiedBanner(match.message);
    setSubmitting(true);
    try {
      const res = await api.register({
        fullName: fullName.trim(),
        studentId: studentId.trim(),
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
          Điền thông tin cơ bản và đối chiếu thẻ sinh viên Trường Đại học Sư phạm – Đại học Đà Nẵng
          ngay trong trình duyệt.
        </p>

        {error && <div className="alert alert-error">{error}</div>}
        {verifiedBanner && <div className="alert alert-success">{verifiedBanner}</div>}

        <div className="form-group">
          <label className="form-label" htmlFor="reg-fullname">
            Họ và tên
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
            Mã sinh viên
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
          <label className="form-label" htmlFor="reg-password">
            Mật khẩu
          </label>
          <input
            id="reg-password"
            type="password"
            className="input"
            placeholder="Ít nhất 8 ký tự"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="reg-confirm">
            Xác nhận mật khẩu
          </label>
          <input
            id="reg-confirm"
            type="password"
            className="input"
            placeholder="Nhập lại mật khẩu"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={submitting}
            required
          />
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
