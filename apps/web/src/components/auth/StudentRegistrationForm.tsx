import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mail } from 'lucide-react';
import { api, type User } from '../../lib/api';
import { PasswordField } from './PasswordField';
import { OtpCodeField } from './OtpCodeField';
import {
  OTP_RE,
  PHONE_RE,
  STUDENT_ID_RE,
  useCooldownTimer,
  useEmailJobStatusPolling,
} from './authShared';

interface StudentRegistrationFormProps {
  active: boolean;
  emailDomain: string;
  emailVerificationEnabled: boolean;
  emailDailyQuotaReached: boolean;
  onQuotaReached: () => void;
  onSuccess: (user: User) => void;
}

export function StudentRegistrationForm({
  active,
  emailDomain,
  emailVerificationEnabled,
  emailDailyQuotaReached,
  onQuotaReached,
  onSuccess,
}: StudentRegistrationFormProps) {
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [className, setClassName] = useState('');
  const [majorName, setMajorName] = useState('');
  const [phone, setPhone] = useState('');
  const [hasZalo, setHasZalo] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [verifiedBanner, setVerifiedBanner] = useState<string | null>(null);

  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [sendingEmailOtp, setSendingEmailOtp] = useState(false);
  const [emailJobId, setEmailJobId] = useState<string | null>(null);
  const [emailJobStatus, setEmailJobStatus] = useState<string | null>(null);
  const [emailJobMessage, setEmailJobMessage] = useState<string | null>(null);
  const [emailCooldownSec, setEmailCooldownSec] = useState(0);

  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!active) return undefined;
    const id = window.requestAnimationFrame(() => nameInputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [active]);

  useCooldownTimer(emailCooldownSec, setEmailCooldownSec);

  const handleJobUpdate = useCallback((status: string, message: string | null) => {
    setEmailJobStatus(status);
    setEmailJobMessage(message);
  }, []);

  useEmailJobStatusPolling(
    active,
    emailJobId,
    emailJobStatus,
    api.getRegisterEmailStatus,
    handleJobUpdate
  );

  function handleStudentIdChange(nextVal: string) {
    setStudentId(nextVal);
    // Khi đổi mã sinh viên sau khi đã yêu cầu OTP, xóa trạng thái mã/job/cooldown cũ để tránh nhầm dữ liệu
    if (emailOtpCode || emailJobId || emailJobMessage || emailCooldownSec > 0) {
      setEmailOtpCode('');
      setEmailJobId(null);
      setEmailJobStatus(null);
      setEmailJobMessage(null);
      setEmailCooldownSec(0);
    }
    setFieldErrors((prev) => {
      if (!prev.studentId && !prev.emailCode) return prev;
      const copy = { ...prev };
      delete copy.studentId;
      delete copy.emailCode;
      return copy;
    });
  }

  function validateFields(): Record<string, string> {
    const errors: Record<string, string> = {};
    const cleanName = fullName.trim();
    const cleanSid = studentId.trim();
    const cleanPhone = phone.trim();
    const cleanOtp = emailOtpCode.trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      errors.fullName = 'Họ tên cần từ 2 đến 80 ký tự.';
    }
    if (!STUDENT_ID_RE.test(cleanSid)) {
      errors.studentId = 'Mã sinh viên gồm 6-20 chữ số (giữ nguyên số 0 ở đầu).';
    }
    if (cleanPhone && !PHONE_RE.test(cleanPhone)) {
      errors.phone = 'Số điện thoại không hợp lệ (8-16 ký tự).';
    }
    if (password.length < 8 || password.length > 128) {
      errors.password = 'Mật khẩu cần từ 8 đến 128 ký tự.';
    }
    if (password !== confirmPassword) {
      errors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
    }
    if (!OTP_RE.test(cleanOtp)) {
      errors.emailCode = 'Vui lòng nhập đủ mã xác nhận gồm 6 chữ số từ hộp thư trường.';
    }
    return errors;
  }

  async function handleSendEmailCode() {
    setError(null);
    setVerifiedBanner(null);
    const trimmedId = studentId.trim();
    if (!STUDENT_ID_RE.test(trimmedId)) {
      const msg = 'Mã sinh viên gồm 6-20 chữ số (giữ nguyên số 0 ở đầu).';
      setFieldErrors((prev) => ({ ...prev, studentId: msg }));
      setError(msg);
      return;
    }

    setSendingEmailOtp(true);
    try {
      const res = await api.sendRegisterEmailCode({ studentId: trimmedId });
      setEmailJobId(res.jobId);
      setEmailJobStatus(res.status);
      setEmailJobMessage(res.statusMessage);
      setEmailCooldownSec(60);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể gửi mã qua email trường lúc này. Vui lòng thử lại sau.';
      if (msg.includes('Đã hết lượt gửi mã hôm nay')) {
        onQuotaReached();
      }
      setError(msg);
    } finally {
      setSendingEmailOtp(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const errors = validateFields();
    setFieldErrors(errors);
    const firstErr = Object.values(errors)[0];
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.register({
        fullName: fullName.trim(),
        studentId: studentId.trim(),
        className: className.trim() || undefined,
        majorName: majorName.trim() || undefined,
        phone: phone.trim() || undefined,
        hasZalo,
        password,
        confirmPassword,
        emailCode: emailOtpCode.trim(),
      });
      setPassword('');
      setConfirmPassword('');
      setEmailOtpCode('');
      setVerifiedBanner('Đã xác nhận email trường – Đang hoàn tất...');
      window.setTimeout(() => {
        onSuccess(res.user);
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xác nhận email và đăng ký thất bại.');
      setVerifiedBanner(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form key="register" id="ued-register-form" autoComplete="off" onSubmit={handleSubmit}>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {verifiedBanner && <div className="alert alert-success">{verifiedBanner}</div>}

      <div className="form-group">
        <label className="form-label" htmlFor="modal-reg-fullname">
          Họ và tên *
        </label>
        <input
          ref={nameInputRef}
          id="modal-reg-fullname"
          name="reg_full_name"
          type="text"
          className="input"
          placeholder="Ví dụ: Nguyễn Minh Anh"
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            setFieldErrors((p) => ({ ...p, fullName: '' }));
          }}
          autoComplete="name"
          disabled={submitting}
          required
        />
        {fieldErrors.fullName && (
          <div className="form-hint" style={{ color: '#b42318' }}>
            {fieldErrors.fullName}
          </div>
        )}
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="modal-reg-student-id">
          Mã sinh viên *
        </label>
        <input
          id="modal-reg-student-id"
          name="reg_student_id"
          type="text"
          inputMode="numeric"
          className="input"
          placeholder="Nhập đúng mã sinh viên (6-20 chữ số, giữ số 0 đầu)"
          value={studentId}
          onChange={(e) => handleStudentIdChange(e.target.value)}
          autoComplete="off"
          disabled={submitting}
          required
        />
        {fieldErrors.studentId && (
          <div className="form-hint" style={{ color: '#b42318' }}>
            {fieldErrors.studentId}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
        <div className="form-group">
          <label className="form-label" htmlFor="modal-reg-class">
            Lớp
          </label>
          <input
            id="modal-reg-class"
            name="reg_class"
            type="text"
            className="input"
            placeholder="24CNTT"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            autoComplete="off"
            disabled={submitting}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="modal-reg-major">
            Ngành / Khoa
          </label>
          <input
            id="modal-reg-major"
            name="reg_major"
            type="text"
            className="input"
            placeholder="Công nghệ thông tin"
            value={majorName}
            onChange={(e) => setMajorName(e.target.value)}
            autoComplete="off"
            disabled={submitting}
          />
        </div>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="modal-reg-phone">
          Số điện thoại (tùy chọn)
        </label>
        <input
          id="modal-reg-phone"
          name="reg_phone"
          type="tel"
          className="input"
          placeholder="0905xxxxxx"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setFieldErrors((p) => ({ ...p, phone: '' }));
          }}
          autoComplete="tel"
          disabled={submitting}
        />
        {fieldErrors.phone && (
          <div className="form-hint" style={{ color: '#b42318' }}>
            {fieldErrors.phone}
          </div>
        )}
        <label className="checkbox-row" style={{ marginTop: '0.25rem' }}>
          <input
            type="checkbox"
            checked={hasZalo}
            onChange={(e) => setHasZalo(e.target.checked)}
            disabled={submitting}
          />
          <span>Số này có Zalo</span>
        </label>
      </div>

      <PasswordField
        id="modal-reg-pw"
        name="reg_new_password"
        label="Mật khẩu *"
        placeholder="Ít nhất 8 ký tự"
        value={password}
        onChange={(val) => {
          setPassword(val);
          setFieldErrors((p) => ({ ...p, password: '' }));
        }}
        autoComplete="new-password"
        disabled={submitting}
        required
        error={fieldErrors.password}
      />

      <PasswordField
        id="modal-reg-confirm"
        name="reg_confirm_password"
        label="Xác nhận mật khẩu *"
        placeholder="Nhập lại mật khẩu"
        value={confirmPassword}
        onChange={(val) => {
          setConfirmPassword(val);
          setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
        }}
        autoComplete="new-password"
        disabled={submitting}
        required
        error={fieldErrors.confirmPassword}
        toggleLabelShow="Hiện mật khẩu xác nhận"
        toggleLabelHide="Ẩn mật khẩu xác nhận"
      />

      <div className="card-cream" style={{ marginTop: '0.5rem' }}>
        <div style={{ fontWeight: 700, color: '#123a6d', marginBottom: '0.55rem' }}>
          Bước 2: Xác nhận qua email trường UED
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="modal-reg-derived-email">
              Email trường được suy ra (chỉ đọc)
            </label>
            <input
              id="modal-reg-derived-email"
              name="reg_school_email"
              type="text"
              className="input"
              readOnly
              value={`${studentId.trim() || '<ma-sinh-vien>'}@${emailDomain}`}
            />
            <div className="form-hint">
              Mã xác nhận 6 chữ số chỉ được gửi tới đúng hộp thư{' '}
              <strong>@{emailDomain}</strong> tương ứng với mã sinh viên bạn đã nhập.
            </div>
          </div>

          {!emailVerificationEnabled ? (
            <div className="alert alert-warning" style={{ marginBottom: 0 }}>
              Chức năng gửi mã xác nhận qua email trường hiện đang tạm bảo trì trên hệ thống. Vui
              lòng thử lại sau.
            </div>
          ) : emailDailyQuotaReached ? (
            <div className="alert alert-warning" style={{ marginBottom: 0 }}>
              Đã hết lượt gửi mã hôm nay. Vui lòng quay lại vào ngày mai.
            </div>
          ) : (
            <>
              <div className="row" style={{ gap: '0.5rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={sendingEmailOtp || emailCooldownSec > 0 || submitting}
                  onClick={handleSendEmailCode}
                >
                  <Mail size={15} />{' '}
                  {sendingEmailOtp
                    ? 'Đang gửi yêu cầu...'
                    : emailCooldownSec > 0
                      ? `Gửi lại mã (${emailCooldownSec}s)`
                      : 'Gửi mã'}
                </button>
                <span className="form-hint">Hiệu lực 10 phút • Tối đa 3 lượt/giờ</span>
              </div>

              {emailJobMessage && (
                <div
                  className={`alert ${
                    emailJobStatus === 'failed'
                      ? 'alert-error'
                      : emailJobStatus === 'accepted'
                        ? 'alert-success'
                        : 'alert-info'
                  }`}
                  style={{ marginBottom: 0 }}
                >
                  <strong>Trạng thái gửi email:</strong> {emailJobMessage}
                </div>
              )}

              <OtpCodeField
                id="modal-reg-email-otp"
                name="reg_email_otp"
                label="Mã xác nhận 6 chữ số từ hộp thư trường *"
                value={emailOtpCode}
                onChange={(val) => {
                  setEmailOtpCode(val);
                  setFieldErrors((p) => ({ ...p, emailCode: '' }));
                }}
                disabled={submitting}
                error={fieldErrors.emailCode}
                marginBottom={0}
              />

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Đang xác nhận và tạo tài khoản...' : 'Xác nhận mã & Hoàn tất đăng ký'}
              </button>
            </>
          )}
        </div>
      </div>
    </form>
  );
}
