/**
 * The Drop-down tree: a family tree that starts folded. Every person has their
 * own box; a "unit" is one person with their spouses beside them. A unit's
 * children are that person's own, from every marriage, and their step-children
 * (a spouse's with someone else), whose lines come from that spouse alone.
 * They drop down on demand. Each child then has an arrow of their own, so
 * any of them can be shown or folded away; a wide row starts with only as many
 * shown as fit.
 * Nobody is drawn twice: someone reached a second way keeps their one box and
 * gets a curved line to it.
 * Pure functions (no React, no DOM); FoldTree.jsx draws the result.
 */

export const PERSON_W = 128
export const PERSON_H = 76
export const SPOUSE_GAP = 44 // holds the marriage line and its year
export const STUB_W = 64 // folded-away children: one arrow, and a name or a count
const GAP = 28 // between neighboring families in a row
const ROW_GAP = 84 // between generations: the parents' arrow, lines, the children's arrows
const STEP = PERSON_H + ROW_GAP // from one generation's top to the next
const CLEAR = 12 // kept between parents shown upward and the line to the blood child

const unitWidth = (family, id) =>
  (family.spouses.get(id).length + 1) * (PERSON_W + SPOUSE_GAP) - SPOUSE_GAP

/**
 * How many of these children start out shown: as many as fit in a canvas this
 * wide, beside the one place for the folded rest (2 at least).
 */
export function shownCount(family, childIds, width) {
  let used = STUB_W
  let count = 0
  for (const id of childIds) {
    used += unitWidth(family, id) + GAP
    if (used > width && count >= 2) break
    count++
  }
  return count
}

/**
 * A person and their spouses from left to right: earlier and divorced marriages
 * on the left, the latest one that did not end in divorce on the right.
 */
function unitRow(family, id, taken) {
  // spouses already drawn somewhere else are joined by a curved line instead
  const spouses = family.spouses.get(id).filter((s) => !taken.has(s.id))
  const current = spouses.findLast((s) => !s.divorced)
  const row = [...spouses.filter((s) => s !== current), { id }, ...(current ? [current] : [])]
  return row.map((m, i) => ({ ...m, ...family.people.get(m.id), x: i * (PERSON_W + SPOUSE_GAP) }))
}

/**
 * Index the graph for walking downward.
 *  data: { nodes: [{id, name}], edges } from GET /trees/{id}/graph
 *  details: the people list (for birth and death years)
 */
export function buildFamily(data, details = []) {
  const extra = new Map(details.map((p) => [p.id, p]))
  const people = new Map(
    data.nodes.map((n) => [
      n.id,
      {
        id: n.id,
        name: n.name,
        born: extra.get(n.id)?.birth_year ?? null,
        died: extra.get(n.id)?.death_year ?? null,
      },
    ]),
  )
  const empty = () => new Map(data.nodes.map((n) => [n.id, []]))
  const children = empty()
  const parents = empty()
  const spouses = empty()
  for (const e of data.edges) {
    if (!people.has(e.source) || !people.has(e.target)) continue
    if (e.type === 'PARENT_OF') {
      children.get(e.source).push(e.target)
      parents.get(e.target).push(e.source)
    } else {
      const marriage = {
        year: e.marriage_year ?? null,
        divorced: Boolean(e.divorced),
      }
      spouses.get(e.source).push({ id: e.target, ...marriage })
      spouses.get(e.target).push({ id: e.source, ...marriage })
    }
  }
  // oldest first; people without a year go last, by name
  const byBirth = (a, b) =>
    (people.get(a).born ?? Infinity) - (people.get(b).born ?? Infinity) ||
    people.get(a).name.localeCompare(people.get(b).name)
  for (const list of children.values()) list.sort(byBirth)
  for (const list of spouses.values()) list.sort((a, b) => (a.year ?? 0) - (b.year ?? 0))
  return { people, children, parents, spouses, byBirth }
}

function descendantCount(family, id) {
  const seen = new Set()
  const queue = [id]
  while (queue.length) {
    for (const child of family.children.get(queue.pop())) {
      if (seen.has(child)) continue
      seen.add(child)
      queue.push(child)
    }
  }
  return seen.size
}

