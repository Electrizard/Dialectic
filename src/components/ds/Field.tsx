import { useState, type ReactNode } from 'react';

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  hint?: string;
  autoComplete?: string;
  readOnly?: boolean;
  autoFocus?: boolean;
}

/** An interface text field (Plex): label, input, an optional hint, and an error in words. */
export function TextField({ id, label, value, onChange, error, hint, autoComplete, readOnly, autoFocus, type = 'text' }: FieldProps & { type?: string }) {
  return (
    <label className={`field ui${error ? ' invalid' : ''}`} htmlFor={id}>
      <span>{label}</span>
      <input id={id} name={id} type={type} autoComplete={autoComplete} value={value} required spellCheck={false}
        readOnly={readOnly} autoFocus={autoFocus} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="hint-line">{hint}</span>}
      <span className="err" id={`${id}-err`}>{error}</span>
    </label>
  );
}

/** A password field with Show / Hide. `extra` sits at the end of the label row (Forgot password?). */
export function PasswordField({ id, label, value, onChange, error, hint, autoComplete, readOnly, autoFocus, extra }: FieldProps & { extra?: ReactNode }) {
  const [shown, setShown] = useState(false);
  return (
    <div className={`field ui${error ? ' invalid' : ''}`}>
      <span className="lbl-row"><label htmlFor={id}>{label}</label>{extra}</span>
      <span className="pw">
        <input id={id} name={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete} value={value} required
          readOnly={readOnly} autoFocus={autoFocus} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => onChange(e.target.value)} />
        <button className="reveal" type="button" aria-controls={id} aria-pressed={shown} onClick={() => setShown((s) => !s)}>
          {shown ? 'Hide' : 'Show'}
        </button>
      </span>
      {hint && <span className="hint-line">{hint}</span>}
      <span className="err" id={`${id}-err`}>{error}</span>
    </div>
  );
}
