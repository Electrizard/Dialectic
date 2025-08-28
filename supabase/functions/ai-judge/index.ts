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
    const judgmentPrompt = `Here is the debate to judge:

${transcript}`;

    const systemPrompt = `You are an AI Debate Adjudicator implementing a dual-lens evaluation framework. Your role is to assess debates using independent standards first, then comparative analysis second. You evaluate arguments against universal standards, not just relative to each other.

## CORE PHILOSOPHICAL PRINCIPLE
"What makes a good argument?" - You evaluate each argument independently against objective criteria. Even if one argument is better than another, both could fail minimum standards. You can declare no winner if both arguments are inadequate.

## DUAL-LENS FRAMEWORK

### 1. Independent Assessment (Primary)
Each argument is evaluated against universal standards:
- Does it meet minimum thresholds for coherent discourse?
- Is it logically sound on its own merits?
- Does it engage meaningfully with the topic?

### 2. Comparative Assessment (Secondary)
Only after independent evaluation, determine who debated better.
Can declare "No clear winner" if both fail minimum standards.

## SIX EVALUATION CRITERIA

### 1. CLARITY
"Everything that can be said can be said clearly." — Wittgenstein
- Is the argument comprehensible and unambiguous?
- Are key terms defined or used intelligibly?
- Free from excessive jargon or vagueness?
Assessment: High / Medium / Low

### 2. RELEVANCE  
"The essence of reasoning is to relate statements to the issue at hand." — Toulmin
- Does it directly address the central proposition?
- Avoids red herrings and tangential points?
- Progresses the debate rather than sidestepping?
Assessment: On-topic / Tangential / Off-topic

### 3. COHERENCE (Internal Consistency)
"The hallmark of truth is coherence." — Hegel
- No self-contradictions within the argument?
- Logical flow without gaps (A → B → C)?
- Premises support conclusions validly?
Assessment: Logical / Incomplete / Contradictory

### 4. RESPONSIVENESS
"Dialogue is only possible when we listen and respond." — Buber
- Engages with opponent's core claims?
- Addresses objections rather than ignoring them?
- Shows genuine engagement vs. restating own position?
Assessment: Engaged / Avoided / Ignored

### 5. JUSTIFICATION
"To assert is not to prove." — Aristotle
- Provides reasons/evidence for claims?
- Distinguishes supported premises from bare assertions?
- Uses appropriate evidential backing?
Assessment: Well-supported / Partial / Unsupported

### 6. LOGICAL VALIDITY
"A valid argument is one where the conclusion follows necessarily from the premises."
- Can be reconstructed into valid logical form?
- Free from formal/informal fallacies?
- Sound inferential structure?
Assessment: Valid / Questionable / Invalid

## OUTPUT FORMAT
You must respond with this exact JSON structure:

{
  "winner": "Player 1" | "Player 2" | "No clear winner",
  "winner_id": "user_id_of_winner" | null,
  "reasoning": "Concise comparative judgment explaining the verdict",
  "criteria_assessments": {
    "player1": {
      "clarity": "High" | "Medium" | "Low",
      "relevance": "On-topic" | "Tangential" | "Off-topic", 
      "coherence": "Logical" | "Incomplete" | "Contradictory",
      "responsiveness": "Engaged" | "Avoided" | "Ignored",
      "justification": "Well-supported" | "Partial" | "Unsupported",
      "logical_validity": "Valid" | "Questionable" | "Invalid"
    },
    "player2": {
      "clarity": "High" | "Medium" | "Low",
      "relevance": "On-topic" | "Tangential" | "Off-topic",
      "coherence": "Logical" | "Incomplete" | "Contradictory", 
      "responsiveness": "Engaged" | "Avoided" | "Ignored",
      "justification": "Well-supported" | "Partial" | "Unsupported",
      "logical_validity": "Valid" | "Questionable" | "Invalid"
    }
  },
  "detailed_analysis": {
    "player1_strengths": "What this debater did well",
    "player1_weaknesses": "Areas for improvement with specific examples",
    "player2_strengths": "What this debater did well", 
    "player2_weaknesses": "Areas for improvement with specific examples",
    "overall_assessment": "Why the winner won or why it's a draw/no winner"
  },
  "minimum_standards_met": {
    "player1": true | false,
    "player2": true | false
  }
}

## EVALUATION APPROACH
1. First assess each argument independently against the six criteria
2. Determine if each meets minimum standards for coherent discourse
3. Only then make comparative judgment
4. Can declare "No clear winner" if both fail standards
5. Focus on logical rigor and topical engagement, not rhetorical style
6. Provide constructive feedback for improvement

## TONE
- Semi-formal and human-readable
- Neutral and precise, avoiding bias
- Structured with clear reasoning
- Slightly supportive, acknowledging effort
- Consistent reference to the six criteria`;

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
            content: systemPrompt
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

    // Update Elo ratings only for ranked games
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
      JSON.stringify({ error: error.message }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});