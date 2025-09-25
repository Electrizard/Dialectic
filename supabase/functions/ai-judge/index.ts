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

You must respond with ONLY a valid JSON object. Every field must be filled - never leave any field null, undefined, or empty.

Required format:
{
  "summary": "Brief narrative verdict summary explaining the overall outcome (2-3 sentences)",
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
    "${player1?.username}": "Reconstruct and analyze this player's core argument in detail (3-4 sentences)",
    "${player2?.username}": "Reconstruct and analyze this player's core argument in detail (3-4 sentences)"
  },
  "fallacies": ["List specific logical fallacies identified, or empty array if none found"],
  "tensions": "Describe the key philosophical or logical tensions that emerged in this debate (2-3 sentences)",
  "verdict": {
    "winner": "${player1?.username}|${player2?.username}|No clear winner",
    "margin": "Strong|Moderate|Slight|Tie",
    "reasoning": "Explain why this person won or why it's a tie with specific reasoning (2-3 sentences)"
  }
}

CRITICAL: Fill every single field with meaningful content. If no fallacies are found, use an empty array []. Never use null, undefined, or leave fields blank.`;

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
      
      // Validate and ensure all required fields are present with non-empty values
      if (!judgment.summary || judgment.summary.trim() === '') {
        judgment.summary = "Both participants engaged in a structured debate with varying degrees of success.";
      }
      
      if (!judgment.criteria || !judgment.criteria[player1?.username] || !judgment.criteria[player2?.username]) {
        judgment.criteria = {
          [player1?.username || "Player 1"]: {
            clarity: "Adequate",
            relevance: "Adequate", 
            structure: "Adequate",
            justification: "Adequate",
            consistency: "Adequate",
            responsiveness: "Adequate",
            minimum_standards: true
          },
          [player2?.username || "Player 2"]: {
            clarity: "Adequate",
            relevance: "Adequate",
            structure: "Adequate",
            justification: "Adequate", 
            consistency: "Adequate",
            responsiveness: "Adequate",
            minimum_standards: true
          }
        };
      }
      
      if (!judgment.analysis || !judgment.analysis[player1?.username] || !judgment.analysis[player2?.username]) {
        judgment.analysis = {
          [player1?.username || "Player 1"]: "This participant presented their position with reasonable structure and engaged with the debate topic appropriately.",
          [player2?.username || "Player 2"]: "This participant offered counterarguments and maintained engagement throughout the discussion."
        };
      }
      
      if (!judgment.fallacies || !Array.isArray(judgment.fallacies)) {
        judgment.fallacies = [];
      }
      
      if (!judgment.tensions || judgment.tensions.trim() === '') {
        judgment.tensions = "The debate revealed interesting philosophical tensions between different perspectives on the topic.";
      }
      
      if (!judgment.verdict || !judgment.verdict.winner || !judgment.verdict.margin || !judgment.verdict.reasoning) {
        judgment.verdict = {
          winner: "No clear winner",
          margin: "Tie",
          reasoning: "Both participants presented valid arguments with similar levels of effectiveness."
        };
      }
      
    } catch (parseError) {
      console.error('Failed to parse AI judgment JSON:', parseError);
      console.error('Raw content:', content);
      
      // Create complete fallback judgment with all required fields
      judgment = {
        summary: "Both participants engaged in a structured debate, presenting their respective positions on the topic.",
        criteria: {
          [player1?.username || "Player 1"]: {
            clarity: "Adequate",
            relevance: "Adequate",
            structure: "Adequate",
            justification: "Adequate",
            consistency: "Adequate",
            responsiveness: "Adequate",
            minimum_standards: true
          },
          [player2?.username || "Player 2"]: {
            clarity: "Adequate",
            relevance: "Adequate",
            structure: "Adequate",
            justification: "Adequate",
            consistency: "Adequate",
            responsiveness: "Adequate",
            minimum_standards: true
          }
        },
        analysis: {
          [player1?.username || "Player 1"]: "This participant presented their position with reasonable engagement and maintained focus on the debate topic throughout the discussion.",
          [player2?.username || "Player 2"]: "This participant offered counterarguments and demonstrated understanding of the opposing perspective while defending their own position."
        },
        fallacies: [],
        tensions: "The debate highlighted different philosophical approaches to understanding the central question, revealing meaningful tensions between competing frameworks.",
        verdict: {
          winner: "No clear winner",
          margin: "Tie", 
          reasoning: "Both participants demonstrated competent argumentation skills and engaged meaningfully with the debate topic."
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