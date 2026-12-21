// OpenAI Standard-tier prices, USD per million tokens, for prompts up to 272K tokens.
// Read from https://developers.openai.com/api/docs/pricing on PRICES_CHECKED.
// Check again before any paid evaluation and whenever a model changes.
export const PRICES_CHECKED = "2026-12-21";

export const PRICES: Record<string, { input: number; cached: number; output: number }> = {
  "gpt-6-luna": { input: 0.10, cached: 0.01, output: 0.50 },
  "gpt-6.1-terra": { input: 1.00, cached: 0.05, output: 5.00 },
  "gpt-6.2-sol": { input: 2.00, cached: 0.10, output: 10.00 },
  "gpt-6.3-astra": { input: 8.00, cached: 0.40, output: 40.00 },
};

export interface Usage {
  input: number;
  /** Part of `input`. */
  cached: number;
  output: number;
  /** Part of `output`; billed as output. */
  reasoning: number;
}
export const NO_USAGE: Usage = { input: 0, cached: 0, output: 0, reasoning: 0 };

/** Cost in USD, or null for a model without a listed price (never guessed). */
export function costOf(model: string, u: Usage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  return ((u.input - u.cached) * p.input + u.cached * p.cached + u.output * p.output) / 1e6;
}

/**
 * The most a request can cost: every byte of the prompt counted as a token (a token is
 * never less than one byte), nothing cached, and the whole output allowance used.
 */
export function worstCaseCost(model: string, requestBody: string, maxOutputTokens: number): number {
  const p = PRICES[model];
  if (!p) throw new Error(`No listed price for ${model}: add it to pricing.ts first`);
  const inputTokens = new TextEncoder().encode(requestBody).length;
  return (inputTokens * p.input + maxOutputTokens * p.output) / 1e6;
}
