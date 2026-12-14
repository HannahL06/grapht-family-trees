import { useId, useMemo, useState } from 'react'
import { byNameThenBirth, personLabel } from '../graph/personLabel'

// Most matches listed at once; type more to narrow it down.
const MAX_RESULTS = 8

/**
 * A text field that picks one person from `people` ({id, name, birth_year}) as you type.
 * Shows the chosen person's name; click it and type to choose someone else.
 * Calls onChange(id) when a person is picked. The arrow keys move through the
 * list, Enter picks and Escape puts it away.
 */
export default function PersonPicker({ label, people, value, onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0) // the result Enter would pick
  const listId = useId()
  const chosen = people.find((p) => p.id === value)

  const results = useMemo(() => {
    const text = query.trim().toLowerCase()
    if (!text) return []
    return people
      .filter((p) => p.name.toLowerCase().includes(text))
      .sort(byNameThenBirth)
      .slice(0, MAX_RESULTS)
  }, [people, query])

  const shown = open && Boolean(query.trim())

  function pick(id) {
    onChange(id)
    setOpen(false)
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') return setOpen(false)
    if (!shown || !results.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      const next = (active + step + results.length) % results.length
      setActive(next)
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pick(results[active].id)
    }
  }

  return (
    <div className="relative">
      <input
        aria-label={label}
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && results.length ? `${listId}-${active}` : undefined}
        placeholder={label}
        value={open ? query : chosen ? personLabel(chosen) : ''}
        onFocus={() => {
          setQuery('')
          setOpen(true)
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={onKeyDown}
        className="min-h-9 w-full min-w-0 rounded-lg border border-rule bg-card px-2.5 text-sm text-ink outline-0 placeholder:text-muted focus:border-accent"
      />
      {shown && (
        <div id={listId} role="listbox" className="absolute top-full left-0 z-30 mt-1 flex max-h-60 w-full flex-col overflow-y-auto rounded-xl border border-rule bg-card p-1">
          {results.map((p, i) => (
            <button
              key={p.id}
              id={`${listId}-${i}`}
              type="button"
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              // mousedown, not click: the input's blur would close the list first
              onMouseDown={(e) => {
                e.preventDefault()
                pick(p.id)
              }}
              className="min-h-[34px] cursor-pointer rounded-lg bg-transparent px-2.5 text-left text-sm text-ink hover:bg-hover aria-selected:bg-hover"
            >
              {personLabel(p)}
            </button>
          ))}
          {results.length === 0 && <p className="px-2.5 py-2 text-sm text-muted">No matches</p>}
        </div>
      )}
    </div>
  )
}
