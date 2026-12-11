/**
 * Group the people of a laid-out graph into dense areas, for the zoomed-out
 * bubble overview. K-means on the layout positions, so a bubble always
 * stands for people who are actually near each other in the picture.
 * `names` is id -> full name; a bubble is named after its commonest surname.
 */
export function clusterGraph(graph, names) {
  const points = graph.mapNodes((id, a) => ({ id, x: a.x, y: a.y }))
  if (!points.length) return { clusters: [], links: [] }
  const k = Math.min(points.length, 24, Math.max(4, Math.round(Math.sqrt(points.length) / 3)))
  const squared = (p, c) => (p.x - c.x) ** 2 + (p.y - c.y) ** 2
  const nearest = (p, centers) => {
    let best = 0
    for (let i = 1; i < centers.length; i++) {
      if (squared(p, centers[i]) < squared(p, centers[best])) best = i
    }
    return best
  }

  // start from points far from each other (the same result every time)
  const centers = [{ x: points[0].x, y: points[0].y }]
  const distance = points.map((p) => squared(p, centers[0]))
  while (centers.length < k) {
    const far = distance.reduce((best, d, i) => (d > distance[best] ? i : best), 0)
    const c = { x: points[far].x, y: points[far].y }
    centers.push(c)
    points.forEach((p, i) => {
      distance[i] = Math.min(distance[i], squared(p, c))
    })
  }

  let member = []
  for (let round = 0; round < 12; round++) {
    member = points.map((p) => nearest(p, centers))
    const sums = centers.map(() => ({ x: 0, y: 0, n: 0 }))
    points.forEach((p, i) => {
      const s = sums[member[i]]
      s.x += p.x
      s.y += p.y
      s.n += 1
    })
    sums.forEach((s, i) => {
      if (s.n) centers[i] = { x: s.x / s.n, y: s.y / s.n }
    })
  }

  const clusters = centers.map((c, i) => ({ key: i, x: c.x, y: c.y, ids: [] }))
  const clusterOf = new Map()
  points.forEach((p, j) => {
    clusters[member[j]].ids.push(p.id)
    clusterOf.set(p.id, member[j])
  })

  for (const cluster of clusters) {
    const surnames = new Map()
    for (const id of cluster.ids) {
      const surname = (names.get(id) ?? '').trim().split(/\s+/).at(-1)
      surnames.set(surname, (surnames.get(surname) ?? 0) + 1)
    }
    cluster.name = [...surnames].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  }

  const links = new Map()
  graph.forEachEdge((edge, attrs, source, target) => {
    const a = clusterOf.get(source)
    const b = clusterOf.get(target)
    if (a === b) return
    const key = a < b ? `${a}-${b}` : `${b}-${a}`
    const link = links.get(key) ?? { key, a: Math.min(a, b), b: Math.max(a, b), count: 0 }
    link.count += 1
    links.set(key, link)
  })

  return {
    clusters: clusters.filter((c) => c.ids.length),
    // only the strongest links, or the overview becomes a hairball itself
    links: [...links.values()].sort((a, b) => b.count - a.count).slice(0, clusters.length * 2),
  }
}
