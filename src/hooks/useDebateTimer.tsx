import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

interface UseDebateTimerProps {
  debateId: string;
  player1Id: string;
  player2Id: string;
  currentTurn: string;
  player1TimeRemaining: number;
  player2TimeRemaining: number;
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
  status,
  userId,
  onTimeUp
}: UseDebateTimerProps) => {
  const [localP1Time, setLocalP1Time] = useState(player1TimeRemaining);
  const [localP2Time, setLocalP2Time] = useState(player2TimeRemaining);
  const [lastUpdate, setLastUpdate] = useState(Date.now());

  // Sync with props when they change
  useEffect(() => {
    setLocalP1Time(player1TimeRemaining);
    setLocalP2Time(player2TimeRemaining);
    setLastUpdate(Date.now());
  }, [player1TimeRemaining, player2TimeRemaining]);

  const updateTimerInDatabase = useCallback(async (p1Time: number, p2Time: number) => {
    try {
      await supabase
        .from('debates')
        .update({
          player1_time_remaining: Math.max(0, p1Time),
          player2_time_remaining: Math.max(0, p2Time),
          updated_at: new Date().toISOString()
        })
        .eq('id', debateId);
    } catch (error) {
      console.error('Error updating timer:', error);
    }
  }, [debateId]);

  useEffect(() => {
    if (status !== 'active') return;

    const interval = setInterval(() => {
      const now = Date.now();
      const timeDelta = Math.floor((now - lastUpdate) / 1000);
      
      if (timeDelta >= 1) {
        setLastUpdate(now);
        
        if (currentTurn === player1Id) {
          setLocalP1Time(prev => {
            const newTime = Math.max(0, prev - timeDelta);
            if (newTime === 0 && prev > 0) {
              onTimeUp(player1Id);
            }
            return newTime;
          });
        } else if (currentTurn === player2Id) {
          setLocalP2Time(prev => {
            const newTime = Math.max(0, prev - timeDelta);
            if (newTime === 0 && prev > 0) {
              onTimeUp(player2Id);
            }
            return newTime;
          });
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [status, currentTurn, player1Id, player2Id, lastUpdate, onTimeUp]);

  // Update database every 5 seconds
  useEffect(() => {
    if (status !== 'active') return;

    const dbUpdateInterval = setInterval(() => {
      updateTimerInDatabase(localP1Time, localP2Time);
    }, 5000);

    return () => clearInterval(dbUpdateInterval);
  }, [status, localP1Time, localP2Time, updateTimerInDatabase]);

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