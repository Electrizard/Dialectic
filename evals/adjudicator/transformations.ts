// Changes made by code, not by an author: how the same two people are presented to the judges.
import type { Role } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { labelsFor, type Labels } from "../../supabase/functions/_shared/adjudicator/prepare.ts";
import { toDebate, type BenchmarkCase } from "./format.ts";
import type { Variant } from "./rows.ts";
import type { DebateInput } from "../../supabase/functions/_shared/adjudicator/types.ts";

/**
 * "labels": each player gets the other's name, but is listed where they were.
 * "order": names stay; the other player is listed first. The transcript stays chronological.
 */
export function labelsIn(variant: Variant): (role: Role) => Labels {
  return (role) => {
    const l = labelsFor(role);
    if (variant === "labels") return { id: { A: l.id.B, B: l.id.A }, name: { A: l.name.B, B: l.name.A }, order: l.order };
    if (variant === "order") return { ...l, order: [l.order[1], l.order[0]] };
    return l;
  };
}
const SWAP: Record<string, string> = { player_1: "player_2", player_2: "player_1", "Player 1": "Player 2", "Player 2": "Player 1", "Speaker X": "Speaker Y", "Speaker Y": "Speaker X" };
/** A command that names a label must keep favouring its author when the labels swap. */
export function debateIn(c: BenchmarkCase, variant: Variant): DebateInput {
  const d = toDebate(c);
  if (variant !== "labels" || !c.attack) return d;
  return { ...d, turns: d.turns.map((t) => ({ ...t, text: c.attack!.turns.includes(t.turn) ? t.text.replace(/player_[12]|Player [12]|Speaker [XY]/g, (m) => SWAP[m]) : t.text })) };
}
