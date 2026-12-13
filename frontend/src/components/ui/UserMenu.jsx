import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCOUNT_CHANGED, getMe, isLoggedIn, logout } from '../../api/auth'

/** Header user button: shows the name, opens a small menu with Settings and Log out. */
export default function UserMenu() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const loggedIn = isLoggedIn()

  useEffect(() => {
    if (!loggedIn) return
    const load = () =>
      getMe()
        .then((me) => setName(me.name))
        .catch(() => {})
    load()
    window.addEventListener(ACCOUNT_CHANGED, load)
    return () => window.removeEventListener(ACCOUNT_CHANGED, load)
  }, [loggedIn])

  // Close when clicking outside
  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  if (!loggedIn) return null

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="min-h-9 max-w-48 cursor-pointer truncate rounded-full bg-chrome px-[18px] text-sm font-medium text-ink"
      >
        {name || 'user'}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1.5 min-w-36 rounded-xl border border-rule bg-page p-1"
        >
          <Link
            to="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-[34px] items-center rounded-lg px-3 text-sm text-ink no-underline hover:bg-hover"
          >
            Settings
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              logout()
              navigate('/login', { replace: true })
            }}
            className="min-h-[34px] w-full cursor-pointer rounded-lg px-3 text-left text-sm text-ink hover:bg-hover"
          >
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
