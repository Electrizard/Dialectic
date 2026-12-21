import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuthDialog } from '@/components/auth/AuthDialogProvider';
import { useAccount } from '@/components/ds/account';
import { TickLoader } from '@/components/ds/TickLoader';
import { TopBar } from '@/components/ds/TopBar';
import { usePageClass } from '@/components/ds/page';
import { FIELD, useSingularity, type Horizon } from '@/components/ds/singularity';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { errorMessage } from '@/lib/debate';
import '@/styles/pages/join.css';

interface InvitePreview {
  topic: string;
  creator_side: string;
  time_limit: number;
  expires_at: string;
  creator_username: string;
  is_creator: boolean;
}

type State = 'checking' | 'valid' | 'signed-out' | 'own' | 'expired' | 'joining';

const MINUTES: Record<number, string> = { 60: 'One minute', 180: 'Three minutes', 300: 'Five minutes' };
const SIDE: Record<string, string> = { affirm: 'For', negate: 'Against' };
const LOOK: Record<State, { scale: number; disperse: number; glow: number }> = {
  checking: { scale: 0.92, disperse: -0.24, glow: 0.6 },
  valid: { scale: 1.04, disperse: 0, glow: 0.72 },
  'signed-out': { scale: 1.04, disperse: 0, glow: 0.72 },
  own: { scale: 1, disperse: -0.1, glow: 0.66 },
  expired: { scale: 0.96, disperse: 0.12, glow: 0.36 },
  joining: { scale: 0.98, disperse: -0.3, glow: 0.8 },
};

/**
 * /custom-game/:code — Invite A, An Open Seat: the proposition in the void, the inviter at the rim
 * on their side, your side waiting. Readable signed out. Accepting joins the private debate and
 * opens Match found (`/match/:id`), which lines up with the server's start like any match.
 */
