// A verdict by the current judge, for the tests: B (Player 2) wins clearly.
import type { Criterion, CriterionScore, PublicJudgment } from '../../supabase/functions/_shared/adjudicator/types';

const score = (n: CriterionScore['score'], assessment = 'Specific.', turns = [1]): CriterionScore =>
  ({ score: n, assessment, turns, not_applicable_reason: null });
const all = (n: CriterionScore['score']) =>
  Object.fromEntries((['engagement', 'reasoning', 'justification', 'burden_fulfillment', 'weighing', 'clarity'] as Criterion[]).map((c) => [c, score(n)])) as Record<Criterion, CriterionScore>;

export function scored(over: Partial<PublicJudgment> = {}, result: Partial<PublicJudgment['result']> = {}): PublicJudgment {
  const improvement = (priority: number, title: string) => ({
    priority, criterion: 'engagement' as const, title, problem: 'The objection was left standing.', impact: 'It decided the debate.',
    action: 'Answer it first.', example_response: 'You could say this.', turns: [1],
  });
  return {
    schema_version: '1.0', match_id: 'd1', adjudication_status: 'final', winner: 'Player 2', winner_id: 'opp',
    reasoning: 'Player 2 engaged; Player 1 restated their case.', termination: { type: 'time_expired' },
    result: {
      type: 'merits_win', winner: 'B', loser: 'A', margin: { level: 2, label: 'Clear victory', scale: { A: 35, B: 65 }, rotation_degrees: 9 },
      decision_basis: 'comparative_weighing', headline: 'Player 2 answered the central objection.',
      explanation: 'Player 2 engaged; Player 1 restated their case.', decisive_turns: [2], ...result,
    },
    players: {
      A: {
        position: 'affirmative', diagnostic_score: 40, strengths: [], improvements: [improvement(2, 'Second'), improvement(1, 'First')],
        criteria: { ...all(2), engagement: { score: null, assessment: '', turns: [], not_applicable_reason: 'Player 1 never had a turn after Player 2.' }, reasoning: score(0) },
      },
      B: { position: 'negative', diagnostic_score: 90, strengths: [{ title: 'Clear', description: 'Player 2 was plain.', turns: [2] }], improvements: [], criteria: all(4) },
    },
    clashes: [{ id: 'C1', question: 'Does Player 1’s claim survive?', priority: 'decisive', winner: 'B', finding: 'It did not.', turns: [2] }],
    rating: { eligible: true, outcome: { A: 0, B: 1 } },
    adjudication: { rubric_version: '1.0', review_status: 'agreement', requires_review: false },
    ...over,
  };
}
