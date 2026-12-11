/**
 * The "map" of a large tree: groups inside groups, each drawn as a circle,
 * with every person at a fixed spot inside the smallest one. Groups come from
 * community detection (Louvain): people with many links among themselves and
 * few to the rest, run again inside each group until a group is down to a
 * couple of families. Pure functions over the API's graph data.
 */
import Graph from 'graphology'
import louvain from 'graphology-communities-louvain'
import forceAtlas2 from 'graphology-layout-forceatlas2'

const LEAF_SIZE = 30 // a group this small is shown as people, not split further
const MAX_CHILDREN = 14 // more groups than this get grouped once more
const TINY = 5 // groups smaller than this join the neighbor they're closest to
const MARRIAGE_WEIGHT = 3 // keeps couples in the same group
const PADDING = 60 // layout units between circles
const LINK_LENGTH = 110 // layout units between two linked people, typically
const PERSON_GAP = 75 // and at least between any two (a person's radius is 25)

/** The same "random" numbers every time, so a tree always looks the same. */
function seeded() {
  let seed = 42
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

/** id -> Map(neighbor id -> link weight), over parent and marriage links. */
function weighLinks(data) {
  const links = new Map(data.nodes.map((n) => [n.id, new Map()]))
  for (const e of data.edges) {
    if (e.source === e.target || !links.has(e.source) || !links.has(e.target)) continue
    const weight = e.type === 'MARRIED_TO' ? MARRIAGE_WEIGHT : 1
    links.get(e.source).set(e.target, (links.get(e.source).get(e.target) ?? 0) + weight)
    links.get(e.target).set(e.source, (links.get(e.target).get(e.source) ?? 0) + weight)
  }
  return links
}

/** Louvain over `keys`, whose links are links.get(key) (others are ignored). */
function communities(keys, links) {
  const graph = new Graph({ type: 'undirected' })
  keys.forEach((k) => graph.addNode(k))
  for (const k of keys) {
    for (const [other, weight] of links.get(k)) {
      if (graph.hasNode(other) && !graph.hasEdge(k, other)) graph.addEdge(k, other, { weight })
    }
  }
  const found = new Map()
  if (!graph.size) return [keys]
  for (const [key, label] of Object.entries(louvain(graph, { rng: seeded() }))) {
    if (!found.has(label)) found.set(label, [])
    found.get(label).push(key)
  }
  return [...found.values()]
}

/** For each pair of `parts`, how strongly they are linked. */
function linksBetween(parts, links) {
  const partOf = new Map()
  parts.forEach((ids, i) => ids.forEach((id) => partOf.set(id, i)))
  const between = new Map(parts.map((_, i) => [i, new Map()]))
  parts.forEach((ids, i) => {
    for (const id of ids) {
      for (const [other, weight] of links.get(id)) {
        const j = partOf.get(other)
        if (j !== undefined && j !== i) between.get(i).set(j, (between.get(i).get(j) ?? 0) + weight)
      }
    }
  })
  return between
}

/** Fold very small groups into the group they have most links with. */
function mergeTiny(parts, links) {
  const groups = parts.map((ids) => [...ids])
  const between = linksBetween(groups, links)
  const into = groups.map((_, i) => i)
  const home = (i) => (into[i] === i ? i : (into[i] = home(into[i])))
  const loose = [] // tiny and linked to nothing here
  groups.forEach((ids, i) => {
    if (ids.length >= TINY) return
    const best = [...between.get(i)].sort((a, b) => b[1] - a[1]).find(([j]) => home(j) !== i)
    if (best) into[i] = home(best[0])
    else loose.push(i)
  })
  for (const i of loose.slice(1)) into[i] = loose[0]
  const merged = new Map()
  groups.forEach((ids, i) => {
    if (!merged.has(home(i))) merged.set(home(i), [])
    merged.get(home(i)).push(...ids)
  })
  return [...merged.values()]
}

/** The nested groups: {ids, children}. A leaf has no children. */
function split(ids, links) {
  if (ids.length <= LEAF_SIZE) return { ids, children: [] }
  const parts = mergeTiny(communities(ids, links), links)
  if (parts.length < 2) return { ids, children: [] }
  let children = parts.map((part) => split(part, links))
  if (children.length > MAX_CHILDREN) {
    // group the groups: the same method, one level up
    const between = linksBetween(parts, links)
    const keys = children.map((_, i) => String(i))
    const asStrings = new Map(
      keys.map((k) => [k, new Map([...between.get(Number(k))].map(([j, w]) => [String(j), w]))]),
    )
    const supers = communities(keys, asStrings)
    if (supers.length > 1 && supers.length < children.length) {
      children = supers.map((group) => {
        const members = group.map((k) => children[Number(k)])
        return members.length === 1
          ? members[0]
          : { ids: members.flatMap((c) => c.ids), children: members }
      })
    }
  }
  return { ids, children }
}

/** Push apart anyone closer than `PERSON_GAP`, so no two circles touch. */
function spreadOut(points) {
  for (let pass = 0; pass < 100; pass++) {
    let moved = false
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i]
        const b = points[j]
        const dx = b.x - a.x || 1
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy)
        if (d >= PERSON_GAP) continue
        const push = (PERSON_GAP - d) / 2 / d
        a.x -= dx * push
        a.y -= dy * push
        b.x += dx * push
        b.y += dy * push
        moved = true
      }
    }
    if (!moved) return
  }
}

