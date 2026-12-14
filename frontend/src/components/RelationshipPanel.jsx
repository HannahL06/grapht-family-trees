import { useEffect, useState } from 'react'
import { getRelationshipPath } from '../api/analysis'
import { errorMessage } from '../api/auth'
import PathCard from './PathCard'
import PersonPicker from './PersonPicker'
import { CloseIcon } from './ui'

/**
 * The relationship calculator: a column beside the tree with a header card
 * (pick two people) and one flat card per relationship path. Only the list
 * scrolls, so the tree stays where it is. The picked path is passed up with
 * onHighlight so the tree can colour its edges; nothing is highlighted
 * until a card is picked. `showsPaths` is false in a view that can't draw one;
 * the panel then says so and marks no card. Choosing someone in the tree
 * (`selectedId`) puts them in whichever field is still empty.
 */
export default function RelationshipPanel({ treeId, people, initialA, selectedId = null, showsPaths = true, onHighlight, onClose }) {
  const [a, setA] = useState(initialA ?? null)
  const [b, setB] = useState(null)
  const [result, setResult] = useState(null) // { a, b, paths } for the people it was fetched for
  const [picked, setPicked] = useState(null) // index of the highlighted card
  const [failure, setFailure] = useState(null) // { a, b, message } for the people that failed

  // starts as the current selection, so only a later choice fills a field
  const [seen, setSeen] = useState(selectedId)
  if (selectedId !== seen) {
    setSeen(selectedId)
    if (selectedId && !a && selectedId !== b) setA(selectedId)
    else if (selectedId && !b && selectedId !== a) setB(selectedId)
  }

  const ready = Boolean(a && b && a !== b)

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    getRelationshipPath(treeId, a, b)
      .then((data) => {
        if (cancelled) return
        setResult({ a, b, paths: data.paths })
        setPicked(data.paths.length ? 0 : null) // the closest relationship first
      })
      .catch((err) => !cancelled && setFailure({ a, b, message: errorMessage(err) }))
    return () => {
      cancelled = true
    }
  }, [treeId, a, b, ready])

  // ignore a result that belongs to people picked before the current two
  const current = result && result.a === a && result.b === b ? result : null
  const paths = current?.paths ?? []
  const error = failure && failure.a === a && failure.b === b ? failure.message : ''
  const shown = picked !== null && paths[picked] ? paths[picked] : null

  // `ends` are the two people asked about, so the tree can fill their boxes
  useEffect(() => {
    onHighlight(shown && { ...shown, ends: [current.a, current.b] })
  }, [shown, current, onHighlight])
  useEffect(() => () => onHighlight(null), [onHighlight])

  const nameOf = (id) => people.find((p) => p.id === id)?.name ?? ''
  let status = 'Pick two people.'
  if (a && b && a === b) status = 'Pick two different people.'
  else if (error) status = error
  else if (ready && !current) status = 'Looking…'
  else if (current) {
    status = paths.length
      ? `${paths.length} ${paths.length === 1 ? 'path' : 'paths'}. Labels say what ${nameOf(b)} is to ${nameOf(a)}.`
      : 'No common ancestor or marriage between them.'
  }

  return (
    <aside className="flex min-h-0 w-72 shrink-0 flex-col gap-2 border-l border-rule bg-page p-3">
      <div className="flex shrink-0 items-start gap-1.5 rounded-xl border border-rule bg-card py-2.5 pr-2 pl-3.5 shadow-card">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <PersonPicker label="First person" people={people} value={a} onChange={setA} />
          <PersonPicker label="Second person" people={people} value={b} onChange={setB} />
          <p role="status" className="text-[13px] text-muted">
            {status}
          </p>
          {!showsPaths && (
            <p className="text-[13px] font-medium text-ink">Switch to another view to see relationship paths.</p>
          )}
        </div>
        <button
          type="button"
          aria-label="Close the relationship calculator"
          title="Close"
          onClick={onClose}
          className="flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-md bg-transparent text-accent hover:bg-hover"
        >
          <CloseIcon size={15} strokeWidth={1.8} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {paths.map((path, i) => (
          <PathCard
            key={`${path.ancestors.map((a) => a.id).join('+')}-${path.depth_a}-${path.depth_b}`}
            path={path}
            selected={showsPaths && i === picked}
            onClick={() => setPicked(i === picked ? null : i)}
          />
        ))}
      </div>
    </aside>
  )
}
