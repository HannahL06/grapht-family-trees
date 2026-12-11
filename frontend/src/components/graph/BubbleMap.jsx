import { useEffect, useMemo, useRef, useState } from 'react'
import Button from '../ui/Button'

// A bubble opens once its radius is this share of the screen's shorter side.
const OPEN_SHARE = 0.34
const PERSON_UNITS = 25 // a person's radius on the map (couples sit 70 apart)
const MIN_PERSON = 3
const MAX_PERSON = 28 // px
const MAX_LINKS = 12 // other bubbles a family is joined to, by one line each
const LINK_GAP = Math.PI / 8 // the least angle between two of those lines

/** Re-render whenever the camera moves or the canvas is resized. */
function useCamera(sigma) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setTick((t) => t + 1))
    }
    sigma.getCamera().on('updated', update)
    sigma.on('resize', update)
    update()
    return () => {
      cancelAnimationFrame(frame)
      sigma.getCamera().off('updated', update)
      sigma.off('resize', update)
    }
  }, [sigma])
  return tick
}

/** Screen pixels per map unit. */
function pixelsPerUnit(sigma) {
  const a = sigma.graphToViewport({ x: 0, y: 0 })
  const b = sigma.graphToViewport({ x: 1000, y: 0 })
  return Math.hypot(b.x - a.x, b.y - a.y) / 1000
}

/** How many married couples are wholly inside a bubble. */
function couplesIn(graph, ids) {
  const inside = new Set(ids)
  let couples = 0
  graph.forEachEdge((edge, a, source, target) => {
    if (a.relation === 'MARRIED_TO' && inside.has(source) && inside.has(target)) couples += 1
  })
  return couples
}

/** The circles from just under `root` down to `target`, or null if it isn't there. */
function chainTo(root, target) {
  for (const child of root.children) {
    if (child === target) return [child]
    const rest = chainTo(child, target)
    if (rest) return [child, ...rest]
  }
  return null
}

/**
 * Bring one circle into view. A circle of people is fitted to the people
 * themselves, so their names can be read.
 */
function zoomTo(sigma, circle) {
  const { width, height } = sigma.getDimensions()
  const camera = sigma.getCamera()
  const ppu = pixelsPerUnit(sigma)
  let centre = sigma.graphToViewport({ x: circle.x, y: circle.y })
  let scale = (2 * circle.r * ppu) / (0.9 * Math.min(width, height)) // how much further out than now

  if (!circle.children.length) {
    const graph = sigma.getGraph()
    const points = circle.ids.map((id) => sigma.graphToViewport(graph.getNodeAttributes(id)))
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    centre = { x: (left + right) / 2, y: (top + bottom) / 2 }
    scale = Math.max(
      (right - left) / (width * 0.62), // room around for the lines to other bubbles
      (bottom - top) / (height * 0.55),
      (ppu * PERSON_UNITS) / MAX_PERSON, // a couple alone shouldn't fill the screen
    )
    // but never so far out that the circle closes again
    scale = Math.min(scale, (circle.r * ppu) / (Math.min(width, height) * OPEN_SHARE * 1.1))
  }
  const at = sigma.viewportToFramedGraph(centre)
  camera.animate({ x: at.x, y: at.y, ratio: camera.ratio * scale }, { duration: 450 })
}

/**
 * What to draw at this zoom: closed bubbles, outlines of the open ones, the
 * links between closed bubbles, and the leaf groups whose people are shown. A
 * circle opens once it is big on screen (a leaf: only the one in the middle of
 * the screen), or if it holds a `forced` person (on a highlighted path).
 */
