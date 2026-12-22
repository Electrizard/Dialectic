// One request to OpenAI's Chat Completions API with a strict output schema.
// No tools, no browsing, no storage. Everything that can go wrong has a name, so
// the pipeline can tell a bad answer (ask again) from an outage (try later).
import type { RoleConfig } from "./config.ts";
import { NO_USAGE, type Usage } from "./pricing.ts";
import type { Schema } from "./schemas.ts";

export interface Message { role: "system" | "user" | "assistant"; content: string }
export interface Request { config: RoleConfig; messages: Message[]; schemaName: string; schema: Schema; timeoutMs: number }
export interface Reply {
  /** The JSON text; null when there is none to read (`problem` says why). */
  content: string | null;
  problem: "refused" | "cut_off" | "filtered" | "empty" | null;
  usage: Usage;
  /** The model OpenAI says answered. */
  model: string;
}
export type AskModel = (r: Request) => Promise<Reply>;

/** The service failed, not the answer. Usage is unknown. */
export class ServiceError extends Error {
  readonly status: number | null;
  /** Likely to pass by itself in a moment: a dropped connection, a rate limit, a server error. Never a timeout or a used-up quota. */
  readonly transient: boolean;
  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
    this.transient = status === null ? !/too long/.test(message) : (status === 429 && !/quota/.test(message)) || status >= 500;
  }
}

export function requestBody(r: Request): string {
  return JSON.stringify({
    model: r.config.model,
    store: false,
    reasoning_effort: r.config.effort,
    max_completion_tokens: r.config.maxOutputTokens,
    response_format: { type: "json_schema", json_schema: { name: r.schemaName, strict: true, schema: r.schema } },
    messages: r.messages,
  });
}

export function openaiClient(apiKey: string, baseUrl = "https://api.openai.com"): AskModel {
  return async (r) => {
    let response: Response, body;
    try {
      response = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: requestBody(r),
        signal: AbortSignal.timeout(Math.max(1, r.timeoutMs)),
      });
      // Never log or store the body of an error: it can echo the debate.
      if (!response.ok) {
        const e = await response.json().catch(() => null);
        throw new ServiceError(`OpenAI ${response.status} ${e?.error?.code ?? e?.error?.type ?? ""}`.trim(), response.status);
      }
      body = await response.json();
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new ServiceError(timedOut ? "OpenAI took too long" : "OpenAI could not be reached", null);
    }
    const u = body.usage;
    const usage: Usage = u
      ? {
        input: u.prompt_tokens ?? 0, cached: u.prompt_tokens_details?.cached_tokens ?? 0,
        output: u.completion_tokens ?? 0, reasoning: u.completion_tokens_details?.reasoning_tokens ?? 0,
      }
      : NO_USAGE;
    const choice = body.choices?.[0];
    const content: string | null = choice?.message?.content || null;
    const problem = choice?.message?.refusal ? "refused"
      : choice?.finish_reason === "length" ? "cut_off"
      : choice?.finish_reason === "content_filter" ? "filtered"
      : content === null ? "empty" : null;
    return { content: problem ? null : content, problem, usage, model: body.model ?? r.config.model };
  };
}
