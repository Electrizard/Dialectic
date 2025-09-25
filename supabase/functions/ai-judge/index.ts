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

    // Check if already processed
    if (debate.result_processed) {
      console.log(`Debate ${debate_id} already processed, skipping`);
      return new Response(
        JSON.stringify({ success: true, message: 'Already processed' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch messages and profiles
    const { data: messages, error: messagesError } = await supabaseClient
      .from('debate_messages')
      .select('*, profiles!inner(username)')
      .eq('debate_id', debate_id)
      .order('turn_number', { ascending: true });

    if (messagesError) throw messagesError;

    const { data: profiles, error: profilesError } = await supabaseClient
      .from('profiles')
      .select('user_id, username')
      .in('user_id', [debate.player1_id, debate.player2_id]);

    if (profilesError) throw profilesError;

    const player1 = profiles.find(p => p.user_id === debate.player1_id);
    const player2 = profiles.find(p => p.user_id === debate.player2_id);

    // Build transcript
    let transcript = `DEBATE TOPIC: ${debate.topic}\n\n`;
    transcript += `PARTICIPANTS:\nPlayer 1: ${player1?.username}\nPlayer 2: ${player2?.username}\n\n`;
    transcript += `DEBATE TRANSCRIPT:\n`;

    messages.forEach((message: any) => {
      const username = profiles.find(p => p.user_id === message.user_id)?.username;
      transcript += `\n${username} (Turn ${message.turn_number}):\n${message.message}\n`;
    });

    const systemPrompt = `You are a philosophical debate adjudicator. Evaluate each argument based on clarity, relevance, structure, justification, consistency, and responsiveness. 

You must respond with ONLY a valid JSON object in exactly this format:

{
  "summary": "Brief verdict summary (2-3 sentences)",
  "criteria": {
    "${player1?.username}": {
      "clarity": "Exemplary|Adequate|Weak",
      "relevance": "Exemplary|Adequate|Weak", 
      "structure": "Exemplary|Adequate|Weak",
      "justification": "Exemplary|Adequate|Weak",
      "consistency": "Exemplary|Adequate|Weak",
      "responsiveness": "Exemplary|Adequate|Weak",
      "minimum_standards": true|false
    },
    "${player2?.username}": {
      "clarity": "Exemplary|Adequate|Weak",
      "relevance": "Exemplary|Adequate|Weak",
      "structure": "Exemplary|Adequate|Weak", 
      "justification": "Exemplary|Adequate|Weak",
      "consistency": "Exemplary|Adequate|Weak",
      "responsiveness": "Exemplary|Adequate|Weak",
      "minimum_standards": true|false
    }
  },
  "analysis": {
    "${player1?.username}": "Detailed analysis of this player's argument (2-3 sentences)",
    "${player2?.username}": "Detailed analysis of this player's argument (2-3 sentences)"
  },
  "fallacies": ["List of fallacies identified, or empty array if none"],
  "tensions": "Key philosophical or logical tensions revealed in the debate",
  "verdict": {
    "winner": "${player1?.username}|${player2?.username}|No clear winner",
    "margin": "Strong|Moderate|Slight|Tie",
    "reasoning": "Why this person won or why it's a tie (2-3 sentences)"
  }
}`;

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
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Here is the debate to judge:\n\n${transcript}` }
        ],
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.statusText}`);
    }

    const aiResponse = await response.json();
    let content = aiResponse.choices[0].message.content.trim();
    
    // Remove markdown if present
    if (content.startsWith('```json')) {
      content = content.replace(/```json\n?/, '').replace(/\n?```$/, '');
    } else if (content.startsWith('```')) {
      content = content.replace(/```\n?/, '').replace(/\n?```$/, '');
    }
    
    let judgment;
    try {
      judgment = JSON.parse(content);
    } catch (parseError) {
      console.error('Failed to parse AI judgment JSON:', parseError);
      console.error('Raw content:', content);
      
      // Create fallback judgment with proper structure
      judgment = {
        summary: "Unable to parse AI judgment properly",
        criteria: {
          [player1?.username || "Player 1"]: {
            clarity: "Weak",
            relevance: "Weak",
            structure: "Weak",
            justification: "Weak",
            consistency: "Weak",
            responsiveness: "Weak",
            minimum_standards: false
          },
          [player2?.username || "Player 2"]: {
            clarity: "Weak",
            relevance: "Weak",
            structure: "Weak",
            justification: "Weak",
            consistency: "Weak",
            responsiveness: "Weak",
            minimum_standards: false
          }
        },
        analysis: {
          [player1?.username || "Player 1"]: "Analysis unavailable due to parsing error",
          [player2?.username || "Player 2"]: "Analysis unavailable due to parsing error"
        },
        fallacies: [],
        tensions: "Unable to analyze philosophical tensions",
        verdict: {
          winner: "No clear winner",
          margin: "Tie",
          reasoning: "Judgment could not be processed"
        }
      };
    }

    console.log('AI Judgment:', judgment);

    // Determine winner
    let winnerId = null;
    let isTie = false;
    
    if (judgment.verdict?.winner === player1?.username) {
      winnerId = debate.player1_id;
    } else if (judgment.verdict?.winner === player2?.username) {
      winnerId = debate.player2_id;
    } else {
      isTie = true;
    }

    // Update debate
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

    // Update Elo ratings for ranked games
    if (debate.source === 'ranked') {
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
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});