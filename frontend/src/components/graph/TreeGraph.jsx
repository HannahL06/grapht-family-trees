import Graph from 'graphology'
import Sigma, { DEFAULT_STYLES } from 'sigma'
import { layerBorder } from '@sigma/node-border'
import { layerPlain, pathLine, pathStep, sdfCircle } from 'sigma/rendering'
import { animateNodes } from 'sigma/utils'
import { useEffect, useRef, useState } from 'react'
import { applyTheme, buildGraph, readPositions } from '../../graph/build'
import { buildMap } from '../../graph/clusters'
import { applyTreeLayout, startForceLayout } from '../../graph/layouts'
import { FOCUS_SIZE, MAX_SIZE, frameFocus, separate, tightenView } from '../../graph/sizing'
import { useTokens } from '../../theme'
import BubbleMap from './BubbleMap'
import FocusChips from './FocusChips'

const CLEAR = 'rgba(0,0,0,0)'

// Edge shapes: straight lines, or elbow lines (down, across, down) for the
// parent -> child links of the Tree view.
const LINE_PATH = pathLine()
const ELBOW_PATH = pathStep({ orientation: 'vertical' })

// People are big circles with their name inside. A name is drawn once its
// circle is at least this big (rendered radius in pixels); zoom in to read
// the names of a very large tree.
const LABEL_MIN_RADIUS = 18
// Bigger trees than this are a map of bubbles in the Graph view.
const MAP_LIMIT = 500
// there, people are smaller than usual and still get a name
const MAP_LABEL_RADIUS = 12
// For large trees, zooming and gliding are gentler (the second value of each is Sigma's own)
const GENTLE_ZOOMING = { zoomingRatio: [1.2, 1.7], inertiaRatio: [1, 3] }
const SLIDE_MS = 450 // how long people take to move when the focus changes
const SELECTED_GROWTH = 3 // a selected node is drawn this much bigger
const ANCESTOR_GROWTH = 4 // so is the common ancestor of a highlighted relationship path

/** Mark one person as selected (Sigma's "highlighted" state draws the ring). */
function applyHighlight(sigma, id, highlightedRef) {
  const graph = sigma.getGraph()
  const prev = highlightedRef.current
  if (prev && graph.hasNode(prev)) sigma.setNodeState(prev, { isHighlighted: false })
  if (id && graph.hasNode(id)) {
    sigma.setNodeState(id, { isHighlighted: true })
    highlightedRef.current = id
  } else {
    highlightedRef.current = null
  }
}

/**
 * Put the selection ring on the selected node, and show the member card. The
 * ring is plain HTML on top of the canvas, repositioned after every render so
 * it follows panning, zooming and layout movement. The card does not follow
 * the node: it sits in a fixed spot at the right of the canvas, under the
 * add-member button (see the card container in the JSX below).
 */
function placeOverlay(sigma, { card, ring }, id) {
  if (!sigma || !card || !ring) return
  const graph = sigma.getGraph()
  if (!id || !graph.hasNode(id)) {
    card.style.display = 'none'
    ring.style.display = 'none'
    return
  }
  const a = graph.getNodeAttributes(id)
  const p = sigma.graphToViewport({ x: a.x, y: a.y })
  const radius = a.size + SELECTED_GROWTH + 3 // node radius + ring gap
  ring.style.display = 'block'
  ring.style.width = ring.style.height = `${radius * 2}px`
  ring.style.transform = `translate(${p.x - radius}px, ${p.y - radius}px)`

  // the card exists only once the person's data has loaded
  card.style.display = card.firstElementChild ? 'flex' : 'none'
}

/**
 * The family graph. Sigma owns a WebGL canvas, so it is created once in an
 * effect and destroyed on unmount; React only feeds it data.
 *  - data: { nodes, edges } from GET /trees/{id}/graph
 *  - view: 'graph' (force layout) | 'tree' (generations)
 *  - focus: set when `data` is only the part of a large tree around one person:
 *    {id, chips, lineage} (see graph/focus.js)
 */
