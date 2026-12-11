import { useEffect, useRef } from 'react'

const HEIGHT = 22
const GAP = 4 // between a circle and its chip

/**
 * "↑ 12" above a person with ancestors out of view, "↓ 57" below one with
 * descendants out of view. Clicking one centres the view on that person. The
 * chips are plain HTML kept in place over the canvas after every render.
 */
export default function FocusChips({ sigma, chips, names, onFocus }) {
  const layerRef = useRef(null)

  useEffect(() => {
    if (!sigma) return
    const place = () => {
      const graph = sigma.getGraph()
      for (const button of layerRef.current?.children ?? []) {
        const { person, direction } = button.dataset
        if (!graph.hasNode(person)) {
          button.style.display = 'none'
          continue
        }
        const a = graph.getNodeAttributes(person)
        const p = sigma.graphToViewport({ x: a.x, y: a.y })
        const top = direction === 'up' ? p.y - a.size - GAP - HEIGHT : p.y + a.size + GAP
        button.style.display = 'block'
        button.style.transform = `translate(${p.x}px, ${top}px) translateX(-50%)`
      }
    }
    sigma.on('afterRender', place)
    place()
    return () => sigma.off('afterRender', place)
  }, [sigma, chips])

  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0 overflow-hidden">
      {chips.map(({ id, direction, count }) => {
        const what = direction === 'up' ? 'ancestors' : 'descendants'
        const label = `Centre on ${names.get(id)}: ${count} more ${what}`
        return (
          <button
            key={`${direction}-${id}`}
            type="button"
            data-person={id}
            data-direction={direction}
            aria-label={label}
            title={label}
            onClick={() => onFocus(id)}
            style={{ height: HEIGHT }}
            className="pointer-events-auto absolute top-0 left-0 cursor-pointer rounded-lg border border-rule bg-card px-1.5 text-xs whitespace-nowrap text-accent hover:bg-hover"
          >
            {direction === 'up' ? '↑' : '↓'} {count.toLocaleString()}
          </button>
        )
      })}
    </div>
  )
}
