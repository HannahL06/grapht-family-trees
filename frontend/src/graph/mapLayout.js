/**
 * Where everyone goes on the Graph view's map. Pure functions, run in
 * mapWorker.js. The same tree always gets the same picture: nothing here is
 * random, and the steps are counted rather than timed.
 *
 * Input: {ids, junction: [bool], edges: [[from, to, marriage]], start}, with
 * edges as positions in `ids`, `from` the older end of a parent line, and
 * `start` (optional) the spots people had before an edit.
 */
import Graph from 'graphology'
import forceAtlas2 from 'graphology-layout-forceatlas2'

export const PERSON_UNITS = 40 // a person's radius on the map
export const JUNCTION_UNITS = 9
const LINK_UNITS = 110 // a typical parent line, centre to centre
const GAP = 14 // least free space between two circles
const SPREAD = 2.2 // how much further apart families are moved
const TIGHT = 0.7 // how close each family is drawn together

/** Generation of every node: how far it is below the oldest ancestors. */
function generations(count, edges) {
  const below = Array.from({ length: count }, () => [])
  const waiting = new Array(count).fill(0)
  for (const [from, to, marriage] of edges) {
    if (marriage) continue
    below[from].push(to)
    waiting[to] += 1
  }
  const rank = new Array(count).fill(0)
  const queue = []
  for (let i = 0; i < count; i++) if (!waiting[i]) queue.push(i)
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head]
    for (const next of below[at]) {
      rank[next] = Math.max(rank[next], rank[at] + 1)
      if (--waiting[next] === 0) queue.push(next)
    }
  }
  return rank
}

/**
 * A starting picture: oldest at the top, and families side by side (the order
 * a walk through the links meets them). ForceAtlas2 refines it from there.
 */
export function seedSpots({ ids, edges, start }) {
  if (start) return ids.map((_, i) => start[i] ?? [0, 0])
  const near = ids.map(() => [])
  for (const [from, to] of edges) {
    near[from].push(to)
    near[to].push(from)
  }
  const rank = generations(ids.length, edges)
  const column = new Array(ids.length).fill(-1)
  let next = 0
  for (let root = 0; root < ids.length; root++) {
    const stack = [root]
    while (stack.length) {
      const at = stack.pop()
      if (column[at] >= 0) continue
      column[at] = next++
      for (const other of near[at]) if (column[other] < 0) stack.push(other)
    }
  }
  const width = Math.sqrt(ids.length) * LINK_UNITS
  return ids.map((_, i) => [
    (column[i] / Math.max(1, ids.length - 1) - 0.5) * width * 2,
    -rank[i] * LINK_UNITS * 0.8,
  ])
}

/** Push apart circles that touch, looking only at near neighbors (a grid). */
function separate(spots, radius) {
  const cell = 2 * PERSON_UNITS + GAP
  for (let pass = 0; pass < 40; pass++) {
    const grid = new Map()
    spots.forEach(([x, y], i) => {
      const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`
      if (!grid.has(key)) grid.set(key, [])
      grid.get(key).push(i)
    })
    let moved = false
    for (let i = 0; i < spots.length; i++) {
      const a = spots[i]
      const cx = Math.floor(a[0] / cell)
      const cy = Math.floor(a[1] / cell)
      for (let x = cx - 1; x <= cx + 1; x++) {
        for (let y = cy - 1; y <= cy + 1; y++) {
          for (const j of grid.get(`${x},${y}`) ?? []) {
            if (j <= i) continue
            const b = spots[j]
            const dx = b[0] - a[0] || 0.5
            const dy = b[1] - a[1]
            const d = Math.hypot(dx, dy)
            const want = radius[i] + radius[j] + GAP
            if (d >= want) continue
            const push = (want - d) / 2 / d
            a[0] -= dx * push
            a[1] -= dy * push
            b[0] += dx * push
            b[1] += dy * push
            moved = true
          }
        }
      }
    }
    if (!moved) return
  }
}

/**
 * Pull families apart: move each family's junction outwards and draw its
 * members in around it, so the groups stand out on a zoomed-out map. A person
 * belongs to the couple they are part of, else to the one they were born to.
 */
function gather(spots, junction, edges) {
  const home = junction.map((isJunction, i) => (isJunction ? i : null))
  for (const [from, to] of edges) if (junction[to] && home[from] === null) home[from] = to
  for (const [from, to] of edges) if (junction[from] && home[to] === null) home[to] = from
  // a couple with no children has no junction: the one without a family follows the other
  for (const [from, to, marriage] of edges) {
    if (!marriage) continue
    home[from] ??= home[to] ?? from
    home[to] ??= home[from]
  }
  return spots.map(([x, y], i) => {
    const [hx, hy] = spots[home[i] ?? i]
    return [hx * SPREAD + (x - hx) * TIGHT, hy * SPREAD + (y - hy) * TIGHT]
  })
}

/** The finished positions, [[x, y], ...] in the order of `ids`. */
export function layoutMap(input) {
  const { ids, junction, edges, start } = input
  const count = ids.length
  if (count < 2) return ids.map(() => [0, 0])
  const seed = seedSpots(input)
  const radius = junction.map((j) => (j ? JUNCTION_UNITS : PERSON_UNITS))
  // after an edit everyone stays where they were; only new overlaps are undone
  // (laying out again would pull the families apart once more each time)
  if (start) {
    const kept = seed.map(([x, y]) => [x, y])
    separate(kept, radius)
    return kept
  }
  const graph = new Graph({ multi: true })
  seed.forEach(([x, y], i) => graph.addNode(i, { x, y }))
  for (const [from, to, marriage] of edges) {
    // partners hug their junction; children hang a little further out
    graph.addEdge(from, to, { weight: marriage || junction[to] ? 3 : 1 })
  }
  const iterations = count <= 800 ? 600 : count <= 4000 ? 300 : 150
  forceAtlas2.assign(graph, {
    iterations,
    getEdgeWeight: 'weight',
    settings: {
      ...forceAtlas2.inferSettings(graph),
      barnesHutOptimize: count > 500,
      // a big tree: strong repulsion and almost no pull to the middle, so each
      // branch of the family keeps its own stretch of the map. A small one is
      // held close together, so that names can be read with it all on screen.
      scalingRatio: count > 250 ? 40 : 6,
      gravity: count > 250 ? 0.01 : 0.08,
    },
  })
  const spots = seed.map((_, i) => [graph.getNodeAttribute(i, 'x'), graph.getNodeAttribute(i, 'y')])

  // ForceAtlas2's units are arbitrary: make a typical line LINK_UNITS long
  const lengths = edges
    .map(([from, to]) => Math.hypot(spots[to][0] - spots[from][0], spots[to][1] - spots[from][1]))
    .sort((a, b) => a - b)
  const typical = lengths[Math.floor(lengths.length / 2)]
  if (typical > 0) {
    for (const spot of spots) {
      spot[0] *= LINK_UNITS / typical
      spot[1] *= LINK_UNITS / typical
    }
  }
  const apart = gather(spots, junction, edges)
  separate(apart, radius)
  return apart
}
