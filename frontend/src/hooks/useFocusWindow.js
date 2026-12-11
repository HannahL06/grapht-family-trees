import { useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  FOCUS_LIMIT,
  chainBetween,
  defaultFocus,
  focusWindow,
  indexFamily,
} from '../graph/focus'

/**
 * Which part of a large tree the Tree view draws. The focused person lives in
 * the URL (?focus=id) and the trail in the history entry, so the browser's
 * Back button steps back through them. Small trees are never windowed.
 *
 * `keep` are people who must stay visible (a highlighted relationship path).
 */
export function useFocusWindow(data, { active, keep }) {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [generations, setGenerations] = useState(3)
  const [showAll, setShowAll] = useState(false)

  const large = (data?.nodes.length ?? 0) > FOCUS_LIMIT
  const family = useMemo(() => (data && large ? indexFamily(data) : null), [data, large])

  const asked = params.get('focus')
  const focusId = family ? (family.all.has(asked) ? asked : defaultFocus(family)) : null
  const trail = location.state?.trail ?? (focusId ? [focusId] : [])
  const previous = trail.at(-2)

  const windowed = active && large && !showAll
  const view = useMemo(() => {
    if (!windowed) return null
    const lineage = previous ? chainBetween(family, focusId, previous) : []
    const { data: part, chips } = focusWindow(data, family, focusId, generations, [
      ...lineage,
      ...keep,
    ])
    return { data: part, focus: { id: focusId, chips, lineage } }
  }, [windowed, data, family, focusId, previous, generations, keep])

  function focusOn(id) {
    if (id === focusId && asked) return
    const next = new URLSearchParams(params)
    next.set('focus', id)
    setParams(next, { state: { trail: [...trail, id] } })
  }

  return {
    large,
    showAll,
    setShowAll,
    generations,
    setGenerations,
    trail,
    focusOn,
    back: () => navigate(-1),
    window: view, // {data, focus} when only part of the tree is drawn
  }
}