export default function CustomGameJoin() {
  const { inviteCode } = useParams<{ inviteCode: string }>();
  const { user, loading: authLoading } = useAuth();
  const { profile, handleAccountBlock } = useAccount();
  const openAuth = useAuthDialog();
  const navigate = useNavigate();
  usePageClass('join');

  const [game, setGame] = useState<InvitePreview | null>(null);
  const [checked, setChecked] = useState(false);
  const [joining, setJoining] = useState(false);

  // The preview is readable signed out, so a friend can see the invite before signing in.
  // Re-read on sign-in: whether it's your own invite depends on who you are.
  useEffect(() => {
    if (authLoading || !inviteCode) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc('get_custom_game', { p_invite_code: inviteCode });
      if (cancelled) return;
      if (error) console.error('Error loading invite', error);
      setGame(data?.[0] ?? null);
      setChecked(true);
    })();
    return () => { cancelled = true; };
  }, [inviteCode, authLoading, user?.id]);

  const usable = !!game && new Date(game.expires_at) > new Date();
  const state: State = !checked || authLoading ? 'checking'
    : !usable ? 'expired'
      : joining ? 'joining'
        : !user ? 'signed-out'
          : game.is_creator ? 'own' : 'valid';

  const join = async () => {
    if (!inviteCode || joining) return;
    setJoining(true);
    try {
      const { data: debateId, error } = await supabase.rpc('join_custom_game', { p_invite_code: inviteCode });
      if (error) throw error;
      navigate(`/match/${debateId}`, { replace: true });
    } catch (error) {
      setJoining(false);
      if (handleAccountBlock(error)) return;
      toast({ title: 'You couldn’t join', description: errorMessage(error, 'Check your connection and try again.') });
    }
  };

  const link = `${window.location.host}/custom-game/${inviteCode}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/custom-game/${inviteCode}`);
      toast({ title: 'Link copied', description: 'Send it to the person you want to debate.' });
    } catch {
      toast({ title: 'The link wasn’t copied', description: 'Select it and copy it yourself.' });
    }
  };

  // The void: the singularity sized to the circle, its look following the state.
  const mainRef = useRef<HTMLElement>(null);
  const voidRef = useRef<HTMLDivElement>(null);
  const look = useRef(LOOK.checking);
  look.current = LOOK[state];
  const place = useCallback((h: Horizon | null, immediate = false) => {
    const v = voidRef.current, main = mainRef.current;
    if (!h || !v || !main) return;
    const r = v.getBoundingClientRect();
    const R = r.width / 2, y = r.top + R;
    h.setStyle({ spread: Math.min(0.2, 30 / R), glow: look.current.glow });
    h.set({ x: r.left + R, y, radius: R * look.current.scale, disperse: look.current.disperse, fade: 1 }, immediate);
    main.style.setProperty('--off', `${R * 1.42 + 24}px`);
    main.style.setProperty('--cy', `${y - main.getBoundingClientRect().top}px`);
  }, []);
  const { canvasRef, horizon } = useSingularity(FIELD, (h) => requestAnimationFrame(() => place(h, true)));
  useLayoutEffect(() => { place(horizon.current); }, [state, place, horizon]);
  useEffect(() => {
    const onResize = () => place(horizon.current, true);
    window.addEventListener('resize', onResize);
    document.fonts?.ready.then(onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [place, horizon]);

  const g = game;
  const theirSide = g ? SIDE[g.creator_side] ?? null : null;           // null: drawn at random
  const mySide = theirSide === 'For' ? 'Against' : theirSide === 'Against' ? 'For' : null;
  const minutes = g ? MINUTES[g.time_limit] ?? `${Math.round(g.time_limit / 60)} minutes` : '';
  const sides = theirSide ? '' : ' Sides are drawn when it starts.';
  const met = state === 'valid' || state === 'signed-out' || state === 'joining' || state === 'own';

  let mode: React.ReactNode = '', sub: React.ReactNode = '', act: React.ReactNode = null;
  if (state === 'checking') {
    mode = <TickLoader label="Checking the invite" />;
    sub = 'Checking the invite';
  } else if (state === 'valid') {
    mode = `${g!.creator_username} invites you to debate`;
    sub = `${minutes} each. A private debate, so it isn’t rated.${sides}`;
    act = <><button className="v-btn primary" type="button" onClick={join}>Accept and start</button><Link className="v-link" to="/dashboard">Not now</Link></>;
  } else if (state === 'signed-out') {
    mode = `${g!.creator_username} invites you to debate`;
    sub = `${minutes} each. Sign in or create an account to take the other side.`;
    act = <><button className="v-btn primary" type="button" onClick={() => openAuth('signin')}>Sign in to accept</button><button className="v-link" type="button" onClick={() => openAuth('signup')}>Create an account</button></>;
  } else if (state === 'own') {
    mode = 'This is your invite';
    sub = 'Send the link to the person you want to debate. It starts when they accept, and works for 24 hours.';
    act = <><code className="link">{link}</code><button className="v-btn" type="button" onClick={copy}>Copy link</button></>;
  } else if (state === 'expired') {
    mode = 'This invite can’t be used';
    sub = 'It has expired, someone has already accepted it, or the link is incomplete. Ask whoever sent it for a new one.';
    act = <Link className="v-btn primary" to={user ? '/dashboard' : '/'}>{user ? 'Back to the arena' : 'Go to Dialectic'}</Link>;
  } else if (state === 'joining') {
    mode = 'Opening the debate';
    sub = <TickLoader label="Opening the debate" />;
  }

  return (
    <>
      <canvas className="backdrop" aria-hidden="true" ref={canvasRef} />
      <TopBar active={null} onSignIn={() => openAuth('signin')} />
      <main className={`stage${met ? ' met' : ''}`} ref={mainRef}>
        <div className={`void ${state}`} ref={voidRef} aria-live="polite">
          <p className="v-mode">{mode}</p>
          <h1 className="v-prop">{state === 'expired' || state === 'checking' ? '' : g?.topic}</h1>
          <p className="v-sub">{sub}</p>
          {act && <div className="v-act">{act}</div>}
        </div>
        <div className={`rim me ${mySide === 'Against' ? 'against' : 'for'}`}>
          <span className="rim-side">{mySide ?? 'Either side'}</span>
          <span className="rim-name">{state === 'own' ? 'Open' : 'You'}</span>
          <span className="rim-elo">
            {state === 'own' ? 'Whoever accepts' : state === 'signed-out' ? 'once you sign in' : profile ? `${profile.username}, ${profile.elo_rating}` : ''}
          </span>
        </div>
        <div className={`rim opp ${theirSide === 'Against' ? 'against' : 'for'}`}>
          <span className="rim-side">{theirSide ?? 'Either side'}</span>
          <span className="rim-name">{state === 'own' ? 'You' : g?.creator_username ?? ''}</span>
          {/* The preview has no rating for the inviter; an empty line keeps the two rims level. */}
          <span className="rim-elo">{state === 'own' && profile ? `${profile.username}, ${profile.elo_rating}` : '\u00a0'}</span>
        </div>
      </main>
    </>
  );
}
