import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log('Starting auto-abort check');

    // Find all active debates
    const { data: debates, error: debatesError } = await supabaseClient
      .from('debates')
      .select('*')
      .eq('status', 'active');

    if (debatesError) throw debatesError;

    if (!debates || debates.length === 0) {
      console.log('No active debates found');
      return new Response(
        JSON.stringify({ success: true, message: 'No active debates to check' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Checking ${debates.length} active debates for auto-abort`);

    for (const debate of debates) {
      // Skip if game hasn't started yet (no turn_started_at or current_turn)
      if (!debate.turn_started_at || !debate.current_turn) {
        continue;
      }

      // Get all messages for this debate
      const { data: allMessages, error: messagesError } = await supabaseClient
        .from('debate_messages')
        .select('*')
        .eq('debate_id', debate.id)
        .order('created_at', { ascending: true });

      if (messagesError) {
        console.error(`Error fetching messages for debate ${debate.id}:`, messagesError);
        continue;
      }

      // Check if the current player has made any moves
      const currentPlayerMessages = allMessages?.filter(m => m.user_id === debate.current_turn) || [];
      const currentPlayerHasMoved = currentPlayerMessages.length > 0;

      // If the current player has already moved, no auto-abort needed
      if (currentPlayerHasMoved) {
        continue;
      }

      // Calculate elapsed time since turn started
      const turnStarted = new Date(debate.turn_started_at).getTime();
      const now = Date.now();
      const elapsedMs = now - turnStarted;

      // Determine current player's time and identity
      const isPlayer1Turn = debate.current_turn === debate.player1_id;
      const currentPlayerTime = isPlayer1Turn ? debate.player1_time_remaining : debate.player2_time_remaining;
      const playerNumber = isPlayer1Turn ? '1' : '2';

      // Calculate abort threshold for current player
      const abortTimeoutMs = Math.min(120000, (currentPlayerTime * 1000) / 2);

      let shouldAbort = false;
      let abortReason = '';
      let abortPlayer = '';

      // Check if current player exceeded their first-turn timeout
      if (elapsedMs >= abortTimeoutMs) {
        shouldAbort = true;
        abortReason = `Player ${playerNumber} failed to make their first move in time.`;
        abortPlayer = `Player ${playerNumber}`;
      }

      if (shouldAbort) {
        console.log(`Auto-aborting debate ${debate.id} - ${abortReason}`);

        // Auto-abort the game
        const { error: updateError } = await supabaseClient
          .from('debates')
          .update({
            status: 'finished',
            winner_id: null,
            ai_judgment: JSON.stringify({
              winner: 'Aborted',
              winner_id: null,
              reasoning: `Game automatically aborted: ${abortReason}`,
              analysis: {
                player1_analysis: 'Game was aborted before completion.',
                player2_analysis: 'Game was aborted before completion.',
                overall_assessment: `No winner - game aborted due to ${abortPlayer} inactivity on first turn.`
              }
            }),
            ended_at: new Date().toISOString(),
            result_processed: true
          })
          .eq('id', debate.id);

        if (updateError) {
          console.error(`Error aborting debate ${debate.id}:`, updateError);
        } else {
          console.log(`Successfully aborted debate ${debate.id}`);
        }
      }
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Auto-abort check completed' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Auto-abort check error:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
