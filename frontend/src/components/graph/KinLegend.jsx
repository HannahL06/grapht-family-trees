// class names are written out in full so Tailwind finds them
const KINDS = [
  ['Selected', 'bg-ink'],
  ['Parent', 'bg-kin-parent'],
  ['Sibling', 'bg-kin-sibling'],
  ['Child', 'bg-kin-child'],
  ['Spouse', 'bg-kin-spouse'],
]

/** What the circle colors mean on the Graph and Tree views. */
export default function KinLegend({ atTop = false }) {
  return (
    <ul
      aria-label="Relative colors"
      className={`pointer-events-none absolute ${atTop ? 'top-4' : 'bottom-4'} left-6 m-0 flex max-w-[calc(100%-160px)] list-none flex-wrap gap-x-4 gap-y-1 rounded-xl border border-rule bg-card px-3 py-2 text-[13px] text-ink shadow-card`}
    >
      {KINDS.map(([label, color]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-3 rounded-full border border-muted ${color}`} />
          {label}
        </li>
      ))}
    </ul>
  )
}
