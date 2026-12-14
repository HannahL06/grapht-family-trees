import { Button } from '../ui'

// How far up and down the focus window can reach.
const GENERATION_CHOICES = [2, 3, 4, 5]
// A long trail shows only its latest steps.
const TRAIL_SHOWN = 3

/** A first name for the trail, cut off with "…" if it is very long. */
const firstName = (name = '') => {
  const first = name.trim().split(/\s+/)[0]
  return first.length > 10 ? `${first.slice(0, 9)}…` : first
}

/**
 * The controls of the Tree view of a large tree, floating at the bottom left:
 * the way back, who the view is centred on, how many generations it shows, and
 * the switch to the whole tree.
 */
export default function FocusBar({
  names,
  trail,
  onBack,
  generations,
  onGenerations,
  showAll,
  onShowAll,
  shown,
  total,
}) {
  const steps = trail.slice(-TRAIL_SHOWN)
  return (
    <div className="absolute bottom-4 left-4 z-10 flex max-w-[calc(100%-32px)] flex-wrap items-center gap-2 rounded-xl border border-rule bg-card p-2 text-sm text-ink">
      {!showAll && (
        <>
          {trail.length > 1 && (
            <Button variant="soft" onClick={onBack} aria-label="Back" title="Back">
              ←
            </Button>
          )}
          {/* first names keep it short; hovering gives them in full */}
          <span className="px-1" title={steps.map((id) => names.get(id)).join(' › ')}>
            {trail.length > steps.length && '… › '}
            {steps.map((id) => firstName(names.get(id))).join(' › ')}
          </span>
          <label className="flex items-center gap-1.5 text-muted" title="Generations shown up and down">
            Generations
            <select
              value={generations}
              onChange={(e) => onGenerations(Number(e.target.value))}
              className="min-h-9 cursor-pointer rounded-lg border border-rule bg-card px-2 text-ink"
            >
              {GENERATION_CHOICES.map((n) => (
                <option key={n} value={n}>
                  ±{n}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <Button variant="soft" onClick={() => onShowAll(!showAll)}>
        {showAll ? 'Focus view' : 'Show everyone'}
      </Button>
      <span className="px-1 text-[13px] text-muted" title="People shown">
        {shown.toLocaleString()} of {total.toLocaleString()}
      </span>
    </div>
  )
}
