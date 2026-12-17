import { useCallback, useEffect, useRef, useState } from 'react';
import { addPin as add, notesKey, readNotes, writeNotes, type Notes } from '@/lib/notes';
import { pinText } from '@/lib/room';

/**
 * Private notes for one debate (Room F): pins to answer, and a scratchpad. Kept in localStorage
 * only (see src/lib/notes.ts); this hook never calls Supabase. Writes are debounced and flushed
 * when the page hides or the room closes.
 */
export function useDebateNotes(debateId: string, userId: string) {
  const key = notesKey(userId, debateId);
  const [notes, setNotes] = useState<Notes>(() => readNotes(window.localStorage, key));
  const latest = useRef(notes);
  latest.current = notes;
  const dirty = useRef(false);

  // Another debate (or user): read its notes.
  useEffect(() => { setNotes(readNotes(window.localStorage, key)); }, [key]);

  const flush = useCallback(() => {
    if (!dirty.current) return;
    dirty.current = false;
    writeNotes(window.localStorage, key, latest.current);
  }, [key]);

  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(flush, 400);
    return () => clearTimeout(t);
  }, [notes, flush]);

  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [flush]);

  const update = useCallback((fn: (n: Notes) => Notes) => {
    setNotes((n) => {
      const next = fn(n);
      if (next === n) return n;
      dirty.current = true;
      return { ...next, updatedAt: Date.now() };
    });
  }, []);

  return {
    notes,
    /** Pins a phrase from the opponent's turn. Returns false if it was already pinned or empty. */
    pin: useCallback((turn: number, phrase: string) => {
      const text = pinText(phrase);
      if (add(latest.current, turn, text) === latest.current) return false;
      update((n) => add(n, turn, text));
      return true;
    }, [update]),
    toggle: useCallback((id: number, done: boolean) => update((n) => ({ ...n, pins: n.pins.map((p) => (p.id === id ? { ...p, done } : p)) })), [update]),
    drop: useCallback((id: number) => update((n) => ({ ...n, pins: n.pins.filter((p) => p.id !== id), usedInDraft: n.usedInDraft.filter((x) => x !== id) })), [update]),
    setScratch: useCallback((scratch: string) => update((n) => ({ ...n, scratch })), [update]),
    /** A pin started a line of the draft: sending that draft ticks it off. */
    markUsed: useCallback((id: number) => update((n) => (n.usedInDraft.includes(id) ? n : { ...n, usedInDraft: [...n.usedInDraft, id] })), [update]),
    /** The draft was sent: tick off the pins it answered. */
    sent: useCallback(() => update((n) => (n.usedInDraft.length
      ? { ...n, pins: n.pins.map((p) => (n.usedInDraft.includes(p.id) ? { ...p, done: true } : p)), usedInDraft: [] }
      : n)), [update]),
    /** The debate is over: the 7-day clock for sweeping these notes starts. */
    ended: useCallback(() => update((n) => (n.endedAt ? n : { ...n, endedAt: Date.now() })), [update]),
  };
}
