import { loadConfig } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { requestBody, type AskModel, type Request } from "../../supabase/functions/_shared/adjudicator/openai.ts";
import type { CallRecord, CallStore } from "../../supabase/functions/_shared/adjudicator/pipeline.ts";
import type { DebateInput, PlayerKey } from "../../supabase/functions/_shared/adjudicator/types.ts";
import { fakeAnswer, roleOf, type Script, type SeenRequest } from "./fake.ts";

export function debate(texts: string[], over: Partial<DebateInput> = {}, first: PlayerKey = "A"): DebateInput {
  const second: PlayerKey = first === "A" ? "B" : "A";
  return {
    matchId: "d1", topic: "Schools should ban smartphones.", sides: { A: "affirmative", B: "negative" }, ranked: true, termination: "time_expired",
    turns: texts.map((text, i) => ({ turn: i + 1, player: i % 2 ? second : first, text })), ...over,
  };
}
export const FOUR = debate([
  "Phones distract pupils, so banning them improves learning.",
  "A ban isn’t needed: teachers can already take phones away — and children need them in an emergency.",
  "Offices have landlines for emergencies.",
  "Then the only question left is why a ban beats simple rules, and you never said.",
]);

export const seen = (r: Request): SeenRequest => JSON.parse(requestBody(r));
export const CONFIG = loadConfig(() => undefined);
export const USAGE = { input: 5000, cached: 2000, output: 3000, reasoning: 1500 };

export function memoryStore(calls: CallRecord[] = []): CallStore & { calls: CallRecord[] } {
  return { calls, load: () => Promise.resolve([...calls]), save: (c) => { calls.push(c); return Promise.resolve(); } };
}

type Step = Script | Error | { problem: "cut_off" | "refused" };
/** Answers each role from its own list, in order (the last one repeats), and keeps the requests. */
export function scripted(steps: Partial<Record<"primary" | "independent" | "chief", Step[]>>) {
  const requests: { role: string; request: SeenRequest }[] = [];
  const at: Record<string, number> = {};
  const ask: AskModel = (r) => {
    const request = seen(r);
    const role = roleOf(request);
    requests.push({ role, request });
    const list = steps[role] ?? [{}];
    const step = list[Math.min(at[role] ?? 0, list.length - 1)];
    at[role] = (at[role] ?? 0) + 1;
    if (step instanceof Error) return Promise.reject(step);
    if ("problem" in step) return Promise.resolve({ content: null, problem: step.problem, usage: USAGE, model: request.model });
    return Promise.resolve({ content: fakeAnswer(request, step as Script), problem: null, usage: USAGE, model: request.model });
  };
  return { ask, requests, roles: () => requests.map((r) => r.role) };
}
