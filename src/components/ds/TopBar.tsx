import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { initialsOf, useAccount } from './account';
import { Menu } from './Menu';
import { TickLoader } from './TickLoader';

export function BrandMark() {
  return (
    <img className="brand-mark" src="/brand-mark.png" alt="" width={30} height={30} />
  );
}

export function Brand({ to }: { to: string }) {
  return (
    <Link className="brand" to={to} aria-label={to === '/' ? 'Dialectic home' : 'Dialectic: back to the arena'}>
      <BrandMark /><span>Dialectic</span>
    </Link>
  );
}

type Tab = 'arena' | 'leaderboard' | 'history';
const TABS: { id: Tab; label: string; to: string }[] = [
  { id: 'arena', label: 'Arena', to: '/dashboard' },
  { id: 'leaderboard', label: 'Leaderboard', to: '/leaderboard' },
  { id: 'history', label: 'History', to: '/history' },
];

/**
 * The top bar. Signed in: brand, the three tabs, "Get unlimited debates" on the free plan and the
 * account menu. Signed out: brand and Sign in (onSignIn), with the middle column left empty.
 */
export function TopBar({ active = null, onSignIn }: { active?: Tab | null; onSignIn?: () => void }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  if (!user) {
    return (
      <header className="top">
        <Brand to="/" />
        <span />
        <div className="account">
          {onSignIn && <button className="btn btn-quiet" type="button" onClick={onSignIn}>Sign in</button>}
        </div>
      </header>
    );
  }
  return <SignedInBar active={active} onSignOut={async () => { await signOut(); navigate('/', { replace: true }); }} />;
}

function SignedInBar({ active, onSignOut }: { active: Tab | null; onSignOut: () => void }) {
  const { profile, notice, restriction, startCheckout, openPortal, confirmCheckout } = useAccount();
  const navigate = useNavigate();
  const premium = !!profile?.is_premium;
  return (
    <>
      <header className="top">
        <Brand to="/dashboard" />
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <Link key={t.id} to={t.to} aria-current={active === t.id ? 'page' : undefined}>{t.label}</Link>
          ))}
        </nav>
        <div className="account">
          {profile && !premium && (
            <a className="upgrade" href="#upgrade" onClick={(e) => { e.preventDefault(); startCheckout(); }}>Get unlimited debates</a>
          )}
          <Menu
            buttonClass="avatar"
            buttonLabel={`Account menu${profile ? ` for ${profile.username}` : ''}`}
            heading={profile?.username}
            items={[
              { label: 'Account', note: 'Plan, blocked players, delete account', action: () => navigate('/account') },
              { label: 'Change password', action: () => navigate('/reset-password') },
              premium
                ? { label: 'Manage subscription', note: 'Change or cancel, on Stripe', action: openPortal }
                : { label: 'Get unlimited debates', note: '$15 a month', action: startCheckout },
              'sep',
              { label: 'Sign out', action: onSignOut },
            ]}
          >
            {initialsOf(profile?.username)}
          </Menu>
        </div>
      </header>
      {!notice && restriction && <p className="notice restricted" role="status"><span>{restriction}</span></p>}
      {notice && (
        <p className="notice" role="status">
          {notice.busy && <TickLoader label={notice.text} />}
          <span>{notice.text}</span>
          {!notice.busy && notice.recheck && (
            <button className="btn btn-quiet" type="button" onClick={() => confirmCheckout()}>Check again</button>
          )}
        </p>
      )}
    </>
  );
}
