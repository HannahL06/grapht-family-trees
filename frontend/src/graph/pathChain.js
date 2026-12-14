// Puts a relationship path's people in order. The API gives a path as an
// unordered set of [parent, child] edges; this walks them into chains that run
// from the first person up to the common ancestor and down to the second.

// Under pedigree collapse the chains can number in the thousands, so only this
// many are listed.
export const MAX_ROUTES = 20

/**
 * Chains [person, parent, …, ancestor], each `depth` steps long and ending at
 * one of `tops`. At most `limit` of them.
 */
function climb(parentsOf, person, depth, tops, limit) {
  const found = []
  const deadEnds = new Set() // "id|steps left" that can't reach the ancestor
  const chain = [person]
  function walk(id, left) {
    if (left === 0) {
      if (!tops.has(id)) return false
      found.push([...chain])
      return true
    }
    if (deadEnds.has(`${id}|${left}`)) return false
    let reached = false
    for (const parent of parentsOf.get(id) ?? []) {
      if (found.length >= limit) return true
      chain.push(parent)
      reached = walk(parent, left - 1) || reached
      chain.pop()
    }
    if (!reached) deadEnds.add(`${id}|${left}`)
    return reached
  }
  walk(person, depth)
  return found
}

/**
 * The ways to walk `path` from `personA` to `personB`: `{ routes, more }`, where
 * a route is a list of steps `{ids, relation}`. `ids` holds one person, or both
 * of an ancestor couple. `relation` says what this step is to the one before:
 * 'start', 'parent', 'child' or 'spouse'. `top` marks the common ancestor of the
 * two (not set on a direct line). `more` is true if routes were left out.
 */
export function pathRoutes(path, personA, personB) {
  if (path.marriage) {
    const steps = [
      { ids: [personA], relation: 'start' },
      { ids: [personB], relation: 'spouse' },
    ]
    return { routes: [steps], more: false }
  }

  const parentsOf = new Map()
  for (const [parent, child] of path.edges) {
    if (!parentsOf.has(child)) parentsOf.set(child, [])
    parentsOf.get(child).push(parent)
  }
  const tops = new Set(path.ancestors.map((a) => a.id))
  const direct = path.depth_a === 0 || path.depth_b === 0

  // A person who is the ancestor has nothing to climb.
  const side = (person, depth) =>
    depth === 0 ? [[person]] : climb(parentsOf, person, depth, tops, MAX_ROUTES + 1)
  const sidesA = side(personA, path.depth_a)
  const sidesB = side(personB, path.depth_b)

  const routes = []
  const seen = new Set() // the two halves of a couple give the same chain twice
  for (const up of sidesA) {
    for (const down of sidesB) {
      // the two sides must leave the ancestor through different children
      if (!direct && up[up.length - 2] === down[down.length - 2]) continue

      const above = direct ? [] : [...up.slice(0, -1), null, ...down.slice(0, -1)]
      const key = above.join('>')
      if (!direct && seen.has(key)) continue
      seen.add(key)

      if (routes.length === MAX_ROUTES) return { routes, more: true }

      // on a direct line one side is just the ancestor, who ends the other side
      const rising = path.depth_a === 0 ? [personA] : up
      const falling = path.depth_b === 0 ? [] : [...down].reverse().slice(1)
      const steps = rising.map((id, i) => ({ ids: [id], relation: i ? 'parent' : 'start' }))
      if (!direct) {
        // the couple is one step, whichever of them this chain climbed through
        steps[steps.length - 1] = { ids: path.ancestors.map((a) => a.id), relation: 'parent', top: true }
      }
      for (const id of falling) steps.push({ ids: [id], relation: 'child' })
      routes.push(steps)
    }
  }
  return { routes, more: false }
}
