import Graph from 'graphology'
import { withJunctions } from './families'

/** Stable per-person color group: a person keeps the same color between loads. */
function shadeOf(id) {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 2 ? 'b' : 'a'
}

/**
 * The name drawn inside a person's circle: the first name, shortened with "…"
 * if it is too long to fit. (The full name is on their card.)
 */
const MAX_LABEL = 9
export function shortName(name = '') {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return first.length > MAX_LABEL ? `${first.slice(0, MAX_LABEL - 1)}…` : first
}

/**
 * API data -> graphology graph.
 * `previous` (id -> {x, y}) keeps people where they were across reloads, so
 * adding someone doesn't scramble a layout you were looking at; new people
 * start next to a relative.
 * With `junctions`, two parents meet in a junction node (see families.js).
 */
export function buildGraph(data, previous = new Map(), size = 34, { junctions = false } = {}) {
  // multi: a person pair can in theory have more than one edge
  const graph = new Graph({ multi: true })
  const family = junctions ? withJunctions(data) : null

  const place = (id) => ({
    x: previous.get(id)?.x ?? Math.random() * 100,
    y: previous.get(id)?.y ?? Math.random() * 100,
  })
  for (const n of data.nodes) {
    graph.addNode(n.id, { label: shortName(n.name), size, shade: shadeOf(n.id), ...place(n.id) })
  }
  for (const { id, parents } of family?.junctions ?? []) {
    graph.addNode(id, { label: '', size, junction: true, parents, shape: 'square', ...place(id) })
  }

  // plain relationships: every line stands for itself
  const lines =
    family?.lines ??
    data.edges.map((e) => ({
      source: e.source,
      target: e.target,
      relation: e.type, // 'PARENT_OF' | 'MARRIED_TO'
      links: e.type === 'PARENT_OF' ? [`${e.source}>${e.target}`] : [],
      couple: e.type === 'MARRIED_TO' ? [e.source, e.target] : undefined,
      divorced: Boolean(e.divorced),
      marriageYear: e.marriage_year ?? null,
      divorceYear: e.divorce_year ?? null,
    }))
  lines.forEach(({ source, target, ...line }, i) => {
    if (!graph.hasNode(source) || !graph.hasNode(target)) return
    graph.addEdgeWithKey(`e${i}`, source, target, { ...line, size: 1.4 })
  })

  if (previous.size) {
    graph.forEachNode((id) => {
      if (previous.has(id)) return
      const relative = graph.neighbors(id).find((other) => previous.has(other))
      if (!relative) return
      const p = previous.get(relative)
      graph.mergeNodeAttributes(id, {
        x: p.x + (Math.random() - 0.5) * 5,
        y: p.y + (Math.random() - 0.5) * 5,
      })
    })
  }
  return graph
}

/** Remember where everyone is, to pass back into buildGraph. */
export function readPositions(graph) {
  const positions = new Map()
  graph.forEachNode((id, a) => positions.set(id, { x: a.x, y: a.y }))
  return positions
}

// How faded the people and links outside a highlighted path are drawn.
const FADED = 0.35
const PATH_EDGE_SIZE = 4

const DISTANT = 0.35 // opacity of people far from the focused person
const DIVORCED = 0.65 // faded, but still not mistaken for a parent line

/**
 * The focused person, their parents, siblings, partners and children, and the
 * way back: id -> 'parent' | 'child' | 'spouse' | 'sibling' (null for the person
 * and the way back). Someone who is two of these gets the first in that order.
 */
function closeFamily(graph, id, lineage) {
  const parents = new Map() // child -> Set of parents
  const children = new Map() // parent -> Set of children
  const partners = new Set()
  const add = (map, key, value) => map.set(key, (map.get(key) ?? new Set()).add(value))
  graph.forEachEdge((edge, a) => {
    for (const link of a.links) {
      const [parent, child] = link.split('>')
      add(parents, child, parent)
      add(children, parent, child)
    }
    if (a.couple?.includes(id)) a.couple.forEach((p) => partners.add(p))
  })
  const own = [...(parents.get(id) ?? [])]
  const kin = new Map([id, ...lineage].map((p) => [p, null]))
  const mark = (ids, kind) => {
    for (const p of ids) if (p !== id && !kin.get(p)) kin.set(p, kind)
  }
  mark(own, 'parent')
  mark(children.get(id) ?? [], 'child')
  mark(partners, 'spouse')
  mark(own.flatMap((p) => [...(children.get(p) ?? [])]), 'sibling')
  return kin
}