/** Everyone who appears somewhere under `rootId`: descendants and their spouses. */
function reach(family, rootId, into) {
  const queue = [rootId]
  const seen = new Set()
  while (queue.length) {
    const id = queue.pop()
    if (seen.has(id)) continue
    seen.add(id)
    into.add(id)
    for (const s of family.spouses.get(id)) into.add(s.id)
    queue.push(...family.children.get(id))
  }
}

/**
 * The places a tree can start from, biggest family first:
 * [{id, descendants}]. These are couples where neither partner has parents in
 * the tree, minus any whose whole family already shows under a bigger one.
 * Between them they reach every person.
 */
export function findRoots(family) {
  const parentless = (id) => family.parents.get(id).length === 0
  const ranked = [...family.people.keys()]
    .filter(parentless)
    .map((id) => ({
      id,
      founder: family.spouses.get(id).every((s) => parentless(s.id)),
      descendants: descendantCount(family, id),
    }))
    .sort(
      (a, b) =>
        Number(b.founder) - Number(a.founder) ||
        b.descendants - a.descendants ||
        family.byBirth(a.id, b.id),
    )
  const covered = new Set()
  const roots = []
  for (const { id, descendants } of ranked) {
    if (covered.has(id)) continue
    roots.push({ id, descendants })
    reach(family, id, covered)
  }
  return roots.sort((a, b) => b.descendants - a.descendants)
}

const START_OPTIONS = 15

/**
 * The roots listed in the "Start from" menu: the biggest families, plus the one
 * on screen if it is not among them.
 */
export function startOptions(roots, shownId) {
  const top = roots.slice(0, START_OPTIONS)
  const shown = roots.slice(START_OPTIONS).find((r) => r.id === shownId)
  return shown ? [...top, shown] : top
}

/** Shortest chain of children from `rootId` down to the card showing `targetId`. */
function chainTo(family, rootId, targetId) {
  const from = new Map([[rootId, null]])
  const queue = [rootId]
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head]
    if (id === targetId || family.spouses.get(id).some((s) => s.id === targetId)) {
      const chain = []
      for (let at = id; at !== null; at = from.get(at)) chain.unshift(at)
      return chain
    }
    for (const child of family.children.get(id)) {
      if (from.has(child)) continue
      from.set(child, id)
      queue.push(child)
    }
  }
  return null
}

/**
 * What has to be unfolded to show a person: {rootId, key, open, shown}. Stays
 * under `preferredRoot` when the person is somewhere below it. `open` are the
 * unit keys to drop down, `shown` the child keys to show.
 */
export function revealPerson(family, roots, preferredRoot, targetId) {
  for (const rootId of [preferredRoot, ...roots.map((r) => r.id)]) {
    if (!family.people.has(rootId)) continue
    const chain = chainTo(family, rootId, targetId)
    if (!chain) continue
    const open = []
    const shown = []
    let key = chain[0]
    for (let i = 1; i < chain.length; i++) {
      open.push(key)
      key = `${key}/${chain[i]}`
      shown.push(key)
    }
    return { rootId, key, open, shown }
  }
  return null
}

/**
 * Like chainTo, but also down through step-children, who hang from the same box:
 * that way everyone below an ancestor who married in can be reached.
 */
function chainThroughUnits(family, rootId, targetId) {
  const from = new Map([[rootId, null]])
  const queue = [rootId]
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head]
    const unit = [id, ...family.spouses.get(id).map((s) => s.id)]
    if (unit.includes(targetId)) {
      const chain = []
      for (let at = id; at !== null; at = from.get(at)) chain.unshift(at)
      return chain
    }
    for (const child of unit.flatMap((m) => family.children.get(m))) {
      if (from.has(child)) continue
      from.set(child, id)
      queue.push(child)
    }
  }
  return null
}

/** Whether a layout has a line from this parent to this child. */
const hasLine = (layout, parent, child) =>
  layout.links.some((l) => l.childId === child && l.parentIds.includes(parent)) ||
  layout.crosses.some((c) => c.kind === 'parent' && c.people.at(-1) === child && c.people.includes(parent))

