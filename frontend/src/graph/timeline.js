/**
 * The Timeline view: a family drawn like a transit map, oldest on the left, in
 * columns of roughly 25 years of birth years. A "unit" is one person with their spouses stacked under them; each
 * marriage (or single parent) has its own colored line to its children. Any
 * child can be hidden, with everyone under them, to look at one slice.
 * Pure functions (no React, no DOM); TimelineView.jsx draws the result.
 */

export const CARD_W = 184
export const CARD_H = 56
export const COL_W = 300 // from one column's cards to the next
const BAND = 25 // years of birth years in a column
const SPOUSE_GAP = 10
const BUTTON_H = 30 // under a unit with children, for its "n children" button
const UNIT_GAP = 22 // between neighboring families in a column
export const STUB_H = 36 // the "+n hidden" card
export const ROUTES = 6 // line colors, --route-1 to --route-6

/** The person and everyone drawn under them: descendants and their spouses. */
export function reach(family, id) {
  const seen = new Set()
  const all = new Set()
  const queue = [id]
  while (queue.length) {
    const at = queue.pop()
    if (seen.has(at)) continue
    seen.add(at)
    all.add(at)
    for (const s of family.spouses.get(at)) all.add(s.id)
    queue.push(...family.children.get(at))
  }
  return all
}

/** The root that shows the most of `wanted`; `preferred` wins a tie. */
export function bestRoot(family, roots, preferred, wanted) {
  let best = preferred
  const count = (id) => {
    const under = reach(family, id)
    return wanted.filter((w) => under.has(w)).length
  }
  let most = count(preferred)
  for (const { id } of roots) {
    const found = count(id)
    if (found > most) [best, most] = [id, found]
  }
  return best
}

const decade = (year) => `${Math.floor(year / 10) * 10}s`

/**
 * Lay out everything under `rootId`.
 *  hidden: ids of children folded away
 *  wanted: ids that must show even if hidden (a selection, a relationship path)
 * Returns { units, stubs, families, width, height, columns }.
 */
export function layoutTimeline(family, rootId, { hidden, wanted }) {
  const placed = new Set()
  const units = []
  const stubs = []
  const families = []
  let routes = 0
  const known = [...family.people.values()].map((p) => p.born).filter(Boolean)
  const firstYear = Math.floor(Math.min(...known) / 10) * 10
  /** Where their birth year puts someone, never left of `least` (beside their parents). */
  const columnFor = (id, least) => {
    const { born } = family.people.get(id)
    return born ? Math.max(least, Math.floor((born - firstYear) / BAND)) : least
  }

  const holdsWanted = (id) => {
    if (!wanted.length) return false
    const under = reach(family, id)
    return wanted.some((w) => under.has(w))
  }

  /** The unit for `id`, no further left than `least`, taking no space above `top`. */
  function place(id, least, top, route) {
    const column = columnFor(id, least)
    const spouses = family.spouses.get(id).filter((s) => !placed.has(s.id) && s.id !== id)
    const ids = [id, ...spouses.map((s) => s.id)]
    ids.forEach((m) => placed.add(m))

    // one group of children per set of parents inside this unit
    const groups = new Map()
    const groupFor = (parentIds) => {
      const key = [...parentIds].sort().join('+')
      if (!groups.has(key)) groups.set(key, { key, parentIds, children: [] })
      return groups.get(key)
    }
    for (const s of spouses) groupFor([id, s.id]).marriage = s
    const childIds = [...new Set(ids.flatMap((m) => family.children.get(m)))]
      .filter((c) => !placed.has(c))
      .sort(family.byBirth)
    for (const child of childIds) {
      const parents = ids.filter((m) => family.parents.get(child).includes(m))
      groupFor(parents).children.push(child)
    }

    const unitH = ids.length * (CARD_H + SPOUSE_GAP) - SPOUSE_GAP + (childIds.length ? BUTTON_H : 0)
    const unit = {
      key: id,
      column,
      h: unitH,
      childCount: childIds.length,
      childIds,
    }

    // children first, stacked from `top`; then both sides are centred on each other
    const from = { units: units.length, stubs: stubs.length, families: families.length }
    let y = top
    const own = []
    for (const group of groups.values()) {
      if (!group.marriage && !group.children.length) continue
      const color = routes++ % ROUTES
      const links = []
      const gone = []
      for (const child of group.children) {
        if (placed.has(child)) continue
        if (hidden.has(child) && !holdsWanted(child)) {
          gone.push(child)
          continue
        }
        const below = place(child, column + 1, y, color)
        links.push({ childId: child, unit: below.unit })
        y += below.height + UNIT_GAP
      }
      if (gone.length) {
        const stub = { key: `${id}/${group.key}`, unitKey: id, ids: gone, column: column + 1, y }
        stubs.push(stub)
        links.push({ childId: null, stub })
        y += STUB_H + UNIT_GAP
      }
      own.push({ ...group, color, links })
    }
    const childrenH = Math.max(0, y - top - UNIT_GAP)
    const height = Math.max(unitH, childrenH)

    // a unit taller than its children pushes them down to its middle
    const shift = (height - childrenH) / 2
    if (shift > 0) {
      for (const u of units.slice(from.units)) {
        u.y += shift
        for (const m of u.members) m.y += shift
      }
      for (const s of stubs.slice(from.stubs)) s.y += shift
    }

    unit.y = top + (height - unitH) / 2
    unit.members = ids.map((m, i) => ({
      ...family.people.get(m),
      y: unit.y + i * (CARD_H + SPOUSE_GAP),
      // the line that brought them here; someone who married in has none
      color: i === 0 ? route : null,
    }))
    units.push(unit)
    own.forEach((group, i) => families.push({ ...group, unit, lane: i }))
    return { unit, height }
  }

  const { height } = place(rootId, 0, 0, null)
  // empty stretches of time take no room
  const used = [...new Set([...units, ...stubs].map((item) => item.column))].sort((a, b) => a - b)
  for (const item of [...units, ...stubs]) item.x = used.indexOf(item.column) * COL_W
  for (const unit of units) for (const m of unit.members) m.x = unit.x

  // each column gets an estimate of when its people were born, by decade
  let previous = null
  const columns = used.map((column) => {
    const years = units.filter((u) => u.column === column).flatMap((u) => u.members.map((m) => m.born)).filter(Boolean)
    if (!years.length) {
      // nobody dated here: a generation after the column to the left
      if (previous === null) return ''
      previous += BAND
      return `About ${decade(previous)}`
    }
    previous = Math.max(...years)
    const [from, to] = [decade(Math.min(...years)), decade(previous)]
    return from === to ? from : `${from} – ${to}`
  })
  return { units, stubs, families, width: (used.length - 1) * COL_W + CARD_W, height, columns }
}

