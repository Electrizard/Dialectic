// What a run records about each adjudication. Reports are made from these alone, so they can be
// rebuilt, corrected or compared later without asking a model again.
import type { Role } from "../../supabase/functions/_shared/adjudicator/config.ts";
import type { CompactJudgment, FullJudgment } from "../../supabase/functions/_shared/adjudicator/types.ts";
import type { Outcome } from "./format.ts";

export interface CallRow {
  role: Role; attempt: number; model: string; effort: string;
  valid: boolean; problems: string[]; refused: boolean; error: string | null;
  input: number; cached: number; output: number; /** Part of output. */ reasoning: number; /** Null if unknown. */ cost: number | null;
  latency_ms: number;
  /** The answer as it arrived, before any repair. */
  raw: string | null;
  judgment: CompactJudgment | FullJudgment | null;
}
export type Status = "completed" | "refusal" | "invalid_output" | "timeout" | "infrastructure" | "budget";
export type Variant = "original" | "labels" | "order";
export interface Opinion { winner: Outcome; margin: number | null }
export interface Row {
  key: string; case: string; input_hash: string;
  /** "luna-luna-sol" is production. */
  config: string;
  variant: Variant; repeat: number; status: Status;
  verdict: Outcome | null; margin: number | null;
  route: "agreement" | "reviewed" | "insufficient_material" | "alone" | null; reasons: string[];
  primary: Opinion | null; independent: Opinion | null; chief: Opinion | null;
  /** The judgment that was published. */
  final: FullJudgment | null;
  /** Start to finish, with the two first judges overlapping. */
  wall_ms: number; calls: CallRow[]; error: string | null;
}
export const PRODUCTION = "luna-luna-sol";
export const SOL = "sol-alone";
export const TERRA = "terra-alone";

export interface Manifest {
  run_id: string; mode: "real" | "simulated"; date: string; benchmark_versions: string[]; versions: Record<string, string>;
  config: Record<Role, { model: string; effort: string }>; prices_checked: string; stages: string[]; seed: number; held_out: boolean;
  /** Cases this run was asked to judge, whether or not it got to them. */
  planned: { key: string; case: string; config: string; variant: Variant; repeat: number }[];
  /** Committed is cumulative across runs; spent is this run's part. Unclear requests count at their worst case. */
  budget: { committed_usd: number; spent_usd: number; remaining_usd: number; limit_usd: number; stopped: boolean; why: string | null };
  software_tests: { passed: number; failed: number; total: number; ran_on: string } | null;
}
