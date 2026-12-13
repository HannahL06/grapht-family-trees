import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { getTrees } from '../api/trees'
import { AppShell, ChevronRightIcon, PageTitle } from '../components/ui'

// Three columns (plus a small arrow column), laid out like the list of people
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_70px_110px_20px] gap-4'

// Trees made before dates were recorded show a dash until their next change
const day = (iso) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

/** The Members tab: pick a tree to see the list of people in it. */
export default function MemberTreesPage() {
  const [trees, setTrees] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    getTrees()
      .then((rows) => setTrees([...rows].sort((a, b) => a.name.localeCompare(b.name))))
      .catch((err) => setError(errorMessage(err)))
  }, [])

  return (
    <AppShell>
      <PageTitle>Members</PageTitle>

      {error && <p role="alert">{error}</p>}

      {trees?.length > 0 && (
        <div>
          <div
            className={`${COLUMNS} min-h-9 items-center border-b border-ink px-3 text-xs tracking-[0.06em] text-muted uppercase`}
          >
            <span>Tree</span>
            <span>People</span>
            <span>Last edited</span>
            <span />
          </div>
          {trees.map((t) => (
            <Link
              key={t.id}
              to={`/trees/${t.id}/members`}
              className={`${COLUMNS} min-h-[52px] items-center border-t border-rule px-3 text-sm text-ink no-underline hover:bg-hover`}
            >
              <span className="min-w-0 truncate font-bold">{t.name}</span>
              <span>{t.member_count}</span>
              <span>{day(t.updated_at)}</span>
              <ChevronRightIcon size={14} strokeWidth={1.8} className="text-muted" />
            </Link>
          ))}
          <div className="border-t border-rule" />
        </div>
      )}

      {trees?.length === 0 && (
        <p className="text-muted">
          You have no trees yet. <Link to="/trees">Create one on the Trees page.</Link>
        </p>
      )}
    </AppShell>
  )
}
