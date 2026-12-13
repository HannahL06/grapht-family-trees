/** Segmented switch, e.g. Graph / Tree layout. options: [{value, label}] */
export default function PillToggle({ options, value, onChange, compact = false, label }) {
  const size = compact ? 'min-h-[30px] px-3' : 'min-h-[30px] px-3.5'
  return (
    <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-lg border border-rule bg-canvas p-[3px]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`${size} cursor-pointer rounded-md text-sm whitespace-nowrap ${
            o.value === value ? 'bg-card font-bold text-accent shadow-card' : 'bg-transparent font-medium text-muted'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
