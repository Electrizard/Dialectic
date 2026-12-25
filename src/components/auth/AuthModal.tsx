import { useEffect, useState, type FormEvent } from 'react';
import { Dialog } from '@/components/ds/Dialog';
import { PasswordField, TextField } from '@/components/ds/Field';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { MIN_PASSWORD_LENGTH } from '@/lib/authRedirect';
import { usernameProblem } from '@/lib/legal';
import '@/styles/auth.css';

type Pane = 'signin' | 'signup' | 'forgot' | 'sent' | 'confirm';
type Errors = Partial<Record<'username' | 'email' | 'password' | 'terms', string>>;

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMode?: 'signin' | 'signup' | 'forgot';
}

/** The sign-in problems Supabase reports, in the page's words. */
function signInMessage(message: string) {
  if (/invalid login credentials/i.test(message)) return 'That email and password don’t match an account. Check them, or reset your password.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email first: open the link we sent when you created the account.';
  return message;
}
function signUpMessage(message: string) {
  if (/database error saving new user/i.test(message)) return 'That username is taken or can’t be used. Try another.';
  if (/already registered/i.test(message)) return 'That email already has an account. Sign in instead.';
  return message;
}

/**
 * Sign in A, In Front of the Horizon: Sign in and Create account in one dialog with a switch;
 * Forgot password, "Check your email" and the sign-up confirmation replace its contents.
 */
