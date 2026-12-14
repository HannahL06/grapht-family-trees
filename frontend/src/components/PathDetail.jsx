import { useMemo, useState } from 'react'
import { pathRoutes } from '../graph/pathChain'
import { Button } from './ui'

/**
 * The small line under a step's name: what this person is to the one above.
 * `before` is that step, with the names already looked up.
 */
function note(step, before) {
  if (!before) return 'Start'
  const whose = before.ids.length > 1 ? 'Their' : `${before.name}’s`
  if (step.relation === 'spouse') return `Married to ${before.name}`
  if (step.relation === 'child') return `${whose} child`
  if (!step.top) return `${whose} parent`
  return step.ids.length > 1 ? `${whose} parents, the common ancestors` : `${whose} parent, the common ancestor`
}

/**
 * The people along one relationship path, in order from the first person to the
 * second. A path reached more than one way shows one route at a time.
 */
export default function PathDetail({ path, personA, personB, nameOf }) {
  const { routes, more } = useMemo(() => pathRoutes(path, personA, personB), [path, personA, personB])
  const [index, setIndex] = useState(0)
  const steps = (routes[index] ?? []).map((step) => ({
    ...step,
    name: step.ids.map(nameOf).join(' and '),
  }))

  return (
    <div className="shrink-0 rounded-2xl border border-rule bg-card px-4 py-3 shadow-card">
      {routes.length > 1 && (
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-rule pb-2.5">
          <Button variant="soft" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            Previous
          </Button>
          <span role="status" className="text-[13px] text-muted">
            Route {index + 1} of {routes.length}
            {more ? '+' : ''}
          </span>
          <Button variant="soft" disabled={index === routes.length - 1} onClick={() => setIndex(index + 1)}>
            Next
          </Button>
        </div>
      )}
      <ol>
        {steps.map((step, i) => (
          <li key={step.ids.join('+')} className="relative pb-3.5 pl-6 last:pb-0">
            {/* the dot, and the line down to the next person */}
            <span
              aria-hidden="true"
              className={`absolute top-1.5 left-0 size-2.5 rounded-full ${step.top ? 'bg-accent' : 'bg-node-b'}`}
            />
            {i < steps.length - 1 && (
              <span aria-hidden="true" className="absolute top-4 bottom-[-6px] left-1 w-0.5 bg-edge" />
            )}
            <span className="block text-sm font-medium break-words text-ink">{step.name}</span>
            <span className="block text-[13px] text-muted">{note(step, steps[i - 1])}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
