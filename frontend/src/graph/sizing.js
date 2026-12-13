/**
 * How big people are drawn and how the camera frames them. Works on a Sigma
 * instance and its graph; no React.
 */

// Circle size (radius, px): as big as fits, down to a dot for huge trees.
export const MAX_SIZE = 34
const MIN_SIZE = 4
// Connected people sit about this many radii apart (centers): close together,
// with room for the link between them.
const SPACING = 4

const CIRCLE_GAP = 24 // free space wanted between two circles, px
const TOUCH_GAP = 10 // the least free space allowed (circles shrink before they touch), px
const SEPARATE_LIMIT = 400 // bigger trees just get smaller circles instead

/** Size of one layout unit on screen (px), read from the two furthest-apart corners. */
function pixelsPerUnit(sigma, points) {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const a = sigma.graphToViewport({ x: minX, y: minY })
  const b = sigma.graphToViewport({ x: maxX, y: maxY })
  const units = Math.hypot(maxX - minX, maxY - minY)
  return units ? Math.hypot(a.x - b.x, a.y - b.y) / units : 1
}

/**
 * Push overlapping people apart. The force layout treats people as points, so
 * with big circles some would sit on top of each other. Circle sizes are in
 * pixels but positions are in layout units, so the pixel size of one unit is
 * measured again after every round, because the drawing grows as people move.
 */
export function separate(sigma, graph, radius) {
  if (graph.order < 2 || graph.order > SEPARATE_LIMIT) return
  const camera = sigma.getCamera()
  camera.setState({ x: 0.5, y: 0.5, ratio: 1, angle: 0 })
  const pts = graph.mapNodes((id, a) => ({ id, x: a.x, y: a.y }))
  for (let round = 0; round < 30; round++) {
    pts.forEach((p) => graph.mergeNodeAttributes(p.id, { x: p.x, y: p.y }))
    sigma.refresh()
    const wanted = (2 * radius + CIRCLE_GAP) / pixelsPerUnit(sigma, pts)
    let moved = false
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i]
          const b = pts[j]
          let dx = b.x - a.x
          let dy = b.y - a.y
          let d = Math.hypot(dx, dy)
          if (d >= wanted) continue
          if (d === 0) {
            dx = Math.random() - 0.5
            dy = Math.random() - 0.5
            d = Math.hypot(dx, dy)
          }
          const push = (wanted - d) / 2 / d
          a.x -= dx * push
          a.y -= dy * push
          b.x += dx * push
          b.y += dy * push
          moved = true
        }
      }
    }
    if (!moved) break
  }
  pts.forEach((p) => graph.mergeNodeAttributes(p.id, { x: p.x, y: p.y }))
  sigma.refresh()
}

/**
 * Make the picture compact. At the default zoom the graph is stretched to
 * fill the canvas, which for a small family leaves people far apart. Here the
 * circle size and the drawing area are chosen so connected people are about
 * SPACING radii apart: a small tree keeps full-size circles and is padded so
 * it does not spread out; a big tree gets smaller circles that still just fit.
 * Returns the circle size and the padded drawing area used.
 */
export function tightenView(sigma, graph) {
  if (graph.order < 2 || graph.size === 0) return null
  const camera = sigma.getCamera()
  sigma.setCustomBBox(null)
  camera.setState({ x: 0.5, y: 0.5, ratio: 1, angle: 0 })

  // average length of a link on screen, before any padding
  let total = 0
  let links = 0
  graph.forEachEdge((edge, attrs, source, target) => {
    const a = graph.getNodeAttributes(source)
    const b = graph.getNodeAttributes(target)
    const p = sigma.graphToViewport({ x: a.x, y: a.y })
    const q = sigma.graphToViewport({ x: b.x, y: b.y })
    total += Math.hypot(p.x - q.x, p.y - q.y)
    links += 1
  })
  if (!links || total === 0) return null
  const average = total / links

  // The closest two people on screen right now: circles must never overlap them.
  let closest = Infinity
  if (graph.order <= SEPARATE_LIMIT) {
    const pts = graph.mapNodes((id, a) => sigma.graphToViewport({ x: a.x, y: a.y }))
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        closest = Math.min(closest, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y))
      }
    }
  }
  const bySpacing = average / SPACING
  const byCloseness = (closest - TOUCH_GAP) / 2 // Infinity for very large trees
  const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.min(bySpacing, byCloseness)))
  graph.updateEachNodeAttributes((id, attrs) => ({ ...attrs, size }))
  const roomToShrink = closest / (2 * size + CIRCLE_GAP) // 1 = circles already almost touching

  // padding: only when even full-size circles would still be far apart
  let bbox = null
  const wanted = SPACING * size
  if (average > wanted && roomToShrink > 1) {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    graph.forEachNode((id, a) => {
      minX = Math.min(minX, a.x)
      maxX = Math.max(maxX, a.x)
      minY = Math.min(minY, a.y)
      maxY = Math.max(maxY, a.y)
    })
    const grow = Math.min(average / wanted, roomToShrink)
    const span = Math.max(maxX - minX, maxY - minY, 1) * grow
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    bbox = { x: [cx - span / 2, cx + span / 2], y: [cy - span / 2, cy + span / 2] }
    sigma.setCustomBBox(bbox)
  }
  sigma.refresh()
  return { size, bbox }
}

// Focus window (Tree view of a large tree): fixed circles, and a zoom that
// never goes so far out that the names inside them can't be read.
export const FOCUS_SIZE = 24
const MIN_SCALE = 0.85 // screen px per layout unit: about 60px per person
const MAX_SCALE = 1.2
const MARGIN = 80 // layout units around the outermost people, for their circles and chips

/**
 * Frame a focus window. `positions` are where its people will be. If the whole
 * window is readable on screen it is centred; otherwise the focused person is
 * kept in the middle and the rest is reached by dragging.
 */
export function frameFocus(sigma, positions, focus) {
  const { width, height } = sigma.getDimensions()
  const pad = 2 * sigma.getSetting('stagePadding')
  const xs = positions.map((p) => p.x)
  const ys = positions.map((p) => p.y)
  const minX = Math.min(...xs) - MARGIN
  const maxX = Math.max(...xs) + MARGIN
  const minY = Math.min(...ys) - MARGIN
  const maxY = Math.max(...ys) + MARGIN
  const fits = Math.min((width - pad) / (maxX - minX), (height - pad) / (maxY - minY))
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, fits))
  const viewW = Math.max(1, width - pad) / scale
  const viewH = Math.max(1, height - pad) / scale
  const cx = maxX - minX <= viewW ? (minX + maxX) / 2 : focus.x
  const cy = maxY - minY <= viewH ? (minY + maxY) / 2 : focus.y
  sigma.setCustomBBox({ x: [cx - viewW / 2, cx + viewW / 2], y: [cy - viewH / 2, cy + viewH / 2] })
  sigma.getCamera().setState({ x: 0.5, y: 0.5, ratio: 1, angle: 0 })
}
