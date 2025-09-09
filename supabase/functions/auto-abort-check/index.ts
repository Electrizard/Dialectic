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

    // Find all active debates that might need auto-abort
    const { data: debates, error: debatesError } = await supabaseClient
      .from('debates')
      .select('*')
      .eq('status', 'active')
      .not('turn_started_at', 'is', null);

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
      // Get messages for this debate to check if current player has made first move
      const { data: messages, error: messagesError } = await supabaseClient
        .from('debate_messages')
        .select('*')
        .eq('debate_id', debate.id)
        .eq('user_id', debate.current_turn);

      if (messagesError) {
        console.error(`Error fetching messages for debate ${debate.id}:`, messagesError);
        continue;
      }

      // If current player has already made a move, no auto-abort needed
      if (messages && messages.length > 0) {
        continue;
      }

      // Calculate how long since turn started
      const turnStarted = new Date(debate.turn_started_at).getTime();
      const now = Date.now();
      const elapsedMs = now - turnStarted;

      // Get current player's time remaining
      const currentPlayerTime = debate.current_turn === debate.player1_id 
        ? debate.player1_time_remaining 
        : debate.player2_time_remaining;

      // Calculate abort timeout: 2 minutes or half remaining time if less than 2 minutes
      const abortTimeoutMs = Math.min(120000, (currentPlayerTime * 1000) / 2);

      console.log(`Debate ${debate.id}: elapsed=${elapsedMs}ms, timeout=${abortTimeoutMs}ms`);

      // Check if abort timeout has been exceeded
      if (elapsedMs >= abortTimeoutMs) {
        console.log(`Auto-aborting debate ${debate.id} - first turn timeout`);

        // Auto-abort the game
        const { error: updateError } = await supabaseClient
          .from('debates')
          .update({
            status: 'finished',
            winner_id: null,
            ai_judgment: JSON.stringify({
              winner: 'Aborted',
              winner_id: null,
              reasoning: 'Game automatically aborted due to first turn timeout.',
              analysis: {
                player1_analysis: 'Game was aborted before completion.',
                player2_analysis: 'Game was aborted before completion.',
                overall_assessment: 'No winner - game aborted due to inactivity.'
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

// Set up a background task to run the auto-abort check periodically
// This will run every 30 seconds to check for timeouts
async function startPeriodicAutoAbortCheck() {
  const interval = setInterval(async () => {
    try {
      // Make a request to ourselves to trigger the check
      await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/auto-abort-check`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${Deno.env.get('SUPABASE_ANON_KEY')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
    } catch (error) {
      console.error('Periodic auto-abort check failed:', error);
    }
  }, 30000); // Run every 30 seconds

  // Clean up on function shutdown
  addEventListener('beforeunload', () => {
    clearInterval(interval);
  });
}

// Start the periodic check when the function loads
startPeriodicAutoAbortCheck();