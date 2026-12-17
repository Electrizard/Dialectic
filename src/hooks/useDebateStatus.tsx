import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth';
import { supabase } from '@/integrations/supabase/client';

/**
 * Sends the player to their running debate, e.g. when a friend joins their custom game.
 * With onActive, that runs with the debate's ID instead of navigating.
 */
export const useDebateStatus = (onActive?: (debateId: string) => void) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const handler = useRef(onActive);
  handler.current = onActive;

  useEffect(() => {
    if (!user) return;

    let gone = false;
    const checkActiveDebate = async () => {
      const { data, error } = await supabase
        .from('debates')
        .select('id')
        .in('status', ['active', 'waiting'])
        .or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`)
        .limit(1);
      if (gone) return;
      if (error) console.error('Error checking active debates:', error);
      else if (data.length) {
        if (handler.current) handler.current(data[0].id);
        // Match found first: it goes straight on to the room if the debate has already begun.
        else navigate(`/match/${data[0].id}`, { replace: true });
      }
    };

    checkActiveDebate();
    const interval = setInterval(checkActiveDebate, 10000);
    // Realtime only delivers rows this player can read, i.e. their own debates.
    const channel = supabase
      .channel(`new-debates-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'debates' }, checkActiveDebate)
      .subscribe();

    return () => {
      gone = true;
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [user, navigate]);
};
