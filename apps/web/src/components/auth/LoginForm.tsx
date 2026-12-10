import React, { useEffect, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { api, type User } from '../../lib/api';
import { PasswordField } from './PasswordField';

interface LoginFormProps {
  active: boolean;
  initialIdentifier?: string;
  successMessage?: string | null;
  onSuccess: (user: User) => void;
  onForgotPassword: (currentIdentifier: string) => void;
}

export function LoginForm({
  active,
  initialIdentifier,
  successMessage,
  onSuccess,
  onForgotPassword,
}: LoginFormProps) {
  const [identifier, setIdentifier] = useState(initialIdentifier || '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(successMessage ?? null);

  const idInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialIdentifier) {
      setIdentifier(initialIdentifier);
    }
  }, [initialIdentifier]);

  useEffect(() => {
    setNotice(successMessage ?? null);
    if (successMessage) {
      setError(null);
      setPassword('');
    }
  }, [successMessage]);

  useEffect(() => {
    if (!active) return undefined;
    const id = window.requestAnimationFrame(() => idInputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [active]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await api.login({ studentId: identifier.trim(), password });
      setPassword('');
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form key="login" id="ued-login-form" onSubmit={handleSubmit} autoComplete="on">
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}

      <div className="form-group">
        <label className="form-label" htmlFor="modal-login-id">
          Mã sinh viên / Mã tài khoản
        </label>
        <input
          ref={idInputRef}
          id="modal-login-id"
          name="username"
          type="text"
          className="input"
          placeholder="Nhập mã sinh viên hoặc mã tài khoản"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          autoComplete="username"
          required
        />
      </div>

      <PasswordField
        id="modal-login-pw"
        name="password"
        label="Mật khẩu"
        placeholder="Nhập mật khẩu"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        required
      />

      <div className="row-between" style={{ marginBottom: '0.85rem' }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setPassword('');
            setError(null);
            setNotice(null);
            onForgotPassword(identifier.trim());
          }}
        >
          <KeyRound size={14} /> Quên mật khẩu?
        </button>
      </div>

      <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%' }}>
        {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
      </button>
    </form>
  );
}
