import { useMemo, useState } from 'react'
import { Button, CloseIcon, PillToggle, RelationshipIcon, SearchIcon } from './ui'

// Most matches listed at once; type more to narrow it down.
const MAX_RESULTS = 50

/**
 * Search: a button that expands into a field with a results list under it.
 * Searches `people` ({id, name}, the tree page already has everyone from the
 * graph), so results appear as you type with no request to the server.
 * `onQuery` hears what is typed, so the large-tree bubble map can light up the
 * matches; Enter puts the list away to see them (`hint` says so).
 */
function PersonSearch({ people, onPick, onQuery, hint }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [listShown, setListShown] = useState(true)

  function type(text) {
    setQuery(text)
    setListShown(true)
    onQuery?.(text)
  }

  // Same match as the server's search: the name contains the text, any case.
  const results = useMemo(() => {
    const text = query.trim().toLowerCase()
    if (!text) return []
    return people
      .filter((p) => p.name.toLowerCase().includes(text))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, MAX_RESULTS)
  }, [people, query])

  function close() {
    setOpen(false)
    type('')
  }

  if (!open) {
    return (
      <Button
        variant="soft"
        aria-label="Search for a person"
        onClick={() => setOpen(true)}
        className="max-lg:size-9 max-lg:px-0"
      >
        <SearchIcon size={16} strokeWidth={1.8} className="text-accent" />
        <span className="max-lg:sr-only">Search</span>
      </Button>
    )
  }

  return (
    <div className="relative">
      <div className="flex min-h-9 w-60 items-center gap-2 rounded-lg border border-accent bg-card pr-[3px] pl-2.5">
        <SearchIcon size={16} strokeWidth={1.8} className="shrink-0 text-muted" />
        <input
          autoFocus
          aria-label="Search for a person"
          placeholder="Find a person"
          value={query}
          onChange={(e) => type(e.target.value)}
          onFocus={() => setListShown(true)}
          onKeyDown={(e) => e.key === 'Enter' && setListShown(false)}
          className="min-w-0 flex-1 border-0 bg-transparent text-sm text-ink outline-0 placeholder:text-muted"
        />
        <button
          type="button"
          aria-label="Close search"
          onClick={close}
          className="flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-md bg-transparent text-muted hover:bg-hover"
        >
          <CloseIcon size={13} strokeWidth={2.2} />
        </button>
      </div>
      {listShown && query.trim() && (
        <div className="absolute top-full left-0 z-30 mt-1.5 flex max-h-72 w-60 flex-col overflow-y-auto rounded-xl border border-rule bg-card p-1">
          {results.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onPick(p.id)
                close()
              }}
              className="min-h-[34px] cursor-pointer rounded-lg bg-transparent px-2.5 text-left text-sm text-ink hover:bg-hover"
            >
              {p.name}
            </button>
          ))}
          {results.length === 0 && <p className="px-2.5 py-2 text-sm text-muted">No matches</p>}
          {hint && results.length > 0 && <p className="px-2.5 py-2 text-xs text-muted">{hint}</p>}
        </div>
      )}
    </div>
  )
}

/**
 * The tree page's controls, shown in the top bar: tree name, search, the
 * Graph/Tree/Drop-down/Family/Timeline switch and the relationship calculator. (Adding a member is the
 * floating + button on the canvas, not part of the top bar.)
 */
export default function TreeToolbar({
  people,
  treeName,
  view,
  onViewChange,
  onPick,
  onQuery,
  searchHint,
  calculatorOpen,
  onCalculatorToggle,
}) {
  return (
    <>
      <span
        className="hidden max-w-44 truncate font-display text-xl font-medium xl:inline"
        title={treeName}
      >
        {treeName}
      </span>
      <PersonSearch people={people} onPick={onPick} onQuery={onQuery} hint={searchHint} />
      <PillToggle
        compact
        label="Tree layout"
        value={view}
        onChange={onViewChange}
        options={[
          { value: 'graph', label: 'Graph' },
          { value: 'tree', label: 'Tree' },
          { value: 'fold', label: 'Drop-down' },
          { value: 'family', label: 'Family' },
          { value: 'timeline', label: 'Timeline' },
        ]}
      />
      <button
        type="button"
        aria-pressed={calculatorOpen}
        aria-label="Relationship calculator"
        title="Relationship calculator"
        onClick={onCalculatorToggle}
        className={`inline-flex size-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-rule text-sm font-medium text-ink hover:bg-hover xl:w-auto xl:px-3.5 ${
          calculatorOpen ? 'bg-chrome' : 'bg-transparent'
        }`}
      >
        <RelationshipIcon size={16} strokeWidth={1.7} className="text-accent" />
        <span className="hidden xl:inline">Relationship calculator</span>
      </button>
    </>
  )
}
