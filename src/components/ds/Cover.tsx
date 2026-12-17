import type { ReactNode } from 'react';
import { TickLoader } from './TickLoader';

/** Covers the page under the top bar while it loads, or after it failed to load. */
export function Cover({ loading, title, text, children }: { loading?: boolean; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="cover" aria-live="polite">
      <div className="cover-in">
        {loading
          ? <p className="cover-load"><TickLoader label={title} /><span>{title}</span></p>
          : <h1>{title}</h1>}
        {text && <p className="cover-text">{text}</p>}
        {children && <div className="cover-acts">{children}</div>}
      </div>
    </div>
  );
}

export function ReloadButton({ label = 'Reload' }: { label?: string }) {
  return <button className="btn btn-primary" type="button" onClick={() => window.location.reload()}>{label}</button>;
}
