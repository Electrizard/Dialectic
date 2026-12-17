import { describe, expect, it, vi } from 'vitest';
import { addPin, emptyNotes, markNotesEnded, notesKey, NOTES_TTL_MS, readNotes, sweepNotes, writeNotes } from './notes';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

describe('private notes storage', () => {
  it('round-trips per user and debate', () => {
    const s = memoryStorage();
    const k = notesKey('u1', 'd1');
    writeNotes(s, k, { ...emptyNotes(), scratch: 'my line' });
    expect(readNotes(s, k).scratch).toBe('my line');
    expect(readNotes(s, notesKey('u2', 'd1')).scratch).toBe('');
  });
  it('survives junk', () => {
    const s = memoryStorage();
    s.setItem('dialectic:notes:u:d', '{nope');
    expect(readNotes(s, 'dialectic:notes:u:d')).toMatchObject({ pins: [], scratch: '' });
  });
  it('adds a phrase once', () => {
    const n1 = addPin(emptyNotes(), 3, 'Crows plan.');
    expect(n1.pins).toEqual([{ id: 1, turn: 3, text: 'Crows plan.', done: false }]);
    expect(addPin(n1, 5, 'Crows plan.')).toBe(n1);
  });
  it('sweeps notes 7 days after the debate ended, keeping others', () => {
    const s = memoryStorage();
    const now = Date.now();
    writeNotes(s, notesKey('u', 'old'), { ...emptyNotes(), endedAt: now - NOTES_TTL_MS - 1 });
    writeNotes(s, notesKey('u', 'recent'), { ...emptyNotes(), endedAt: now - 1000 });
    writeNotes(s, notesKey('u', 'running'), { ...emptyNotes(), updatedAt: now - 1000 });
    writeNotes(s, notesKey('u', 'abandoned'), { ...emptyNotes(), updatedAt: now - NOTES_TTL_MS - 1 });
    s.setItem('other-app', 'x');
    sweepNotes(s, now);
    expect([...Array(s.length)].map((_, i) => s.key(i)).sort()).toEqual(['dialectic:notes:u:recent', 'dialectic:notes:u:running', 'other-app']);
  });
  it('marks the end once, and only for notes that exist', () => {
    const s = memoryStorage();
    markNotesEnded(s, notesKey('u', 'none'), 5);
    expect(s.length).toBe(0);
    writeNotes(s, notesKey('u', 'd'), emptyNotes());
    markNotesEnded(s, notesKey('u', 'd'), 5);
    markNotesEnded(s, notesKey('u', 'd'), 9);
    expect(readNotes(s, notesKey('u', 'd')).endedAt).toBe(5);
  });
});

describe('notes never reach the server', () => {
  it('the notes module and hook do not import the Supabase client', async () => {
    const fs = await import('node:fs');
    for (const f of ['src/lib/notes.ts', 'src/hooks/useDebateNotes.ts', 'src/pages/debate/NotesPanel.tsx']) {
      expect(fs.readFileSync(f, 'utf8')).not.toMatch(/supabase|fetch\(|functions\.invoke/);
    }
  });
  it('the room sends only the draft', async () => {
    const fs = await import('node:fs');
    const room = fs.readFileSync('src/hooks/useDebateRoom.ts', 'utf8');
    const call = room.match(/rpc\('submit_turn', \{([^}]*)\}/)?.[1] ?? '';
    expect(call.replace(/\s+/g, ' ').trim()).toBe('p_debate_id: debate.id, p_message: draft');
    expect(room).not.toMatch(/notes/i);
    vi.restoreAllMocks();
  });
});
