/**
 * The Graph view's shape of a family: two parents meet in one "junction" and a
 * single line runs from it to each of their children, so a couple with four
 * children draws six lines instead of eight crossing ones. Pure functions over
 * the API's graph data.
 *
 * Every line says which real relationships it stands for, so selection, fading
 * and relationship paths work the same with or without junctions:
 *  - links:  ["parentId>childId", ...] drawn (partly) by this line
 *  - couple: [a, b] when the line shows that two people are married
 */

export const isJunction = (id) => id.startsWith('u:')

const coupleKey = (a, b) => (a < b ? `${a}+${b}` : `${b}+${a}`)

/** child id -> the ids of their parents */
export function parentsByChild(data) {
  const parents = new Map()
  for (const e of data.edges) {
    if (e.type !== 'PARENT_OF') continue
    if (!parents.has(e.target)) parents.set(e.target, [])
    parents.get(e.target).push(e.source)
  }
  return parents
}

/**
 * {nodes, edges} from the API -> {junctions, lines}.
 *  junctions: [{id, parents: [a, b], children: [...]}]
 *  lines: {source, target, relation, links, couple?, parents?, divorced,
 *  marriageYear, divorceYear}, with relation one of
 *    'PARTNER'     a parent -> their junction
 *    'CHILD'       a junction -> a child
 *    'PARENT_OF'   the only known parent -> a child
 *    'MARRIED_TO'  a married couple with no children together
 */
export function withJunctions(data) {
  const known = new Set(data.nodes.map((n) => n.id))
  const marriages = new Map()
  for (const e of data.edges) {
    if (e.type === 'MARRIED_TO') marriages.set(coupleKey(e.source, e.target), e)
  }
  const marriage = (m) => ({
    divorced: Boolean(m?.divorced),
    marriageYear: m?.marriage_year ?? null,
    divorceYear: m?.divorce_year ?? null,
  })

  const junctions = new Map() // couple key -> junction
  const lines = []
  for (const [child, parents] of parentsByChild(data)) {
    if (!known.has(child)) continue
    const here = parents.filter((p) => known.has(p))
    if (here.length !== 2) {
      for (const p of here) {
        lines.push({ source: p, target: child, relation: 'PARENT_OF', links: [`${p}>${child}`], ...marriage() })
      }
      continue
    }
    const key = coupleKey(here[0], here[1])
    if (!junctions.has(key)) {
      junctions.set(key, { id: `u:${key}`, parents: key.split('+'), children: [] })
    }
    junctions.get(key).children.push(child)
  }

  for (const [key, { id, parents, children }] of junctions) {
    const married = marriages.get(key)
    for (const parent of parents) {
      lines.push({
        source: parent,
        target: id,
        relation: 'PARTNER',
        links: children.map((c) => `${parent}>${c}`),
        couple: married ? parents : undefined,
        parents,
        ...marriage(married),
      })
    }
    for (const child of children) {
      lines.push({
        source: id,
        target: child,
        relation: 'CHILD',
        links: parents.map((p) => `${p}>${child}`),
        parents,
        ...marriage(),
      })
    }
  }

  // a marriage that already meets at a junction needs no line of its own
  for (const [key, m] of marriages) {
    if (junctions.has(key) || !known.has(m.source) || !known.has(m.target)) continue
    lines.push({
      source: m.source,
      target: m.target,
      relation: 'MARRIED_TO',
      links: [],
      couple: [m.source, m.target],
      ...marriage(m),
    })
  }
  return { junctions: [...junctions.values()], lines }
}
