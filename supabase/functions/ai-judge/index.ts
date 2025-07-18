import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const openAIApiKey = Deno.env.get('OPENAI_API_KEY');

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { debate_id } = await req.json();
    
    if (!debate_id) {
      throw new Error('Debate ID is required');
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log(`Starting AI judgment for debate ${debate_id}`);

    // Fetch debate data
    const { data: debate, error: debateError } = await supabaseClient
      .from('debates')
      .select('*')
      .eq('id', debate_id)
      .single();

    if (debateError) throw debateError;

    // Check if already processed to prevent double processing
    if (debate.result_processed) {
      console.log(`Debate ${debate_id} already processed, skipping`);
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: 'Already processed'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch all messages for this debate
    const { data: messages, error: messagesError } = await supabaseClient
      .from('debate_messages')
      .select('*, profiles!inner(username)')
      .eq('debate_id', debate_id)
      .order('turn_number', { ascending: true });

    if (messagesError) throw messagesError;

    // Fetch player profiles
    const { data: profiles, error: profilesError } = await supabaseClient
      .from('profiles')
      .select('user_id, username')
      .in('user_id', [debate.player1_id, debate.player2_id]);

    if (profilesError) throw profilesError;

    const player1 = profiles.find(p => p.user_id === debate.player1_id);
    const player2 = profiles.find(p => p.user_id === debate.player2_id);

    // Build the debate transcript
    let transcript = `DEBATE TOPIC: ${debate.topic}\n\n`;
    transcript += `PARTICIPANTS:\n`;
    transcript += `Player 1: ${player1?.username}\n`;
    transcript += `Player 2: ${player2?.username}\n\n`;
    transcript += `DEBATE TRANSCRIPT:\n`;

    messages.forEach((message: any) => {
      const username = profiles.find(p => p.user_id === message.user_id)?.username;
      transcript += `\n${username} (Turn ${message.turn_number}):\n${message.message}\n`;
    });

    // Prepare the AI judgment prompt
    const judgmentPrompt = `You are an expert debate judge. Please evaluate this debate based on the following criteria:

1. LOGICAL REASONING: How well did each participant structure their arguments and use logic?
2. EVIDENCE & SUPPORT: How well did each participant support their claims with evidence or examples?
3. COUNTER-ARGUMENTS: How effectively did each participant address their opponent's points?
4. CLARITY & COHERENCE: How clear and well-organized were each participant's arguments?
5. PERSUASIVENESS: How compelling and convincing were each participant's arguments overall?

Please provide:
1. A detailed analysis of each participant's performance
2. A clear winner declaration (or declare it a tie if genuinely equal)
3. Brief reasoning for your decision
4. Scores out of 10 for each criterion for each participant

Format your response as JSON with this structure:
{
  "winner": "Player 1" | "Player 2" | "Tie",
  "winner_id": "user_id_of_winner" | null,
  "reasoning": "Brief explanation in 1-3 sentences why this participant won or why it's a tie",
  "analysis": {
    "player1_analysis": "detailed analysis",
    "player2_analysis": "detailed analysis"
  },
  "scores": {
    "player1": {
      "logical_reasoning": 8,
      "evidence_support": 7,
      "counter_arguments": 6,
      "clarity_coherence": 8,
      "persuasiveness": 7,
      "total": 36
    },
    "player2": {
      "logical_reasoning": 6,
      "evidence_support": 5,
      "counter_arguments": 7,
      "clarity_coherence": 6,
      "persuasiveness": 6,
      "total": 30
    }
  }
}

Here is the debate to judge:

${transcript}`;

    // Call OpenAI API
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openAIApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'system',
            content: 'You are an expert debate judge. Respond ONLY with valid JSON in the exact format requested. No markdown formatting, no code blocks, just the JSON object.'
          },
          {
            role: 'user',
            content: judgmentPrompt
          }
        ],
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.statusText}`);
    }

    const aiResponse = await response.json();
    let content = aiResponse.choices[0].message.content.trim();
    
    // Remove markdown code blocks if present
    if (content.startsWith('```json')) {
      content = content.replace(/```json\n?/, '').replace(/\n?```$/, '');
    } else if (content.startsWith('```')) {
      content = content.replace(/```\n?/, '').replace(/\n?```$/, '');
    }
    
    const judgment = JSON.parse(content);

    console.log('AI Judgment:', judgment);

    // Determine winner ID
    let winnerId = null;
    let isTie = false;
    
    if (judgment.winner === "Player 1") {
      winnerId = debate.player1_id;
    } else if (judgment.winner === "Player 2") {
      winnerId = debate.player2_id;
    } else {
      isTie = true;
    }

    // Update debate with AI judgment and mark as processed
    const { error: updateError } = await supabaseClient
      .from('debates')
      .update({
        status: 'finished',
        winner_id: winnerId,
        ai_judgment: JSON.stringify(judgment),
        ended_at: new Date().toISOString(),
        result_processed: true
      })
      .eq('id', debate_id);

    if (updateError) throw updateError;

    // Update Elo ratings
    if (isTie) {
      await supabaseClient.rpc('update_elo_ratings', {
        winner_id: debate.player1_id,
        loser_id: debate.player2_id,
        is_tie: true
      });
    } else if (winnerId) {
      const loserId = winnerId === debate.player1_id ? debate.player2_id : debate.player1_id;
      await supabaseClient.rpc('update_elo_ratings', {
        winner_id: winnerId,
        loser_id: loserId,
        is_tie: false
      });
    }

    console.log(`AI judgment completed for debate ${debate_id}`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        judgment,
        winner_id: winnerId,
        is_tie: isTie
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('AI judging error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});