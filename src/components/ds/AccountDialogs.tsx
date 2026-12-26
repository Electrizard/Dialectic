import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog } from './Dialog';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { CONSENT_DISCLOSURE, SUPPORT_EMAIL, type AccountState } from '@/lib/legal';

const DocLinks = () => (
  <>
    the <a className="linkish" href="/terms" target="_blank" rel="noopener">Terms of Service</a> and
    the <a className="linkish" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>
  </>
);

/**
 * Before Stripe Checkout opens: the price, the renewal and how to cancel, in
 * the words create-checkout stores with the session (src/lib/legal.ts). Every
 * Premium button goes through this dialog (AccountProvider.startCheckout).
 */
export function CheckoutConsentDialog({ open, onClose, onAgree }: { open: boolean; onClose: () => void; onAgree: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const close = () => { setAgreed(false); onClose(); };
  return (
    <Dialog open={open} onClose={close} labelledBy="consent-title" className="consent">
      <h2 id="consent-title">Unlimited debates</h2>
      <p className="consent-terms">{CONSENT_DISCLOSURE}</p>
      <p className="consent-more">The full rules are in section 8 of <DocLinks />. Payment is handled by Stripe.</p>
      <div className="check">
        <input id="consent-box" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <label htmlFor="consent-box">
          I agree to these subscription terms and the automatic monthly charge. If I’m under 18, a parent or guardian has agreed too.
        </label>
      </div>
      <div className="acts">
        <button className="btn btn-primary" type="button" disabled={!agreed} onClick={() => { setAgreed(false); onAgree(); }}>
          Continue to payment
        </button>
        <button className="btn btn-quiet" type="button" onClick={close}>Not now</button>
      </div>
    </Dialog>
  );
}

/**
 * Shown when the current Terms or Privacy Policy haven't been accepted by this
 * account (a new version, or an account from before acceptance was recorded).
 * It can't be dismissed: the only ways on are accepting or signing out. The
 * server refuses new debates and purchases until then anyway.
 */
export function LegalGateDialog({ state, onAccepted }: { state: AccountState; onAccepted: () => void }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const accept = async () => {
    if (!state.terms_version || !state.privacy_version) return;
    setBusy(true);
    const { error } = await supabase.rpc('accept_legal_documents', {
      p_terms_version: state.terms_version, p_privacy_version: state.privacy_version,
    });
    setBusy(false);
    if (error && error.hint !== 'legal_version_changed') {
      toast({ title: 'That didn’t go through', description: 'Check your connection and try again.' });
      return;
    }
    // A newer version appeared meanwhile: reloading the state shows it.
    onAccepted();
  };
  return (
    <Dialog open onClose={() => { /* must choose */ }} labelledBy="gate-title" className="consent">
      <h2 id="gate-title">Our terms have changed</h2>
      <p>To keep playing, please read and accept <DocLinks />. They explain the rules of play, how Premium and refunds work, and what we do with your information.</p>
      <p className="consent-more">If you don’t agree, you can sign out and stop using Dialectic. You can still delete your account from the account page.</p>
      <div className="acts">
        <button className="btn btn-primary" type="button" aria-busy={busy} disabled={busy} onClick={accept}>I accept</button>
        <button className="btn btn-quiet" type="button" onClick={() => navigate('/account')}>Account page</button>
        <button className="btn btn-quiet" type="button" onClick={async () => { await signOut(); navigate('/', { replace: true }); }}>Sign out</button>
      </div>
    </Dialog>
  );
}

const AGE_FLAG = 'dialectic:age-check';
/** record_age_check's error code when this state's law needs an answer. */
const NEEDS_ANSWER = '22023';

async function recordAge(isAdult: boolean | null) {
  const res = await fetch('/api/region');
  const { token } = await res.json();
  if (!res.ok || !token) throw new Error('no region token');
  // The generated type leaves out that null means "not asked yet".
  return supabase.rpc('record_age_check', { p_region_token: token, p_is_adult: isAdult as boolean });
}

/**
 * The age question, asked only where the law requires one (states listed in
 * public.age_check_states; none by default). The server checks the location
 * through a signed token from /api/region; the answer is stored without the
 * age. The server is first asked without an answer, so that players elsewhere
 * pass without seeing a question. A "no" is remembered in this browser (Privacy Policy, "What stays in
 * your browser"), so the question can't simply be answered again.
 */
export function AgeCheckDialog({ onDone }: { onDone: () => void }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'checking' | 'ask' | 'failed'>('checking');
  let answeredNo = false;
  try { answeredNo = localStorage.getItem(AGE_FLAG) === 'under-18'; } catch { /* storage blocked */ }

  const check = useCallback(async () => {
    setBusy(true);
    try {
      const { error } = await recordAge(null);
      if (!error) onDone();
      else if (error.code === NEEDS_ANSWER) setStep('ask');
      else throw error;
    } catch {
      setStep('failed');
    } finally {
      setBusy(false);
    }
  }, [onDone]);
  useEffect(() => { void check(); }, [check]);

  const answer = async (isAdult: boolean) => {
    setBusy(true);
    try {
      const { error } = await recordAge(isAdult);
      if (error) throw error;
      if (!isAdult) { try { localStorage.setItem(AGE_FLAG, 'under-18'); } catch { /* ignore */ } }
      onDone();
    } catch {
      toast({ title: 'We couldn’t check that', description: 'Try again in a moment.' });
    } finally {
      setBusy(false);
    }
  };
  const leave = async () => { await signOut(); navigate('/', { replace: true }); };

  if (step === 'checking') return null;
  if (step === 'failed') return (
    <Dialog open onClose={() => { /* must choose */ }} labelledBy="age-title" className="consent">
      <h2 id="age-title">We couldn’t check your location</h2>
      <p>Some states have age rules, so we need to know roughly where you’re connecting from before you play. We don’t keep your location.</p>
      <div className="acts">
        <button className="btn btn-primary" type="button" aria-busy={busy} disabled={busy} onClick={check}>Try again</button>
        <button className="btn btn-quiet" type="button" onClick={leave}>Sign out</button>
      </div>
    </Dialog>
  );
  return (
    <Dialog open onClose={() => { /* must choose */ }} labelledBy="age-title" className="consent">
      <h2 id="age-title">One question first</h2>
      {answeredNo ? (
        <>
          <p>This browser answered that its player is under 18. In your state, Dialectic can only accept adults. If that answer was a mistake, email <a className="linkish" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
          <div className="acts"><button className="btn btn-quiet" type="button" onClick={leave}>Sign out</button></div>
        </>
      ) : (
        <>
          <p>The law in your state requires us to ask: are you 18 or older? We keep only your answer and your state, not your age.</p>
          <div className="acts">
            <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => answer(true)}>Yes, I’m 18 or older</button>
            <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => answer(false)}>No</button>
            <button className="btn btn-quiet" type="button" onClick={leave}>Sign out</button>
          </div>
        </>
      )}
    </Dialog>
  );
}