/**
 * What to unfold, on top of the user's own folding, so that a whole relationship
 * path is on screen: {rootId, open, choice, up, width}, ready for layoutFold.
 * The user's `state` is not changed, so dropping the path puts the tree back.
 * In rows opened only for the path, the children who are not on it stay folded.
 *  path: {ends: [id], edges: [[parentId, childId]]}
 *  keepRoot: stay on `rootId` even if another start shows more of the path
 */
export function revealPath(family, roots, rootId, path, state, keepRoot = false) {
  const ids = [...new Set([...(path.ends ?? []), ...path.edges.flat()])].filter((id) => family.people.has(id))
  const count = (root) => ids.filter((id) => chainThroughUnits(family, root, id)).length
  let start = rootId
  if (!keepRoot) {
    let most = count(rootId)
    for (const { id } of roots) {
      const found = count(id)
      if (found > most) [start, most] = [id, found]
    }
  }

  const complete = (layout) => {
    const boxed = new Set(layout.units.flatMap((u) => u.members.map((m) => m.id)))
    return ids.every((id) => boxed.has(id)) && path.edges.every(([p, c]) => hasLine(layout, p, c))
  }
  if (complete(layoutFold(family, start, state))) return { ...state, rootId: start }

  const open = new Set()
  const choice = new Map(state.choice)
  const up = new Set(state.up)
  const forced = new Set()
  const show = (key) => {
    forced.add(key)
    choice.set(key, true)
  }
  const openUnit = (key) => {
    open.add(key)
    if (state.open.has(key)) return
    const id = key.slice(key.lastIndexOf('/') + 1)
    for (const member of [id, ...family.spouses.get(id).map((s) => s.id)]) {
      for (const child of family.children.get(member)) {
        const childKey = `${key}/${child}`
        if (!forced.has(childKey) && state.choice.get(childKey) !== true) choice.set(childKey, false)
      }
    }
  }
  // the path's rows are opened first, so its people get their boxes there
  const result = () => ({ ...state, rootId: start, open: new Set([...open, ...state.open]), choice, up })

  for (const id of ids) {
    const chain = chainThroughUnits(family, start, id)
    if (!chain) continue
    let key = chain[0]
    for (const next of chain.slice(1)) {
      openUnit(key)
      key = `${key}/${next}`
      show(key)
    }
  }

  // Lines still missing: drop the child down from the parent's box, or else
  // show the parents above the child's box (someone who married in).
  for (let pass = 0; pass <= path.edges.length; pass++) {
    const layout = layoutFold(family, start, result())
    const unitOf = (id, test = () => true) => layout.units.find((u) => test(u) && u.members.some((m) => m.id === id))
    let changed = false
    for (const [parent, child] of path.edges) {
      if (hasLine(layout, parent, child)) continue
      const above = unitOf(parent, (u) => u.childCount > 0)
      if (above && !forced.has(`${above.key}/${child}`)) {
        openUnit(above.key)
        show(`${above.key}/${child}`)
        changed = true
        continue
      }
      const below = unitOf(child)
      if (below && !up.has(`${below.key}^${child}`)) {
        up.add(`${below.key}^${child}`)
        changed = true
      }
    }
    if (!changed) break
  }
  return result()
}

/**
 * Where every visible box and line goes.
 *  open: Set of unit keys whose children are dropped down, in the order they
 *        were opened: whoever is drawn first keeps their place
 *  choice: Map of child key -> true (shown) or false (folded), where the user
 *          has said; the others follow what fits
 *  width: of the canvas
 *  up: Set of `unitKey^personId` whose parents are shown above them
 * Anyone with no line to their parents gets an arrow upward. Showing parents
 * who are not on screen yet moves the family down to make room; parents who
 * already are get a line instead.
 * A unit's key is its path from the root.
 * Returns {units, stubs, arrows, ups, links, marriages, crosses, width,
 * height}. (x, y) is a top-left corner, except an arrow's, which is its center;
 * a member's x is relative to its unit. A cross is a curve between two boxes
 * that are not side by side: {key, kind: 'parent'|'marriage', people, d}.
 */
