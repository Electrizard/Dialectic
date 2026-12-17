import { useEffect, useRef } from 'react';
import { useToast } from '@/hooks/use-toast';

const SHOW_MS = 4200;

/**
 * Short notices at the top right, in the design's style. Fed by the existing useToast store, so
 * every `toast({ title, description })` call in the app shows here. No colour carries meaning:
 * failures are told by their words.
 */
export function Toaster() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.filter((t) => t.open !== false).map((t) => (
        <ToastItem key={t.id} id={t.id} title={t.title} description={t.description} onDone={dismiss} />
      ))}
    </div>
  );
}

function ToastItem({ id, title, description, onDone }: {
  id: string; title?: React.ReactNode; description?: React.ReactNode; onDone: (id: string) => void;
}) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(id), SHOW_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div className="toast">
      {title && <b>{title}</b>}
      {description && <span>{description}</span>}
    </div>
  );
}