function survey(sigma, map, forced) {
  const { width, height } = sigma.getDimensions()
  const ppu = pixelsPerUnit(sigma)
  const threshold = Math.min(width, height) * OPEN_SHARE
  const forcedLeaves = new Set(forced.map((id) => map.leafOf.get(id)?.key))
  const holdsForced = (circle) =>
    forcedLeaves.has(circle.key) || circle.children.some(holdsForced)
  const closed = []
  const open = []
  const lines = []
  const leaves = new Set()

  const visit = (circle) => {
    const drawn = new Map()
    const biggest = Math.max(...circle.children.map((c) => c.ids.length))
    circle.children.forEach((child, i) => {
      const { x, y } = sigma.graphToViewport({ x: child.x, y: child.y })
      const r = child.r * ppu
      const forcedOpen = holdsForced(child)
      const onScreen = x + r > 0 && x - r < width && y + r > 0 && y - r < height
      if (!onScreen && !forcedOpen) return
      const item = { circle: child, x, y, r, share: child.ids.length / biggest }
      const middle = Math.hypot(x - width / 2, y - height / 2) < r
      if (forcedOpen || (r > threshold && (child.children.length || middle))) {
        open.push(item)
        if (child.children.length) visit(child)
        else leaves.add(child)
      } else {
        closed.push(item)
        drawn.set(i, item)
      }
    })
    for (const link of circle.links ?? []) {
      const a = drawn.get(link.a)
      const b = drawn.get(link.b)
      const weight = link.count / circle.links[0].count // the strongest comes first
      if (a && b) lines.push({ key: `${circle.key}:${link.a}-${link.b}`, a, b, weight })
    }
  }
  if (map.root.children.length) visit(map.root)
  else leaves.add(map.root)
  return { closed, open, lines, leaves, ppu, width, height }
}

/** The screen rectangle around a leaf group's people. */
function frameOf(sigma, leaf, ppu) {
  const graph = sigma.getGraph()
  const points = leaf.ids.map((id) => sigma.graphToViewport(graph.getNodeAttributes(id)))
  const pad = Math.min(MAX_PERSON, Math.max(MIN_PERSON, PERSON_UNITS * ppu)) + 18
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs) - pad
  const y = Math.min(...ys) - pad
  return { x, y, width: Math.max(...xs) + pad - x, height: Math.max(...ys) + pad - y }
}

/**
 * One line from a family's frame toward each other bubble its people are
 * linked to, however many links there are, with that bubble's name at the end.
 */
function connections(sigma, map, leaf, frame, openKeys, width, height) {
  const graph = sigma.getGraph()
  const found = new Map() // key of the bubble on screen -> {target, count}
  for (const id of leaf.ids) {
    for (const other of graph.neighbors(id)) {
      const theirs = map.leafOf.get(other)
      if (theirs === leaf) continue
      // the bubble they are in, as drawn: the outermost one that is still closed
      const target = chainTo(map.root, theirs)?.find((c) => !openKeys.has(c.key))
      if (!target) continue
      const entry = found.get(target.key) ?? { target, count: 0 }
      entry.count += 1
      found.set(target.key, entry)
    }
  }

  const cx = frame.x + frame.width / 2
  const cy = frame.y + frame.height / 2
  const links = [...found.values()].sort((a, b) => b.count - a.count).slice(0, MAX_LINKS)
  for (const link of links) {
    const to = sigma.graphToViewport({ x: link.target.x, y: link.target.y })
    link.angle = Math.atan2(to.y - cy, to.x - cx)
  }
  // fan out lines that would lie on top of each other
  links.sort((a, b) => a.angle - b.angle)
  for (let round = 0; round < 20; round++) {
    for (let i = 0; links.length > 1 && i < links.length; i++) {
      const a = links[i]
      const b = links[(i + 1) % links.length]
      const gap = b.angle - a.angle + (i === links.length - 1 ? 2 * Math.PI : 0)
      if (gap >= LINK_GAP) continue
      a.angle -= (LINK_GAP - gap) / 2
      b.angle += (LINK_GAP - gap) / 2
    }
  }

  const within = (v, low, high) => Math.min(high, Math.max(low, v))
  return links.map(({ target, count, angle }) => {
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    // from the edge of the frame to a label a little further out, on screen
    const edge = Math.min(
      frame.width / 2 / Math.max(Math.abs(dx), 1e-6),
      frame.height / 2 / Math.max(Math.abs(dy), 1e-6),
    )
    return {
      target,
      count,
      from: { x: cx + dx * edge, y: cy + dy * edge },
      x: within(cx + dx * (edge + 90), 80, width - 80),
      y: within(cy + dy * (edge + 70), 76, height - 24),
    }
  })
}

