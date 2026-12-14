import { useMemo, useState } from 'react'
import { byNameThenBirth, personLabel } from '../graph/personLabel'

// Most matches listed at once; type more to narrow it down.
const MAX_RESULTS = 8

/**
 * A text field that picks one person from `people` ({id, name, birth_year}) as you type.
 * Shows the chosen person's name; click it and type to choose someone else.
 * Calls onChange(id) when a person is picked.
 */
export default function PersonPicker({ label, people, value, onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const chosen = people.find((p) => p.id === value)

  const results = useMemo(() => {
    const text = query.trim().toLowerCase()
    if (!text) return []
    return people
      .filter((p) => p.name.toLowerCase().includes(text))
      .sort(byNameThenBirth)
      .slice(0, MAX_RESULTS)
  }, [people, query])

  return (
    <div className="relative">
      <input
        aria-label={label}
        placeholder={label}
        value={open ? query : chosen ? personLabel(chosen) : ''}
        onFocus={() => {
          setQuery('')
          setOpen(true)
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => setQuery(e.target.value)}
        className="min-h-9 w-full min-w-0 rounded-lg border border-rule bg-card px-2.5 text-sm text-ink outline-0 placeholder:text-muted focus:border-accent"
      />
      {open && query.trim() && (
        <div className="absolute top-full left-0 z-30 mt-1 flex max-h-60 w-full flex-col overflow-y-auto rounded-xl border border-rule bg-card p-1">
          {results.map((p) => (
            <button
              key={p.id}
              type="button"
              // mousedown, not click: the input's blur would close the list first
              onMouseDown={(e) => {
                e.preventDefault()
                onChange(p.id)
                setOpen(false)
              }}
              className="min-h-[34px] cursor-pointer rounded-lg bg-transparent px-2.5 text-left text-sm text-ink hover:bg-hover"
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
