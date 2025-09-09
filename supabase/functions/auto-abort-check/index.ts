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
      // Skip if game hasn't started yet (no turn_started_at)
      if (!debate.turn_started_at) {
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

      // Check if each player has made their first move
      const player1Messages = allMessages?.filter(m => m.user_id === debate.player1_id) || [];
      const player2Messages = allMessages?.filter(m => m.user_id === debate.player2_id) || [];
      
      const player1HasMoved = player1Messages.length > 0;
      const player2HasMoved = player2Messages.length > 0;

      // If both players have moved, no auto-abort needed
      if (player1HasMoved && player2HasMoved) {
        continue;
      }

      // Calculate elapsed time since turn started
      const turnStarted = new Date(debate.turn_started_at).getTime();
      const now = Date.now();
      const elapsedMs = now - turnStarted;

      let shouldAbort = false;
      let abortReason = '';
      let abortPlayer = '';

      // Check Player 1's first turn timeout
      if (!player1HasMoved && debate.current_turn === debate.player1_id) {
        const player1Time = debate.player1_time_remaining;
        const abortTimeoutMs = Math.min(120000, (player1Time * 1000) / 2);
        
        if (elapsedMs >= abortTimeoutMs) {
          shouldAbort = true;
          abortReason = 'Player 1 failed to make their first move in time.';
          abortPlayer = 'Player 1';
        }
      }
      
      // Check Player 2's first turn timeout (only if Player 1 has already moved)
      if (!shouldAbort && player1HasMoved && !player2HasMoved && debate.current_turn === debate.player2_id) {
        const player2Time = debate.player2_time_remaining;
        const abortTimeoutMs = Math.min(120000, (player2Time * 1000) / 2);
        
        if (elapsedMs >= abortTimeoutMs) {
          shouldAbort = true;
          abortReason = 'Player 2 failed to make their first move in time.';
          abortPlayer = 'Player 2';
        }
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
      JSON.stringify({ error: error.message }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
