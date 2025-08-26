import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Topics for debates
const DEBATE_TOPICS = [
  "Social media has a net positive impact on society",
  "Artificial intelligence will ultimately benefit humanity more than harm it",
  "Remote work is better than traditional office work",
  "Free speech should have limitations to prevent harm",
  "Economic inequality is primarily caused by personal choices",
  "Climate change requires immediate government intervention",
  "Traditional education is becoming obsolete",
  "Cryptocurrency is the future of money",
  "Genetic engineering should be used to enhance human capabilities",
  "Privacy is less important than security in the digital age"
];

interface QueueEntry {
  id: string;
  user_id: string;
  elo_rating: number;
  created_at: string;
  topic?: string;
  side?: 'affirm' | 'negate' | 'random';
  queue_type: 'quick_play' | 'choose_topic';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log('Starting matchmaking process...');

    // Get all users in queue, ordered by waiting time
    const { data: queueEntries, error: queueError } = await supabaseClient
      .from('matchmaking_queue')
      .select('*')
      .order('created_at', { ascending: true });

    if (queueError) {
      console.error('Error fetching queue:', queueError);
      throw queueError;
    }

    console.log(`Found ${queueEntries?.length || 0} players in queue`);

    if (!queueEntries || queueEntries.length < 2) {
      return new Response(
        JSON.stringify({ message: 'Not enough players in queue' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Enhanced matchmaking logic
    let player1: QueueEntry | null = null;
    let player2: QueueEntry | null = null;
    let selectedTopic: string;
    let player1Side: 'affirm' | 'negate';
    let player2Side: 'affirm' | 'negate';

    // Try to match topic-specific players first
    const topicPlayers = queueEntries.filter(p => p.queue_type === 'choose_topic');
    const quickPlayPlayers = queueEntries.filter(p => p.queue_type === 'quick_play');

    // Priority 1: Match topic players with opposite sides or random
    for (const topicPlayer of topicPlayers) {
      const opposingPlayer = topicPlayers.find(p => 
        p.id !== topicPlayer.id && 
        p.topic === topicPlayer.topic && 
        (
          (topicPlayer.side === 'affirm' && (p.side === 'negate' || p.side === 'random')) ||
          (topicPlayer.side === 'negate' && (p.side === 'affirm' || p.side === 'random')) ||
          (topicPlayer.side === 'random' && (p.side === 'affirm' || p.side === 'negate' || p.side === 'random'))
        )
      );

      if (opposingPlayer) {
        player1 = topicPlayer;
        player2 = opposingPlayer;
        selectedTopic = topicPlayer.topic!;
        
        // Properly assign sides based on preferences
        if (topicPlayer.side === 'random' && opposingPlayer.side === 'random') {
          // Both random, randomly assign
          if (Math.random() < 0.5) {
            player1Side = 'affirm';
            player2Side = 'negate';
          } else {
            player1Side = 'negate';
            player2Side = 'affirm';
          }
        } else if (topicPlayer.side === 'random') {
          // Topic player is random, give them opposite of opposing player
          player1Side = opposingPlayer.side === 'affirm' ? 'negate' : 'affirm';
          player2Side = opposingPlayer.side;
        } else if (opposingPlayer.side === 'random') {
          // Opposing player is random, give them opposite of topic player
          player1Side = topicPlayer.side;
          player2Side = topicPlayer.side === 'affirm' ? 'negate' : 'affirm';
        } else {
          // Both have specific preferences
          player1Side = topicPlayer.side;
          player2Side = opposingPlayer.side;
        }
        break;
      }
    }

    // Priority 2: Match quick play with topic players (assign quick play to opposite side)
    if (!player1 && quickPlayPlayers.length > 0 && topicPlayers.length > 0) {
      const quickPlayer = quickPlayPlayers[0];
      const topicPlayer = topicPlayers[0];
      
      player1 = topicPlayer;
      player2 = quickPlayer;
      selectedTopic = topicPlayer.topic!;
      
      if (topicPlayer.side === 'random') {
        // Random assignment
        if (Math.random() < 0.5) {
          player1Side = 'affirm';
          player2Side = 'negate';
        } else {
          player1Side = 'negate';
          player2Side = 'affirm';
        }
      } else {
        // Topic player gets their choice, quick play gets opposite
        player1Side = topicPlayer.side;
        player2Side = topicPlayer.side === 'affirm' ? 'negate' : 'affirm';
      }
    }

    // Priority 3: Match two quick play players with random topic
    if (!player1 && quickPlayPlayers.length >= 2) {
      player1 = quickPlayPlayers[0];
      player2 = quickPlayPlayers[1];
      selectedTopic = DEBATE_TOPICS[Math.floor(Math.random() * DEBATE_TOPICS.length)];
      
      // Random side assignment for quick play
      if (Math.random() < 0.5) {
        player1Side = 'affirm';
        player2Side = 'negate';
      } else {
        player1Side = 'negate';
        player2Side = 'affirm';
      }
    }

    // Priority 4: Match any two players as fallback
    if (!player1 && queueEntries.length >= 2) {
      player1 = queueEntries[0];
      player2 = queueEntries[1];
      selectedTopic = player1.topic || DEBATE_TOPICS[Math.floor(Math.random() * DEBATE_TOPICS.length)];
      
      // Random assignment for fallback
      if (Math.random() < 0.5) {
        player1Side = 'affirm';
        player2Side = 'negate';
      } else {
        player1Side = 'negate';
        player2Side = 'affirm';
      }
    }

    if (!player1 || !player2) {
      return new Response(
        JSON.stringify({ message: 'Not enough players in queue for matching' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Matching ${player1.user_id} (${player1Side}) vs ${player2.user_id} (${player2Side})`);

    // Determine first player (affirm side always starts)
    const firstPlayer = player1Side === 'affirm' ? player1.user_id : player2.user_id;

    // Create debate
    const { data: debate, error: debateError } = await supabaseClient
      .from('debates')
      .insert({
        topic: selectedTopic,
        player1_id: player1.user_id,
        player2_id: player2.user_id,
        player1_side: player1Side,
        player2_side: player2Side,
        current_turn: firstPlayer,
        status: 'active',
        started_at: new Date().toISOString()
      })
      .select()
      .single();

    if (debateError) {
      console.error('Error creating debate:', debateError);
      throw debateError;
    }

    console.log(`Created debate ${debate.id} successfully`);

    // Only remove from queue AFTER successful debate creation
    const { error: removeError } = await supabaseClient
      .from('matchmaking_queue')
      .delete()
      .in('user_id', [player1.user_id, player2.user_id]);

    if (removeError) {
      console.error('Error removing from queue:', removeError);
      // Don't throw here - debate is already created, let's continue
    } else {
      console.log('Successfully removed players from queue');
    }

    // Update debate counts for today using SQL functions
    const { error: updateError } = await supabaseClient.rpc('increment_debate_counts', {
      user_ids: [player1.user_id, player2.user_id]
    });

    if (updateError) {
      console.error('Error updating profiles:', updateError);
    }

    console.log(`Created debate ${debate.id} successfully`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        debate_id: debate.id,
        message: 'Match created successfully' 
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Matchmaking error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});