/**
 * Which children to fold away so the map fits a box of this size. Starting at
 * `rootId` and going one generation at a time, a couple's children are opened
 * while everything still fits; if only some fit, the oldest (two at least).
 * The first couple always shows some. Returns the ids to hide.
 */
export function fitHidden(family, rootId, box) {
  const hidden = new Set([...family.parents].filter(([, p]) => p.length).map(([id]) => id))
  const fits = () => {
    const { width, height } = layoutTimeline(family, rootId, { hidden, wanted: [] })
    return width <= box.width && height <= box.height
  }
  const queue = [rootId]
  const seen = new Set()
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head]
    if (seen.has(id)) continue
    seen.add(id)
    const couple = [id, ...family.spouses.get(id).map((s) => s.id)]
    const children = [...new Set(couple.flatMap((m) => family.children.get(m)))].sort(family.byBirth)
    if (!children.length) continue
    children.forEach((c) => hidden.delete(c))
    let shown = children.length
    while (shown > 0 && !fits()) hidden.add(children[--shown])
    // one child of many would mislead: show two, or none
    if (shown < Math.min(2, children.length)) {
      shown = id === rootId ? Math.min(2, children.length) : 0
      children.forEach((c, i) => (i < shown ? hidden.delete(c) : hidden.add(c)))
    }
    queue.push(...children.slice(0, shown))
  }
  return hidden
}

const R = 10 // corner radius of the lines

/** Right, up or down, right again, with rounded corners. */
function bend(x1, y1, midX, y2, x2) {
  if (Math.abs(y2 - y1) < 1) return `M${x1} ${y1}H${x2}`
  const down = y2 > y1 ? 1 : -1
  const r = Math.min(R, Math.abs(y2 - y1) / 2)
  return (
    `M${x1} ${y1}H${midX - r}Q${midX} ${y1} ${midX} ${y1 + down * r}` +
    `V${y2 - down * r}Q${midX} ${y2} ${midX + r} ${y2}H${x2}`
  )
}

/**
 * The lines of one family: each parent into a shared point (`hub`), and from
 * there one line to each child.
 */
export function familyLines(f) {
  const members = f.parentIds.map((id) => f.unit.members.find((m) => m.id === id))
  const right = f.unit.x + CARD_W
  const hub = {
    x: right + 40 + f.lane * 14,
    y: members.reduce((sum, m) => sum + m.y + CARD_H / 2, 0) / members.length + f.lane * 6,
  }
  const parents = members.map((m) => ({
    id: m.id,
    d: bend(right, m.y + CARD_H / 2, right + 14 + f.lane * 8, hub.y, hub.x),
  }))
  const midX = f.unit.x + COL_W - 40 + f.lane * 10
  const children = f.links.map((l) => {
    const target = l.stub ?? l.unit.members[0]
    const y = target.y + (l.stub ? STUB_H : CARD_H) / 2
    return { childId: l.childId, key: l.childId ?? l.stub.key, d: bend(hub.x, hub.y, midX, y, target.x) }
  })
  return { hub, parents, children }
}
