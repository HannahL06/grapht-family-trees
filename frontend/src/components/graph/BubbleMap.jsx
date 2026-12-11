import { useEffect, useRef, useState } from 'react'
import Button from '../ui/Button'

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
  }
  const at = sigma.viewportToFramedGraph(centre)
  camera.animate({ x: at.x, y: at.y, ratio: camera.ratio * scale }, { duration: 450 })
}

/**
 * What to draw: closed bubbles, outlines of the open ones, the links between
 * closed bubbles, and the leaf groups whose people are shown. A circle is open
 * if it was clicked (`opened`) or holds a `forced` person (selected, or on a
 * highlighted path). Zooming alone opens nothing.
 */
function survey(sigma, map, opened, forced) {
  const { width, height } = sigma.getDimensions()
  const ppu = pixelsPerUnit(sigma)
  const openKeys = new Set(opened.map((c) => c.key))
  const forcedLeaves = new Set(forced.map((id) => map.leafOf.get(id)?.key))
  const holdsForced = (circle) =>
    forcedLeaves.has(circle.key) || circle.children.some(holdsForced)
  const closed = []
  const open = []
  const lines = []
  const leaves = new Set()

  const visit = (circle) => {
    const drawn = new Map()
    circle.children.forEach((child, i) => {
      const { x, y } = sigma.graphToViewport({ x: child.x, y: child.y })
      const r = child.r * ppu
      const forcedOpen = holdsForced(child)
      const onScreen = x + r > 0 && x - r < width && y + r > 0 && y - r < height
      if (!onScreen && !forcedOpen) return
      const item = { circle: child, x, y, r }
      if (openKeys.has(child.key) || forcedOpen) {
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
      if (a && b) lines.push({ key: `${circle.key}:${link.a}-${link.b}`, a, b })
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
  const zoom = Math.sqrt(sigma.getCamera().ratio) // Sigma divides sizes by this
  const size = radius * zoom
  const labelSize = Math.min(12, Math.max(9, radius * 0.55))

  graph.updateEachNodeAttributes((id, a) => ({
    ...a,
    visibility: inside.has(id) ? 'visible' : 'hidden',
    size: inside.has(id) ? size : a.size,
    labelSize,
    zoom,
  }))
  graph.updateEachEdgeAttributes((edge, a, source, target) => ({
    ...a,
    visibility: inside.has(source) && inside.has(target) ? 'visible' : 'hidden',
  }))
}

/**
 * The Graph view of a large tree, drawn over the canvas: bubbles that open when
 * clicked, until a couple of families are shown as people. Those are framed,
 * everything else is blurred, and one line leads to each bubble they are linked to.
 */
export default function BubbleMap({ sigma, map, selectedId, path, onClear }) {
  const tick = useCamera(sigma)
  const applied = useRef('')
  const lastWheel = useRef(0)
  const [opened, setOpened] = useState([]) // the clicked bubble and those around it
  const [picked, setPicked] = useState(null)
  // the bubble of someone picked elsewhere opens, and stays open after they are put away
  if (selectedId !== picked) {
    setPicked(selectedId)
    const leaf = map.leafOf.get(selectedId)
    if (leaf) setOpened(chainTo(map.root, leaf) ?? [])
  }
  const forced = [selectedId, ...(path?.edges.flat() ?? [])].filter(Boolean)
  const view = survey(sigma, map, opened, forced)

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
    if (!seen || PERSON_UNITS * pixelsPerUnit(sigma) < 14) zoomTo(sigma, leaf)
  }, [sigma, map, selectedId])

  if (!tick) return null
  const camera = sigma.getCamera()
  const openCircle = (circle) => {
    setOpened(chainTo(map.root, circle) ?? [])
    zoomTo(sigma, circle)
  }
  const overview = () => {
    onClear() // a selected person's bubble stays open until they are put away
    setOpened([])
    camera.reset({ duration: 450 })
  }
  const back = () => {
    const rest = opened.slice(0, -1)
    if (!rest.length) return overview()
    onClear()
    setOpened(rest)
    zoomTo(sigma, rest.at(-1))
  }

  // the wheel over a bubble zooms toward the pointer, as it does over the canvas
  const wheel = (e) => {
    const now = Date.now()
    if (now - lastWheel.current < 50) return
    lastWheel.current = now
    const box = e.currentTarget.ownerSVGElement.getBoundingClientRect()
    const pointer = { x: e.clientX - box.left, y: e.clientY - box.top }
    const step = sigma.getSetting('zoomingRatio')
    const ratio = camera.ratio * (e.deltaY < 0 ? 1 / step : step)
    camera.animate(sigma.getViewportZoomedState(pointer, ratio), { duration: 150 })
  }

  // once people are on show, everything around them steps back
  const focused = view.leaves.size > 0
  const frames = [...view.leaves].map((leaf) => ({ leaf, frame: frameOf(sigma, leaf, view.ppu) }))
  const openKeys = new Set(view.open.map((o) => o.circle.key))
  const links =
    frames.length === 1
      ? connections(sigma, map, frames[0].leaf, frames[0].frame, openKeys, view.width, view.height)
      : []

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
        {!focused && view.lines.map(({ key, a, b }) => (
          <line
            key={key}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            strokeWidth="2"
            className="stroke-edge"
          />
        ))}
        {view.closed.map(({ circle, x, y, r }) => (
          <g
            key={circle.key}
            role="button"
            tabIndex={0}
            aria-label={`${circle.name}: ${circle.ids.length} people. Open`}
            className="pointer-events-auto cursor-pointer outline-none [&:focus-visible>circle]:stroke-ink"
            onClick={() => openCircle(circle)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openCircle(circle)}
            onWheel={wheel}
          >
            <title>{`${circle.name}: ${circle.ids.length} people, around ${circle.hub}`}</title>
            <circle cx={x} cy={y} r={r} strokeWidth="2.5" className="fill-node-b" />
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
                  {circle.ids.length.toLocaleString()}
                </text>
              </>
            )}
          </g>
        ))}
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

      <div className="absolute top-4 left-4 flex items-center gap-2">
        {opened.length > 0 && (
          <Button variant="soft" className="bg-card" onClick={back}>
            Back
          </Button>
        )}
        {(opened.length > 1 || camera.ratio < 0.8) && (
          <Button variant="soft" className="bg-card" onClick={overview}>
            Overview
          </Button>
        )}
        <p className="pointer-events-none rounded-lg border border-rule bg-card px-3 py-1.5 text-[13px] text-muted">
          {map.root.ids.length.toLocaleString()} people. Click a bubble to open it.
        </p>
      </div>
    </>
  )
}
