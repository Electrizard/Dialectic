import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth';
import { supabase } from '@/integrations/supabase/client';

export const useDebateStatus = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) return;

    const checkActiveDebate = async () => {
      try {
        const { data: activeDebates } = await supabase
          .from('debates')
          .select('id, status')
          .in('status', ['active', 'waiting'])
          .or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`)
          .limit(1);

        if (activeDebates && activeDebates.length > 0) {
          const currentPath = window.location.pathname;
          const debateId = activeDebates[0].id;
          
          // Only redirect if not already on the debate page
          if (!currentPath.includes(`/debate/${debateId}`)) {
            navigate(`/debate/${debateId}`, { replace: true });
          }
        }
      } catch (error) {
        console.error('Error checking active debates:', error);
      }
    };

    // Check immediately
    checkActiveDebate();

    // Check every 10 seconds
    const interval = setInterval(checkActiveDebate, 10000);

    return () => clearInterval(interval);
  }, [user, navigate]);
};