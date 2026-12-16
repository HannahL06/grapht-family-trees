import { useEffect, useMemo, useRef, useState } from 'react'
import { buildFamily, findRoots, startOptions } from '../../graph/fold'
import {
  bestRoot,
  CARD_H,
  CARD_W,
  COL_W,
  familyLines,
  fitHidden,
  layoutTimeline,
  STUB_H,
} from '../../graph/timeline'
import { MAX_ZOOM, MIN_ZOOM, usePanZoom, ZOOM_STEP } from '../../hooks/usePanZoom'
import { Button, CloseIcon } from '../ui'

const TOP = 92 // room for the "Start from" menu and the column headings
const MIN_FIT = 0.8 // the smallest the map is shrunk to fit; names stay readable
const MORE = 8 // children opened by one click on a "+n more" card

// written out so Tailwind sees each class
const STROKE = ['stroke-route-1', 'stroke-route-2', 'stroke-route-3', 'stroke-route-4', 'stroke-route-5', 'stroke-route-6']
const BORDER = ['border-route-1', 'border-route-2', 'border-route-3', 'border-route-4', 'border-route-5', 'border-route-6']

const years = (p) => (p.born || p.died ? `${p.born ?? '?'} – ${p.died ?? ''}` : '')

/** One person: a "station" with a ring in the color of the line that reaches them. */
function Station({ person, selected, end, onPath, onPick }) {
  let look = 'border-rule bg-card hover:bg-hover'
  if (end) look = 'border-path bg-path'
  else if (onPath) look = 'border-2 border-path bg-path-soft'
  return (
    <button
      type="button"
      data-person={person.id}
      title={person.name}
      aria-pressed={selected}
      // one click selects; a double click, or Enter, also opens their card
      onClick={(e) => onPick(person.id, e.detail !== 1)}
      className={`absolute flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-left shadow-card ${look} ${
        selected ? 'ring-[2.5px] ring-ink' : ''
      }`}
      style={{ left: person.x, top: person.y, width: CARD_W, height: CARD_H }}
    >
      <span
        aria-hidden="true"
        className={`size-4 shrink-0 rounded-full border-[3.5px] bg-card ${BORDER[person.color] ?? 'border-off'}`}
      />
      <span className="flex min-w-0 flex-col">
        <span className={`line-clamp-2 text-[13px] leading-4 font-medium ${end ? 'text-on-path' : 'text-ink'}`}>
          {person.name}
        </span>
        <span className={`text-[11px] ${end ? 'text-on-path' : 'text-muted'}`}>{years(person)}</span>
      </span>
    </button>
  )
}

/** A wide invisible line over a drawn one, so it can be clicked. */
const HitLine = ({ d, title, onClick }) => (
  <path
    data-line
    d={d}
    fill="none"
    strokeWidth="14"
    onClick={onClick}
    className="cursor-pointer stroke-transparent hover:stroke-accent/25"
    style={{ pointerEvents: 'stroke' }}
  >
    <title>{title}</title>
  </path>
)

