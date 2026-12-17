import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A modal dialog on the native <dialog> element: it traps focus, closes on Escape and returns
 * focus to whatever opened it. Styled by app.css (dialog.dlg).
 */
export function Dialog({ open, onClose, labelledBy, className = '', children }: {
  open: boolean; onClose: () => void; labelledBy: string; className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => { e.preventDefault(); close.current(); };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, []);
  return (
    <dialog ref={ref} className={`dlg ${className}`.trim()} aria-labelledby={labelledBy}
      onClick={(e) => { if (e.target === ref.current) close.current(); }}>
      {open && children}
    </dialog>
  );
}
