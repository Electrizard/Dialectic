// The spending guard. Before a request is sent, the most it could cost is written to a
// ledger on disk; afterwards the entry is settled to what it did cost. A request that could
// take the total past the limit is refused. The ledger outlives the run, so the limit is
// cumulative. Anything unclear (an error, no usage reported, a crash) counts in full.
//
// Real and simulated runs have separate ledgers, and a ledger refuses to open in the other mode.
import { appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { requestBody, type AskModel } from "../../supabase/functions/_shared/adjudicator/openai.ts";
import { costOf, worstCaseCost } from "../../supabase/functions/_shared/adjudicator/pricing.ts";

export type Mode = "real" | "simulated";
/** The approved cumulative allowance for real evaluations, in USD. Raising it needs the owner's approval. */
export const REAL_LIMIT_USD = 3;

export class BudgetError extends Error {}

// Whole billionths of a dollar, so sums are exact.
const NANO = 1e9;
const up = (usd: number) => Math.ceil(usd * NANO - 1e-6);

type Entry = { t: "open"; mode: Mode } | { t: "reserve"; id: number; nano: number; model: string } | { t: "settle"; id: number; nano: number };

export class BudgetGuard {
  private held = new Map<number, number>();
  private next = 1;
  private closed = false;
  /** Set once a request has been refused: the run should stop starting work. */
  exhausted = false;
  readonly limit: number;
  readonly mode: Mode;
  private readonly path: string;

  constructor(path: string, mode: Mode, limitUsd: number = REAL_LIMIT_USD) {
    this.path = path;
    this.mode = mode;
    if (!Number.isFinite(limitUsd) || limitUsd <= 0) throw new BudgetError("The limit must be a positive amount");
    if (mode === "real" && limitUsd > REAL_LIMIT_USD) throw new BudgetError(`Real evaluations are limited to $${REAL_LIMIT_USD} in total`);
    this.limit = Math.floor(limitUsd * NANO);
    mkdirSync(dirname(path), { recursive: true });
    this.lock();
    try {
      if (existsSync(path)) this.read();
      else this.write({ t: "open", mode });
    } catch (error) {
      this.close();
      throw error;
    }
  }

  /** One run at a time: two processes adding up separately could pass the limit together. */
  private lock() {
    const lock = `${this.path}.lock`;
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
    } catch {
      const pid = existsSync(lock) ? Number(readFileSync(lock, "utf8")) : 0;
      let alive = true;
      try { process.kill(pid, 0); } catch (e) { alive = (e as NodeJS.ErrnoException).code === "EPERM"; }
      if (alive && pid > 0) throw new BudgetError(`Another evaluation (process ${pid}) is using this ledger`);
      throw new BudgetError(`An earlier run stopped without closing the ledger. Check that none is running, then delete ${lock}`);
    }
  }

  private read() {
    const lines = readFileSync(this.path, "utf8").split("\n").filter((l) => l.trim() !== "");
    const broken = (why: string) => new BudgetError(`The ledger ${this.path} can't be trusted (${why}). Nothing was sent. Compare it with the OpenAI usage page before repairing it.`);
    if (lines.length === 0) throw broken("it is empty");
    lines.forEach((line, i) => {
      let e: Entry;
      try { e = JSON.parse(line); } catch { throw broken(`line ${i + 1} is unreadable`); }
      if (i === 0) {
        if (e.t !== "open") throw broken("no opening line");
        if (e.mode !== this.mode) throw new BudgetError(`${this.path} is the ${e.mode} ledger; this is a ${this.mode} run`);
        return;
      }
      if ((e.t !== "reserve" && e.t !== "settle") || !Number.isSafeInteger(e.id) || !Number.isSafeInteger(e.nano) || e.nano < 0) throw broken(`line ${i + 1} makes no sense`);
      if (e.t === "reserve" ? this.held.has(e.id) : !this.held.has(e.id)) throw broken(`line ${i + 1} is out of order`);
      this.held.set(e.id, e.nano);
      this.next = Math.max(this.next, e.id + 1);
    });
  }

  private write(e: Entry) {
    const fd = openSync(this.path, "a");
    try { appendFileSync(fd, `${JSON.stringify(e)}\n`); fsyncSync(fd); } finally { closeSync(fd); }
  }

  private total() { let sum = 0; for (const n of this.held.values()) sum += n; return sum; }
  /** Spent, plus everything held for requests that are running or ended unclearly. */
  get committedUsd() { return this.total() / NANO; }
  get remainingUsd() { return Math.max(0, this.limit - this.total()) / NANO; }

  /** Synchronous, so requests started together are counted one after the other. */
  reserve(usd: number, model: string): number {
    if (this.closed) throw new BudgetError("The ledger is closed");
    const nano = up(usd);
    if (!Number.isSafeInteger(nano) || nano <= 0) throw new BudgetError("A request must have a known worst-case cost");
    if (this.total() + nano > this.limit) {
      this.exhausted = true;
      throw new BudgetError(`Refused: this request could cost $${usd.toFixed(4)} and $${this.remainingUsd.toFixed(4)} is left of $${(this.limit / NANO).toFixed(2)}`);
    }
    const id = this.next++;
    this.write({ t: "reserve", id, nano, model });
    this.held.set(id, nano);
    return id;
  }

  settle(id: number, usd: number) {
    if (!this.held.has(id)) throw new BudgetError(`Nothing was reserved under ${id}`);
    const nano = up(usd);
    if (!Number.isSafeInteger(nano) || nano < 0) throw new BudgetError("A settled cost must be a known amount");
    this.write({ t: "settle", id, nano });
    this.held.set(id, nano);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    rmSync(`${this.path}.lock`, { force: true });
  }
}

/** Every request, including corrections and concurrent ones, goes through the guard. */
export function guarded(ask: AskModel, guard: BudgetGuard): AskModel {
  return async (r) => {
    // The request exactly as it will be sent; output includes reasoning.
    const id = guard.reserve(worstCaseCost(r.config.model, requestBody(r), r.config.maxOutputTokens), r.config.model);
    const reply = await ask(r); // an error keeps the whole reserve: it may still have been billed
    const cost = costOf(r.config.model, reply.usage);
    if (cost !== null && reply.usage.input > 0) guard.settle(id, cost);
    return reply;
  };
}
