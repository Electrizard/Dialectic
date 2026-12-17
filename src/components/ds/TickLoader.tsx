/** Loading, drawn as clock ticks lighting in turn. Never a spinner. */
export function TickLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <span className="tick-loader" role="img" aria-label={label}>
      {Array.from({ length: 7 }, (_, i) => <span key={i} />)}
    </span>
  );
}