/** Tick which of a family's children are drawn. */
function ChildPicker({ title, childList, hidden, onChange, onClose }) {
  const ids = childList.map((c) => c.id)
  return (
    <div
      data-overlay
      role="dialog"
      aria-label={title}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="absolute top-[76px] right-6 z-20 flex max-h-[calc(100%-140px)] w-64 cursor-auto flex-col gap-2 rounded-xl border border-rule bg-card p-3 shadow-card"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-ink">{title}</p>
        <button
          type="button"
          autoFocus
          aria-label="Close the list of children"
          onClick={onClose}
          className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover"
        >
          <CloseIcon size={12} strokeWidth={2.2} />
        </button>
      </div>
      <div className="flex gap-2">
        <Button variant="soft" onClick={() => onChange(ids, true)}>
          All
        </Button>
        <Button variant="soft" onClick={() => onChange(ids, false)}>
          None
        </Button>
      </div>
      <div className="flex min-h-0 flex-col overflow-y-auto">
        {childList.map((child) => (
          <label key={child.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1.5 text-sm text-ink hover:bg-hover">
            <input
              type="checkbox"
              checked={!hidden.has(child.id)}
              onChange={(e) => onChange([child.id], e.target.checked)}
              className="size-4 accent-accent"
            />
            <span className="min-w-0 flex-1 truncate">{child.name}</span>
            <span className="text-xs text-muted">{child.born}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

/**
 * The Timeline view (see graph/timeline.js): columns by birth year from left to
 * right, joined by colored family lines.
 *  - data: { nodes, edges } from GET /trees/{id}/graph
 *  - details: the people list, for years
 *  - children: the selected person's card
 */
export default function TimelineView({ data, details, selectedId, onSelect, onOpen, path = null, onAddChild, onAddSibling, children }) {
  const family = useMemo(() => (data && details ? buildFamily(data, details) : null), [data, details])
  const roots = useMemo(() => (family ? findRoots(family) : []), [family])
  // children shown (true) or hidden (false) by hand; the rest follow what fits
  const [overrides, setOverrides] = useState(() => new Map())
  // the canvas size the opening branches were fitted to
  const [fitSize, setFitSize] = useState(null)
  const [picking, setPicking] = useState(null) // the unit whose children are being ticked
  // the menu choice, and what had to be on screen when it was made
  const [choice, setChoice] = useState({ id: null, for: '' })

  // people who must be drawn, whatever is hidden
  const wanted = useMemo(() => {
    const ids = [...(path?.ends ?? []), ...(path?.edges.flat() ?? [])]
    if (selectedId) ids.push(selectedId)
    return [...new Set(ids)].filter((id) => family?.people.has(id))
  }, [path, selectedId, family])
  const wantedKey = wanted.join()

  const rootId = useMemo(() => {
    if (!family || !roots.length) return null
    const chosen = family.people.has(choice.id) ? choice.id : roots[0].id
    // a choice made with these people already wanted stands
    if (!wanted.length || choice.for === wantedKey) return chosen
    return bestRoot(family, roots, chosen, wanted)
  }, [family, roots, choice, wanted, wantedKey])

  const folded = useMemo(() => {
    if (!rootId || !fitSize) return null
    return fitHidden(family, rootId, {
      width: (fitSize.width - 64) / MIN_FIT,
      height: (fitSize.height - TOP - 24) / MIN_FIT,
    })
  }, [family, rootId, fitSize])

  const hidden = useMemo(() => {
    const ids = new Set(folded)
    for (const [id, shown] of overrides) {
      if (shown) ids.delete(id)
      else ids.add(id)
    }
    return ids
  }, [folded, overrides])

  const layout = useMemo(
    () => (folded ? layoutTimeline(family, rootId, { hidden, wanted }) : null),
    [family, rootId, folded, hidden, wanted],
  )

  /** The whole map in the middle, shrunk a little if need be; else its first couple. */
  const home = ({ width, height }) => {
    if (!layout) return { x: 40, y: TOP, k: 1 }
    const first = layout.units.at(-1) // the root is placed last
    const room = Math.min((width - 64) / layout.width, (height - TOP - 24) / layout.height)
    const k = Math.min(1, Math.max(MIN_FIT, room))
    return {
      x: Math.max(32, (width - layout.width * k) / 2),
      y:
        layout.height * k + TOP + 24 <= height
          ? Math.max(TOP, (height - layout.height * k) / 2)
          : height / 2 - (first.y + first.h / 2) * k,
      k,
    }
  }
  const { boxRef, view, size, setPan, zoomBy, handlers } = usePanZoom(home, () => {
    setPicking(null)
    onSelect(null)
  })
  // fitted once, so opening the side panel does not fold branches back up
  if (!fitSize && size.width) setFitSize(size)

  // Someone selected from outside (search, the Member page): bring them into view.
  const shownRef = useRef(null)
  useEffect(() => {
    if (!selectedId) {
      shownRef.current = null
      return
    }
    if (!layout || !size.width || shownRef.current === selectedId) return
    const person = layout.units.flatMap((u) => u.members).find((m) => m.id === selectedId)
    if (!person) return
    shownRef.current = selectedId
    const x = view.x + person.x * view.k
    const y = view.y + person.y * view.k
    if (x > 0 && y > 0 && x + CARD_W * view.k < size.width && y + CARD_H * view.k < size.height) return
    setPan({
      x: size.width / 2 - (person.x + CARD_W / 2) * view.k,
      y: size.height / 2 - (person.y + CARD_H / 2) * view.k,
      k: view.k,
    })
  }, [selectedId, layout, size, view, setPan])

  const pathIds = new Set(path?.edges.flat() ?? [])
  const ends = new Set(path?.ends ?? [])
  const pathEdges = new Set((path?.edges ?? []).map(([p, c]) => `${p}>${c}`))

  function pick(id, open) {
    shownRef.current = id
    setPicking(null)
    ;(open ? onOpen : onSelect)(id)
  }

  /** Show or hide some children, keeping their parents still on screen. */
  function setShown(ids, shown, unitKey) {
    const next = new Set(hidden)
    for (const id of ids) {
      if (shown) next.delete(id)
      else next.add(id)
    }
    const before = layout.units.find((u) => u.key === unitKey)
    const after = layoutTimeline(family, rootId, { hidden: next, wanted: [] }).units.find((u) => u.key === unitKey)
    setOverrides((old) => new Map([...old, ...ids.map((id) => [id, shown])]))
    // a selection would keep its own branch open
    onSelect(null)
    if (before && after) {
      setPan({
        x: view.x + (before.x - after.x) * view.k,
        y: view.y + (before.y - after.y) * view.k,
        k: view.k,
      })
    }
  }

  /** Open every branch, or fold away all the first couple's descendants. */
  function setAll(shown) {
    setOverrides(new Map([...family.parents.keys()].map((id) => [id, shown])))
    setPicking(null)
    // a selection would keep its own branch open
    onSelect(null)
    setPan(null)
  }

  function chooseRoot(id) {
    setChoice({ id, for: wantedKey })
    setPicking(null)
    setPan(null)
  }

  const nameOf = (id) => family.people.get(id).name
  const rootName = (id) => {
    const spouse = family.spouses.get(id)[0]
    return spouse ? `${nameOf(id)} & ${nameOf(spouse.id)}` : nameOf(id)
  }
  const picked = picking && layout?.units.find((u) => u.key === picking)
  const lines = layout?.families.map((f) => ({ f, ...familyLines(f) })) ?? []

  return (
    <div ref={boxRef} {...handlers} className="absolute inset-0 cursor-grab touch-none overflow-hidden select-none">
      {layout && (
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
        >
          {/* one band per stretch of birth years */}
          {layout.columns.map((label, i) => (
            <div
              key={i}
              aria-hidden="true"
              className={`absolute rounded-2xl ${i % 2 ? '' : 'bg-hover/60'}`}
              style={{ left: i * COL_W - 24, top: -40, width: COL_W, height: layout.height + 64 }}
            />
          ))}
          <svg className="absolute top-0 left-0 overflow-visible" width="1" height="1" aria-hidden="true">
            {lines.map(({ f, parents, children: kids }) => (
              <g
                key={`${f.unit.key}/${f.key}`}
                fill="none"
                strokeWidth="4"
                strokeLinecap="round"
                opacity={path ? 0.3 : f.marriage?.divorced ? 0.55 : 1}
                className={STROKE[f.color]}
              >
                {[...parents, ...kids].map((line) => (
                  <path key={line.id ?? line.key} d={line.d} />
                ))}
              </g>
            ))}
            {/* the relationship path goes on top, so no other line cuts across it */}
            {lines
              .filter(({ f }) => path?.marriage?.every((id) => f.parentIds.includes(id)))
              .flatMap(({ f, parents }) =>
                parents.map((line) => (
                  <path
                    key={`wed:${f.key}:${line.id}`}
                    d={line.d}
                    fill="none"
                    strokeWidth="5"
                    strokeLinecap="round"
                    className="stroke-path"
                  />
                )),
              )}
            {lines.flatMap(({ f, parents, children: kids }) => {
              const lit = kids.filter((k) => f.parentIds.some((p) => pathEdges.has(`${p}>${k.childId}`)))
              if (!lit.length) return []
              const from = parents.filter((p) => lit.some((k) => pathEdges.has(`${p.id}>${k.childId}`)))
              return [...from, ...lit].map((line) => (
                <path
                  key={`${f.key}:${line.id ?? line.key}`}
                  d={line.d}
                  fill="none"
                  strokeWidth="5"
                  strokeLinecap="round"
                  className="stroke-path"
                />
              ))
            })}
            {/* click the parents' lines for a child, a child's line for a sibling */}
            {lines.map(({ f, parents, children: kids }) => (
              <g key={`hit:${f.unit.key}/${f.key}`}>
                {kids
                  .filter((k) => k.childId)
                  .map((k) => (
                    <HitLine key={k.key} d={k.d} title="Add a sibling" onClick={() => onAddSibling(k.childId)} />
                  ))}
                {parents.map((p) => (
                  <HitLine key={p.id} d={p.d} title="Add a child" onClick={() => onAddChild(f.parentIds)} />
                ))}
              </g>
            ))}
          </svg>
          {/* where the parents' lines meet: the marriage year */}
          {lines.map(({ f, hub }) => (
            <button
              key={`${f.unit.key}/${f.key}`}
              type="button"
              title={f.marriage?.divorced ? 'Divorced. Add a child' : 'Add a child'}
              aria-label={`Add a child of ${f.parentIds.map(nameOf).join(' and ')}`}
              onClick={() => onAddChild(f.parentIds)}
              className={`cursor-pointer p-0 hover:bg-hover absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-card text-[11px] font-medium whitespace-nowrap text-muted ${BORDER[f.color]} ${
                f.marriage?.year || f.marriage?.divorced ? 'px-1.5' : 'size-3'
              }`}
              style={{ left: hub.x, top: hub.y }}
            >
              {f.marriage?.year}
              {f.marriage?.divorced && ' div.'}
            </button>
          ))}
          {layout.units.map((unit) => (
            <div key={unit.key}>
              {unit.members.map((p) => (
                <Station
                  key={p.id}
                  person={p}
                  selected={p.id === selectedId}
                  end={ends.has(p.id)}
                  onPath={pathIds.has(p.id)}
                  onPick={pick}
                />
              ))}
              {unit.childCount > 0 && (
                <button
                  type="button"
                  aria-expanded={picking === unit.key}
                  title="Choose which children to show"
                  onClick={() => {
                    onSelect(null)
                    setPicking(picking === unit.key ? null : unit.key)
                  }}
                  className="absolute flex h-6 cursor-pointer items-center whitespace-nowrap rounded-full border border-rule bg-card px-2.5 text-xs font-medium text-accent hover:bg-hover"
                  style={{ left: unit.x, top: unit.y + unit.h - 24 }}
                >
                  {unit.childCount === 1 ? '1 child' : `${unit.childCount} children`} ▾
                </button>
              )}
            </div>
          ))}
          {layout.stubs.map((stub) => (
            <button
              key={stub.key}
              type="button"
              title="Show more of this family"
              onClick={() => setShown(stub.ids.slice(0, MORE), true, stub.unitKey)}
              className="absolute cursor-pointer rounded-xl border border-dashed border-off bg-card text-[13px] font-medium text-muted hover:text-accent"
              style={{ left: stub.x, top: stub.y, width: CARD_W, height: STUB_H }}
            >
              +{stub.ids.length} more
            </button>
          ))}
        </div>
      )}

      {/* each column's years, kept at the top however far down you scroll */}
      {layout?.columns.map(
        (label, i) =>
          label && (
            <p
              key={i}
              className="pointer-events-none absolute -translate-x-1/2 rounded-full border border-rule bg-card px-3 py-1 text-xs font-medium whitespace-nowrap text-ink shadow-card"
              style={{
                left: view.x + (i * COL_W + CARD_W / 2) * view.k,
                top: Math.max(roots.length > 1 ? 60 : 12, view.y - 40 * view.k),
              }}
            >
              {label}
            </p>
          ),
      )}

      {roots.length > 1 && (
        <label data-overlay className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-xl bg-canvas p-1 pl-2 text-sm text-muted">
          Start from
          <select
            value={rootId ?? ''}
            onChange={(e) => chooseRoot(e.target.value)}
            className="min-h-9 max-w-72 cursor-pointer rounded-lg border border-rule bg-card px-2 text-sm text-ink"
          >
            {startOptions(roots, rootId).map((r) => (
              <option key={r.id} value={r.id}>
                {rootName(r.id)} ({r.descendants})
              </option>
            ))}
          </select>
        </label>
      )}

      {picked && (
        <ChildPicker
          title={`Children of ${picked.members.map((m) => m.name.split(' ')[0]).join(' & ')}`}
          childList={picked.childIds.map((id) => family.people.get(id))}
          hidden={hidden}
          onChange={(ids, shown) => setShown(ids, shown, picked.key)}
          onClose={() => setPicking(null)}
        />
      )}

      {/* open or fold every branch, or go back to what fits */}
      {layout && (
        <div data-overlay className="absolute bottom-4 left-4 z-10 flex gap-2">
          <Button
            variant="soft"
            onClick={() => setAll(true)}
          >
            Expand all
          </Button>
          <Button variant="soft" onClick={() => setAll(false)}>
            Hide all
          </Button>
          <Button
            variant="soft"
            onClick={() => {
              setOverrides(new Map())
              setFitSize(size)
              setPicking(null)
              onSelect(null)
              setPan(null)
            }}
          >
            Fit to screen
          </Button>
        </div>
      )}

      <div
        data-overlay
        role="group"
        aria-label="Zoom"
        className="absolute right-6 bottom-4 z-10 flex cursor-auto items-center rounded-lg border border-rule bg-card text-sm text-ink"
      >
        <button
          type="button"
          aria-label="Zoom out"
          disabled={view.k <= MIN_ZOOM}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
          className="size-9 cursor-pointer rounded-l-lg text-lg hover:bg-hover disabled:cursor-default disabled:text-off"
        >
          −
        </button>
        <button
          type="button"
          aria-label="Reset zoom to 100%"
          onClick={() => zoomBy(1 / view.k)}
          className="min-h-9 w-14 cursor-pointer text-xs font-medium hover:bg-hover"
        >
          {Math.round(view.k * 100)}%
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          disabled={view.k >= MAX_ZOOM}
          onClick={() => zoomBy(ZOOM_STEP)}
          className="size-9 cursor-pointer rounded-r-lg text-lg hover:bg-hover disabled:cursor-default disabled:text-off"
        >
          +
        </button>
      </div>

      {/* the selected person's card, where the other views show it */}
      {children && (
        <div data-overlay className="absolute top-[76px] right-6 z-10 flex max-h-[calc(100%-140px)] cursor-auto select-text">
          {children}
        </div>
      )}
    </div>
  )
}
