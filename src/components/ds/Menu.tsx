import { useEffect, useRef, useState, type ReactNode } from 'react';

export type MenuItem = { label: string; note?: string; action: () => void } | 'sep';

/** A small menu under a button: arrow keys move, Escape closes and returns focus. */
export function Menu({ items, buttonClass, buttonLabel, heading, children }: {
  items: MenuItem[]; buttonClass: string; buttonLabel: string;
  /** Shown above the items, not focusable (e.g. whose account this is). */
  heading?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector('button')?.focus();
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    const bs = [...(menu.current?.querySelectorAll('button') ?? [])];
    const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { setOpen(false); button.current?.focus(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length]?.focus(); }
  };

  return (
    <div className="menu-wrap">
      <button ref={button} className={buttonClass} type="button" aria-label={buttonLabel}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{children}</button>
      <div ref={menu} className="menu" role="menu" aria-label={heading} hidden={!open} onKeyDown={onKey}>
        {heading && <><p className="menu-head" role="presentation">{heading}</p><hr role="presentation" /></>}
        {items.map((it, i) => it === 'sep' ? <hr key={i} role="presentation" /> : (
          <button key={i} type="button" role="menuitem" onClick={() => { setOpen(false); it.action(); }}>
            {it.label}{it.note && <small>{it.note}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}
