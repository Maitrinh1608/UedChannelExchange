interface OtpCodeFieldProps {
  id: string;
  name?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  marginBottom?: string | number;
}

export function OtpCodeField({
  id,
  name,
  label,
  value,
  onChange,
  placeholder = 'Nhập đủ 6 chữ số (giữ số 0 đầu)',
  autoComplete = 'one-time-code',
  required,
  disabled,
  error,
  marginBottom,
}: OtpCodeFieldProps) {
  return (
    <div className="form-group" style={marginBottom !== undefined ? { marginBottom } : undefined}>
      <label className="form-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        maxLength={6}
        className="input"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        disabled={disabled}
        required={required}
      />
      {error && (
        <div className="form-hint" style={{ color: '#b42318' }}>
          {error}
        </div>
      )}
    </div>
  );
}
