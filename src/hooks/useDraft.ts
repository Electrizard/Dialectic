import { useCallback, useEffect, useState } from 'react';
import { MAX_ARGUMENT } from '@/lib/room';

/** The argument being written, kept in sessionStorage per debate so a reload keeps it. Local only. */
export function useDraft(debateId: string) {
  const key = `dialectic:draft:${debateId}`;
  const [draft, setDraftState] = useState(() => {
    try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; }
  });
  useEffect(() => {
    const t = setTimeout(() => {
      try { if (draft) sessionStorage.setItem(key, draft); else sessionStorage.removeItem(key); } catch { /* ignore */ }
    }, 250);
    return () => clearTimeout(t);
  }, [key, draft]);
  const setDraft = useCallback((v: string) => setDraftState(v.slice(0, MAX_ARGUMENT)), []);
  const clear = useCallback(() => {
    setDraftState('');
    try { sessionStorage.removeItem(key); } catch { /* ignore */ }
  }, [key]);
  return { draft, setDraft, clear };
}
