import { useEffect, useState } from 'react'

// Zoomed out further than this (camera ratio), a large tree shows bubbles.
const OVERVIEW_RATIO = 0.7

/** Re-render whenever the camera moves or the canvas is resized. */
function useCamera(sigma) {
  const [, setTick] = useState(0)
  useEffect(() => {
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setTick((t) => t + 1))
    }
    sigma.getCamera().on('updated', update)
    sigma.on('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      sigma.getCamera().off('updated', update)
      sigma.off('resize', update)
    }
  }, [sigma])
}

/** Push bubbles apart so none hides another (screen pixels). */
function separate(bubbles) {
  for (let round = 0; round < 40; round++) {
    for (let i = 0; i < bubbles.length; i++) {
      for (let j = i + 1; j < bubbles.length; j++) {
        const a = bubbles[i]
        const b = bubbles[j]
        const dx = b.x - a.x || 0.1
        const dy = b.y - a.y || 0.1
        const d = Math.hypot(dx, dy)
        const overlap = a.r + b.r + 6 - d
        if (overlap <= 0) continue
        const push = overlap / 2 / d
        a.x -= dx * push
        a.y -= dy * push
        b.x += dx * push
        b.y += dy * push
      }
    }
  }
  return bubbles
}

/** Bring one cluster's people into view. */
function zoomTo(sigma, cluster) {
  const shown = cluster.ids.map((id) => sigma.getNodeDisplayData(id)).filter(Boolean)
  if (!shown.length) return
  const xs = shown.map((d) => d.x)
  const ys = shown.map((d) => d.y)
  const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length
  const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  const ratio = Math.min(0.45, Math.max(0.06, extent * 1.2))
  sigma.getCamera().animate({ x: mean(xs), y: mean(ys), ratio }, { duration: 400 })
}

/**
 * The zoomed-out view of a large tree: one bubble per dense area, sized by how
 * many people it holds. Clicking a bubble, or zooming in, shows the people.
 * Once zoomed in, a small map in the corner shows where you are.
 * `suppressed` keeps the people visible (someone is selected or a relationship
 * path is highlighted).
 */
export default function BubbleOverview({ sigma, clusters, links, total, suppressed }) {
  useCamera(sigma)
  const camera = sigma.getCamera()
  const { width, height } = sigma.getDimensions()

  if (camera.ratio < OVERVIEW_RATIO) {
    return <MiniMap sigma={sigma} clusters={clusters} width={width} height={height} />
  }
  if (suppressed) return null

  const biggest = Math.max(...clusters.map((c) => c.ids.length))
  const scale = Math.min(1.4, Math.max(0.6, Math.min(width, height) / 700))
  const bubbles = separate(
    clusters.map((cluster) => ({
      cluster,
      ...sigma.graphToViewport({ x: cluster.x, y: cluster.y }),
      r: (22 + 52 * Math.sqrt(cluster.ids.length / biggest)) * scale,
    })),
  )
  const at = new Map(bubbles.map((b) => [b.cluster.key, b]))

  return (
    <>
      {/* covers the people; dragging still reaches the canvas underneath */}
      <div className="pointer-events-none absolute inset-0 bg-canvas" />
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        onWheel={(e) => {
          camera.animate({ ratio: camera.ratio * (e.deltaY < 0 ? 0.6 : 1.5) }, { duration: 150 })
        }}
      >
        {links.map((link) => {
          const a = at.get(link.a)
          const b = at.get(link.b)
          return (
            a &&
            b && (
              <line
                key={link.key}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                strokeWidth="2"
                className="stroke-edge"
              />
            )
          )
        })}
        {bubbles.map(({ cluster, x, y, r }) => (
          <g
            key={cluster.key}
            role="button"
            tabIndex={0}
            aria-label={`${cluster.name}: ${cluster.ids.length} people. Zoom in`}
            className="pointer-events-auto cursor-pointer outline-none [&:focus-visible>circle]:stroke-ink"
            onClick={() => zoomTo(sigma, cluster)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && zoomTo(sigma, cluster)}
          >
            <circle cx={x} cy={y} r={r} strokeWidth="2.5" className="fill-node-b" />
            <text
              x={x}
              y={y - 2}
              textAnchor="middle"
              className="fill-[var(--on-node)] text-[13px] font-medium"
            >
              {cluster.name}
            </text>
            <text x={x} y={y + 14} textAnchor="middle" className="fill-[var(--on-node)] text-xs">
              {cluster.ids.length.toLocaleString()}
            </text>
          </g>
        ))}
      </svg>
      <p className="pointer-events-none absolute top-4 left-4 rounded-lg border border-rule bg-card px-3 py-1.5 text-[13px] text-muted">
        {total.toLocaleString()} people. Zoom in or pick a bubble.
      </p>
    </>
  )
}

const MAP_W = 150
const MAP_H = 100

/** Where the screen is within the whole tree. Click it to zoom back out. */
function MiniMap({ sigma, clusters, width, height }) {
  const from = sigma.viewportToGraph({ x: 0, y: 0 })
  const to = sigma.viewportToGraph({ x: width, y: height })
  const xs = clusters.map((c) => c.x)
  const ys = clusters.map((c) => c.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const k = Math.min((MAP_W - 24) / (maxX - minX || 1), (MAP_H - 24) / (maxY - minY || 1))
  const px = (x) => MAP_W / 2 + (x - (minX + maxX) / 2) * k
  const py = (y) => MAP_H / 2 - (y - (minY + maxY) / 2) * k // graph y points up

  return (
    <button
      type="button"
      aria-label="Back to the overview"
      title="Back to the overview"
      onClick={() => sigma.getCamera().reset({ duration: 400 })}
      className="absolute right-4 bottom-4 cursor-pointer overflow-hidden rounded-lg border border-rule bg-card p-0"
    >
      <svg width={MAP_W} height={MAP_H} aria-hidden="true">
        {clusters.map((c) => (
          <circle key={c.key} cx={px(c.x)} cy={py(c.y)} r="4" className="fill-node-b" />
        ))}
        <rect
          x={px(from.x)}
          y={py(from.y)}
          width={Math.max(4, px(to.x) - px(from.x))}
          height={Math.max(4, py(to.y) - py(from.y))}
          strokeWidth="1.5"
          className="fill-none stroke-accent"
        />
      </svg>
    </button>
  )
}