/**
 * Paint the graph with the current design tokens. Sigma draws on a canvas
 * and can't use CSS, so colors are written onto the nodes/edges themselves.
 * Parent and marriage edges are both solid and told apart by color; a divorced
 * marriage is also faded.
 *
 * `path` (optional) is one relationship path from the API: {ancestors: [{id}],
 * edges: [[parent_id, child_id], ...], ends: [id, id]}. Its edges are drawn thick in the
 * path color, the two people asked about are filled with it, its common ancestor (both, for a couple) gets an ink outline
 * and a bigger circle,
 * and everyone and everything else is faded. A marriage path has no edges:
 * `marriage: [id, id]` picks out the line joining that couple.
 *
 * `lineage` (optional) is a chain of person ids, the way back to the person the
 * view was centred on before; its links are drawn in the accent color. The
 * central person (`focusId`) is filled with the ink color and marked `central`
 * (drawn bigger), and the lines to their parents, partner and children are
 * thick. Their closest family (and siblings) is filled by how each is related
 * to them; everyone else is faded.
 */
export function applyTheme(graph, tokens, path = null, lineage = [], focusId = null) {
  const trail = new Set()
  for (let i = 1; i < lineage.length; i++) {
    trail.add(`${lineage[i - 1]}>${lineage[i]}`)
    trail.add(`${lineage[i]}>${lineage[i - 1]}`)
  }
  const pathEdges = new Set((path?.edges ?? []).map(([parent, child]) => `${parent}>${child}`))
  const pathNodes = new Set([...(path?.edges ?? []).flat(), ...(path?.marriage ?? [])])
  // a marriage asked about is its own path: the line(s) joining that couple
  const wed = (couple) => Boolean(couple && path?.marriage?.every((p) => couple.includes(p)))
  const ancestorIds = new Set((path?.ancestors ?? []).map((a) => a.id))
  const ends = new Set(path?.ends ?? [])
  const centred = !path && focusId && graph.hasNode(focusId) ? focusId : null
  const close = centred ? closeFamily(graph, centred, lineage) : null
  // edge sizes are scaled on a large map, where they grow with the zoom
  const scale = graph.getAttribute('lineScale') ?? 1
  const linksOf = (id) => graph.edges(id).flatMap((e) => graph.getEdgeAttribute(e, 'links'))
  const marriedAt = (id) => graph.edges(id).some((e) => wed(graph.getEdgeAttribute(e, 'couple')))
  graph.forEachNode((id, a) => {
    if (a.junction) {
      const onPath = linksOf(id).some((link) => pathEdges.has(link)) || marriedAt(id)
      const near = !close || a.parents.some((p) => close.has(p))
      graph.mergeNodeAttributes(id, {
        color: onPath ? tokens.path : tokens.married,
        borderColor: onPath ? tokens.path : tokens.married,
        opacity: path && !onPath ? FADED : near ? 1 : DISTANT,
      })
      return
    }
    const b = a.shade === 'b'
    const isFocus = id === centred
    const isAncestor = ancestorIds.has(id) || isFocus
    const kin = tokens.kin[close?.get(id)]
    graph.mergeNodeAttributes(id, {
      color: ends.has(id) ? tokens.path : isFocus ? tokens.ink : (kin ?? (b ? tokens.nodeB : tokens.nodeA)),
      labelColor: ends.has(id) ? tokens.onPath : isFocus ? tokens.page : tokens.onNode,
      // the darker outline
      borderColor: isAncestor ? tokens.ink : pathNodes.has(id) ? tokens.path : kin ? tokens.muted : b ? tokens.lineB : tokens.lineA,
      isAncestor,
      central: isFocus,
      opacity: path && !pathNodes.has(id) ? FADED : close && !close.has(id) ? DISTANT : 1,
    })
  })
  graph.forEachEdge((id, a) => {
    const married = Boolean(a.couple) || a.relation === 'PARTNER'
    const onPath = a.links.some((link) => pathEdges.has(link)) || wed(a.couple)
    const own = a.links.some((link) => link.split('>').includes(centred)) || a.couple?.includes(centred)
    const strong =
      onPath || Boolean(centred && own) || (!path && a.links.some((link) => trail.has(link)))
    const inClose = (ids) => ids.every((p) => close.has(p))
    const distant =
      close && !(a.links.some((link) => inClose(link.split('>'))) || (a.couple && inClose(a.couple)))
    graph.mergeEdgeAttributes(id, {
      color: onPath ? tokens.path : strong ? tokens.accent : married ? tokens.married : tokens.edge,
      size: (strong ? PATH_EDGE_SIZE : 1.4) * scale,
      opacity: path && !onPath ? FADED : distant ? DISTANT : a.divorced ? DIVORCED : 1,
    })
  })
}