export function layoutFold(family, rootId, { open, choice, width, up = new Set() }) {
  const taken = new Set() // people who have a box
  const nodes = new Map() // unit key -> node
  const linked = new Set() // children with a line from their parents' row
  const toParents = new Set() // children joined to parents by a curve
  const toSpouses = new Map() // pair -> [id, id, marriage]

  // 1. Hand out the boxes: rows in the order they were opened, then parents.
  function makeUnit(key, members) {
    for (const m of members) taken.add(m.id)
    const node = { unit: { key, members, h: PERSON_H }, row: [], hidden: [], blocks: [], upArrows: [] }
    nodes.set(key, node)
    return node
  }

  function familyUnit(id, key) {
    for (const s of family.spouses.get(id)) {
      if (taken.has(s.id)) toSpouses.set([id, s.id].sort().join('~'), [id, s.id, s])
    }
    const members = unitRow(family, id, taken)
    const own = members.find((m) => m.id === id).x
    const spouses = members.length - 1
    const node = makeUnit(key, members)
    // theirs and their step-children, ordered by where the lines start so that
    // they do not cross
    const ids = members.map((m) => m.id)
    const at = (child) => {
      const mine = family.parents.get(child).map((x) => ids.indexOf(x)).filter((i) => i >= 0)
      return mine.reduce((sum, i) => sum + i, 0) / mine.length
    }
    node.own = family.children.get(id)
    node.childIds = [...new Set(ids.flatMap((x) => family.children.get(x)))].sort(
      (a, b) => at(a) - at(b) || family.byBirth(a, b),
    )
    Object.assign(node.unit, {
      w: members.length * (PERSON_W + SPOUSE_GAP) - SPOUSE_GAP,
      // the line from the parents lands on the child, not on their spouse
      childX: own + PERSON_W / 2,
      // where the arrow for all the children sits: on the marriage line, or
      // under the person if they are single or married more than once
      dropX: spouses === 1 ? Math.max(...members.map((m) => m.x)) - SPOUSE_GAP / 2 : own + PERSON_W / 2,
      dropY: spouses === 1 ? PERSON_H / 2 : PERSON_H,
      childCount: node.childIds.length,
      open: false,
    })
    return node
  }

  function expand(node) {
    const { unit, childIds } = node
    unit.open = childIds.length > 0
    const fits = shownCount(family, childIds, width)
    // when not all fit, their own children are shown before step-children
    const first = new Set([...childIds].sort((a, b) => node.own.includes(b) - node.own.includes(a)).slice(0, fits))
    childIds.forEach((child) => {
      const key = `${unit.key}/${child}`
      const drawn = taken.has(child)
      // an only child has no arrow of their own (the parents' one does that);
      // a child drawn elsewhere costs no room, so is linked unless folded
      const shown = childIds.length === 1 || (choice.get(key) ?? (drawn || first.has(child)))
      if (!shown) node.hidden.push({ at: node.row.length, key, name: family.people.get(child).name })
      else if (drawn) toParents.add(child)
      else {
        node.row.push(familyUnit(child, key))
        linked.add(child)
      }
    })
  }

  function parentsUnit(node, personId, key) {
    const ids = [...family.parents.get(personId)].sort(family.byBirth)
    const fresh = ids.filter((id) => !taken.has(id))
    // a curve for whichever parent is already drawn
    if (fresh.length < ids.length) toParents.add(personId)
    if (!fresh.length) return
    const members = fresh.map((id, i) => ({ ...family.people.get(id), x: i * (PERSON_W + SPOUSE_GAP) }))
    const w = members.length * (PERSON_W + SPOUSE_GAP) - SPOUSE_GAP
    const married = (a, b) => family.spouses.get(a).find((s) => s.id === b)
    const marriage = fresh.length === 2 ? married(fresh[0], fresh[1]) : null
    if (ids.length === 2 && fresh.length === 1) {
      const [a, b] = ids
      if (married(a, b)) toSpouses.set([a, b].sort().join('~'), [a, b, married(a, b)])
    }
    const block = makeUnit(key, members)
    Object.assign(block.unit, {
      w,
      // one line down to the child: from the marriage line, or from between them
      dropX: w / 2,
      dropY: marriage ? PERSON_H / 2 : PERSON_H,
      childCount: 0,
      open: false,
    })
    block.marriage = marriage
    node.blocks.push({ block, personId })
  }

  /** Do each requested unfolding as soon as the unit it belongs to is there. */
  function inOrder(requests, run) {
    const left = [...requests]
    for (let i = 0; i < left.length; i++) {
      if (run(left[i])) {
        left.splice(i, 1)
        i = -1
      }
    }
  }

  const root = familyUnit(rootId, rootId)
  inOrder(open, (key) => {
    const node = nodes.get(key)
    if (node?.childIds) expand(node)
    return Boolean(node)
  })
  inOrder(up, (key) => {
    const at = key.lastIndexOf('^')
    const node = nodes.get(key.slice(0, at))
    const personId = key.slice(at + 1)
    const wanted = node?.unit.members.some((m) => m.id === personId) && family.parents.get(personId).length
    if (wanted) parentsUnit(node, personId, key)
    return Boolean(node)
  })

  // 2. Measure: each unit with its row below and the parents above it.
  function measure(node) {
    const { unit, row, hidden, blocks } = node
    const own = unit.childX === undefined ? -1 : unit.members.findIndex((m) => m.x + PERSON_W / 2 === unit.childX)
    unit.members.forEach((m, i) => {
      const key = `${unit.key}^${m.id}`
      // no arrow where a line from the parents is there already
      if (i === own || !family.parents.get(m.id).length || linked.has(m.id)) return
      if (toParents.has(m.id) && !up.has(key)) return
      node.upArrows.push({ key, id: m.id, name: m.name, offset: m.x + PERSON_W / 2 - unit.w / 2, shown: up.has(key) })
    })

    const items = row.map(measure)
    // one folded child keeps their place and name; several share one arrow
    if (hidden.length === 1) {
      const [{ at, ...only }] = hidden
      items.splice(at, 0, { stub: { ...only, keys: [only.key], names: [only.name] }, span: STUB_W })
    } else if (hidden.length) {
      const stub = { key: `${unit.key}/*`, keys: hidden.map((h) => h.key), names: hidden.map((h) => h.name) }
      items.push({ stub, span: STUB_W })
    }
    const rowWidth = items.reduce((sum, n) => sum + n.span, 0) + GAP * Math.max(0, items.length - 1)

    // parents side by side, each as near their child as the others allow, and
    // clear of the line that comes down to this unit's blood child
    const above = blocks.map(({ block, personId }) => {
      const m = unit.members.find((x) => x.id === personId)
      const measured = measure(block)
      return { ...measured, at: m.x + PERSON_W / 2 - unit.w / 2, index: unit.members.indexOf(m) }
    })
    above.sort((a, b) => a.index - b.index)
    const pack = (group, min, max) => {
      if (!group.length) return
      let edge = -Infinity
      for (const b of group) {
        b.offset = Math.max(b.at, edge - b.left)
        edge = b.offset + b.right + GAP
      }
      let shift = group.reduce((sum, b) => sum + b.at - b.offset, 0) / group.length
      shift = Math.max(shift, min - group[0].offset - group[0].left)
      shift = Math.min(shift, max - group.at(-1).offset - group.at(-1).right)
      for (const b of group) b.offset += shift
    }
    if (own < 0) pack(above, -Infinity, Infinity)
    else {
      const line = unit.childX - unit.w / 2
      pack(above.filter((b) => b.index < own), -Infinity, line - CLEAR)
      // the blood child's own parents (a path can ask for them) go right of the line
      pack(above.filter((b) => b.index >= own), line + CLEAR, Infinity)
    }

    const half = Math.max(unit.w / 2, rowWidth / 2)
    const left = Math.min(-half, ...above.map((b) => b.offset + b.left))
    const right = Math.max(half, ...above.map((b) => b.offset + b.right))
    return {
      node,
      unit,
      items,
      rowWidth,
      above,
      left,
      right,
      span: 2 * Math.max(-left, right),
      levels: Math.max(0, ...above.map((b) => b.levels + 1)),
    }
  }
  const top = measure(root)

  // 3. Place.
  const units = []
  const stubs = []
  const arrows = []
  const ups = []
  const links = []
  const marriages = []
  const boxes = new Map() // person id -> their box's top-left corner
  let height = 0

  function addUnit(unit) {
    units.push(unit)
    for (const m of unit.members) boxes.set(m.id, { x: unit.x + m.x, y: unit.y })
    height = Math.max(height, unit.y + unit.h)
  }

  function addMarriage(unit, a, b, spouse, labelX, drop, data) {
    marriages.push({
      key: `${unit.key}~${spouse.id}`,
      ids: [a.id, b.id],
      x1: unit.x + a.x + PERSON_W,
      x2: unit.x + b.x,
      labelX,
      y: unit.y + PERSON_H / 2 + drop,
      year: data.year,
      divorced: data.divorced,
    })
  }

  /** The arrows above a unit's members, and the parents unfolded from them. */
  function placeAbove({ node, unit, above }) {
    const middle = unit.x + unit.w / 2
    for (const { offset, ...arrow } of node.upArrows) {
      ups.push({ ...arrow, x: middle + offset, y: unit.y - 18 })
    }
    for (const block of above) {
      const parents = block.unit
      parents.x = middle + block.offset - parents.w / 2
      parents.y = unit.y - STEP
      addUnit(parents)
      const [a, b] = parents.members
      if (block.node.marriage) {
        addMarriage(parents, a, b, b, parents.x + b.x - SPOUSE_GAP / 2, 0, block.node.marriage)
      }
      const x = middle + block.at
      links.push({
        key: `${parents.key}>`,
        parentIds: parents.members.map((m) => m.id),
        childId: unit.members[block.index].id,
        x1: parents.x + parents.dropX,
        y1: parents.y + parents.dropY,
        x2: x,
        y2: unit.y - 28,
        midY: unit.y - 36,
        childX: x,
        hookY: unit.y - 7,
        childY: unit.y,
      })
      placeAbove(block)
    }
  }

  function place(measured, left, rowTop) {
    const { unit, items, rowWidth, span, levels } = measured
    unit.x = left + (span - unit.w) / 2
    // parents shown above push this family down by their generations
    unit.y = rowTop + levels * STEP
    addUnit(unit)

    const own = unit.members.findIndex((m) => m.x + PERSON_W / 2 === unit.childX)
    unit.members.forEach((spouse, i) => {
      if (i === own) return
      const [a, b] = i < own ? [spouse, unit.members[own]] : [unit.members[own], spouse]
      // a line to a spouse two places away runs lower, so it passes visibly under
      const far = Math.abs(i - own) - 1
      // the year is written in the gap next to the spouse
      const labelX = unit.x + spouse.x + (i < own ? PERSON_W + SPOUSE_GAP / 2 : -SPOUSE_GAP / 2)
      addMarriage(unit, a, b, spouse, labelX, far * 20, spouse)
    })
    placeAbove(measured)

    // Each child's line starts where their own parents are: on the marriage
    // line of the two of them, or under the only one of them in this unit (so
    // a step-child hangs from the spouse alone).
    const under = (m) => ({ x: m.x + PERSON_W / 2, y: PERSON_H })
    const alone = unit.childX === undefined ? { x: unit.dropX, y: PERSON_H } : { x: unit.childX, y: PERSON_H }
    const sourceOf = (childKey) => {
      const child = childKey.slice(childKey.lastIndexOf('/') + 1)
      const isParent = (m) => family.parents.get(child).includes(m.id)
      const other = unit.members.findIndex((m, i) => i !== own && isParent(m))
      if (other < 0) return alone
      const spouse = unit.members[other]
      if (own < 0 || !isParent(unit.members[own])) return under(spouse)
      return {
        x: spouse.x + (other < own ? PERSON_W + SPOUSE_GAP / 2 : -SPOUSE_GAP / 2),
        y: PERSON_H / 2 + (Math.abs(other - own) - 1) * 20,
      }
    }
    const sources = items.map((item) => {
      const found = (item.stub?.keys ?? [item.unit.key]).map(sourceOf)
      // one shared arrow for children of different parents starts under the person
      return found.every((f) => f.x === found[0].x) ? found[0] : alone
    })
    // lines from different marriages turn at different heights, so they stay apart
    const turns = [...new Set(sources.map((f) => f.x))].sort((a, b) => a - b)

    let cursor = left + (span - rowWidth) / 2
    const y = unit.y + STEP
    for (const [i, child] of items.entries()) {
      const source = sources[i]
      // each child's arrow sits centred above them (between a couple)
      const arrow = { y: y - 18, shown: !child.stub }
      let childX
      if (child.stub) {
        stubs.push({ ...child.stub, x: cursor, y, w: STUB_W })
        const { key, keys, names } = child.stub
        Object.assign(arrow, { key, keys, name: names.join(', '), count: keys.length })
        arrow.x = cursor + STUB_W / 2
      } else {
        place(child, cursor, y)
        arrow.key = child.unit.key
        arrow.name = child.unit.members.find((m) => m.x + PERSON_W / 2 === child.unit.childX).name
        arrow.keys = [arrow.key]
        arrow.count = 1
        arrow.x = child.unit.x + child.unit.w / 2
        childX = child.unit.x + child.unit.childX
        // between a couple; otherwise right above the child it folds, as it also
        // must be when parents are shown beside the line
        if (child.levels || child.unit.members.length > 2) arrow.x = childX
      }
      const only = unit.childCount === 1
      if (!only) arrows.push(arrow)
      links.push({
        key: `${unit.key}>${arrow.key}`,
        // who the line joins (a folded stub has no child to name)
        parentIds: unit.members.map((m) => m.id),
        childId: child.stub ? undefined : child.unit.members.find((m) => m.x + PERSON_W / 2 === child.unit.childX).id,
        x1: unit.x + source.x,
        y1: unit.y + source.y,
        // straight down to an only child, otherwise to the child's arrow
        x2: only ? childX : arrow.x,
        y2: only ? (child.unit?.y ?? y) : y - 28,
        midY: y - 36 - 8 * turns.indexOf(source.x),
        // from under the arrow onto the child (not on to their spouse)
        childX: only ? undefined : childX,
        hookY: y - 7,
        childY: child.unit?.y ?? y,
      })
      cursor += child.span + GAP
    }
  }
  place(top, 0, 0)

  // 4. Curves between people whose boxes are not side by side.
  const crosses = []
  const middleOf = (id) => boxes.get(id).x + PERSON_W / 2
  for (const child of toParents) {
    const parents = family.parents.get(child).filter((id) => boxes.has(id))
    if (!boxes.has(child) || !parents.length) continue
    const x = parents.reduce((sum, id) => sum + middleOf(id), 0) / parents.length
    // from the marriage line when the parents sit together, else from under one
    const [a, b = a] = parents.map((id) => boxes.get(id))
    const together = parents.length === 2 && a.y === b.y && Math.abs(a.x - b.x) === PERSON_W + SPOUSE_GAP
    const from = together ? { x, y: a.y + PERSON_H / 2 } : { x: middleOf(parents[0]), y: a.y + PERSON_H }
    const to = { x: middleOf(child), y: boxes.get(child).y }
    crosses.push({
      key: `p:${child}`,
      kind: 'parent',
      people: [...parents, child],
      d: `M${from.x} ${from.y}C${from.x} ${from.y + STEP / 2} ${to.x} ${to.y - STEP / 2} ${to.x} ${to.y}`,
    })
  }
  for (const [key, [a, b, marriage]] of toSpouses) {
    if (!boxes.has(a) || !boxes.has(b)) continue
    const [ax, ay, bx, by] = [middleOf(a), boxes.get(a).y + PERSON_H, middleOf(b), boxes.get(b).y + PERSON_H]
    crosses.push({
      key: `m:${key}`,
      kind: 'marriage',
      people: [a, b],
      divorced: marriage.divorced,
      d: `M${ax} ${ay}C${ax} ${ay + 50} ${bx} ${by + 50} ${bx} ${by}`,
    })
  }

  return { units, stubs, arrows, ups, links, marriages, crosses, width: top.span, height }
}
