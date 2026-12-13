import { useEffect, useRef } from 'react'

const YEARS_FROM = 22 // px: years appear once people are drawn this big
const NAME_INSIDE = 14 // px: from here the name is drawn inside the circle
const NAME_BELOW = 7 // px: smaller than this, no name at all
const MOST = 150 // tags on screen at once

const yearsOf = (p) =>
  p.birth_year || p.death_year ? `${p.birth_year ?? '?'} – ${p.death_year ?? ''}` : ''

/**
 * The small text under each person: birth and death years once zoomed in, and
 * in a small family the name while the circle is too small to hold it. Plain
 * HTML kept in place over the canvas after every render.
 */
export default function YearTags({ sigma, people }) {
  const layerRef = useRef(null)

  useEffect(() => {
    const years = new Map(people.map((p) => [p.id, yearsOf(p)]))
    const place = () => {
      const layer = layerRef.current
      if (!layer) return
      const graph = sigma.getGraph()
      const { width, height } = sigma.getDimensions()
      let used = 0
      // names go below only when there are few enough not to pile up
      let count = 0
      graph.forEachNode((id, a) => (count += a.junction ? 0 : 1))
      graph.forEachNode((id, a) => {
        if (a.junction || used >= MOST) return
        const radius = sigma.scaleSize(a.size)
        const named = count <= MOST && radius >= NAME_BELOW && radius < NAME_INSIDE
        const text = named ? a.label : radius >= YEARS_FROM && years.get(id)
        if (!text) return
        const p = sigma.graphToViewport(a)
        if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) return
        const tag = layer.children[used++] ?? layer.appendChild(document.createElement('span'))
        tag.className = `absolute top-0 left-0 rounded px-1 text-[11px] leading-4 whitespace-nowrap ${named ? 'text-ink' : 'bg-card text-muted'}`
        tag.textContent = text
        tag.style.display = 'block'
        tag.style.opacity = a.opacity ?? 1
        tag.style.transform = `translate(${p.x}px, ${p.y + radius + 1}px) translateX(-50%)`
      })
      for (let i = used; i < layer.children.length; i++) layer.children[i].style.display = 'none'
    }
    sigma.on('afterRender', place)
    place()
    return () => sigma.off('afterRender', place)
  }, [sigma, people])

  return <div ref={layerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" />
}
