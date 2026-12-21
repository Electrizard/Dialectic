// Room F's private notes. They live only in this browser's localStorage, under
// dialectic:notes:<userId>:<debateId>. Nothing here (or in useDebateNotes) talks to the server:
// notes are never sent, never stored in the database, never part of the transcript or the
// judge's input. They survive reloads and reconnects, and are swept 7 days after the debate ends
// (or after the last edit, if the end was never seen here).

export interface Pin { id: number; turn: number; text: string; done: boolean }
export interface Notes { pins: Pin[]; scratch: string; seq: number; usedInDraft: number[]; updatedAt: number; endedAt: number | null }

export const NOTES_PREFIX = 'dialectic:notes:';
export const NOTES_TTL_MS = 7 * 24 * 3600 * 1000;

export const emptyNotes = (): Notes => ({ pins: [], scratch: '', seq: 0, usedInDraft: [], updatedAt: Date.now(), endedAt: null });
export const notesKey = (userId: string, debateId: string) => `${NOTES_PREFIX}${userId}:${debateId}`;

export function readNotes(store: Storage, key: string): Notes {
  try {
    const v = JSON.parse(store.getItem(key) ?? 'null');
    if (v && Array.isArray(v.pins) && typeof v.scratch === 'string') return { ...emptyNotes(), ...v };
  } catch { /* unreadable: start again */ }
  return emptyNotes();
}

export function writeNotes(store: Storage, key: string, notes: Notes) {
  try { store.setItem(key, JSON.stringify(notes)); } catch { /* full or blocked: notes stay in memory */ }
}

/** Removes notes whose debate ended (or that were last edited) more than 7 days ago. */
export function sweepNotes(store: Storage, now = Date.now()) {
  const old: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k || !k.startsWith(NOTES_PREFIX)) continue;
    const n = readNotes(store, k);
    if (now - (n.endedAt ?? n.updatedAt) > NOTES_TTL_MS) old.push(k);
  }
  old.forEach((k) => store.removeItem(k));
}

/**
 * Clears what this browser keeps for the signed-in player: every player's
 * private notes (localStorage) and this tab's drafts and open invite
 * (sessionStorage). Run at sign-out, so the next person on a shared device
 * finds nothing. The sign-in session itself is removed by Supabase.
 */
export function clearLocalPlayerData(local: Storage, session: Storage) {
  for (const store of [local, session]) {
    const mine: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && (k.startsWith(NOTES_PREFIX) || k.startsWith('dialectic:draft:') || k === 'dialectic:invite')) mine.push(k);
    }
    mine.forEach((k) => store.removeItem(k));
  }
}

/** Adds a pin unless the same phrase is already pinned. */
export function addPin(n: Notes, turn: number, text: string): Notes {
  if (!text || n.pins.some((p) => p.text === text)) return n;
  const id = n.seq + 1;
  return { ...n, seq: id, pins: [...n.pins, { id, turn, text, done: false }] };
}

/** The debate ended: start the 7-day clock on its notes (if there are any). */
export function markNotesEnded(store: Storage, key: string, now = Date.now()) {
  if (store.getItem(key) === null) return;
  const n = readNotes(store, key);
  if (!n.endedAt) writeNotes(store, key, { ...n, endedAt: now });
}
