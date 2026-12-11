/**
 * One person's close family, for the Family view. Pure functions over the index
 * made by buildFamily() in fold.js.
 */

const groupBy = (ids, keyOf) => {
  const groups = new Map()
  for (const id of ids) {
    const key = keyOf(id)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(id)
  }
  return groups
}

/**
 * {
 *   parents:  [id],
 *   partners: [{ id, year, divorced }], oldest marriage first
 *   children: [{ other, step, ids }]  `other` is the second parent (null if not
 *             recorded); for step-children, the partner who is their parent
 *   siblings: [{ through, ids }]      `through` is null for full siblings, else
 *             the one parent they share with this person
 * }
 */
export function closeFamily(family, id) {
  const parents = family.parents.get(id)
  const partners = family.spouses.get(id)
  const own = family.children.get(id)

  const byOther = groupBy(own, (child) => family.parents.get(child).find((p) => p !== id) ?? null)
  // in the partners' order, then any other parent they were not married to
  const rank = (other) => {
    const at = partners.findIndex((s) => s.id === other)
    return at < 0 ? partners.length + (other === null) : at
  }
  const children = [...byOther]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([other, ids]) => ({ other, step: false, ids }))
  for (const partner of partners) {
    const ids = family.children.get(partner.id).filter((child) => !own.includes(child))
    if (ids.length) children.push({ other: partner.id, step: true, ids })
  }

  const all = [...new Set(parents.flatMap((p) => family.children.get(p)))]
    .filter((other) => other !== id)
    .sort(family.byBirth)
  const shared = (other) => family.parents.get(other).filter((p) => parents.includes(p))
  const full = (other) => shared(other).length === parents.length && family.parents.get(other).length === parents.length
  const siblings = [...groupBy(all, (other) => (full(other) ? null : shared(other)[0]))]
    .sort((a, b) => (a[0] !== null) - (b[0] !== null))
    .map(([through, ids]) => ({ through, ids }))

  return { parents, partners, children, siblings }
}

/** Where the view opens when nobody is selected: the person with the most family. */
export function mostConnected(family) {
  const links = (id) => family.parents.get(id).length + family.spouses.get(id).length + family.children.get(id).length
  let best = null
  for (const id of family.people.keys()) {
    if (best === null || links(id) > links(best)) best = id
  }
  return best
}
