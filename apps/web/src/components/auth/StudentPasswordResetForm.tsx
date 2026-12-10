import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Mail } from 'lucide-react';
import { api } from '../../lib/api';
import { ConfirmNewPasswordStep } from './ConfirmNewPasswordStep';
import { OtpCodeField } from './OtpCodeField';
import {
  OTP_RE,
  STUDENT_ID_RE,
  useCooldownTimer,
  useEmailJobStatusPolling,
} from './authShared';

interface StudentPasswordResetFormProps {
  active: boolean;
  initialStudentId?: string;
  emailDomain: string;
  onSwitchToManager: () => void;
  onBackToLogin: () => void;
  onResetCompleted: (studentId: string, message: string) => void;
}

export function StudentPasswordResetForm({
  active,
  initialStudentId,
  emailDomain,
  onSwitchToManager,
  onBackToLogin,
  onResetCompleted,
}: StudentPasswordResetFormProps) {
  const [studentId, setStudentId] = useState(initialStudentId || '');
  const [otpCode, setOtpCode] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [jobMessage, setJobMessage] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  const [resetToken, setResetToken] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const studentIdInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialStudentId && STUDENT_ID_RE.test(initialStudentId)) {
      setStudentId(initialStudentId);
    }
  }, [initialStudentId]);

  useEffect(() => {
    if (!active || resetToken) return undefined;
    const id = window.requestAnimationFrame(() => studentIdInputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [active, resetToken]);

  useCooldownTimer(cooldownSec, setCooldownSec);

  const handleJobUpdate = useCallback((status: string, message: string | null) => {
    setJobStatus(status);
    setJobMessage(message);
  }, []);

  useEmailJobStatusPolling(
    active && !resetToken,
    jobId,
    jobStatus,
    api.getEmailStatus,
    handleJobUpdate
  );

  function handleStudentIdChange(nextVal: string) {
    setStudentId(nextVal);
    if (otpCode || jobId || jobMessage || cooldownSec > 0) {
      setOtpCode('');
      setJobId(null);
      setJobStatus(null);
      setJobMessage(null);
      setCooldownSec(0);
    }
    setFieldErrors((prev) => {
      if (!prev.studentId && !prev.code) return prev;
      const copy = { ...prev };
      delete copy.studentId;
      delete copy.code;
      return copy;
    });
  }

  async function handleSendOtp() {
    setError(null);
    const trimmedId = studentId.trim();
    if (!STUDENT_ID_RE.test(trimmedId)) {
      const msg = 'Mã sinh viên gồm 6-20 chữ số (giữ nguyên số 0 ở đầu).';
      setFieldErrors({ studentId: msg });
      setError(msg);
      return;
    }
    setFieldErrors({});
    setSendingOtp(true);
    try {
      const res = await api.sendForgotPasswordEmailCode({ studentId: trimmedId });
      setJobId(res.jobId);
      setJobStatus(res.status);
      setJobMessage(res.statusMessage);
      setCooldownSec(60);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể gửi mã đặt lại mật khẩu lúc này. Vui lòng thử lại sau.'
      );
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedId = studentId.trim();
    const trimmedCode = otpCode.trim();
    const errs: Record<string, string> = {};
    if (!STUDENT_ID_RE.test(trimmedId)) {
      errs.studentId = 'Mã sinh viên gồm 6-20 chữ số (giữ nguyên số 0 ở đầu).';
    }
    if (!OTP_RE.test(trimmedCode)) {
      errs.code = 'Vui lòng nhập đủ mã xác nhận gồm 6 chữ số.';
    }
    setFieldErrors(errs);
    const firstErr = Object.values(errs)[0];
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setVerifying(true);
    try {
      const res = await api.verifyForgotPasswordOtp({ studentId: trimmedId, code: trimmedCode });
      setResetToken(res.resetToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xác thực mã email thất bại.');
    } finally {
      setVerifying(false);
    }
  }

  if (resetToken) {
    return (
      <ConfirmNewPasswordStep
        active={active}
        onConfirm={async (newPassword, confirmPassword) => {
          const res = await api.confirmForgotPassword({
            resetToken,
            newPassword,
            confirmPassword,
          });
          const completedId = studentId.trim();
          setOtpCode('');
          setJobId(null);
          setJobStatus(null);
          setJobMessage(null);
          setResetToken(null);
          onResetCompleted(completedId, res.message);
        }}
      />
    );
  }

  return (
    <form key="forgot-verify-student" id="ued-forgot-verify-form" autoComplete="off" onSubmit={handleVerifyOtp}>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="alert alert-info">
        Nhập mã sinh viên để nhận mã 6 chữ số qua hộp thư trường{' '}
        <strong>@{emailDomain}</strong>. Mật khẩu hiện tại vẫn giữ nguyên cho đến khi bạn hoàn tất
        đặt mật khẩu mới.
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="modal-forgot-student-id">
          Mã sinh viên *
        </label>
        <input
          ref={studentIdInputRef}
          id="modal-forgot-student-id"
          type="text"
          inputMode="numeric"
          className="input"
          placeholder="Nhập mã sinh viên (6-20 chữ số, giữ số 0 đầu)"
          value={studentId}
          onChange={(e) => handleStudentIdChange(e.target.value)}
          required
        />
        {fieldErrors.studentId && (
          <div className="form-hint" style={{ color: '#b42318' }}>
            {fieldErrors.studentId}
          </div>
        )}
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="modal-forgot-derived-email">
          Email trường nhận mã (chỉ đọc)
        </label>
        <input
          id="modal-forgot-derived-email"
          type="text"
          className="input"
          readOnly
          value={`${studentId.trim() || '<ma-sinh-vien>'}@${emailDomain}`}
        />
      </div>

      <div className="row" style={{ gap: '0.5rem', marginBottom: '0.75rem', alignItems: 'center' }}>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={sendingOtp || cooldownSec > 0 || verifying}
          onClick={handleSendOtp}
        >
          <Mail size={15} />{' '}
          {sendingOtp
            ? 'Đang gửi yêu cầu...'
            : cooldownSec > 0
              ? `Gửi lại mã (${cooldownSec}s)`
              : 'Gửi mã qua email trường'}
        </button>
        <span className="form-hint">Hiệu lực 10 phút • Tối đa 3 lượt/giờ</span>
      </div>

      {jobMessage && (
        <div
          className={`alert ${
            jobStatus === 'failed'
              ? 'alert-error'
              : jobStatus === 'accepted'
                ? 'alert-success'
                : 'alert-info'
          }`}
        >
          <strong>Trạng thái gửi email:</strong> {jobMessage}
        </div>
      )}

      <OtpCodeField
        id="modal-forgot-otp"
        label="Mã xác nhận 6 chữ số *"
        value={otpCode}
        onChange={(val) => {
          setOtpCode(val);
          setFieldErrors((p) => ({ ...p, code: '' }));
        }}
        required
        error={fieldErrors.code}
      />

      <div style={{ marginBottom: '0.85rem' }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setError(null);
            setFieldErrors({});
            onSwitchToManager();
          }}
        >
          Khôi phục tài khoản Manager
        </button>
      </div>

      <div className="row-between">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToLogin}>
          <ArrowLeft size={14} /> Quay lại Đăng nhập
        </button>
        <button type="submit" className="btn btn-primary" disabled={verifying}>
          {verifying ? 'Đang kiểm tra...' : 'Xác nhận mã'}
        </button>
      </div>
    </form>
  );
}
