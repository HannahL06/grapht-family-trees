// A chain longer than this many generations is drawn short, with a dotted gap.
const MAX_SHOWN = 3

/** The dots on one side of the common ancestor, nearest the person first. */
function side(depth) {
  if (depth > MAX_SHOWN) return ['person', 'gap', 'person']
  return Array.from({ length: depth }, () => 'person')
}

/**
 * One path as a flat row of dots: the first person on the left, the second on
 * the right, the common ancestor (the big dot) between them. A long chain is
 * shortened to its first and last dot with a dotted stretch between.
 */
function PathGlyph({ depthA, depthB, married, selected }) {
  // a marriage is just the two people; otherwise they meet at the ancestor
  const dots = married ? ['person', 'person'] : [...side(depthA), 'ancestor', ...side(depthB)]
  const left = 12
  const right = 208
  const x = (i) => (dots.length === 1 ? 110 : left + ((right - left) * i) / (dots.length - 1))
  return (
    <svg viewBox="0 0 220 16" className="mt-1 block w-full" aria-hidden="true">
      {dots.slice(1).map((dot, i) => (
        <line
          key={i}
          x1={x(i)}
          x2={x(i + 1)}
          y1="8"
          y2="8"
          strokeWidth="2"
          strokeDasharray={dot === 'gap' || dots[i] === 'gap' ? '2 4' : undefined}
          className="stroke-edge"
        />
      ))}
      {dots.map(
        (dot, i) =>
          dot !== 'gap' && (
            <circle
              key={i}
              cx={x(i)}
              cy="8"
              r={dot === 'ancestor' ? 5.5 : 3.5}
              className={selected ? 'fill-path' : dot === 'ancestor' ? 'fill-accent' : 'fill-node-b'}
            />
          ),
      )}
    </svg>
  )
}

/**
 * The ancestors' names: "Cora", or "Miriam and Harold Weiss" for a couple
 * (the shared last name is said once).
 */
function ancestorNames(ancestors) {
  const names = ancestors.map((a) => a.name ?? '')
  if (names.length < 2) return names[0] ?? ''
  const [first, second] = names
  const last = second.split(' ').slice(1).join(' ')
  const shortFirst = last && first.endsWith(` ${last}`) ? first.slice(0, -(last.length + 1)) : first
  return `${shortFirst} and ${second}`
}

/** The small grey line beside the label: "through Cora", "direct line", "2 ways". */
function caption(path) {
  if (path.marriage) return 'by marriage'
  const parts = [path.depth_a === 0 || path.depth_b === 0 ? 'direct line' : `through ${ancestorNames(path.ancestors)}`]
  if (path.route_count > 1) parts.push(`${path.route_count} ways`)
  return parts.join(', ')
}

/**
 * A card for one relationship path: the relationship (what the second person is
 * to the first), where the two meet, and a row of dots. Click to highlight the
 * path's edges in the tree; the card then takes the path color.
 */
export default function PathCard({ path, selected, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`block w-full shrink-0 cursor-pointer rounded-2xl border bg-card px-4 pt-3.5 pb-2.5 text-left text-ink shadow-card ${
        selected ? 'border-path ring-1 ring-path' : 'border-rule hover:border-accent'
      }`}
    >
      <span aria-hidden="true" className={`mb-2.5 block h-[3px] w-9 ${selected ? 'bg-path' : 'bg-rule'}`} />
      <span className="block font-display text-2xl leading-tight font-medium">{path.label}</span>
      <span className="mt-1 block text-[13px] text-muted">{caption(path)}</span>
      <span className="mt-2.5 block border-t border-rule pt-1.5">
        <PathGlyph depthA={path.depth_a} depthB={path.depth_b} married={Boolean(path.marriage)} selected={selected} />
      </span>
    </button>
  )
}
