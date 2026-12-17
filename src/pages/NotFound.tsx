import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/components/auth/AuthDialogProvider';
import { LostFrame } from '@/components/ds/LostFrame';
import { TopBar } from '@/components/ds/TopBar';

/** Not found A, Nothing Here: the whole singularity and one sentence. */
export default function NotFound() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const openAuth = useAuthDialog();
  return (
    <LostFrame top={<TopBar onSignIn={() => openAuth('signin')} />}>
      <h1>There’s no page at this address.</h1>
      <span className="path" title={pathname}>{pathname}</span>
      <p>Check the link for a typo, or start again from {user ? 'the arena' : 'the homepage'}.</p>
      <div className="acts">
        <Link className="btn btn-primary" to={user ? '/dashboard' : '/'}>{user ? 'Back to the arena' : 'Go to the homepage'}</Link>
      </div>
    </LostFrame>
  );
}

/** A debate that doesn't exist or isn't the player's (Not found A's third state). */
export function DebateNotOpen() {
  return (
    <LostFrame top={<TopBar />}>
      <h1>This debate isn’t open to you.</h1>
      <p>It may have been aborted before it started, or it belongs to other players. Finished debates you played are in your history.</p>
      <div className="acts">
        <Link className="btn btn-primary" to="/dashboard">Back to the arena</Link>
        <Link className="btn btn-secondary" to="/history">Open your history</Link>
      </div>
    </LostFrame>
  );
}
