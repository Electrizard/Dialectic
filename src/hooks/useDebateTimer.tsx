import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

interface UseDebateTimerProps {
  debateId: string;
  player1Id: string;
  player2Id: string;
  currentTurn: string;
  player1TimeRemaining: number;
  player2TimeRemaining: number;
  turnStartedAt: string | null;
  status: string;
  userId: string;
  onTimeUp: (playerId: string) => void;
}

export const useDebateTimer = ({
  debateId,
  player1Id,
  player2Id,
  currentTurn,
  player1TimeRemaining,
  player2TimeRemaining,
  turnStartedAt,
  status,
  userId,
  onTimeUp
}: UseDebateTimerProps) => {
  const [localP1Time, setLocalP1Time] = useState(player1TimeRemaining);
  const [localP2Time, setLocalP2Time] = useState(player2TimeRemaining);

  // Calculate current time remaining based on server turn start time
  const calculateCurrentTime = useCallback(() => {
    if (status !== 'active') {
      return { p1Time: player1TimeRemaining, p2Time: player2TimeRemaining };
    }

    // If no turn_started_at is set, start the timer automatically after 15 seconds from now
    if (!turnStartedAt) {
      // For waiting debates, don't count down yet
      return { p1Time: player1TimeRemaining, p2Time: player2TimeRemaining };
    }

    const turnStart = new Date(turnStartedAt).getTime();
    const now = Date.now();
    const elapsedSeconds = Math.floor((now - turnStart) / 1000);

    if (currentTurn === player1Id) {
      const remainingTime = Math.max(0, player1TimeRemaining - elapsedSeconds);
      return { p1Time: remainingTime, p2Time: player2TimeRemaining };
    } else if (currentTurn === player2Id) {
      const remainingTime = Math.max(0, player2TimeRemaining - elapsedSeconds);
      return { p1Time: player1TimeRemaining, p2Time: remainingTime };
    }

    return { p1Time: player1TimeRemaining, p2Time: player2TimeRemaining };
  }, [currentTurn, player1Id, player2Id, player1TimeRemaining, player2TimeRemaining, turnStartedAt, status]);

  // Update server timer state
  const updateServerTimer = useCallback(async () => {
    if (!turnStartedAt || status !== 'active') return;

    const { p1Time, p2Time } = calculateCurrentTime();
    
    try {
      await supabase
        .from('debates')
        .update({
          player1_time_remaining: p1Time,
          player2_time_remaining: p2Time,
          updated_at: new Date().toISOString()
        })
        .eq('id', debateId);
    } catch (error) {
      console.error('Error updating server timer:', error);
    }
  }, [debateId, calculateCurrentTime, turnStartedAt, status]);

  // Update local time display every second
  useEffect(() => {
    if (status !== 'active') return;

    const interval = setInterval(() => {
      const { p1Time, p2Time } = calculateCurrentTime();
      
      // Check for time up
      if (currentTurn === player1Id && p1Time === 0 && localP1Time > 0) {
        onTimeUp(player1Id);
      } else if (currentTurn === player2Id && p2Time === 0 && localP2Time > 0) {
        onTimeUp(player2Id);
      }
      
      setLocalP1Time(p1Time);
      setLocalP2Time(p2Time);
    }, 1000);

    return () => clearInterval(interval);
  }, [status, calculateCurrentTime, currentTurn, player1Id, player2Id, localP1Time, localP2Time, onTimeUp]);

  // Remove server sync during active turns to prevent timer skipping
  // The server time is updated only when turns change, not continuously

  // Update local times when props change
  useEffect(() => {
    const { p1Time, p2Time } = calculateCurrentTime();
    setLocalP1Time(p1Time);
    setLocalP2Time(p2Time);
  }, [calculateCurrentTime]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return {
    player1Time: localP1Time,
    player2Time: localP2Time,
    formatTime,
    isMyTurn: currentTurn === userId,
    currentPlayerTime: currentTurn === player1Id ? localP1Time : localP2Time
  };
};