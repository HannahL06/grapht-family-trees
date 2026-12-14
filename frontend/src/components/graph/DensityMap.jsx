import { useEffect, useMemo, useRef, useState } from 'react'
import { pixelsPerUnit } from '../../graph/map'
import { PERSON_UNITS } from '../../graph/mapLayout'

/** Below this radius (px) people are too small to read: circles stand in for them. */
export const PEOPLE_PX = 4
// Clicking a circle or picking someone lands with people this big (radius, px):
// big enough for their names, small enough to see the family around them.
const LANDING_PX = { min: 15, max: 18 }
const CELL_PX = 58 // one circle for every patch of screen about this wide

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

const surnameOf = (name = '') => name.trim().split(/\s+/).at(-1) ?? ''

/** The people in each square of the map, `size` units wide. */
function gather(sigma, size) {
  const graph = sigma.getGraph()
  const cells = new Map()
  graph.forEachNode((id, a) => {
    if (a.junction) return
    const key = `${Math.floor(a.x / size)},${Math.floor(a.y / size)}`
    if (!cells.has(key)) cells.set(key, { key, ids: [], x: 0, y: 0 })
    const cell = cells.get(key)
    cell.ids.push(id)
    cell.x += a.x
    cell.y += a.y
  })
  const list = [...cells.values()]
  for (const cell of list) {
    cell.x /= cell.ids.length
    cell.y /= cell.ids.length
  }
  return list
}

/** What a circle's tooltip says about its people. */
function describe(sigma, ids, names) {
  const graph = sigma.getGraph()
  const inside = new Set(ids)
  const surnames = new Map()
  for (const id of ids) {
    const s = surnameOf(names.get(id))
    surnames.set(s, (surnames.get(s) ?? 0) + 1)
  }
  const couples = new Set()
  graph.forEachEdge((edge, a) => {
    if (a.couple && a.couple.every((p) => inside.has(p))) couples.add(a.couple.join())
  })
  return {
    couples: couples.size,
    surnames: [...surnames].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([s]) => s),
  }
}

/**
 * The zoomed-out map of a large tree: the same picture as close up, with each
 * crowd of people drawn as one circle where they stand, bigger and bluer the
 * more there are. Zooming in (or clicking a circle) brings the people back.
 */
