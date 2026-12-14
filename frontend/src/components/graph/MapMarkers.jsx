import { useEffect, useMemo, useState } from 'react'
import { pixelsPerUnit } from '../../graph/map'
import { PERSON_UNITS } from '../../graph/mapLayout'

/** Below this radius (px) a person is a dot: too small to read or to pick out. */
export const DOT_PX = 9
// picking someone who is off screen or a dot lands with them this big (radius, px)
const LANDING_PX = 18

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

/**
 * What a large tree's map needs on top of the drawing: whoever is picked
 * elsewhere is brought into view, and while people are only dots, search matches
 * and the relationship path are marked so they can still be found.
 */
export default function MapMarkers({ sigma, selectedId, path, names, search }) {
  const tick = useCamera(sigma)
  const dots = tick > 0 && PERSON_UNITS * pixelsPerUnit(sigma) < DOT_PX

  const matches = useMemo(() => {
    const text = search.trim().toLowerCase()
    if (text.length < 2) return null
    return [...names].filter(([, name]) => name.toLowerCase().includes(text)).map(([id]) => id)
  }, [search, names])

  // someone picked elsewhere (search, a card), or clicked while only a dot
  useEffect(() => {
    const graph = sigma.getGraph()
    if (!selectedId || !graph.hasNode(selectedId)) return
    const spot = graph.getNodeAttributes(selectedId)
    const p = sigma.graphToViewport(spot)
    const { width, height } = sigma.getDimensions()
    const seen = p.x > 0 && p.y > 0 && p.x < width && p.y < height
    const ppu = pixelsPerUnit(sigma)
    if (seen && PERSON_UNITS * ppu >= DOT_PX) return
    const camera = sigma.getCamera()
    const at = sigma.viewportToFramedGraph(p)
    camera.animate(
      { x: at.x, y: at.y, ratio: (camera.ratio * ppu) / (LANDING_PX / PERSON_UNITS) },
      { duration: 450 },
    )
    // only when the selection changes, not as the camera moves
  }, [sigma, selectedId])

  if (!dots) return null

  const graph = sigma.getGraph()
  const screen = (id) => graph.hasNode(id) && sigma.graphToViewport(graph.getNodeAttributes(id))
  const { width, height } = sigma.getDimensions()
  const found = (matches ?? [])
    .map((id) => ({ id, p: screen(id) }))
    .filter(({ p }) => p && p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height)
  const pathLines = [...(path?.edges ?? []), ...(path?.marriage ? [path.marriage] : [])]
    .map(([from, to]) => ({ key: `${from}>${to}`, a: screen(from), b: screen(to) }))
    .filter((l) => l.a && l.b)

  return (
    <>
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden">
        {found.map(({ id, p }) => (
          <circle key={id} cx={p.x} cy={p.y} r="4" className="fill-accent stroke-ink" />
        ))}
        {pathLines.map((l) => (
          <line key={l.key} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} strokeWidth="3" className="stroke-path" />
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
      {matches && (
        <p role="status" className="absolute top-4 left-4 rounded-lg border border-rule bg-card px-3 py-1.5 text-[13px] text-muted">
          {matches.length.toLocaleString()} {matches.length === 1 ? 'match' : 'matches'}
        </p>
      )}
    </>
  )
}
