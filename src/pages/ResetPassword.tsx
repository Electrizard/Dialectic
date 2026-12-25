import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PageSpinner } from '@/components/RequireAuth';
import { useAuthDialog } from '@/components/auth/AuthDialogProvider';
import { PasswordField } from '@/components/ds/Field';
import { Brand, TopBar } from '@/components/ds/TopBar';
import { usePageClass } from '@/components/ds/page';
import { FIELD, useSingularity, type Horizon } from '@/components/ds/singularity';
import { useAccount } from '@/components/ds/account';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { authRedirectError, MIN_PASSWORD_LENGTH } from '@/lib/authRedirect';
import '@/styles/pages/reset.css';

/**
 * Password reset A, A Narrow Column. The landing page of the reset email: Supabase signs the user
 * in from the link (a recovery session) and they choose a new password here. Signed in from the
 * account menu, the same page changes the password, under the usual top bar.
 */
export default function ResetPassword() {
  usePageClass('reset');
  const { user, loading, updatePassword, emailLink } = useAuth();
  const { profile } = useAccount();
  const openAuth = useAuthDialog();
  // Read once: the auth client may clear the URL after reading it.
  const [urlError] = useState(() => authRedirectError(window.location.hash, window.location.search));
  const linkError = emailLink?.problem ?? urlError;
  const [oldLink] = useState(() => /type=recovery|access_token|[?&]code=/.test(window.location.hash + window.location.search));
  const fromLink = emailLink ? emailLink.type === 'recovery' && !emailLink.problem : oldLink;
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [errors, setErrors] = useState<{ pw1?: string; pw2?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  // A still, distant singularity above the column; a changed password brightens the ring.
  const mark = useRef<HTMLDivElement>(null);
  const place = useCallback((h: Horizon | null, lit: boolean, immediate = true) => {
    const el = mark.current;
    if (!h || !el) return;
    const r = el.getBoundingClientRect();
    h.setStyle({ spread: 0.2, glow: lit ? 0.85 : 0.55 });
    h.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: r.width / 2, fade: 1 }, immediate);
  }, []);
  const { canvasRef, horizon } = useSingularity({ ...FIELD, glow: 0.55, dust: 0.16, speed: 0.25 });
  useEffect(() => {
    const again = () => place(horizon.current, done);
    requestAnimationFrame(() => place(horizon.current, done, false));
    window.addEventListener('resize', again);
    window.addEventListener('scroll', again, { passive: true });
    document.fonts?.ready.then(again);
    return () => { window.removeEventListener('resize', again); window.removeEventListener('scroll', again); };
  }, [horizon, place, done, loading, user]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = {
      pw1: pw1.length < MIN_PASSWORD_LENGTH ? `Use at least ${MIN_PASSWORD_LENGTH} characters.` : undefined,
      pw2: pw1.length >= MIN_PASSWORD_LENGTH && pw1 !== pw2 ? 'The two passwords don’t match.' : undefined,
    };
    setErrors(next);
    if (next.pw1 || next.pw2) return;
    setSaving(true);
    const { error } = await updatePassword(pw1);
    setSaving(false);
    if (error) { setErrors({ form: error.message }); return; }
    if (!fromLink) toast({ title: 'Password changed' });
    setDone(true);
  };

  if (loading) return <PageSpinner />;

  const changing = !!user && !fromLink;
  const top = changing ? <TopBar /> : <header className="top out"><Brand to={user ? '/dashboard' : '/'} /><span /><span /></header>;

  let body;
  if (done) {
    body = (<>
      <h1>Password changed</h1>
      <p className="lead">Use it the next time you sign in.</p>
      <div className="acts"><Link className="btn btn-primary" to="/dashboard">Go to the arena</Link></div>
    </>);
  } else if (!user) {
    body = (<>
      <h1>This link no longer works</h1>
      <p className="lead">{linkError ?? 'Reset links work once, and only the newest one counts.'} Ask for another and open the latest email.</p>
      <div className="acts">
        <button className="btn btn-primary" type="button" onClick={() => openAuth('forgot')}>Send a new link</button>
        <button className="btn btn-quiet" type="button" onClick={() => openAuth('signin')}>Sign in</button>
      </div>
    </>);
  } else {
    body = (<>
      <h1>{changing ? 'Change your password' : 'Choose a new password'}</h1>
      <p className="lead">
        {changing
          ? <>{linkError && `${linkError} `}You’re signed in as <b>{profile?.username ?? user.email}</b>. Other devices stay signed in.</>
          : <>For <b>{user.email}</b>. You’ll be signed in when it’s saved.</>}
      </p>
      <form id="form" noValidate onSubmit={submit}>
        {errors.form && <p className="form-err" role="alert">{errors.form}</p>}
        <PasswordField id="pw1" label="New password" autoComplete="new-password" value={pw1} onChange={setPw1} error={errors.pw1}
          hint={`At least ${MIN_PASSWORD_LENGTH} characters.`} readOnly={saving} autoFocus />
        <PasswordField id="pw2" label="Confirm new password" autoComplete="new-password" value={pw2} onChange={setPw2} error={errors.pw2} readOnly={saving} />
        <button className="btn btn-primary" type="submit" aria-busy={saving} disabled={saving}>
          {saving ? 'Saving' : changing ? 'Change password' : 'Save new password'}
        </button>
      </form>
      {changing && <p className="back"><Link className="linkish" to="/dashboard">Back to the arena</Link></p>}
    </>);
  }

  return (
    <>
      <canvas className="backdrop" ref={canvasRef} aria-hidden="true" />
      {top}
      <main className="col">
        <div className="mark" ref={mark} aria-hidden="true" />
        <div id="body" aria-live="polite">{body}</div>
      </main>
    </>
  );
}
