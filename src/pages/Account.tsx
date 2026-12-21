import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { functionErrorBody, useAccount } from '@/components/ds/account';
import { Dialog } from '@/components/ds/Dialog';
import { PasswordField } from '@/components/ds/Field';
import { SiteFooter } from '@/components/ds/SiteFooter';
import { TickLoader } from '@/components/ds/TickLoader';
import { TopBar } from '@/components/ds/TopBar';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

interface Blocked { user_id: string; username: string; blocked_at: string }

/**
 * /account: the plan and how to cancel it, the documents, blocked players and
 * closing the account (Terms sections 8 and 11, Privacy Policy). Reachable
 * even while the acceptance gate is up, so a player who won't accept new terms
 * can still leave.
 */
export default function Account() {
  const { user } = useAuth();
  const { profile, accountState, restriction, startCheckout, openPortal } = useAccount();
  const premium = !!profile?.is_premium;
  const closing = !!accountState?.deletion_requested_at;

  return (
    <>
      <TopBar />
      <main className="pg account-pg">
        <div className="pg-head">
          <h1>Account</h1>
          <p>{profile ? <>Signed in as <b>{profile.username}</b>{user?.email ? <> ({user.email})</> : null}.</> : '\u00a0'}</p>
        </div>

        {restriction && <p className="form-err acct-note" role="status">{restriction}</p>}

        <section className="acct-sec" aria-labelledby="plan-h">
          <h2 id="plan-h">Plan</h2>
          {premium ? (
            <>
              <p>You have <b>unlimited debates</b> (Premium, $15 a month).</p>
              <p className="acct-sub">Change your card, see receipts or cancel on Stripe. If you cancel, you keep unlimited debates until the end of the month you’ve paid for, and nothing more is charged.</p>
              <div className="acts"><button className="btn btn-secondary" type="button" onClick={openPortal}>Manage or cancel subscription</button></div>
            </>
          ) : (
            <>
              <p>Free: five ranked debates a day, and private debates whenever you like.</p>
              {!closing && <div className="acts"><button className="btn btn-secondary" type="button" onClick={startCheckout}>Get unlimited debates</button></div>}
              <p className="acct-sub">Had Premium before? <button className="linkish" type="button" onClick={openPortal}>See past receipts on Stripe</button>.</p>
            </>
          )}
        </section>

        <section className="acct-sec" aria-labelledby="docs-h">
          <h2 id="docs-h">Your agreement</h2>
          <p>
            <Link className="linkish" to="/terms">Terms of Service</Link> and <Link className="linkish" to="/privacy">Privacy Policy</Link>
            {accountState?.terms_version && !accountState.needs_acceptance && <> (you accepted version {accountState.terms_version})</>}.
          </p>
          <p className="acct-sub">To get a copy of your information, correct it, or ask about anything else in the Privacy Policy, email us at the address it gives. Your password can be changed <Link className="linkish" to="/reset-password">here</Link>.</p>
        </section>

        <BlockedPlayers />

        <section className="acct-sec" aria-labelledby="close-h">
          <h2 id="close-h">Close your account</h2>
          {closing ? (
            <p>Your account is being closed. It finishes when your last debate ends; you’ll be signed out then.</p>
          ) : (
            <CloseAccount premium={premium} />
          )}
        </section>
      </main>
      <SiteFooter signedIn />
    </>
  );
}

function BlockedPlayers() {
  const [list, setList] = useState<Blocked[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.rpc('get_my_blocks');
    if (error) setFailed(true);
    else setList(data as Blocked[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const unblock = async (b: Blocked) => {
    const { error } = await supabase.rpc('unblock_player', { p_user_id: b.user_id });
    if (error) { toast({ title: 'That didn’t go through', description: 'Try again in a moment.' }); return; }
    toast({ title: `${b.username} is unblocked` });
    load();
  };

  return (
    <section className="acct-sec" aria-labelledby="blocks-h">
      <h2 id="blocks-h">Blocked players</h2>
      <p className="acct-sub">You’re never matched with a player you’ve blocked, and they can’t join your private debates. They aren’t told.</p>
      {failed ? (
        <p>Your blocked players didn’t load. <button className="linkish" type="button" onClick={load}>Try again</button></p>
      ) : !list ? (
        <TickLoader label="Loading blocked players" />
      ) : list.length === 0 ? (
        <p>You haven’t blocked anyone. You can block an opponent from a debate’s result or judgment.</p>
      ) : (
        <ul className="acct-list">
          {list.map((b) => (
            <li key={b.user_id}>
              <span>{b.username}</span>
              <button className="btn btn-quiet" type="button" onClick={() => unblock(b)}>Unblock</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CloseAccount({ premium }: { premium: boolean }) {
  const { signOut } = useAuth();
  const { refreshAccountState, refreshProfile } = useAccount();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) { setError('Enter your password to confirm.'); return; }
    setBusy(true);
    setError(null);
    const { data, error: fnError } = await supabase.functions.invoke('delete-account', { body: { password } });
    setBusy(false);
    if (fnError) {
      const body = await functionErrorBody(fnError);
      setError(body.code === 'wrong_password' ? 'That password isn’t right.' : body.error ?? 'Something went wrong. Try again in a moment.');
      return;
    }
    setOpen(false);
    setPassword('');
    if (data?.status === 'completed') {
      await signOut();
      navigate('/', { replace: true });
      toast({ title: 'Your account is closed', description: 'Thanks for debating.' });
      return;
    }
    await Promise.all([refreshAccountState(), refreshProfile()]);
    toast({
      title: data?.status === 'waiting_for_debate' ? 'Your account will close after your debate' : 'Your request is recorded',
      description: data?.message ?? 'You can’t start new debates now. We finish closing it when your current debate ends.',
    });
  };

  return (
    <>
      <p>Closing your account deletes your email, sign-in and blocks. Your username in past debates becomes a neutral name; the debates stay, because they belong to your opponents too. Ratings aren’t recalculated.</p>
      {premium && <p className="acct-sub">Your subscription is canceled at once and the rest of the month isn’t refunded. To use the time you’ve paid for, cancel your subscription first and close your account when it ends.</p>}
      <div className="acts"><button className="btn btn-danger" type="button" onClick={() => { setError(null); setOpen(true); }}>Close my account</button></div>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} labelledBy="close-title">
        <h2 id="close-title">Close your account?</h2>
        <p>This can’t be undone. {premium ? 'Premium ends now and nothing more is charged. ' : ''}If you’re in a debate, we finish closing the account when it ends.</p>
        <form className="a-form" noValidate onSubmit={submit}>
          {error && <p className="form-err" role="alert">{error}</p>}
          <PasswordField id="close-password" label="Your password" autoComplete="current-password" value={password} onChange={setPassword} readOnly={busy} autoFocus />
          <div className="acts">
            <button className="btn btn-danger" type="submit" aria-busy={busy} disabled={busy}>{busy ? 'Closing your account' : 'Close my account'}</button>
            <button className="btn btn-quiet" type="button" disabled={busy} onClick={() => setOpen(false)}>Keep it</button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
