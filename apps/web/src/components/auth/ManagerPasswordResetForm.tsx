import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { api } from '../../lib/api';
import { ConfirmNewPasswordStep } from './ConfirmNewPasswordStep';
import { OtpCodeField } from './OtpCodeField';

interface ManagerPasswordResetFormProps {
  active: boolean;
  initialIdentifier?: string;
  supportContact: string;
  onSwitchToStudent: () => void;
  onBackToLogin: () => void;
  onResetCompleted: (message: string) => void;
}

export function ManagerPasswordResetForm({
  active,
  initialIdentifier,
  supportContact,
  onSwitchToStudent,
  onBackToLogin,
  onResetCompleted,
}: ManagerPasswordResetFormProps) {
  const [identifier, setIdentifier] = useState(initialIdentifier || '');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const idInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialIdentifier) {
      setIdentifier(initialIdentifier);
    }
  }, [initialIdentifier]);

  useEffect(() => {
    if (!active || resetToken) return undefined;
    const id = window.requestAnimationFrame(() => idInputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [active, resetToken]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setVerifying(true);
    try {
      const res = await api.verifyResetCode({
        identifier: identifier.trim(),
        code: code.trim(),
      });
      setResetToken(res.resetToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xác thực mã đặt lại thất bại.');
    } finally {
      setVerifying(false);
    }
  }

  if (resetToken) {
    return (
      <ConfirmNewPasswordStep
        active={active}
        onConfirm={async (newPassword, confirmPassword) => {
          const res = await api.confirmResetPassword({
            resetToken,
            newPassword,
            confirmPassword,
          });
          setCode('');
          setResetToken(null);
          onResetCompleted(res.message);
        }}
      />
    );
  }

  return (
    <form key="forgot-verify-manager" id="ued-forgot-verify-form" autoComplete="off" onSubmit={handleVerify}>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="alert alert-info">
        <strong>Khôi phục tài khoản Manager</strong>
        <div style={{ marginTop: 4 }}>
          Nhận mã 6 số từ Quản trị viên
          {supportContact ? (
            <>
              {' '}
              (Zalo / SĐT: <strong>{supportContact}</strong>)
            </>
          ) : null}{' '}
          để đặt lại mật khẩu (hiệu lực 10 phút).
        </div>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="modal-reset-id">
          Mã tài khoản Manager *
        </label>
        <input
          ref={idInputRef}
          id="modal-reset-id"
          name="mgr_reset_identifier"
          type="text"
          className="input"
          placeholder="Ví dụ: mgr-..."
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          autoComplete="off"
          required
        />
      </div>

      <OtpCodeField
        id="modal-reset-code"
        name="mgr_reset_code"
        label="Mã đặt lại 6 chữ số *"
        placeholder="Nhập mã 6 chữ số"
        value={code}
        onChange={setCode}
        required
      />

      <div style={{ marginBottom: '0.85rem' }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setError(null);
            onSwitchToStudent();
          }}
        >
          <ArrowLeft size={14} /> Quay lại khôi phục Sinh viên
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