/**
 * Place a leaf group's people around (0, 0) as the Graph view does, with
 * ForceAtlas2: linked people pull together. It starts from a circle, not from
 * random spots, so a family always looks the same.
 */
function layoutLeaf(leaf, data, positions) {
  const mine = new Set(leaf.ids)
  const graph = new Graph({ multi: true })
  leaf.ids.forEach((id, i) => {
    const angle = (i / leaf.ids.length) * 2 * Math.PI
    graph.addNode(id, { x: 100 * Math.cos(angle), y: 100 * Math.sin(angle) })
  })
  for (const e of data.edges) {
    if (mine.has(e.source) && mine.has(e.target)) graph.addEdge(e.source, e.target)
  }
  if (graph.order > 1) {
    forceAtlas2.assign(graph, { iterations: 300, settings: forceAtlas2.inferSettings(graph) })
  }

  const points = graph.mapNodes((id, a) => ({ id, x: a.x, y: a.y }))
  // ForceAtlas2's units are arbitrary: make a typical link LINK_LENGTH long
  const at = new Map(points.map((p) => [p.id, p]))
  const lengths = graph
    .mapEdges((edge, a, from, to) => Math.hypot(at.get(to).x - at.get(from).x, at.get(to).y - at.get(from).y))
    .sort((a, b) => a - b)
  const typical = lengths[Math.floor(lengths.length / 2)]
  if (typical > 0) {
    for (const p of points) {
      p.x *= LINK_LENGTH / typical
      p.y *= LINK_LENGTH / typical
    }
  }
  spreadOut(points)

  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2
  let r = 0
  for (const p of points) {
    positions.set(p.id, { x: p.x - cx, y: p.y - cy })
    r = Math.max(r, Math.hypot(p.x - cx, p.y - cy))
  }
  leaf.r = r + PADDING
}

