import { Button } from '../ui'

// How far up and down the focus window can reach.
const GENERATION_CHOICES = [2, 3, 4, 5]
// A long trail shows only its latest steps.
const TRAIL_SHOWN = 3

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
          <Button variant="soft" onClick={onBack} disabled={trail.length < 2}>
            Back
          </Button>
          <span className="px-1">
            {trail.length > steps.length && '… › '}
            {steps.map((id) => names.get(id)).join(' › ')}
          </span>
          <label className="flex items-center gap-1.5 text-muted">
            Generations
            <select
              value={generations}
              onChange={(e) => onGenerations(Number(e.target.value))}
              className="min-h-9 cursor-pointer rounded-lg border border-rule bg-card px-2 text-ink"
            >
              {GENERATION_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {n} up and down
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <Button variant="soft" onClick={() => onShowAll(!showAll)}>
        {showAll ? 'Focus view' : 'Fit all'}
      </Button>
      <span className="px-1 text-[13px] text-muted">
        Showing {shown.toLocaleString()} of {total.toLocaleString()} people
      </span>
    </div>
  )
}
