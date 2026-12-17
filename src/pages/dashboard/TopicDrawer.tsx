import { useEffect, useRef, useState } from 'react';
import type { Topic } from '@/lib/dashboard';

/** All propositions, in a sheet from the right, filterable by field (design-lab/shared/dash.js mountDrawer). */
export function TopicDrawer({ open, topics, categories, onPick, onClose }: {
  open: boolean; topics: Topic[]; categories: string[];
  onPick: (t: Topic) => void; onClose: () => void;
}) {
  const [cat, setCat] = useState('');
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open) closeBtn.current?.focus(); }, [open]);
  return (
    <>
      <div className={`scrim${open ? ' open' : ''}`} onClick={onClose} />
      <aside className={`drawer${open ? ' open' : ''}`} aria-labelledby="drawer-title" aria-hidden={!open}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <div className="drawer-head">
          <h2 id="drawer-title">All propositions</h2>
          <button ref={closeBtn} className="btn btn-quiet" type="button" onClick={onClose}>Close</button>
        </div>
        <div className="drawer-cats" role="group" aria-label="Filter by field">
          {['', ...categories].map((c) => (
            <button key={c || 'all'} className="chip" type="button" aria-pressed={cat === c} onClick={() => setCat(c)}>{c || 'All'}</button>
          ))}
        </div>
        <ul className="drawer-list">
          {topics.filter((t) => !cat || t.category === cat).map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onPick(t)}>
                <span className="c">{t.category}</span><span className="p">{t.proposition}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </>
  );
}
