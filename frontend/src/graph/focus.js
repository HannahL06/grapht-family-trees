/**
 * The "focus window" of the Tree view: for a large tree, only the people
 * around one person are drawn. Pure functions over the API's graph data
 * ({nodes: [{id, name}], edges: [{source, target, type}]}).
 */

/** Trees with more people than this open on a focus window in the Tree view. */
export const FOCUS_LIMIT = 80

/** id -> related ids, for parents, children, spouses and any link. */
export function indexFamily(data) {
  const index = () => new Map(data.nodes.map((n) => [n.id, []]))
  const family = { parents: index(), children: index(), spouses: index(), all: index() }
  for (const e of data.edges) {
    if (!family.all.has(e.source) || !family.all.has(e.target)) continue
    family.all.get(e.source).push(e.target)
    family.all.get(e.target).push(e.source)
    if (e.type === 'PARENT_OF') {
      family.children.get(e.source).push(e.target)
      family.parents.get(e.target).push(e.source)
    } else {
      family.spouses.get(e.source).push(e.target)
      family.spouses.get(e.target).push(e.source)
    }
  }
  return family
}

/** Everyone reachable from `id` by following `links`, at most `depth` steps. */
function reach(links, id, depth = Infinity) {
  const found = new Set()
  let edge = [id]
  for (let d = 0; d < depth && edge.length; d++) {
    const next = []
    for (const from of edge) {
      for (const to of links.get(from) ?? []) {
        if (to === id || found.has(to)) continue
        found.add(to)
        next.push(to)
      }
    }
    edge = next
  }
  return found
}

/** The shortest chain of people from one person to another, both included. */
export function chainBetween(family, from, to) {
  if (!family.all.has(from) || !family.all.has(to) || from === to) return []
  const cameFrom = new Map([[from, null]])
  const queue = [from]
  for (let i = 0; i < queue.length && !cameFrom.has(to); i++) {
    for (const next of family.all.get(queue[i])) {
      if (cameFrom.has(next)) continue
      cameFrom.set(next, queue[i])
      queue.push(next)
    }
  }
  if (!cameFrom.has(to)) return []
  const chain = []
  for (let at = to; at !== null; at = cameFrom.get(at)) chain.push(at)
  return chain.reverse()
}

/** Who to focus on when nobody is picked: the best-connected middle generation. */
export function defaultFocus(family) {
  let best = null
  let bestScore = -1
  for (const [id, linked] of family.all) {
    const middle = family.parents.get(id).length && family.children.get(id).length
    const score = linked.length + (middle ? 1000 : 0)
    if (score > bestScore) {
      best = id
      bestScore = score
    }
  }
  return best
}

/**
 * Who to draw around `focusId`: `generations` up and down, the focus's
 * siblings, everyone's spouses, plus anyone in `keep` (the way back to the
 * last focus, a highlighted relationship path). Also says who has more family
 * out of view: chips = [{id, direction: 'up'|'down', count}].
 */
export function focusWindow(data, family, focusId, generations, keep = []) {
  const blood = new Set([focusId])
  for (const id of reach(family.parents, focusId, generations)) blood.add(id)
  for (const id of reach(family.children, focusId, generations)) blood.add(id)
  for (const parent of family.parents.get(focusId)) {
    for (const sibling of family.children.get(parent)) blood.add(sibling)
  }
  for (const id of keep) if (family.all.has(id)) blood.add(id)

  const shown = new Set(blood) // blood relatives first, so they get the chips
  for (const id of blood) {
    for (const spouse of family.spouses.get(id)) shown.add(spouse)
  }

  const hidden = (links, id) => [...reach(links, id)].filter((x) => !shown.has(x)).length
  const chips = []
  const counted = new Set() // a couple's hidden children get one chip, not two
  for (const id of shown) {
    if (family.parents.get(id).some((p) => !shown.has(p))) {
      chips.push({ id, direction: 'up', count: hidden(family.parents, id) })
    }
    const children = family.children.get(id).filter((c) => !shown.has(c))
    const key = [...children].sort().join()
    if (children.length && !counted.has(key)) {
      counted.add(key)
      chips.push({ id, direction: 'down', count: hidden(family.children, id) })
    }
  }

  return {
    data: {
      nodes: data.nodes.filter((n) => shown.has(n.id)),
      edges: data.edges.filter((e) => shown.has(e.source) && shown.has(e.target)),
    },
    chips,
  }
}
