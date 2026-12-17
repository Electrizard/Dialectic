import { forwardRef } from 'react';
import type { Notes } from '@/lib/notes';

/**
 * Room F's private notes, on the right (or sliding over, below 1180 px). Set in Plex because
 * they aren't the record. Everything here stays in this browser: see useDebateNotes.
 */
export const NotesPanel = forwardRef<HTMLElement, {
  notes: Notes; opponent: string;
  onToggle: (id: number, done: boolean) => void; onDrop: (id: number) => void;
  onUse: (id: number) => void; onScratch: (v: string) => void; onHide: () => void;
}>(function NotesPanel({ notes, opponent, onToggle, onDrop, onUse, onScratch, onHide }, ref) {
  return (
    <aside className="notes" id="notes" ref={ref} aria-labelledby="notes-title">
      <div className="n-head">
        <h2 id="notes-title">Notes</h2>
        <button className="btn btn-quiet" type="button" onClick={onHide}>Hide</button>
      </div>
      <p className="n-private">Only you can see these. They aren’t sent to {opponent} or the judge.</p>
      <section className="n-sec" aria-labelledby="ta-title">
        <h3 id="ta-title">To answer</h3>
        <ul className="pins">
          {notes.pins.map((p) => (
            <li key={p.id} className={`pin${p.done ? ' done' : ''}`}>
              <input type="checkbox" id={`pin-${p.id}`} checked={p.done} aria-label="Answered" onChange={(e) => onToggle(p.id, e.target.checked)} />
              <label htmlFor={`pin-${p.id}`}><q>{p.text}</q><span>Turn {p.turn}</span></label>
              <div className="pin-acts">
                <button type="button" data-act="use" onClick={() => onUse(p.id)}>Answer in my reply</button>
                <button type="button" data-act="drop" aria-label="Remove this note" onClick={() => onDrop(p.id)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
        {notes.pins.length === 0 && (
          <p className="n-empty">Select a phrase in {opponent}’s argument and pin it here. Tick it off once you’ve answered it.</p>
        )}
      </section>
      <section className="n-sec scratch-sec" aria-labelledby="sc-title">
        <h3 id="sc-title"><label htmlFor="scratch">Scratch</label></h3>
        <textarea id="scratch" rows={6} value={notes.scratch} onChange={(e) => onScratch(e.target.value)}
          placeholder="Your line, what to watch for, assumptions to test" />
      </section>
      <p className="n-keys"><kbd>Alt</kbd> + <kbd>N</kbd> opens your notes</p>
    </aside>
  );
});