export default function TreeGraph({
  data,
  view,
  selectedId,
  onSelect,
  path = null,
  focus = null,
  onFocus,
  names,
  search = '',
  onAddChild,
  onAddSibling,
  children,
}) {
  const [sigmaInstance, setSigmaInstance] = useState(null) // for the overlays
  const [bubbles, setBubbles] = useState(null) // {data, map} of a large tree
  const containerRef = useRef(null)
  const cardRef = useRef(null)
  const ringRef = useRef(null)
  const sigmaRef = useRef(null)
  const highlightedRef = useRef(null)
  const selectedRef = useRef(selectedId)
  const onSelectRef = useRef(onSelect)
  const lineRef = useRef({ onAddChild, onAddSibling })
  const lastViewRef = useRef(null)
  const viewRef = useRef({ size: MAX_SIZE, bbox: null }) // size and padding from the last fit
  const tokens = useTokens()
  const tokensRef = useRef(tokens)
  const pathRef = useRef(path)

  // Keep the latest values where Sigma's long-lived callbacks can read them.
  useEffect(() => {
    tokensRef.current = tokens
    pathRef.current = path
    onSelectRef.current = onSelect
    lineRef.current = { onAddChild, onAddSibling }
  })

  // Create Sigma once.
  useEffect(() => {
    const tokensNow = () => tokensRef.current
    const overlayRefs = () => ({ card: cardRef.current, ring: ringRef.current })
    const sigma = new Sigma(new Graph(), containerRef.current, {
      primitives: {
        nodes: {
          shapes: [sdfCircle()],
          // a style variable for the outline color (set per node)
          variables: { borderColor: { type: 'color', default: CLEAR } },
          // darker outline around the fill, 1.5px
          layers: [
            layerBorder({
              borders: [
                { size: 1.5, mode: 'pixels', color: { attribute: 'borderColor' } },
                { size: 0, color: { attribute: 'color' }, fill: true },
              ],
            }),
          ],
        },
        edges: {
          paths: [LINE_PATH, ELBOW_PATH],
          layers: [layerPlain({ color: { attribute: 'color', default: CLEAR } })],
        },
      },
      styles: {
        nodes: [
          DEFAULT_STYLES.nodes,
          {
            borderColor: { attribute: 'borderColor', defaultValue: CLEAR },
            size: (a, s) =>
              a.size + (s.isHighlighted ? SELECTED_GROWTH : s.isHovered ? 2 : 0) + (a.isAncestor ? ANCESTOR_GROWTH : 0),
            opacity: { attribute: 'opacity', defaultValue: 1 },
            visibility: { attribute: 'visibility', defaultValue: 'visible' },
            // the name sits inside the circle, in a dark color that reads on both node fills
            labelPosition: 'over',
            labelColor: (a) => a.labelColor ?? tokensNow().onNode,
            // the name shrinks a little in tight spots so it stays inside its circle
            labelSize: (a) => a.labelSize ?? Math.min(12, Math.max(8, a.size * 0.45)),
            labelVisibility: 'auto',
            backdropVisibility: 'hidden',
          },
        ],
        edges: [
          DEFAULT_STYLES.edges,
          {
            size: { attribute: 'size', defaultValue: 1.4 },
            opacity: { attribute: 'opacity', defaultValue: 1 },
            visibility: { attribute: 'visibility', defaultValue: 'visible' },
            path: { attribute: 'path', defaultValue: LINE_PATH.name },
          },
        ],
      },
      settings: {
        labelRenderedSizeThreshold: LABEL_MIN_RADIUS,
        // circles are big and close: allow a name on every one of them
        labelGridCellSize: 30,
        labelDensity: 5,
        stagePadding: 60,
        enableEdgeEvents: true, // lines are clickable
        edgePickingPadding: 6, // px around a thin line that still counts as on it
        // node sizes in screen pixels, so they don't balloon when the graph is small
        // (they still grow as you zoom in, which is what reveals the names)
        itemSizesReference: 'screen',
      },
    })
    sigma.on('clickNode', ({ node }) => onSelectRef.current(node))
    sigma.on('clickStage', () => onSelectRef.current(null))
    sigma.on('clickEdge', ({ edge }) => {
      const graph = sigma.getGraph()
      const [source, target] = graph.extremities(edge)
      if (graph.getEdgeAttribute(edge, 'relation') === 'MARRIED_TO') {
        lineRef.current.onAddChild?.([source, target])
      } else lineRef.current.onAddSibling?.(target)
    })
    const pointer = (on) => () => (containerRef.current.style.cursor = on ? 'pointer' : '')
    sigma.on('enterEdge', pointer(true))
    sigma.on('leaveEdge', pointer(false))
    sigma.on('afterRender', () => placeOverlay(sigma, overlayRefs(), selectedRef.current))
    // (selection is cleared by clicking empty canvas; clicks on the card never reach Sigma)
    sigmaRef.current = sigma
    setSigmaInstance(sigma)
    if (import.meta.env.DEV) window.__sigma = sigma // for debugging in the browser console

    // Sigma only re-measures its container on a window resize. The container
    // also changes size when the page layout changes (sidebar, wrapping, panes),
    // which would leave the drawing and the click targets out of sync.
    const resizeObserver = new ResizeObserver(() => {
      sigma.resize()
      sigma.refresh()
    })
    resizeObserver.observe(containerRef.current)
    return () => {
      resizeObserver.disconnect()
      sigma.kill()
      sigmaRef.current = null
      setSigmaInstance(null)
    }
  }, [])

  // New data or a different view: rebuild the graph and lay it out.
  useEffect(() => {
    const sigma = sigmaRef.current
    if (!sigma || !data) return
    const oldGraph = sigma.getGraph()
    const previous = oldGraph.order ? readPositions(oldGraph) : new Map()
    // Re-fit the camera on first load and when switching views, not after edits.
    const shown = focus ? 'focus' : view
    const refit = previous.size === 0 || lastViewRef.current !== shown
    const slide = focus && lastViewRef.current === 'focus'
    const graph = buildGraph(data, previous, focus ? FOCUS_SIZE : viewRef.current.size)
    if (focus) graph.forEachNode((id) => graph.setNodeAttribute(id, 'size', FOCUS_SIZE))
    // names are drawn inside the circles, in both views
    graph.forEachNode((id) => graph.setNodeAttribute(id, 'labelPos', 'over'))
    // parent links are elbow lines in the Tree view, straight in the Graph view
    graph.forEachEdge((id, a) =>
      graph.setEdgeAttribute(
        id,
        'path',
        view === 'tree' && a.relation === 'PARENT_OF' ? ELBOW_PATH.name : LINE_PATH.name,
      ),
    )
    applyTheme(graph, tokensRef.current, pathRef.current, focus?.lineage, focus?.id)
    sigma.setGraph(graph)
    // A graph of one person has a zero-size bounding box, which Sigma cannot map
    // to the screen: the node is drawn but cannot be clicked. Give it some room.
    if (graph.order === 1) {
      const { x, y } = graph.getNodeAttributes(graph.nodes()[0])
      sigma.setCustomBBox({ x: [x - 50, x + 50], y: [y - 50, y + 50] })
    } else if (refit) {
      sigma.setCustomBBox(null)
    } else {
      // after an edit keep the same padding, so the picture doesn't jump
      sigma.setCustomBBox(viewRef.current.bbox)
    }
    sigma.setSetting('labelRenderedSizeThreshold', LABEL_MIN_RADIUS)
    const gentle = () => {
      for (const [name, [soft]] of Object.entries(GENTLE_ZOOMING)) sigma.setSetting(name, soft)
    }
    for (const [name, [, usual]] of Object.entries(GENTLE_ZOOMING)) sigma.setSetting(name, usual)
    sigma.setSetting('zoomToSizeRatioFunction', Math.sqrt) // Sigma's own
    highlightedRef.current = null

    lastViewRef.current = shown
    // Pick circle size and padding for this layout, then fit the camera.
    const fit = () => {
      // the force layout needs help keeping big circles from overlapping
      if (view === 'graph') separate(sigma, sigma.getGraph(), MAX_SIZE)
      const result = tightenView(sigma, sigma.getGraph())
      if (result) viewRef.current = result
      sigma.getCamera().reset({ duration: 300 })
    }

    let stop = () => {}
    if (focus) {
      gentle()
      applyTreeLayout(graph)
      // lay the window out around the focused person, at (0, 0)
      const origin = { ...graph.getNodeAttributes(focus.id) }
      const targets = {}
      graph.forEachNode((id, a) => {
        targets[id] = { x: a.x - origin.x, y: a.y - origin.y }
      })
      frameFocus(sigma, Object.values(targets), targets[focus.id])
      // people already on screen slide from where they were to where they go
      const from = previous.get(focus.id)
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      graph.forEachNode((id) => {
        const was = slide && !still && from ? previous.get(id) : null
        const start = was ? { x: was.x - from.x, y: was.y - from.y } : targets[id]
        graph.mergeNodeAttributes(id, start)
      })
      sigma.refresh()
      if (slide && !still) stop = animateNodes(graph, targets, { duration: SLIDE_MS })
    } else if (view === 'graph' && graph.order > MAP_LIMIT) {
      // a large tree: everyone gets a fixed spot inside nested bubbles, which
      // BubbleMap draws; no force layout
      const map = buildMap(data)
      graph.updateEachNodeAttributes((id, a) => ({ ...a, ...map.positions.get(id) }))
      const { x, y, r } = map.root
      sigma.setCustomBBox({ x: [x - r, x + r], y: [y - r, y + r] })
      if (refit) sigma.getCamera().setState({ x: 0.5, y: 0.5, ratio: 1, angle: 0 })
      sigma.refresh()
      sigma.setSetting('labelRenderedSizeThreshold', MAP_LABEL_RADIUS)
      gentle()
      // the map zooms very far in: don't let lines grow with it
      // (BubbleMap sizes the people itself)
      sigma.setSetting('zoomToSizeRatioFunction', () => 1)
      setBubbles({ data, map })
    } else if (view === 'tree') {
      applyTreeLayout(graph)
      sigma.refresh()
      if (refit) fit()
    } else {
      stop = startForceLayout(graph, refit ? fit : undefined)
    }
    applyHighlight(sigma, selectedRef.current, highlightedRef)
    return stop
  }, [data, view, focus])

  // Theme changed, or a relationship path was picked or cleared: repaint.
  useEffect(() => {
    const sigma = sigmaRef.current
    if (!sigma) return
    applyTheme(sigma.getGraph(), tokens, path, focus?.lineage, focus?.id)
    sigma.refresh()
  }, [tokens, path, focus])

  // The card's size changes when its content loads, so re-place it after every render.
  useEffect(() => {
    placeOverlay(
      sigmaRef.current,
      { card: cardRef.current, ring: ringRef.current },
      selectedRef.current,
    )
  })

  // Selection changed: ring, card, and scroll into view if needed.
  useEffect(() => {
    selectedRef.current = selectedId
    const sigma = sigmaRef.current
    if (!sigma) return
    applyHighlight(sigma, selectedId, highlightedRef)

    const graph = sigma.getGraph()
    // (on the bubble map of a large tree, BubbleMap does the scrolling)
    if (selectedId && graph.hasNode(selectedId) && !graph.getNodeAttribute(selectedId, 'visibility')) {
      const a = graph.getNodeAttributes(selectedId)
      const p = sigma.graphToViewport({ x: a.x, y: a.y })
      const { width, height } = sigma.getDimensions()
      if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) {
        const d = sigma.getNodeDisplayData(selectedId)
        if (d) sigma.getCamera().animate({ x: d.x, y: d.y }, { duration: 300 })
      }
    }
  }, [selectedId])

  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="absolute inset-0" />
      {sigmaInstance && focus && (
        <FocusChips sigma={sigmaInstance} chips={focus.chips} names={names} onFocus={onFocus} />
      )}
      {sigmaInstance && view === 'graph' && bubbles?.data === data && (
        <BubbleMap
          sigma={sigmaInstance}
          map={bubbles.map}
          selectedId={selectedId}
          path={path}
          names={names}
          search={search}
          onClear={() => onSelect(null)}
        />
      )}
      {/* selection ring: ink outline around the selected person */}
      <div
        ref={ringRef}
        style={{ display: 'none' }}
        className="pointer-events-none absolute top-0 left-0 rounded-full border-[2.5px] border-ink"
      />
      {/* the card for the selected person (passed in as children). It stays at the
          right of the canvas, under the add-member button, whichever person is selected. */}
      <div
        ref={cardRef}
        style={{ display: 'none' }}
        className="absolute top-[76px] right-6 z-10 max-h-[calc(100%-92px)]"
      >
        {children}
      </div>
    </div>
  )
}
