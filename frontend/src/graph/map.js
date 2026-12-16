/**
 * The Graph view's map on the browser side: asks the worker for positions,
 * remembers them, and fits the camera and circle sizes to the result.
 */
import { JUNCTION_UNITS, PERSON_UNITS, seedSpots } from './mapLayout'

export const MAX_PERSON_PX = 34
const MIN_PERSON_PX = 1.8 // zoomed right out, a person is still a visible dot
const CACHE = 'grapht-map:5:'
const KEEP = 3 // trees remembered

/** What the worker needs, with ids sorted so the order data arrives in doesn't matter. */
function describe(graph, previous) {
  const ids = graph.nodes().sort()
  const at = new Map(ids.map((id, i) => [id, i]))
  const edges = graph
    .mapEdges((edge, a, from, to) => [at.get(from), at.get(to), a.relation === 'MARRIED_TO'])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
  // after an edit, start from where people were so the picture stays put
  const kept = ids.filter((id) => previous.has(id)).length
  const start = kept > ids.length / 2
    ? ids.map((id) => {
        const a = graph.getNodeAttributes(id)
        return [a.x, a.y]
      })
    : null
  return { ids, junction: ids.map((id) => Boolean(graph.getNodeAttribute(id, 'junction'))), edges, start }
}

function hashOf({ ids, edges }) {
  let h = 2166136261
  for (const ch of `${ids.join()}|${edges.map((e) => `${e[0]}>${e[1]}`).join()}`) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  }
  return `${ids.length}-${h.toString(36)}`
}

function remember(key, spots) {
  try {
    const old = Object.keys(localStorage).filter((k) => k.startsWith('grapht-map:') && k !== CACHE + key)
    old.slice(0, Math.max(0, old.length - KEEP + 1)).forEach((k) => localStorage.removeItem(k))
    localStorage.setItem(CACHE + key, JSON.stringify(spots.map(([x, y]) => [Math.round(x), Math.round(y)])))
  } catch {
    // storage full or blocked: the map is just worked out again next time
  }
}

function recall(key, count) {
  try {
    const spots = JSON.parse(localStorage.getItem(CACHE + key))
    return spots?.length === count ? spots : null
  } catch {
    return null
  }
}

/**
 * Give every node of `graph` its place, then call onDone(key). Returns a
 * cleanup function. A tree seen before is placed at once.
 */
export function placeOnMap(graph, previous, onDone) {
  const input = describe(graph, previous)
  const key = hashOf(input)
  const put = (spots) => input.ids.forEach((id, i) => graph.mergeNodeAttributes(id, { x: spots[i][0], y: spots[i][1] }))

  const known = recall(key, input.ids.length)
  if (known) {
    put(known)
    onDone(key)
    return () => {}
  }
  put(seedSpots(input)) // something to look at while the worker runs
  const worker = new Worker(new URL('./mapWorker.js', import.meta.url), { type: 'module' })
  worker.onmessage = (event) => {
    worker.terminate()
    put(event.data)
    remember(key, event.data)
    onDone(key)
  }
  worker.postMessage(input)
  return () => worker.terminate()
}

/** Screen pixels per map unit, at the camera's present position. */
export function pixelsPerUnit(sigma) {
  const a = sigma.graphToViewport({ x: 0, y: 0 })
  const b = sigma.graphToViewport({ x: 1000, y: 0 })
  return Math.hypot(b.x - a.x, b.y - a.y) / 1000
}

/**
 * Fit the whole map on screen and size the circles so they grow with the zoom
 * like the map itself, up to MAX_PERSON_PX. A small family is padded rather
 * than blown up.
 */
export function fitMap(sigma) {
  const graph = sigma.getGraph()
  if (!graph.order) return
  const camera = sigma.getCamera()
  camera.setState({ x: 0.5, y: 0.5, ratio: 1, angle: 0 })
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
  const pad = PERSON_UNITS * 2
  let box = { x: [minX - pad, maxX + pad], y: [minY - pad, maxY + pad] }
  sigma.setCustomBBox(box)
  sigma.refresh()
  const big = (PERSON_UNITS * pixelsPerUnit(sigma)) / MAX_PERSON_PX
  if (big > 1) {
    const grow = ([low, high]) => {
      const middle = (low + high) / 2
      const half = ((high - low) / 2) * big
      return [middle - half, middle + half]
    }
    box = { x: grow(box.x), y: grow(box.y) }
    sigma.setCustomBBox(box)
    sigma.refresh()
  }
  const ppu = pixelsPerUnit(sigma)
  // the zoom at which people reach full size
  const full = Math.min(1, (PERSON_UNITS * ppu) / MAX_PERSON_PX)
  graph.setAttribute('lineScale', full)
  graph.updateEachNodeAttributes((id, a) => ({
    ...a,
    size: (a.junction ? JUNCTION_UNITS : PERSON_UNITS) * ppu,
    labelSize: 11,
    grow: full, // the selection and ancestor enlargements scale the same way
  }))
  // circles shrink as you zoom out, but no further than a visible dot
  const smallest = (PERSON_UNITS * ppu) / MIN_PERSON_PX
  sigma.setSetting('zoomToSizeRatioFunction', (ratio) => Math.min(Math.max(ratio, full), smallest))
  sigma.setSetting('labelRenderedSizeThreshold', 14)
  sigma.setSetting('minCameraRatio', full / 2.5)
  sigma.setSetting('maxCameraRatio', 1.6)
}
