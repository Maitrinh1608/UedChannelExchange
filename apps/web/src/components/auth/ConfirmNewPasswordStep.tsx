import React, { useEffect, useRef, useState } from 'react';
import { PasswordField } from './PasswordField';

interface ConfirmNewPasswordStepProps {
  active: boolean;
  onConfirm: (newPassword: string, confirmPassword: string) => Promise<void>;
}

export function ConfirmNewPasswordStep({ active, onConfirm }: ConfirmNewPasswordStepProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const newPwInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!active) return undefined;
    const id = window.requestAnimationFrame(() => newPwInputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [active]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const errs: Record<string, string> = {};
    if (newPassword.length < 8 || newPassword.length > 128) {
      errs.newPassword = 'Mật khẩu mới cần từ 8 đến 128 ký tự.';
    }
    if (newPassword !== confirmPassword) {
      errs.confirmPassword = 'Xác nhận mật khẩu mới không khớp.';
    }
    setFieldErrors(errs);
    const firstErr = Object.values(errs)[0];
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(newPassword, confirmPassword);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form key="forgot-confirm" id="ued-forgot-confirm-form" autoComplete="off" onSubmit={handleSubmit}>
      <div className="alert alert-success">
        Mã hợp lệ! Vui lòng đặt mật khẩu mới cho tài khoản của bạn.
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <PasswordField
        id="modal-reset-pw"
        name="forgot_new_password"
        label="Mật khẩu mới (ít nhất 8 ký tự) *"
        value={newPassword}
        onChange={(val) => {
          setNewPassword(val);
          setFieldErrors((p) => ({ ...p, newPassword: '' }));
        }}
        autoComplete="new-password"
        required
        error={fieldErrors.newPassword}
        toggleLabelShow="Hiện mật khẩu mới"
        toggleLabelHide="Ẩn mật khẩu mới"
        inputRef={newPwInputRef}
      />

      <PasswordField
        id="modal-reset-confirm"
        name="forgot_confirm_password"
        label="Xác nhận mật khẩu mới *"
        value={confirmPassword}
        onChange={(val) => {
          setConfirmPassword(val);
          setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
        }}
        autoComplete="new-password"
        required
        error={fieldErrors.confirmPassword}
        toggleLabelShow="Hiện mật khẩu xác nhận"
        toggleLabelHide="Ẩn mật khẩu xác nhận"
      />

      <button
        type="submit"
        className="btn btn-primary"
        disabled={submitting}
        style={{ width: '100%' }}
      >
        {submitting ? 'Đang lưu mật khẩu...' : 'Lưu mật khẩu mới'}
      </button>
    </form>
  );
}
