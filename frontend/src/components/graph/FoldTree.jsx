import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildFamily,
  findRoots,
  layoutFold,
  PERSON_H,
  PERSON_W,
  revealPath,
  revealPerson,
  startOptions,
} from '../../graph/fold'

const TOP = 72 // room for the "Start from" menu
const NONE = new Set()
const NO_CHOICE = new Map()
const MIN_ZOOM = 0.25
const MAX_ZOOM = 2
const ZOOM_STEP = 1.25 // one press of + or −

/** The view zoomed by `factor`, with the point (px, py) of the canvas staying put. */
function zoomAt(view, factor, px, py) {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k * factor))
  const f = k / view.k
  return { x: px - (px - view.x) * f, y: py - (py - view.y) * f, k }
}

const years = (p) => (p.born || p.died ? `${p.born ?? '?'} – ${p.died ?? ''}` : '')

const Chevron = ({ up, size = 11 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={up ? 'rotate-180' : ''}
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
)

/** A link's line: down, across and down, with the hook from under a child's arrow to the child. */
const linkPath = (l) =>
  `M${l.x1} ${l.y1}V${l.midY}H${l.x2}V${l.y2}` +
  (l.childX === undefined ? '' : `M${l.x2} ${l.hookY}H${l.childX}V${l.childY}`)

/** A line of the highlighted relationship path, on a halo that lifts it off the others. */
const PathLine = ({ d }) => (
  <>
    <path d={d} fill="none" strokeWidth="10" className="stroke-page" />
    <path d={d} fill="none" strokeWidth="4" className="stroke-path" />
  </>
)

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

/** A person and their spouses, one box each, and the arrow that drops their children down. */
function FamilyUnit({ unit, selectedId, onPick, onToggle, pathIds, ends }) {
  return (
    <div data-key={unit.key} className="absolute" style={{ left: unit.x, top: unit.y, width: unit.w, height: unit.h }}>
      {unit.members.map((p) => {
        const end = ends.has(p.id)
        let look = 'border-rule bg-card hover:bg-hover'
        if (end) look = 'border-path bg-path'
        else if (pathIds.has(p.id)) look = 'border-2 border-path bg-path-soft'
        return (
          <button
            key={p.id}
            type="button"
            data-person={p.id}
            title={p.name}
            aria-pressed={p.id === selectedId}
            // one click selects; a double click, or Enter, also opens their card
            onClick={(e) => onPick(p.id, e.detail !== 1)}
            className={`absolute top-0 flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border px-2 text-center shadow-card ${look} ${
              p.id === selectedId ? 'ring-[2.5px] ring-ink' : ''
            }`}
            style={{ left: p.x, width: PERSON_W, height: PERSON_H }}
          >
            <span className={`line-clamp-3 text-xs leading-[15px] font-medium ${end ? 'text-on-path' : 'text-ink'}`}>
              {p.name}
            </span>
            <span className={`text-[11px] leading-[13px] ${end ? 'text-on-path' : 'text-muted'}`}>{years(p)}</span>
          </button>
        )
      })}
      {unit.childCount > 0 && (
        <button
          type="button"
          aria-expanded={unit.open}
          aria-label={`${unit.open ? 'Hide' : 'Show'} ${unit.childCount === 1 ? '1 child' : `${unit.childCount} children`}`}
          onClick={() => onToggle(unit.key)}
          className="absolute flex h-6 w-11 -translate-x-1/2 cursor-pointer items-center justify-center gap-1 rounded-full border border-rule bg-canvas text-xs font-medium text-accent hover:bg-hover"
          style={{ left: unit.dropX, top: PERSON_H + 8 }}
        >
          {unit.childCount}
          <Chevron up={unit.open} />
        </button>
      )}
    </div>
  )
}

/**
 * The Drop-down tree view (see graph/fold.js). The canvas is panned by dragging
 * or scrolling, and zoomed by pinching, Ctrl+scrolling or the buttons. Folding and unfolding never recenters: whatever was clicked
 * stays exactly where it is on screen.
 * A relationship path unfolds whatever it needs and moves into view; dropping it
 * puts the folding, position and zoom back.
 *  - data: { nodes, edges } from GET /trees/{id}/graph
 *  - details: the people list, for years
 *  - children: the selected person's card
 */
export default function FoldTree({ data, details, selectedId, onSelect, onOpen, path = null, onAddChild, onAddSibling, children }) {
  const family = useMemo(() => (data && details ? buildFamily(data, details) : null), [data, details])
  const roots = useMemo(() => (family ? findRoots(family) : []), [family])
  const [chosenRoot, setChosenRoot] = useState(null)
  const [open, setOpen] = useState(NONE)
  const [choice, setChoice] = useState(NO_CHOICE)
  const [up, setUp] = useState(NONE) // whose parents are shown above them
  const [width, setWidth] = useState(0)
  const [pan, setPan] = useState(null) // null until the first card is placed
  const [rootPick, setRootPick] = useState(null) // {path, id}: a start chosen while a path shows
  const boxRef = useRef(null)
  const dragRef = useRef(null)
  // the person already brought into view (or picked by clicking their card)
  const shownRef = useRef(null)

  const rootId = family?.people.has(chosenRoot) ? chosenRoot : roots[0]?.id
  // the starting card is open to begin with; closing it is remembered
  const openKeys = useMemo(() => {
    const keys = new Set(open)
    if (keys.has(`closed:${rootId}`)) keys.delete(rootId)
    else keys.add(rootId)
    return keys
  }, [open, rootId])
  /** The layout for this folding, with whatever a relationship path needs unfolded too. */
  const arrange = useCallback(
    (nextOpen, nextChoice, nextUp) => {
      const state = { open: nextOpen, choice: nextChoice, up: nextUp, width }
      const picked = path && rootPick?.path === path
      const shown = path
        ? revealPath(family, roots, picked ? rootPick.id : rootId, path, state, picked)
        : { ...state, rootId }
      return { ...layoutFold(family, shown.rootId, shown), rootId: shown.rootId }
    },
    [family, roots, rootId, width, path, rootPick],
  )
  const layout = useMemo(
    () => (family && rootId && width ? arrange(openKeys, choice, up) : null),
    [arrange, family, rootId, width, openKeys, choice, up],
  )
  const shownRootId = layout?.rootId ?? rootId
  const pathIds = useMemo(() => new Set(path?.edges.flat() ?? []), [path])
  const ends = useMemo(() => new Set(path?.ends ?? []), [path])
  const pathEdges = useMemo(() => new Set((path?.edges ?? []).map(([p, c]) => `${p}>${c}`)), [path])
  const onPath = (parentIds, childId) => parentIds.some((id) => pathEdges.has(`${id}>${childId}`))
  const wed = (ids) => Boolean(path?.marriage?.every((id) => ids.includes(id)))

  const centred = (unit) => ({ x: width / 2 - unit.x - unit.w / 2, y: TOP, k: 1 })
  const view = pan ?? (layout ? centred(layout.units[0]) : { x: 0, y: TOP, k: 1 })

  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
  })

  useEffect(() => {
    const box = boxRef.current
    const observer = new ResizeObserver(() => setWidth(box.clientWidth))
    observer.observe(box)
    // not a React onWheel: that one cannot stop the page from scrolling too
    const wheel = (e) => {
      if (e.target.closest('[data-overlay]')) return
      e.preventDefault()
      // a trackpad pinch arrives as a wheel event with ctrlKey set
      if (e.ctrlKey || e.metaKey) {
        const rect = box.getBoundingClientRect()
        // one mouse wheel notch is about 100, a pinch comes in small steps
        const factor = Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.005)
        setPan((p) => zoomAt(p ?? viewRef.current, factor, e.clientX - rect.left, e.clientY - rect.top))
        return
      }
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
      const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
      setPan((p) => {
        const from = p ?? viewRef.current
        return { ...from, x: from.x - dx, y: from.y - dy }
      })
    }
    box.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      box.removeEventListener('wheel', wheel)
    }
  }, [])

  // A new path is brought into view; without one, the view goes back.
  const framedRef = useRef(null) // the path last framed
  const beforeRef = useRef(null) // {pan} from before any path
  useEffect(() => {
    if (!path) {
      framedRef.current = null
      if (!beforeRef.current) return
      setPan(beforeRef.current.pan)
      beforeRef.current = null
      shownRef.current = null // a selection the path had revealed stays revealed
      return
    }
    if (!layout || framedRef.current === path) return
    framedRef.current = path
    beforeRef.current ??= { pan }
    const wanted = new Set([...(path.ends ?? []), ...path.edges.flat()])
    const spots = layout.units.flatMap((u) =>
      u.members.filter((m) => wanted.has(m.id)).map((m) => ({ x: u.x + m.x, y: u.y })),
    )
    if (!spots.length) return
    const left = Math.min(...spots.map((s) => s.x))
    const top = Math.min(...spots.map((s) => s.y))
    const w = Math.max(...spots.map((s) => s.x)) + PERSON_W - left
    const h = Math.max(...spots.map((s) => s.y)) + PERSON_H - top
    const box = boxRef.current
    const room = Math.min((box.clientWidth - 64) / w, (box.clientHeight - TOP - 24) / h)
    const k = Math.max(MIN_ZOOM, Math.min(viewRef.current.k, room))
    setPan({
      x: box.clientWidth / 2 - (left + w / 2) * k,
      y: (box.clientHeight + TOP) / 2 - (top + h / 2) * k,
      k,
    })
  }, [path, layout, pan])

  // Someone selected from outside (search, the Member page, a newly added
  // person): unfold down to them and bring them into view.
  useEffect(() => {
    if (!selectedId) {
      shownRef.current = null
      return
    }
    if (!family || !width || shownRef.current === selectedId) return
    const holds = (u) => u.members.some((m) => m.id === selectedId)
    /** Pan so the person's box is in the middle of the canvas. */
    const centreOn = (unit) => {
      const person = unit.members.find((m) => m.id === selectedId)
      const { k } = viewRef.current
      setPan({
        x: width / 2 - (unit.x + person.x + PERSON_W / 2) * k,
        y: boxRef.current.clientHeight / 2 - (unit.y + PERSON_H / 2) * k,
        k,
      })
    }
    const already = layout?.units.find(holds)
    if (already) {
      shownRef.current = selectedId
      centreOn(already)
      return
    }
    const found = revealPerson(family, roots, rootId, selectedId)
    if (!found) return
    shownRef.current = selectedId
    // opened first, so these rows get their people ahead of any other
    const nextOpen = new Set([...found.open, ...openKeys])
    for (const key of found.open) nextOpen.delete(`closed:${key}`)
    const nextChoice = new Map(choice)
    for (const key of found.shown) nextChoice.set(key, true)
    const unit = layoutFold(family, found.rootId, { open: nextOpen, choice: nextChoice, width, up }).units.find(holds)
    setChosenRoot(found.rootId)
    setOpen(nextOpen)
    setChoice(nextChoice)
    if (unit) centreOn(unit)
  }, [selectedId, family, width, roots, rootId, openKeys, choice, up, layout])

  /** Apply a fold or unfold, keeping the clicked unit or arrow still on screen. */
  function change(find, nextOpen, nextChoice, nextUp = up) {
    const before = find(layout)
    const keys = new Set(nextOpen)
    if (keys.has(`closed:${rootId}`)) keys.delete(rootId)
    const after = find(arrange(keys, nextChoice, nextUp))
    setOpen(nextOpen)
    setChoice(nextChoice)
    setUp(nextUp)
    if (!after) return
    setPan({ x: view.x + (before.x - after.x) * view.k, y: view.y + (before.y - after.y) * view.k, k: view.k })
  }

  /** The parents' arrow: drop all their children down, or fold them away. */
  function toggle(key) {
    const next = new Set(openKeys)
    // what is on screen: a path may have opened it
    if (layout.units.find((u) => u.key === key).open) {
      next.delete(key)
      if (key === rootId) next.add(`closed:${key}`)
    } else {
      next.add(key)
      next.delete(`closed:${key}`)
    }
    change((l) => l.units.find((u) => u.key === key), next, choice)
  }

  /**
   * An arrow above the children: fold that one child, or show the folded ones
   * it stands for. The parents stay put (a folded child's arrow may move into
   * the shared one).
   */
  function toggleChildren(parentKey, { keys, shown }) {
    const next = new Map(choice)
    for (const key of keys) next.set(key, !shown)
    change((l) => l.units.find((u) => u.key === parentKey), openKeys, next)
  }

  /** Show or hide the parents of someone who married in. */
  function toggleParents(key, shown) {
    const next = new Set(up)
    if (shown) next.delete(key)
    else next.add(key)
    change((l) => l.ups.find((a) => a.key === key), openKeys, choice, next)
  }

  function pick(id, open) {
    shownRef.current = id
    ;(open ? onOpen : onSelect)(id)
  }

  function chooseRoot(id) {
    setChosenRoot(id)
    setRootPick({ path, id })
    beforeRef.current = null // the old position belongs to the other start
    setPan(null)
    onSelect(null)
  }

  function pointerDown(e) {
    if (e.button !== 0 || e.target.closest('button, select, [data-overlay], [data-line]')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, from: view, moved: false }
  }

  function pointerMove(e) {
    const drag = dragRef.current
    if (!drag) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    drag.moved = true
    setPan({ ...drag.from, x: drag.from.x + dx, y: drag.from.y + dy })
  }

  function pointerUp() {
    if (dragRef.current && !dragRef.current.moved) onSelect(null)
    dragRef.current = null
  }

  // Tabbing to a card that is off screen pans to it. (The browser would scroll
  // the box instead, which the scroll handler below undoes.)
  function focusIn(e) {
    if (e.target.closest('[data-overlay]')) return
    const box = boxRef.current.getBoundingClientRect()
    const item = e.target.getBoundingClientRect()
    const x = item.left < box.left || item.right > box.right ? box.left + box.width / 2 - item.left - item.width / 2 : 0
    const y = item.top < box.top || item.bottom > box.bottom ? box.top + box.height / 2 - item.top - item.height / 2 : 0
    if (x || y) setPan({ ...view, x: view.x + x, y: view.y + y })
  }

  /** The buttons zoom about the middle of the canvas. */
  function zoomBy(factor) {
    const box = boxRef.current
    setPan(zoomAt(view, factor, box.clientWidth / 2, box.clientHeight / 2))
  }

  const rootName = (id) => {
    const spouse = family.spouses.get(id)[0]
    const name = family.people.get(id).name
    return spouse ? `${name} & ${family.people.get(spouse.id).name}` : name
  }

  return (
    <div
      ref={boxRef}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerUp}
      onPointerCancel={() => (dragRef.current = null)}
      onFocus={focusIn}
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
      className="absolute inset-0 cursor-grab touch-none overflow-hidden select-none"
    >
      {layout && (
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
        >
          <svg className="absolute top-0 left-0 overflow-visible" width="1" height="1" aria-hidden="true">
            {layout.links.map((l) => (
              <path
                key={l.key}
                d={linkPath(l)}
                fill="none"
                strokeWidth="1.5"
                opacity={path ? 0.55 : 1}
                className="stroke-edge"
              />
            ))}
            {/* relatives whose one box is elsewhere */}
            {layout.crosses.map((c) => {
              const lit = c.people.includes(selectedId)
              return (
                <path
                  key={c.key}
                  d={c.d}
                  fill="none"
                  strokeWidth={lit ? 2.5 : 1.5}
                  opacity={c.divorced ? 0.65 : 1}
                  className={lit ? 'stroke-accent' : c.kind === 'marriage' ? 'stroke-married' : 'stroke-edge'}
                />
              )
            })}
            {/* the path goes on top, so no other line cuts across it */}
            {layout.links
              .filter((l) => onPath(l.parentIds, l.childId))
              .map((l) => (
                <PathLine key={l.key} d={linkPath(l)} />
              ))}
            {layout.crosses
              .filter((c) => c.kind === 'parent' && onPath(c.people.slice(0, -1), c.people.at(-1)))
              .map((c) => (
                <PathLine key={c.key} d={c.d} />
              ))}
            {layout.crosses
              .filter((c) => c.kind === 'marriage' && wed(c.people))
              .map((c) => (
                <PathLine key={c.key} d={c.d} />
              ))}
            {layout.marriages.map((m) => (
              <g key={m.key} opacity={m.divorced && !wed(m.ids) ? 0.65 : 1}>
                {wed(m.ids) ? (
                  <PathLine d={`M${m.x1} ${m.y}H${m.x2}`} />
                ) : (
                  <path d={`M${m.x1} ${m.y}H${m.x2}`} fill="none" strokeWidth="1.5" className="stroke-married" />
                )}
                <text x={m.labelX} y={m.y - 5} textAnchor="middle" className="fill-muted text-[11px]">
                  {m.year}
                </text>
                {m.divorced && (
                  <text x={m.labelX} y={m.y + 14} textAnchor="middle" className="fill-muted text-[11px]">
                    div.
                  </text>
                )}
              </g>
            ))}
            {layout.links
              .filter((l) => l.childId)
              .map((l) => (
                <HitLine key={l.key} d={linkPath(l)} title="Add a sibling" onClick={() => onAddSibling(l.childId)} />
              ))}
            {layout.crosses.map((c) => (
              <HitLine
                key={c.key}
                d={c.d}
                title={c.kind === 'marriage' ? 'Add a child' : 'Add a sibling'}
                onClick={() => (c.kind === 'marriage' ? onAddChild(c.people) : onAddSibling(c.people.at(-1)))}
              />
            ))}
          </svg>
          {layout.units.map((unit) => (
            <FamilyUnit
              key={unit.key}
              unit={unit}
              selectedId={selectedId}
              onPick={pick}
              onToggle={toggle}
              pathIds={pathIds}
              ends={ends}
            />
          ))}
          {/* above the boxes' containers, which would otherwise take these clicks */}
          <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1">
            {layout.marriages.map((m) => (
              <HitLine key={m.key} d={`M${m.x1} ${m.y}H${m.x2}`} title="Add a child" onClick={() => onAddChild(m.ids)} />
            ))}
          </svg>
          {layout.arrows.map((a) => (
            <button
              key={a.key}
              type="button"
              data-arrow={a.name}
              aria-expanded={a.shown}
              aria-label={`${a.shown ? 'Hide' : 'Show'} ${a.name}`}
              title={`${a.shown ? 'Hide' : 'Show'} ${a.name}`}
              onClick={() => toggleChildren(a.key.slice(0, a.key.lastIndexOf('/')), a)}
              className="absolute flex h-5 min-w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center gap-0.5 bg-transparent text-xs font-medium text-muted hover:text-accent"
              style={{ left: a.x, top: a.y }}
            >
              {a.count > 1 && a.count}
              <Chevron up={a.shown} size={14} />
            </button>
          ))}
          {/* upward: the parents of someone who married in. A stemmed arrow, so
              it does not read as one of the children's fold arrows. */}
          {layout.ups.map((a) => {
            const label = `${a.shown ? 'Hide' : 'Show'} the parents of ${a.name}`
            return (
              <button
                key={a.key}
                type="button"
                data-up={a.name}
                aria-expanded={a.shown}
                aria-label={label}
                title={label}
                onClick={() => toggleParents(a.key, a.shown)}
                className="absolute flex h-5 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center bg-transparent text-muted hover:text-accent"
                style={{ left: a.x, top: a.y }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={a.shown ? 'rotate-180' : ''}
                >
                  <path d="M12 19V5M6 11l6-6 6 6" />
                </svg>
              </button>
            )
          })}
          {/* the name of a child folded away on their own */}
          {layout.stubs.filter((stub) => stub.keys.length === 1).map((stub) => (
            <span
              key={stub.key}
              title={stub.names[0]}
              className="absolute line-clamp-3 text-center text-[11px] leading-[13px] text-muted"
              style={{ left: stub.x, top: stub.y - 6, width: stub.w }}
            >
              {stub.names[0]}
            </span>
          ))}
        </div>
      )}

      {roots.length > 1 && (
        <label data-overlay className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-xl bg-canvas p-1 pl-2 text-sm text-muted">
          Start from
          <select
            value={shownRootId ?? ''}
            onChange={(e) => chooseRoot(e.target.value)}
            className="min-h-9 max-w-72 cursor-pointer rounded-lg border border-rule bg-card px-2 text-sm text-ink"
          >
            {startOptions(roots, shownRootId).map((r) => (
              <option key={r.id} value={r.id}>
                {rootName(r.id)} ({r.descendants})
              </option>
            ))}
          </select>
        </label>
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
          title="Zoom out"
          disabled={view.k <= MIN_ZOOM}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
          className="size-9 cursor-pointer rounded-l-lg bg-transparent text-lg hover:bg-hover disabled:cursor-default disabled:text-off"
        >
          −
        </button>
        <button
          type="button"
          aria-label="Reset zoom to 100%"
          title="Reset zoom"
          onClick={() => zoomBy(1 / view.k)}
          className="min-h-9 w-14 cursor-pointer bg-transparent text-xs font-medium hover:bg-hover"
        >
          {Math.round(view.k * 100)}%
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={view.k >= MAX_ZOOM}
          onClick={() => zoomBy(ZOOM_STEP)}
          className="size-9 cursor-pointer rounded-r-lg bg-transparent text-lg hover:bg-hover disabled:cursor-default disabled:text-off"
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