export default function DensityMap({ sigma, selectedId, path, names, search, onOverview }) {
  const tick = useCamera(sigma)
  const lastWheel = useRef(0)
  const [hovered, setHovered] = useState(null)
  const ppu = tick ? pixelsPerUnit(sigma) : 0
  const overview = tick > 0 && PERSON_UNITS * ppu < PEOPLE_PX
  // circles only regroup when the zoom has doubled or halved
  const level = ppu ? Math.floor(Math.log2(ppu)) : null
  const cells = useMemo(
    () => (level === null ? [] : gather(sigma, CELL_PX / 2 ** level)),
    [sigma, level],
  )
  const most = Math.max(1, ...cells.map((c) => c.ids.length))
  const total = useMemo(() => cells.reduce((sum, c) => sum + c.ids.length, 0), [cells])

  const matches = useMemo(() => {
    const text = search.trim().toLowerCase()
    if (text.length < 2) return null
    return new Set([...names].filter(([, name]) => name.toLowerCase().includes(text)).map(([id]) => id))
  }, [search, names])

  /** Zoom so these people fill the screen, close enough to read them. */
  const zoomTo = (ids) => {
    const graph = sigma.getGraph()
    const spots = ids.map((id) => graph.getNodeAttributes(id))
    const xs = spots.map((s) => s.x)
    const ys = spots.map((s) => s.y)
    const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const { width, height } = sigma.getDimensions()
    const fits = Math.min(
      (width * 0.7) / Math.max(1, right - left),
      (height * 0.65) / Math.max(1, high - low),
    )
    const want = Math.min(LANDING_PX.max, Math.max(LANDING_PX.min, PERSON_UNITS * fits)) / PERSON_UNITS
    const camera = sigma.getCamera()
    const centre = sigma.graphToViewport({ x: (left + right) / 2, y: (low + high) / 2 })
    const at = sigma.viewportToFramedGraph(centre)
    camera.animate(
      { x: at.x, y: at.y, ratio: (camera.ratio * pixelsPerUnit(sigma)) / want },
      { duration: 450 },
    )
  }

  // someone picked elsewhere (search, a card) is brought into view
  useEffect(() => {
    const graph = sigma.getGraph()
    if (!selectedId || !graph.hasNode(selectedId)) return
    const p = sigma.graphToViewport(graph.getNodeAttributes(selectedId))
    const { width, height } = sigma.getDimensions()
    const seen = p.x > 0 && p.y > 0 && p.x < width && p.y < height
    if (!seen || PERSON_UNITS * pixelsPerUnit(sigma) < PEOPLE_PX) zoomTo([selectedId])
    // only when the selection changes, not as the camera moves
  }, [sigma, selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  // the selection is kept while the circles are up; only its legend is put away
  useEffect(() => {
    onOverview(overview)
    return () => onOverview(false)
  }, [overview, onOverview])

  if (!overview) return null

  const open = (cell) => {
    setHovered(null)
    zoomTo(cell.ids)
  }

  // the wheel over a circle zooms toward the pointer, as it does over the canvas
  const wheel = (e) => {
    const now = Date.now()
    if (now - lastWheel.current < 50) return
    lastWheel.current = now
    setHovered(null)
    const box = e.currentTarget.ownerSVGElement.getBoundingClientRect()
    const pointer = { x: e.clientX - box.left, y: e.clientY - box.top }
    const camera = sigma.getCamera()
    const step = sigma.getSetting('zoomingRatio')
    const ratio = camera.ratio * (e.deltaY < 0 ? 1 / step : step)
    camera.animate(sigma.getViewportZoomedState(pointer, ratio), { duration: 150 })
  }

  const { width, height } = sigma.getDimensions()
  const cellPx = (CELL_PX / 2 ** level) * ppu
  const shown = cells
    .map((cell) => {
      const { x, y } = sigma.graphToViewport(cell)
      const r = Math.max(3, Math.sqrt(cell.ids.length / most) * cellPx * 0.62)
      return { cell, x, y, r }
    })
    .filter(({ x, y, r }) => x + r > 0 && x - r < width && y + r > 0 && y - r < height)
  const pointed = shown.find((s) => s.cell.key === hovered)
  const about = pointed && describe(sigma, pointed.cell.ids, names)

  const graph = sigma.getGraph()
  const screen = (id) => graph.hasNode(id) && sigma.graphToViewport(graph.getNodeAttributes(id))
  const pathLines = [...(path?.edges ?? []), ...(path?.marriage ? [path.marriage] : [])]
    .map(([from, to]) => ({ key: `${from}>${to}`, a: screen(from), b: screen(to) }))
    .filter((l) => l.a && l.b)

  return (
    <>
      {/* hides the people (too small to read) without stopping drag and zoom */}
      <div className="pointer-events-none absolute inset-0 bg-canvas bg-dots" />
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden">
        {shown.map(({ cell, x, y, r }) => {
          const found = matches ? cell.ids.filter((id) => matches.has(id)).length : 0
          return (
            <g
              key={cell.key}
              role="button"
              tabIndex={0}
              aria-label={`${cell.ids.length} people. Zoom in`}
              className={`pointer-events-auto cursor-pointer outline-none [&:focus-visible>circle]:stroke-ink ${matches && !found ? 'opacity-25' : ''}`}
              onPointerEnter={() => setHovered(cell.key)}
              onPointerLeave={() => setHovered(null)}
              onFocus={() => setHovered(cell.key)}
              onBlur={() => setHovered(null)}
              onClick={() => open(cell)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open(cell)}
              onWheel={wheel}
            >
              <circle
                cx={x}
                cy={y}
                r={r}
                strokeWidth="2"
                className={found ? 'stroke-ink' : 'stroke-page'}
                style={{
                  fill: `color-mix(in srgb, var(--accent) ${Math.round((cell.ids.length / most) * 80)}%, var(--node-b))`,
                }}
              />
              {r > 15 && (
                <text
                  x={x}
                  y={y + 4}
                  textAnchor="middle"
                  className={`text-xs font-medium ${cell.ids.length / most > 0.5 ? 'fill-on-accent' : 'fill-[var(--on-node)]'}`}
                >
                  {(found || cell.ids.length).toLocaleString()}
                </text>
              )}
            </g>
          )
        })}
        {pathLines.map((l) => (
          <line
            key={l.key}
            x1={l.a.x}
            y1={l.a.y}
            x2={l.b.x}
            y2={l.b.y}
            strokeWidth="3"
            className="stroke-path"
          />
        ))}
        {(path?.ends ?? []).map((id) => {
          const p = screen(id)
          return (
            p && (
              <g key={id}>
                <circle cx={p.x} cy={p.y} r="7" className="fill-path" />
                <text x={p.x} y={p.y - 12} textAnchor="middle" strokeWidth="4" paintOrder="stroke" className="fill-ink stroke-page text-[13px] font-medium">
                  {names.get(id)}
                </text>
              </g>
            )
          )
        })}
      </svg>

      {pointed && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-rule bg-card px-3 py-2 text-[13px] whitespace-nowrap text-muted shadow-card"
          style={{ left: pointed.x, top: Math.max(pointed.y - pointed.r - 8, 90) }}
        >
          <div className="font-display text-base font-medium text-ink">{about.surnames.join(' and ')}</div>
          <div>
            {pointed.cell.ids.length.toLocaleString()} people · {about.couples.toLocaleString()} couples
          </div>
          <div>Click to zoom in.</div>
        </div>
      )}

      <p className="absolute top-4 left-4 rounded-lg border border-rule bg-card px-3 py-1.5 text-[13px] text-muted">
        {matches
          ? `${matches.size.toLocaleString()} ${matches.size === 1 ? 'match' : 'matches'}`
          : `${total.toLocaleString()} people · Zoom in or click a circle.`}
      </p>
    </>
  )
}
