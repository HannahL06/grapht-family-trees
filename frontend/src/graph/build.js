import Graph from 'graphology'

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
 */
export function buildGraph(data, previous = new Map(), size = 34) {
  // multi: a person pair can in theory have more than one edge
  const graph = new Graph({ multi: true })

  for (const n of data.nodes) {
    const was = previous.get(n.id)
    graph.addNode(n.id, {
      label: shortName(n.name),
      size,
      shade: shadeOf(n.id),
      x: was?.x ?? Math.random() * 100,
      y: was?.y ?? Math.random() * 100,
    })
  }

  data.edges.forEach((e, i) => {
    if (!graph.hasNode(e.source) || !graph.hasNode(e.target)) return
    graph.addEdgeWithKey(`e${i}`, e.source, e.target, {
      relation: e.type, // 'PARENT_OF' | 'MARRIED_TO'
      divorced: Boolean(e.divorced),
      marriageYear: e.marriage_year ?? null,
      divorceYear: e.divorce_year ?? null,
      size: 1.4,
    })
  })

  if (previous.size) {
    for (const n of data.nodes) {
      if (previous.has(n.id)) continue
      const relative = graph.neighbors(n.id).find((id) => previous.has(id))
      if (relative) {
        const p = previous.get(relative)
        graph.mergeNodeAttributes(n.id, {
          x: p.x + (Math.random() - 0.5) * 5,
          y: p.y + (Math.random() - 0.5) * 5,
        })
      }
    }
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

/** The focused person, their parents, siblings, partners and children, and the way back. */
function closeFamily(graph, id, lineage) {
  const parentsOf = (n) =>
    graph.inNeighbors(n).filter((p) => graph.findEdge(p, n, (e, a) => a.relation === 'PARENT_OF'))
  const childrenOf = (n) =>
    graph.outNeighbors(n).filter((c) => graph.findEdge(n, c, (e, a) => a.relation === 'PARENT_OF'))
  const parents = parentsOf(id)
  return new Set([
    id,
    ...lineage,
    ...parents,
    ...parents.flatMap(childrenOf),
    ...childrenOf(id),
    ...graph.filterNeighbors(id, (other) =>
      [...graph.edges(id, other), ...graph.edges(other, id)].some(
        (e) => graph.getEdgeAttribute(e, 'relation') === 'MARRIED_TO',
      ),
    ),
  ])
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
 * and everyone and everything else is faded.
 *
 * `lineage` (optional) is a chain of person ids, the way back to the person the
 * view was centred on before; its links are drawn in the accent color. The
 * person the view is centred on now (`focusId`) is filled with the accent
 * color and bigger, as are the lines to their parents, partner and children;
 * everyone beyond their closest family (and siblings) is faded.
 */
export function applyTheme(graph, tokens, path = null, lineage = [], focusId = null) {
  const trail = new Set()
  for (let i = 1; i < lineage.length; i++) {
    trail.add(`${lineage[i - 1]}>${lineage[i]}`)
    trail.add(`${lineage[i]}>${lineage[i - 1]}`)
  }
  const pathEdges = new Set((path?.edges ?? []).map(([parent, child]) => `${parent}>${child}`))
  const pathNodes = new Set((path?.edges ?? []).flat())
  const ancestorIds = new Set((path?.ancestors ?? []).map((a) => a.id))
  const ends = new Set(path?.ends ?? [])
  const centred = !path && focusId && graph.hasNode(focusId) ? focusId : null
  const close = centred ? closeFamily(graph, centred, lineage) : null
  graph.forEachNode((id, a) => {
    const b = a.shade === 'b'
    const isFocus = id === centred
    const isAncestor = ancestorIds.has(id) || isFocus
    graph.mergeNodeAttributes(id, {
      color: ends.has(id) ? tokens.path : isFocus ? tokens.accent : b ? tokens.nodeB : tokens.nodeA,
      labelColor: ends.has(id) ? tokens.onPath : isFocus ? tokens.onAccent : tokens.onNode,
      // the darker outline
      borderColor: isAncestor ? tokens.ink : pathNodes.has(id) ? tokens.path : b ? tokens.lineB : tokens.lineA,
      isAncestor,
      opacity: path && !pathNodes.has(id) ? FADED : close && !close.has(id) ? DISTANT : 1,
    })
  })
  graph.forEachEdge((id, a, source, target) => {
    const married = a.relation === 'MARRIED_TO'
    const onPath = pathEdges.has(`${source}>${target}`)
    const own = source === centred || target === centred
    const strong = onPath || own || (!path && trail.has(`${source}>${target}`))
    const distant = close && !(close.has(source) && close.has(target))
    graph.mergeEdgeAttributes(id, {
      color: onPath ? tokens.path : strong ? tokens.accent : married ? tokens.married : tokens.edge,
      size: strong ? PATH_EDGE_SIZE : 1.4,
      opacity: path && !onPath ? FADED : distant ? DISTANT : a.divorced ? DIVORCED : 1,
    })
  })
}
