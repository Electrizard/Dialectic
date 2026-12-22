// Which models judge, how hard they think, and the limits around them. Every
// value can be changed with a function secret; none depends on a player's plan.
export type Role = "primary" | "independent" | "chief";

/**
 * Who judges a debate. "single": the primary judge alone (the owner's decision after the independent
 * benchmark, December 2026). "panel": the primary and independent judges, and the chief for a real
 * dispute. The panel is kept working and tested, but only JUDGE_MODE=panel turns it on.
 */
export type JudgeMode = "single" | "panel";
/** Anything but exactly "panel" is the default, so a slip in a setting can't start the dearer judges. */
export const loadMode = (env: (name: string) => string | undefined): JudgeMode => (env("JUDGE_MODE") === "panel" ? "panel" : "single");

/** Bump when any of these change behaviour, and rerun the evaluations. docs/adjudicator.md lists what each version changed. */
export const VERSIONS = {
  /** prompts.ts. Also decides whether a saved answer may be reused, so bump it with `schema` too. */
  prompt: "2026-12-22.1",
  /** What the scores and strengths mean. */
  rubric: "1.1",
  /** Margins, who judges, agreement and escalation (score.ts, pipeline.ts, route.ts). */
  policy: "1.2",
  /** What the judges return (schemas.ts). Not the format the app reads. */
  schema: "2.1",
  motions: "1.0",
} as const;

export interface RoleConfig {
  model: string;
  effort: string;
  /** Includes reasoning tokens. */
  maxOutputTokens: number;
  timeoutMs: number;
}
export type JudgeConfig = Record<Role, RoleConfig>;

const DEFAULTS: JudgeConfig = {
  primary: { model: "gpt-6-luna", effort: "medium", maxOutputTokens: 16_000, timeoutMs: 75_000 },
  independent: { model: "gpt-6-luna", effort: "medium", maxOutputTokens: 10_000, timeoutMs: 75_000 },
  chief: { model: "gpt-6.2-sol", effort: "medium", maxOutputTokens: 16_000, timeoutMs: 110_000 },
};

/** JUDGE_PRIMARY_MODEL, JUDGE_PRIMARY_EFFORT, JUDGE_PRIMARY_MAX_TOKENS, and the same for INDEPENDENT and CHIEF (panel only). */
export function loadConfig(env: (name: string) => string | undefined): JudgeConfig {
  const role = (r: Role): RoleConfig => {
    const prefix = `JUDGE_${r.toUpperCase()}`;
    const max = Number(env(`${prefix}_MAX_TOKENS`));
    return {
      ...DEFAULTS[r],
      model: env(`${prefix}_MODEL`) || DEFAULTS[r].model,
      effort: env(`${prefix}_EFFORT`) || DEFAULTS[r].effort,
      ...(Number.isInteger(max) && max > 0 && { maxOutputTokens: max }),
    };
  };
  return { primary: role("primary"), independent: role("independent"), chief: role("chief") };
}

/** Failed attempts (about 5 minutes apart) before a debate closes as a no contest. */
export const MAX_JUDGING_ATTEMPTS = 5;
/** Supabase's Free plan stops a function after 150 s: finish well inside it. */
export const RUN_BUDGET_MS = 135_000;
/** With less than this left, the chief gets a run of its own. */
export const CHIEF_MIN_MS = 75_000;
/** With less than this left, a correction isn't started. */
export const CORRECTION_MIN_MS = 30_000;
/** A dropped connection, a rate limit or a server error is asked again once, after this pause. */
export const TRANSIENT_RETRY_MS = 1_000;
/** With less than this left, it isn't: the maintenance job starts a fresh run. */
export const TRANSIENT_MIN_MS = 45_000;
