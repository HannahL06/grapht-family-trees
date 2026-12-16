import { useEffect, useMemo, useRef, useState } from 'react'
import { closeFamily, mostConnected } from '../../graph/closeFamily'
import { buildFamily } from '../../graph/fold'
import Button from '../ui/Button'

const TRAIL = 50 // how far Back reaches

const years = (p) => (p.born || p.died ? `${p.born ?? '?'} – ${p.died ?? ''}` : '')

/** The short upright line joining one generation to the next; clickable if `onClick`. */
const Stem = ({ onClick, title }) => {
  const line = <span aria-hidden="true" className="block h-6 w-px bg-edge" />
  if (!onClick) return line
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} className="cursor-pointer rounded px-3 hover:bg-hover">
      {line}
    </button>
  )
}

const Heading = ({ children }) => <h2 className="text-center text-[13px] font-medium text-muted">{children}</h2>

/**
 * The Family view: one person in the middle with their parents above, partners
 * beside, children below and siblings at the end. Choosing anyone moves them to
 * the middle, so it stays the same size however large the tree is.
 *  - data: { nodes, edges } from GET /trees/{id}/graph
 *  - details: the people list, for years
 *  - children: the selected person's card
 */
export default function FamilyView({ data, details, selectedId, onSelect, onOpen, onAddChild, onAddSibling, children }) {
  const family = useMemo(() => (data && details ? buildFamily(data, details) : null), [data, details])
  // the people who have been in the middle, the current one last
  const [trail, setTrail] = useState([])
  const boxRef = useRef(null)

  // whoever is selected (here, in search, or newly added) goes to the middle
  if (selectedId && selectedId !== trail.at(-1)) setTrail([...trail, selectedId].slice(-TRAIL))

  const known = family ? trail.filter((id) => family.people.has(id)) : []
  const centreId = known.at(-1) ?? (family ? mostConnected(family) : null)
  const close = useMemo(() => (centreId ? closeFamily(family, centreId) : null), [family, centreId])

  useEffect(() => {
    boxRef.current?.scrollTo(0, 0)
  }, [centreId])

  function back() {
    const before = known.slice(0, -1)
    setTrail(before)
    onSelect(before.at(-1) ?? null)
  }

  const card = (id, middle = false) => {
    const p = family.people.get(id)
    return (
      <button
        key={id}
        type="button"
        data-person={id}
        aria-current={middle || undefined}
        // one click selects. A double click's second click is ignored, as the
        // layout has moved under the pointer by then, so only the person in the
        // middle opens their card that way. The keyboard opens it directly.
        onClick={(e) => e.detail < 2 && (e.detail === 0 ? onOpen(id) : onSelect(id))}
        onDoubleClick={middle ? () => onOpen(id) : undefined}
        className={`flex min-h-16 w-36 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border bg-card px-2 py-2 text-center shadow-card hover:bg-hover ${
          middle ? 'border-accent ring-2 ring-accent' : 'border-rule'
        }`}
      >
        <span className="text-[13px] leading-4 font-medium text-ink">{p.name}</span>
        <span className="text-[11px] text-muted">{years(p)}</span>
      </button>
    )
  }

  const nameOf = (id) => family.people.get(id).name

  const group = (key, title, ids) => (
    <section key={key} className="flex flex-col items-center gap-2 rounded-2xl border border-rule p-3">
      <Heading>{title}</Heading>
      <div className="flex flex-wrap justify-center gap-2">{ids.map((id) => card(id))}</div>
    </section>
  )

  return (
    <div className="absolute inset-0">
      <div
        ref={boxRef}
        onClick={(e) => e.detail < 2 && !e.target.closest('button') && onSelect(null)}
        // room on the right for the selected person's card, where there is any
        className={`absolute inset-0 overflow-auto px-4 pt-16 pb-8 ${children ? 'lg:pr-80' : ''}`}
      >
        {close && (
          <div className="mx-auto flex max-w-4xl flex-col items-center">
            {close.parents.length > 0 && (
              <>
                <Heading>Parents</Heading>
                <div className="mt-2 flex flex-wrap justify-center gap-3">{close.parents.map((id) => card(id))}</div>
                <Stem title={`Add a sibling of ${nameOf(centreId)}`} onClick={() => onAddSibling(centreId)} />
              </>
            )}

            {/* partners are stacked, so each marriage line starts at the person in the middle */}
            <div className="flex items-center justify-center">
              {card(centreId, true)}
              {close.partners.length > 0 && (
                <div className="flex flex-col gap-2">
                  {close.partners.map((s) => (
                    <div key={s.id} className="flex items-center">
                      <button
                        type="button"
                        title="Add a child"
                        aria-label={`Add a child of ${nameOf(centreId)} and ${nameOf(s.id)}`}
                        onClick={() => onAddChild([centreId, s.id])}
                        className="flex w-16 cursor-pointer flex-col items-center rounded p-0 text-[11px] text-muted hover:bg-hover"
                      >
                        <span>{s.year ?? ''}</span>
                        <span aria-hidden="true" className="my-0.5 block h-px w-full bg-married" />
                        <span>{s.divorced ? 'divorced' : 'married'}</span>
                      </button>
                      {card(s.id)}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {close.children.length > 0 && (
              <>
                <Stem />
                <div className="flex flex-wrap items-start justify-center gap-3">
                  {close.children.map(({ other, step, ids }) =>
                    group(
                      `${step}:${other}`,
                      step
                        ? `Step-children, from ${nameOf(other)}`
                        : other
                          ? `Children with ${nameOf(other)}`
                          : 'Children',
                      ids,
                    ),
                  )}
                </div>
              </>
            )}

            {close.siblings.length > 0 && (
              <div className="mt-8 flex w-full flex-wrap items-start justify-center gap-3 border-t border-rule pt-6">
                {close.siblings.map(({ through, ids }) =>
                  group(
                    `sibling:${through}`,
                    through ? `Half-siblings, through ${nameOf(through)}` : 'Brothers and sisters',
                    ids,
                  ),
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {known.length > 0 && (
        <Button variant="soft" className="absolute top-4 left-4 bg-card" onClick={back}>
          Back
        </Button>
      )}

      {/* the selected person's card, where the other views show it */}
      {children && (
        <div className="absolute top-[76px] right-6 z-10 flex max-h-[calc(100%-100px)]">{children}</div>
      )}
    </div>
  )
}