/** Arrange a group's circles so linked ones sit near each other, none overlapping. */
function arrange(group, between) {
  const circles = group.children
  const spread = circles.reduce((sum, c) => sum + c.r, 0) / Math.PI
  circles.forEach((c, i) => {
    const angle = (i / circles.length) * 2 * Math.PI
    c.dx = Math.cos(angle) * spread
    c.dy = Math.sin(angle) * spread
  })
  const rounds = 300
  for (let round = 0; round < rounds; round++) {
    // pull together in the early rounds only, so the last ones just separate
    if (round < rounds * 0.8) {
      circles.forEach((a, i) => {
        a.dx *= 0.98
        a.dy *= 0.98
        const total = [...between.get(i).values()].reduce((sum, w) => sum + w, 0)
        for (const [j, weight] of between.get(i)) {
          const pull = (0.06 * weight) / total
          a.dx += (circles[j].dx - a.dx) * pull
          a.dy += (circles[j].dy - a.dy) * pull
        }
      })
    }
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        const a = circles[i]
        const b = circles[j]
        const dx = b.dx - a.dx || 1
        const dy = b.dy - a.dy
        const d = Math.hypot(dx, dy)
        const overlap = a.r + b.r + PADDING - d
        if (overlap <= 0) continue
        const push = overlap / 2 / d
        a.dx -= dx * push
        a.dy -= dy * push
        b.dx += dx * push
        b.dy += dy * push
      }
    }
  }
  const cx = (Math.min(...circles.map((c) => c.dx - c.r)) + Math.max(...circles.map((c) => c.dx + c.r))) / 2
  const cy = (Math.min(...circles.map((c) => c.dy - c.r)) + Math.max(...circles.map((c) => c.dy + c.r))) / 2
  circles.forEach((c) => {
    c.dx -= cx
    c.dy -= cy
  })
  group.r = Math.max(...circles.map((c) => Math.hypot(c.dx, c.dy) + c.r)) + PADDING
}

/** Name groups after their commonest surname, told apart by a well-linked member. */
function nameChildren(group, names, links) {
  const taken = new Map()
  for (const child of group.children) {
    const surnames = new Map()
    for (const id of child.ids) {
      const surname = (names.get(id) ?? '').trim().split(/\s+/).at(-1)
      surnames.set(surname, (surnames.get(surname) ?? 0) + 1)
    }
    child.surname = [...surnames].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    const hub = child.ids.reduce((best, id) => (links.get(id).size > links.get(best).size ? id : best))
    child.hub = names.get(hub) ?? ''
    taken.set(child.surname, (taken.get(child.surname) ?? 0) + 1)
  }
  for (const child of group.children) {
    child.name =
      taken.get(child.surname) > 1 ? `${child.surname} · ${child.hub.split(/\s+/)[0]}` : child.surname
  }
}

/**
 * The map: {root, positions, leafOf}. `root` is a circle {x, y, r, ids,
 * children, links: [{a, b, count}] between its children}; `positions` is
 * id -> {x, y}; `leafOf` is id -> the smallest circle holding that person.
 */
export function buildMap(data) {
  const links = weighLinks(data)
  const names = new Map(data.nodes.map((n) => [n.id, n.name]))
  const root = split(
    data.nodes.map((n) => n.id),
    links,
  )
  const positions = new Map()
  const leafOf = new Map()
  let key = 0

  // sizes and arrangement, smallest circles first
  const build = (group) => {
    group.key = key++
    if (!group.children.length) {
      layoutLeaf(group, data, positions)
      return
    }
    group.children.forEach(build)
    const between = linksBetween(
      group.children.map((c) => c.ids),
      links,
    )
    group.links = []
    for (const [a, others] of between) {
      for (const [b, count] of others) if (a < b) group.links.push({ a, b, count })
    }
    // only the strongest, or the lines between bubbles become a hairball
    group.links.sort((x, y) => y.count - x.count).splice(group.children.length * 2)
    arrange(group, between)
    nameChildren(group, names, links)
  }
  build(root)

  // then absolute positions, largest first
  const settle = (group, x, y) => {
    group.x = x
    group.y = y
    for (const child of group.children) settle(child, x + child.dx, y + child.dy)
    if (group.children.length) return
    for (const id of group.ids) {
      const p = positions.get(id)
      positions.set(id, { x: x + p.x, y: y + p.y })
      leafOf.set(id, group)
    }
  }
  settle(root, 0, 0)

  return { root, positions, leafOf }
}
