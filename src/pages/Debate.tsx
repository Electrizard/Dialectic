import { useEffect, useLayoutEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Cover, ReloadButton } from '@/components/ds/Cover';
import { TopBar } from '@/components/ds/TopBar';
import { usePageClass } from '@/components/ds/page';
import { useAuth } from '@/hooks/useAuth';
import { useDebateRoom } from '@/hooks/useDebateRoom';
import { markNotesEnded, notesKey } from '@/lib/notes';
import { DebateNotOpen } from './NotFound';
import { Room } from './debate/Room';
import { DebateResult } from './debate/LegacyResult';
import '@/styles/pages/room.css';

/**
 * /debate/:id — the debate room while the debate runs (Room F), then its result. Arriving from
 * Match found (?enter), the room opens out of the black.
 */
export default function Debate() {
  const { debateId } = useParams<{ debateId: string }>();
  const { user } = useAuth();
  const userId = user!.id; // RequireAuth guarantees a user.
  const navigate = useNavigate();
  const room = useDebateRoom(debateId!, userId);
  const { loading, loadFailed, debate, outcome } = room;
  const active = outcome?.kind === 'active';
  usePageClass(active ? 'room' : 'result');

  // Once it's over, this debate's private notes are kept for 7 more days, then swept.
  const over = !!outcome && !active;
  useEffect(() => { if (over) markNotesEnded(window.localStorage, notesKey(userId, debateId!)); }, [over, userId, debateId]);

  // From Match found: start in black, before the first paint, and drop ?enter from the address.
  const [entering] = useState(() => new URLSearchParams(window.location.search).has('enter'));
  useLayoutEffect(() => {
    if (!entering) return;
    document.documentElement.classList.add('entering');
    navigate({ search: '' }, { replace: true });
  }, [entering, navigate]);

  if (loading) return (<><TopBar active={null} /><Cover loading title="Opening the debate" /></>);
  if (loadFailed) {
    return (
      <>
        <TopBar active={null} />
        <Cover title="The debate didn’t load." text="It is still running, and so is the clock of whoever’s turn it is. Reload to get back to it.">
          <ReloadButton />
          <a className="btn btn-secondary" href="/dashboard">Back to the arena</a>
        </Cover>
      </>
    );
  }
  if (!debate || !outcome) return <DebateNotOpen />;
  if (active) return <Room room={room} userId={userId} debateId={debateId!} />;

  const { profiles } = room;
  const opponentId = debate.player1_id === userId ? debate.player2_id : debate.player1_id;
  const me = profiles[userId];
  return (
    <DebateResult
      debate={debate}
      outcome={outcome}
      opponentName={profiles[opponentId]?.username}
      player1Name={profiles[debate.player1_id]?.username}
      player2Name={profiles[debate.player2_id]?.username}
      eloChange={room.startingElo !== null && me ? me.elo_rating - room.startingElo : null}
      onViewJudgment={() => navigate(`/judgment/${debate.id}`)}
      onDashboard={() => navigate('/dashboard')}
    />
  );
}