/** Show the people of the open leaves, and size them to the zoom. */
function showPeople(sigma, leaves, ppu) {
  const graph = sigma.getGraph()
  const inside = new Set()
  for (const leaf of leaves) for (const id of leaf.ids) inside.add(id)
  const radius = Math.min(MAX_PERSON, Math.max(MIN_PERSON, PERSON_UNITS * ppu)) // px on screen
  const labelSize = Math.min(12, Math.max(9, radius * 0.55))

  graph.updateEachNodeAttributes((id, a) => ({
    ...a,
    visibility: inside.has(id) ? 'visible' : 'hidden',
    size: inside.has(id) ? radius : a.size,
    labelSize,
  }))
  graph.updateEachEdgeAttributes((edge, a, source, target) => ({
    ...a,
    visibility: inside.has(source) && inside.has(target) ? 'visible' : 'hidden',
  }))
}

/**
 * The Graph view of a large tree, drawn over the canvas: bubbles that open as
 * you zoom in (or click them), until a couple of families are shown as people. Those are framed,
 * everything else is blurred, and one line leads to each bubble they are linked to.
 */
export default function BubbleMap({ sigma, map, selectedId, path, names, search, onClear }) {
  const tick = useCamera(sigma)
  const applied = useRef('')
  const lastWheel = useRef(0)
  const [hovered, setHovered] = useState(null) // the key of the bubble under the pointer
  // the people matching what is typed in the search field (from two letters on)
  const matches = useMemo(() => {
    const text = search.trim().toLowerCase()
    if (text.length < 2) return null
    return new Set(map.root.ids.filter((id) => names.get(id)?.toLowerCase().includes(text)))
  }, [search, names, map])
  const forced = path?.edges.flat() ?? []
  const view = survey(sigma, map, forced)

  // the canvas shows only the people of the open leaves
  useEffect(() => {
    const now = [view.ppu.toFixed(3), ...[...view.leaves].map((l) => l.key)].join()
    const graph = sigma.getGraph()
    const fresh = graph.order > 0 && !graph.getNodeAttribute(graph.nodes()[0], 'visibility')
    if (now === applied.current && !fresh) return
    applied.current = now
    showPeople(sigma, view.leaves, view.ppu)
  })

  // someone picked elsewhere (search, a card) is brought into view
  useEffect(() => {
    const leaf = selectedId && map.leafOf.get(selectedId)
    if (!leaf) return
    const graph = sigma.getGraph()
    const p = sigma.graphToViewport(graph.getNodeAttributes(selectedId))
    const { width, height } = sigma.getDimensions()
    const seen = p.x > 0 && p.y > 0 && p.x < width && p.y < height
    const open = leaf.r * pixelsPerUnit(sigma) > Math.min(width, height) * OPEN_SHARE
    if (!seen || !open) zoomTo(sigma, leaf)
  }, [sigma, map, selectedId])

  // zooming or panning away from the selected person puts their card away
  const watched = useRef(null) // the selected person, once on screen
  const shown = Boolean(selectedId) && view.leaves.has(map.leafOf.get(selectedId))
  useEffect(() => {
    if (shown) watched.current = selectedId
    else if (selectedId && watched.current === selectedId) {
      watched.current = null
      onClear()
    }
  })

  // the open bubbles around the middle of the screen, outermost first
  const openKeys = new Set(view.open.map((o) => o.circle.key))
  const here = []
  const mid = sigma.viewportToGraph({ x: view.width / 2, y: view.height / 2 })
  for (let at = map.root; at; ) {
    at = at.children.find(
      (c) => openKeys.has(c.key) && Math.hypot(c.x - mid.x, c.y - mid.y) < c.r,
    )
    if (at) here.push(at)
  }

  const openCircle = (circle) => {
    setHovered(null)
    zoomTo(sigma, circle)
  }
  const overview = () => {
    onClear()
    sigma.getCamera().reset({ duration: 450 })
  }
  // go to the first `depth` of the bubbles we are inside
  const goTo = (depth) => {
    if (depth <= 0) return overview()
    onClear()
    zoomTo(sigma, here[depth - 1])
  }
  const back = () => goTo(here.length - 1)

  // Escape goes back a level, unless it is meant for a field or a dialog
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || !here.length) return
      if (e.target.closest?.('input, textarea, select, dialog, [role="dialog"]')) return
      back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!tick) return null
  const camera = sigma.getCamera()

  // the wheel over a bubble zooms toward the pointer, as it does over the canvas
  const wheel = (e) => {
    const now = Date.now()
    if (now - lastWheel.current < 50) return
    lastWheel.current = now
    setHovered(null) // the bubble moves out from under the pointer
    const box = e.currentTarget.ownerSVGElement.getBoundingClientRect()
    const pointer = { x: e.clientX - box.left, y: e.clientY - box.top }
    const step = sigma.getSetting('zoomingRatio')
    const ratio = camera.ratio * (e.deltaY < 0 ? 1 / step : step)
    camera.animate(sigma.getViewportZoomedState(pointer, ratio), { duration: 150 })
  }

  // once people are on show, everything around them steps back
  const focused = view.leaves.size > 0
  const frames = [...view.leaves].map((leaf) => ({ leaf, frame: frameOf(sigma, leaf, view.ppu) }))
  const links =
    frames.length === 1
      ? connections(sigma, map, frames[0].leaf, frames[0].frame, openKeys, view.width, view.height)
      : []

  const pointed = focused ? null : view.closed.find((c) => c.circle.key === hovered)
  const joined = new Set(
    view.lines.flatMap(({ a, b }) => (a === pointed ? [b] : b === pointed ? [a] : [])),
  )

  return (
    <>
      <svg
        className={`pointer-events-none absolute inset-0 h-full w-full overflow-hidden ${focused ? 'opacity-40 blur-[5px]' : ''}`}
      >
        {!focused && view.open.map(({ circle, x, y, r }) => (
          <g key={circle.key}>
            <circle cx={x} cy={y} r={r} strokeDasharray="6 6" className="fill-none stroke-edge" />
            {y - r > 12 && (
              <text x={x} y={y - r + 16} textAnchor="middle" className="fill-muted text-[13px]">
                {circle.name}
              </text>
            )}
          </g>
        ))}
        {!focused &&
          view.lines.map(({ key, a, b, weight }) => {
            const own = pointed && (a === pointed || b === pointed)
            return (
              <line
                key={key}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                strokeWidth={1 + 4 * Math.sqrt(weight)}
                className={own ? 'stroke-accent' : pointed ? 'stroke-edge opacity-30' : 'stroke-edge'}
              />
            )
          })}
        {view.closed.map((item) => {
          const { circle, x, y, r, share } = item
          const found = matches ? circle.ids.filter((id) => matches.has(id)).length : 0
          // searching lights up the bubbles with a match; otherwise, pointing at
          // one lights up those it is joined to
          const stepsBack = matches ? !found : pointed && item !== pointed && !joined.has(item)
          const count = matches
            ? `${found.toLocaleString()} ${found === 1 ? 'match' : 'matches'}`
            : `${circle.ids.length.toLocaleString()}${r > 40 ? ' people' : ''}`
          return (
          <g
            key={circle.key}
            role="button"
            tabIndex={0}
            aria-label={`${circle.name}: ${circle.ids.length} people. Open`}
            className={`pointer-events-auto cursor-pointer outline-none [&:focus-visible>circle]:stroke-ink ${stepsBack ? 'opacity-35' : ''}`}
            onPointerEnter={() => setHovered(circle.key)}
            onPointerLeave={() => setHovered(null)}
            onFocus={() => setHovered(circle.key)}
            onBlur={() => setHovered(null)}
            onClick={() => openCircle(circle)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openCircle(circle)}
            onWheel={wheel}
          >
            {/* the bigger the group among its neighbors, the deeper its blue */}
            <circle
              cx={x}
              cy={y}
              r={r}
              strokeWidth="2.5"
              className={found ? 'stroke-ink' : undefined}
              style={{ fill: `color-mix(in srgb, var(--node-a) ${Math.round(share * 70)}%, var(--node-b))` }}
            />
            {r > 24 && (
              <>
                <text
                  x={x}
                  y={y - 2}
                  textAnchor="middle"
                  className="fill-[var(--on-node)] text-xs font-medium"
                >
                  {circle.name}
                </text>
                <text x={x} y={y + 13} textAnchor="middle" className="fill-[var(--on-node)] text-xs">
                  {count}
                </text>
              </>
            )}
          </g>
          )
        })}
      </svg>

      {focused && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden">
          {frames.map(({ leaf, frame }) => (
            <g key={leaf.key}>
              <rect {...frame} rx="18" strokeWidth="1.5" className="fill-none stroke-edge" />
              <text
                x={frame.x + frame.width / 2}
                y={frame.y - 8}
                textAnchor="middle"
                className="fill-muted text-[13px]"
              >
                {leaf.name}
              </text>
            </g>
          ))}
          {matches &&
            frames.flatMap(({ leaf }) =>
              leaf.ids
                .filter((id) => matches.has(id))
                .map((id) => {
                  const graph = sigma.getGraph()
                  const at = sigma.graphToViewport(graph.getNodeAttributes(id))
                  return (
                    <circle
                      key={id}
                      cx={at.x}
                      cy={at.y}
                      r={graph.getNodeAttribute(id, 'size') + 5}
                      strokeWidth="2.5"
                      className="fill-none stroke-ink"
                    />
                  )
                }),
            )}
          {links.map(({ target, from, x, y }) => (
            <line
              key={target.key}
              x1={from.x}
              y1={from.y}
              x2={x}
              y2={y}
              strokeWidth="2"
              className="stroke-edge"
            />
          ))}
        </svg>
      )}

      {links.map(({ target, count, x, y }) => (
        <button
          key={target.key}
          type="button"
          title={`${count} ${count === 1 ? 'link' : 'links'} to the ${target.name} group`}
          onClick={() => openCircle(target)}
          style={{ left: x, top: y }}
          className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-lg border border-rule bg-card px-2 py-1 text-xs whitespace-nowrap text-accent hover:bg-hover"
        >
          {target.name} →
        </button>
      ))}

      {pointed && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-rule bg-card px-3 py-2 text-[13px] whitespace-nowrap text-muted"
          style={{ left: pointed.x, top: Math.max(pointed.y - pointed.r - 8, 130) }}
        >
          <div className="font-display text-base font-medium text-ink">{pointed.circle.name}</div>
          <div>
            {pointed.circle.ids.length.toLocaleString()} people ·{' '}
            {couplesIn(sigma.getGraph(), pointed.circle.ids).toLocaleString()} couples
          </div>
          <div>Around {pointed.circle.hub}. Click to open.</div>
        </div>
      )}

      <div className="absolute top-4 left-4 flex items-center gap-2">
        {here.length > 0 && (
          <Button variant="soft" className="bg-card" onClick={back}>
            Back
          </Button>
        )}
        <nav
          aria-label="Where you are"
          className="flex items-center gap-1.5 rounded-lg border border-rule bg-card px-3 py-1.5 text-[13px] text-muted"
        >
          <button type="button" className="cursor-pointer text-accent" onClick={overview}>
            Everyone ({map.root.ids.length.toLocaleString()})
          </button>
          {here.map((circle, i) => (
            <span key={circle.key} className="flex items-center gap-1.5">
              <span aria-hidden="true">›</span>
              {i < here.length - 1 ? (
                <button type="button" className="cursor-pointer text-accent" onClick={() => goTo(i + 1)}>
                  {circle.name}
                </button>
              ) : (
                <span className="text-ink">{circle.name}</span>
              )}
            </span>
          ))}
          {matches ? (
            <span className="text-ink">
              · {matches.size.toLocaleString()} {matches.size === 1 ? 'match' : 'matches'}
            </span>
          ) : (
            !here.length && <span>· Zoom in or click a bubble to open it.</span>
          )}
        </nav>
      </div>
    </>
  )
}