export const AuthModal = ({ isOpen, onClose, defaultMode = 'signin' }: AuthModalProps) => {
  const { signIn, signUp, requestPasswordReset } = useAuth();
  const [pane, setPane] = useState<Pane>(defaultMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Each time the dialog opens, start in the mode the button asked for ("Sign in" or "Get started").
  useEffect(() => {
    if (isOpen) { setPane(defaultMode); setErrors({}); setFormError(null); setPassword(''); }
  }, [isOpen, defaultMode]);

  const go = (next: Pane) => { setPane(next); setErrors({}); setFormError(null); };

  const validate = (kind: 'signin' | 'signup' | 'forgot'): Errors => {
    const e: Errors = {};
    if (kind === 'signup' && !username.trim()) e.username = 'Choose a username to create your account.';
    else if (kind === 'signup') { const p = usernameProblem(username.trim()); if (p) e.username = `${p}.`; }
    if (kind === 'signup' && !agreed) e.terms = 'Agree to the Terms of Service and Privacy Policy to create an account.';
    if (!email.trim()) e.email = 'Enter your email.';
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'That doesn’t look like an email address.';
    if (kind !== 'forgot' && !password) e.password = 'Enter your password.';
    else if (kind === 'signup' && password.length < MIN_PASSWORD_LENGTH) e.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    return e;
  };

  const submit = async (ev: FormEvent, kind: 'signin' | 'signup' | 'forgot') => {
    ev.preventDefault();
    const e = validate(kind);
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length) {
      (ev.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    try {
      const addr = email.trim();
      if (kind === 'forgot') {
        const { error } = await requestPasswordReset(addr);
        if (error) setFormError(error.message);
        else go('sent');
      } else if (kind === 'signup') {
        const { error } = await signUp(addr, password, username.trim());
        if (error) setFormError(signUpMessage(error.message));
        else go('confirm');
      } else {
        const { error } = await signIn(addr, password);
        if (error) setFormError(signInMessage(error.message));
        else { toast({ title: 'Signed in', description: 'Welcome back.' }); onClose(); }
      }
    } catch {
      setFormError('Something went wrong. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const tab = pane === 'signin' || pane === 'signup' ? pane : null;
  const forgotLink = <button className="linkish" type="button" onClick={() => go('forgot')}>Forgot password?</button>;

  return (
    <Dialog open={isOpen} onClose={onClose} labelledBy="auth-title" className="auth">
      <div className="a-top">
        <div className="seg" role="group" aria-label="Sign in or create an account" hidden={!tab}>
          <button type="button" aria-pressed={tab === 'signin'} onClick={() => go('signin')}>Sign in</button>
          <button type="button" aria-pressed={tab === 'signup'} onClick={() => go('signup')}>Create account</button>
        </div>
        <button className="btn btn-quiet close" type="button" onClick={onClose}>Close</button>
      </div>

      {pane === 'signin' && (<>
        <h2 id="auth-title">Sign in</h2>
        <form className="a-form" noValidate onSubmit={(e) => submit(e, 'signin')}>
          {formError && <p className="form-err" role="alert">{formError}</p>}
          <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.email} readOnly={busy} autoFocus={!email} />
          <PasswordField id="password" label="Password" autoComplete="current-password" value={password} onChange={setPassword} error={errors.password} readOnly={busy} autoFocus={!!email} extra={forgotLink} />
          <button className="btn btn-primary submit" type="submit" aria-busy={busy} disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
        </form>
        <p className="a-foot">New to Dialectic? <button className="linkish" type="button" onClick={() => go('signup')}>Create an account</button></p>
      </>)}

      {pane === 'signup' && (<>
        <h2 id="auth-title">Create your account</h2>
        <form className="a-form" noValidate onSubmit={(e) => submit(e, 'signup')}>
          {formError && <p className="form-err" role="alert">{formError}</p>}
          <TextField id="username" label="Username" autoComplete="username" value={username} onChange={setUsername} error={errors.username} readOnly={busy} autoFocus
            hint="Opponents and the leaderboard see this. 3 to 24 letters, numbers or underscores." />
          <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.email} readOnly={busy} />
          <PasswordField id="password" label="Password" autoComplete="new-password" value={password} onChange={setPassword} error={errors.password} readOnly={busy}
            hint={`At least ${MIN_PASSWORD_LENGTH} characters.`} />
          <div className={`check${errors.terms ? ' invalid' : ''}`}>
            <input id="terms" type="checkbox" checked={agreed} disabled={busy} aria-invalid={!!errors.terms}
              aria-describedby={errors.terms ? 'terms-err' : undefined} onChange={(e) => setAgreed(e.target.checked)} />
            <label htmlFor="terms">
              I agree to the <a className="linkish" href="/terms" target="_blank" rel="noopener">Terms of Service</a> and
              the <a className="linkish" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.
            </label>
            <span className="err" id="terms-err">{errors.terms}</span>
          </div>
          <button className="btn btn-primary submit" type="submit" aria-busy={busy} disabled={busy}>{busy ? 'Creating your account' : 'Create account'}</button>
        </form>
        <p className="a-foot">Already have an account? <button className="linkish" type="button" onClick={() => go('signin')}>Sign in</button></p>
      </>)}

      {pane === 'forgot' && (<>
        <h2 id="auth-title">Reset your password</h2>
        <p className="a-lead">Enter the email you signed up with. If it has an account, we’ll send it a link to choose a new password.</p>
        <form className="a-form" noValidate onSubmit={(e) => submit(e, 'forgot')}>
          {formError && <p className="form-err" role="alert">{formError}</p>}
          <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.email} readOnly={busy} autoFocus />
          <button className="btn btn-primary submit" type="submit" aria-busy={busy} disabled={busy}>{busy ? 'Sending' : 'Send reset link'}</button>
        </form>
        <p className="a-foot"><button className="linkish" type="button" onClick={() => go('signin')}>Back to sign in</button></p>
      </>)}

      {pane === 'sent' && (<>
        <h2 id="auth-title">Check your email</h2>
        <p className="a-lead">If <b>{email.trim()}</b> has an account, a link to reset its password is on its way. It works once.</p>
        <p className="a-note">Not there? Check your spam folder, or try again in a minute.</p>
        <div className="a-acts">
          <button className="btn btn-secondary" type="button" onClick={() => go('signin')}>Back to sign in</button>
          <button className="btn btn-quiet" type="button" onClick={() => go('forgot')}>Send it again</button>
        </div>
      </>)}

      {/* Supabase gives the same answer for an address that already has an account, and sends it nothing. */}
      {pane === 'confirm' && (<>
        <h2 id="auth-title">Check your email</h2>
        <p className="a-lead">If <b>{email.trim()}</b> is new here, a link to confirm it is on its way. Open it to finish creating your account.</p>
        <p className="a-note">Not there? Check your spam folder. If you already have an account, no email will come: sign in, or reset your password.</p>
        <div className="a-acts">
          <button className="btn btn-secondary" type="button" onClick={() => go('signin')}>Sign in</button>
          <button className="btn btn-quiet" type="button" onClick={() => go('forgot')}>Reset password</button>
        </div>
      </>)}
    </Dialog>
  );
};
