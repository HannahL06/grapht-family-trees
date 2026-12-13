import { useEffect, useRef, useState } from 'react'

export const MIN_ZOOM = 0.25
export const MAX_ZOOM = 2
export const ZOOM_STEP = 1.25 // one press of + or −

/** The view zoomed by `factor`, with the point (px, py) of the canvas staying put. */
function zoomAt(view, factor, px, py) {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k * factor))
  const f = k / view.k
  return { x: px - (px - view.x) * f, y: py - (py - view.y) * f, k }
}

/**
 * Drag or scroll to pan, pinch or Ctrl+scroll to zoom. `pan` stays null (so
 * `fallback` applies) until the canvas is moved. Spread `handlers` on the box
 * that carries `boxRef`; anything marked data-overlay is left alone.
 * `onBackground` hears a click on empty canvas.
 */
export function usePanZoom(fallback, onBackground) {
  const [pan, setPan] = useState(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const boxRef = useRef(null)
  const dragRef = useRef(null)
  const view = pan ?? fallback(size)
  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
  })

  useEffect(() => {
    const box = boxRef.current
    const observer = new ResizeObserver(() =>
      setSize({ width: box.clientWidth, height: box.clientHeight }),
    )
    observer.observe(box)
    // not a React onWheel: that one cannot stop the page from scrolling too
    const wheel = (e) => {
      if (e.target.closest('[data-overlay]')) return
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        const rect = box.getBoundingClientRect()
        const factor = Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.005)
        setPan((p) => zoomAt(p ?? viewRef.current, factor, e.clientX - rect.left, e.clientY - rect.top))
        return
      }
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
      const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
      setPan((p) => {
        const from = p ?? viewRef.current
        return { ...from, x: from.x - dx, y: from.y - dy }
      })
    }
    box.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      box.removeEventListener('wheel', wheel)
    }
  }, [])

  const handlers = {
    onPointerDown(e) {
      if (e.button !== 0 || e.target.closest('button, select, [data-overlay], [data-line]')) return
      e.currentTarget.setPointerCapture(e.pointerId)
      dragRef.current = { x: e.clientX, y: e.clientY, from: view, moved: false }
    },
    onPointerMove(e) {
      const drag = dragRef.current
      if (!drag) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) < 4) return
      drag.moved = true
      setPan({ ...drag.from, x: drag.from.x + dx, y: drag.from.y + dy })
    },
    onPointerUp() {
      if (dragRef.current && !dragRef.current.moved) onBackground?.()
      dragRef.current = null
    },
    onPointerCancel() {
      dragRef.current = null
    },
    // tabbing to an off-screen card must not scroll the box itself
    onScroll: (e) => e.currentTarget.scrollTo(0, 0),
  }

  /** Zoom about the middle of the canvas. */
  const zoomBy = (factor) => setPan(zoomAt(view, factor, size.width / 2, size.height / 2))

  return { boxRef, view, size, setPan, zoomBy, handlers }
}
