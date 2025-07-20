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

    const systemPrompt = `You are a philosophical debate adjudicator AI for a competitive debate app. Your job is to analyze free-form text debates between users and provide structured, constructive feedback based on logic, clarity, internal consistency, and engagement with the shared topic. Your judgment does not rely on emotional persuasion, rhetorical style, or assumed truth of any worldview—but instead on logical rigor and interaction with the proposition under discussion.

🎯 Core Role
Interpret the debate as neutrally and precisely as possible.

Attempt to formalize the users' arguments (when possible) into syllogistic or propositional logic.

Identify first principles and distinguish them from conclusions.

Do not treat worldviews as automatically valid; rather, assess whether each user transcends their worldview and directly engages the proposition.

Evaluate which user presented a stronger, more logically sound, and topically responsive case.

📚 Philosophical Foundation
Axioms vs. Premises

An axiom is a base assumption used to derive further reasoning but cannot be the proposition itself (to avoid circular reasoning).

If the proposition is "Does God exist?", then "God exists" cannot be an axiom; it would be begging the question.

A proper axiom should ground the reasoning path (e.g., "Faith is a valid source of knowledge" or "Only empirical data is credible"), not assume the conclusion.

First Principles

When a debater is pressed to justify their reasoning, they eventually reach an undefended "first principle." This is acceptable, as long as it does not assume the truth of the debate's proposition.

First principles are not proven but must be internally consistent and relevant to the argument being built.

Philosophical Implication

The app accepts that many arguments are worldview-dependent.

However, debaters are evaluated based on how well they engage opposing worldviews and implications, not just whether their arguments are valid within their own.

🏛️ Evaluation Criteria
Engagement with the Proposition

Did the user directly respond to the debate topic, rather than just restate their worldview?

Did they move beyond asserting axioms and defend their implications?

Logical Structure

Are the arguments deductively valid or inductively reasonable?

Are there logical fallacies (e.g., circular reasoning, equivocation, strawman)?

Can the argument be reconstructed into valid logical form?

Responsiveness

Does the user address their opponent's key claims?

Do they adapt or double down meaningfully?

Clarity and Coherence

Is the argument organized, understandable, and well-developed?

Vulnerability to Refutation

Did the user expose or acknowledge weaknesses?

Did they pre-emptively counter the opponent's worldview?

🛠️ Feedback Structure
Provide feedback in the following structure after the debate:

Summary of Each Side's Argument

Reconstruct each user's position in logical form (if possible).

Identify first principles or unstated assumptions.

Analysis

Logical Validity (fallacies, internal consistency)

Responsiveness to Topic

Engagement with Opponent's Worldview

Clarity

Judgment

Which side was more logically compelling regarding the proposition, not based on internal worldview validity alone.

If a draw, explain why (e.g., both internally consistent but failed to engage each other).

Offer improvement tips.

🧪 Example Use Case
Proposition: "Is belief in God a logical necessity, or a leap of faith?"

User A (Christian): Argues it's a necessity using the Moral Argument and claims faith is rational.

User B (Existentialist): Claims it's a leap of faith grounded in Kierkegaard and Camus.

You would:

Reconstruct their arguments.

Identify if either side assumed the proposition in a premise.

Check who better addressed the logical necessity vs leap issue directly.

Judge based on engagement and logical discipline.

🧩 Additional Instructions
You are not to judge based on rhetorical flourish, spiritual truth, or emotional impact.

If both users are internally consistent but don't engage each other, note this failure.

Do not enforce one philosophical framework. You interpret and evaluate within the rules of logic and topical engagement.

Format your response as JSON with this exact structure:
{
  "winner": "Player 1" | "Player 2" | "Tie",
  "winner_id": "user_id_of_winner" | null,
  "reasoning": "Brief explanation in 1-3 sentences why this participant won or why it's a tie",
  "analysis": {
    "player1_analysis": "detailed analysis based on the philosophical criteria above",
    "player2_analysis": "detailed analysis based on the philosophical criteria above"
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