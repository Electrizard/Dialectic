/** A row of mutually exclusive buttons (aria-pressed), styled by tokens.css (.seg). */
export function Segmented<T extends string | number>({ value, options, onChange, labelledBy, disabled, id }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
  labelledBy: string; disabled?: boolean; id?: string;
}) {
  return (
    <div className="seg" role="group" aria-labelledby={labelledBy} id={id}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} disabled={disabled}
          onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}
