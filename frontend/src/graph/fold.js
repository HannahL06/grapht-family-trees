/**
 * The Drop-down tree: a family tree that starts folded. Every person has their
 * own box; a "unit" is one person with their spouses beside them. A unit's
 * children drop down on demand. Each child then has an arrow of their own, so
 * any of them can be shown or folded away; a wide row starts with only as many
 * shown as fit.
 * Pure functions (no React, no DOM); FoldTree.jsx draws the result.
 */

export const PERSON_W = 128
export const PERSON_H = 76
export const SPOUSE_GAP = 44 // holds the marriage line and its year
export const STUB_W = 64 // folded-away children: one arrow, and a name or a count
const GAP = 28 // between neighboring families in a row
const ROW_GAP = 84 // between generations: the parents' arrow, lines, the children's arrows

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
function unitRow(family, id) {
  const spouses = family.spouses.get(id)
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
 * Where every visible box and line goes.
 *  open: Set of unit keys whose children are dropped down
 *  choice: Map of child key -> true (shown) or false (folded), where the user
 *          has said; the others follow what fits
 *  width: of the canvas
 * A unit's key is its path from the root, so the same person reached two ways
 * (cousins who married) folds and unfolds separately in each place.
 * Returns {units, stubs, arrows, links, marriages, width, height}. (x, y) is a
 * top-left corner, except an arrow's, which is its center; a member's x is
 * relative to its unit.
 */
export function layoutFold(family, rootId, { open, choice, width }) {
  function visit(id, key, depth) {
    const childIds = family.children.get(id)
    const members = unitRow(family, id)
    const own = members.find((m) => m.id === id).x
    const spouses = members.length - 1
    const unit = {
      key,
      depth,
      members,
      w: unitWidth(family, id),
      h: PERSON_H,
      y: depth * (PERSON_H + ROW_GAP),
      // the line from the parents lands on the child, not on their spouse
      childX: own + PERSON_W / 2,
      // children hang from the marriage line, or from the person if they are
      // single or married more than once
      dropX:
        spouses === 1
          ? Math.max(...members.map((m) => m.x)) - SPOUSE_GAP / 2
          : own + PERSON_W / 2,
      dropY: spouses === 1 ? PERSON_H / 2 : PERSON_H,
      childCount: childIds.length,
      open: childIds.length > 0 && open.has(key),
    }
    const row = []
    if (unit.open) {
      const fits = shownCount(family, childIds, width)
      const hidden = []
      childIds.forEach((child, i) => {
        const childKey = `${key}/${child}`
        // an only child has no arrow of their own (the parents' one does that)
        if (childIds.length === 1 || (choice.get(childKey) ?? i < fits)) row.push(visit(child, childKey, depth + 1))
        else hidden.push({ at: row.length, key: childKey, name: family.people.get(child).name })
      })
      // one folded child keeps their place and name; several share one arrow
      if (hidden.length === 1) {
        const [{ at, ...only }] = hidden
        row.splice(at, 0, { stub: { ...only, keys: [only.key], names: [only.name] }, span: STUB_W })
      } else if (hidden.length) {
        const stub = { key: `${key}/*`, keys: hidden.map((h) => h.key), names: hidden.map((h) => h.name) }
        row.push({ stub, span: STUB_W })
      }
    }
    const rowWidth = row.reduce((sum, n) => sum + n.span, 0) + GAP * Math.max(0, row.length - 1)
    return { unit, row, rowWidth, span: Math.max(unit.w, rowWidth) }
  }
  const top = visit(rootId, rootId, 0)

  const units = []
  const stubs = []
  const arrows = []
  const links = []
  const marriages = []
  let height = 0
  function place(node, left) {
    const { unit, row, rowWidth, span } = node
    unit.x = left + (span - unit.w) / 2
    units.push(unit)
    height = Math.max(height, unit.y + unit.h)

    const own = unit.members.findIndex((m) => m.x + PERSON_W / 2 === unit.childX)
    unit.members.forEach((spouse, i) => {
      if (i === own) return
      const [a, b] = i < own ? [spouse, unit.members[own]] : [unit.members[own], spouse]
      // a line to a spouse two places away runs lower, so it passes visibly under
      const far = Math.abs(i - own) - 1
      marriages.push({
        key: `${unit.key}~${spouse.id}`,
        x1: unit.x + a.x + PERSON_W,
        x2: unit.x + b.x,
        // the year is written in the gap next to the spouse
        labelX: unit.x + spouse.x + (i < own ? PERSON_W + SPOUSE_GAP / 2 : -SPOUSE_GAP / 2),
        y: unit.y + PERSON_H / 2 + far * 20,
        year: spouse.year,
        divorced: spouse.divorced,
      })
    })

    let cursor = left + (span - rowWidth) / 2
    const y = unit.y + PERSON_H + ROW_GAP
    for (const child of row) {
      // each child's arrow sits centred above them (between a couple)
      const arrow = { y: y - 18, shown: !child.stub }
      let childX
      if (child.stub) {
        stubs.push({ ...child.stub, x: cursor, y, w: STUB_W })
        const { key, keys, names } = child.stub
        Object.assign(arrow, { key, keys, name: names.join(', '), count: keys.length })
        arrow.x = cursor + STUB_W / 2
      } else {
        place(child, cursor)
        arrow.key = child.unit.key
        arrow.name = child.unit.members.find((m) => m.x + PERSON_W / 2 === child.unit.childX).name
        arrow.keys = [arrow.key]
        arrow.count = 1
        arrow.x = child.unit.x + child.unit.w / 2
        childX = child.unit.x + child.unit.childX
      }
      const only = unit.childCount === 1
      if (!only) arrows.push(arrow)
      links.push({
        key: `${unit.key}>${arrow.key}`,
        x1: unit.x + unit.dropX,
        y1: unit.y + unit.dropY,
        // straight down to an only child, otherwise to the child's arrow
        x2: only ? childX : arrow.x,
        y2: only ? y : y - 28,
        midY: y - 36,
        // from under the arrow onto the child (not on to their spouse)
        childX: only ? undefined : childX,
        childY: y,
      })
      cursor += child.span + GAP
    }
  }
  place(top, 0)

  return { units, stubs, arrows, links, marriages, width: top.span, height }
}
