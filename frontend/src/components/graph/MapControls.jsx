import { useEffect } from 'react'

const PAN = 0.2 // an arrow key moves this share of the screen
const STEP = 1.6 // one zoom step

const button =
  'flex size-10 cursor-pointer items-center justify-center bg-transparent text-lg text-accent hover:bg-hover'

/**
 * Moving around the map: zoom and "whole tree" buttons at the bottom right,
 * and the keys H (whole tree), + and - (zoom), arrows (move) and / (search).
 */
export default function MapControls({ sigma }) {
  const home = () => sigma.getCamera().animate({ x: 0.5, y: 0.5, ratio: 1 }, { duration: 450 })
  const zoom = (factor) => {
    const camera = sigma.getCamera()
    camera.animate({ ratio: camera.getBoundedRatio(camera.ratio * factor) }, { duration: 200 })
  }

  useEffect(() => {
    const pan = (dx, dy) => {
      const { width, height } = sigma.getDimensions()
      const to = sigma.viewportToFramedGraph({
        x: width * (0.5 + dx * PAN),
        y: height * (0.5 + dy * PAN),
      })
      sigma.getCamera().animate({ x: to.x, y: to.y }, { duration: 150 })
    }
    const keys = {
      h: home,
      H: home,
      '+': () => zoom(1 / STEP),
      '=': () => zoom(1 / STEP),
      '-': () => zoom(STEP),
      ArrowLeft: () => pan(-1, 0),
      ArrowRight: () => pan(1, 0),
      ArrowUp: () => pan(0, -1),
      ArrowDown: () => pan(0, 1),
      '/': () => document.querySelector('[aria-label="Search for a person"]')?.click(),
    }
    const onKey = (e) => {
      // leave the keys alone when they are meant for a field, a list or a dialog
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target.closest?.('input, textarea, select, dialog, [role="dialog"]')) return
      const act = keys[e.key]
      if (!act) return
      e.preventDefault()
      act()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div
      role="group"
      aria-label="Map controls"
      className="absolute right-6 bottom-4 flex flex-col overflow-hidden rounded-xl border border-rule bg-card shadow-card"
    >
      <button type="button" className={button} aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoom(1 / STEP)}>
        +
      </button>
      <button type="button" className={button} aria-label="Zoom out" title="Zoom out (-)" onClick={() => zoom(STEP)}>
        −
      </button>
      <button
        type="button"
        className={`${button} border-t border-rule`}
        aria-label="Show the whole tree"
        title="Whole tree (H)"
        onClick={home}
      >
        ⌂
      </button>
    </div>
  )
}
