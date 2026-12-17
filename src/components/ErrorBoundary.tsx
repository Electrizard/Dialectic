import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { LostFrame } from '@/components/ds/LostFrame';
import { BrandMark } from '@/components/ds/TopBar';
import { TickLoader } from '@/components/ds/TickLoader';
import { toast } from '@/hooks/use-toast';

interface State { error: Error | null; at: Date | null }

/** Error A, Something Broke, instead of a blank page when a screen throws while rendering. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, at: null };

  static getDerivedStateFromError(error: Error): State {
    return { error, at: new Date() };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <Crashed error={this.state.error} at={this.state.at ?? new Date()} />;
  }
}

function Crashed({ error, at }: { error: Error; at: Date }) {
  const [reloading, setReloading] = useState(false);
  const path = window.location.pathname;
  const inRoom = path.startsWith('/debate/');
  const details = [
    `${error.name}: ${error.message}`,
    ...(error.stack?.split('\n').slice(1, 3).map((l) => l.trim()) ?? []),
    `Page: ${path}`,
    `Time: ${at.toLocaleString()}`,
  ].join('\n');

  const reload = () => {
    setReloading(true);
    // The ring gathers back for a moment before the page reloads.
    setTimeout(() => window.location.reload(), 600);
  };

  // No router or account here: whatever broke may be one of them.
  const top = (
    <header className="top">
      <a className="brand" href="/dashboard" aria-label="Dialectic: back to the arena"><BrandMark /><span>Dialectic</span></a>
    </header>
  );

  return (
    <LostFrame top={top} broken={reloading ? 0 : 1}>
      <h1>{inRoom ? 'The debate room stopped working.' : 'Something broke on this page.'}</h1>
      <p>{inRoom
        ? 'Your debate is still running, and your clock with it. Reload to get back to it.'
        : 'Reload to try again. If it happens again, go back to the arena and start from there.'}</p>
      <div className="acts">
        {reloading
          ? <span className="busy"><TickLoader label="Reloading" /> Reloading</span>
          : <>
            <button className="btn btn-primary" type="button" onClick={reload}>{inRoom ? 'Reload the debate' : 'Reload'}</button>
            {!inRoom && <a className="btn btn-secondary" href="/dashboard">Back to the arena</a>}
          </>}
      </div>
      {!reloading && (
        <details className="details">
          <summary><span>Details for a bug report</span></summary>
          <pre>{details}</pre>
          <button className="btn btn-quiet copy" type="button" onClick={() => navigator.clipboard?.writeText(details).then(() => toast({ title: 'Details copied', description: 'Paste them into your bug report.' })).catch(() => undefined)}>Copy details</button>
        </details>
      )}
    </LostFrame>
  );
}
