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
function PathGlyph({ depthA, depthB }) {
  const dots = [...side(depthA), 'ancestor', ...side(depthB)]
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
              className={dot === 'ancestor' ? 'fill-accent' : 'fill-node-b'}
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
  const parts = [path.depth_a === 0 || path.depth_b === 0 ? 'direct line' : `through ${ancestorNames(path.ancestors)}`]
  if (path.route_count > 1) parts.push(`${path.route_count} ways`)
  return parts.join(', ')
}

/**
 * A flat card for one relationship path: the relationship (what the second
 * person is to the first), where the two meet, and a row of dots. Click to
 * highlight the path's edges in the tree.
 */
export default function PathCard({ path, selected, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`block w-full cursor-pointer rounded-xl border bg-card px-3 pt-2 pb-1.5 text-left text-ink hover:bg-hover ${
        selected ? 'border-accent ring-1 ring-accent' : 'border-rule'
      }`}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-display text-[17px] leading-tight font-medium">{path.label}</span>
        <span className="max-w-[55%] shrink-0 truncate text-[13px] text-muted" title={caption(path)}>
          {caption(path)}
        </span>
      </span>
      <PathGlyph depthA={path.depth_a} depthB={path.depth_b} />
    </button>
  )
}
