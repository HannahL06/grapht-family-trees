import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ACCOUNT_CHANGED, getMe, isLoggedIn } from '../../api/auth'

/** Header user button: shows the name and opens Settings, where Log out is. */
export default function UserMenu() {
  const { pathname } = useLocation()
  const [name, setName] = useState('')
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

  if (!loggedIn) return null

  return (
    <Link
      to="/settings"
      title="Settings"
      aria-current={pathname === '/settings' ? 'page' : undefined}
      className="flex min-h-9 max-w-48 items-center rounded-full bg-chrome px-[18px] text-sm font-medium text-ink no-underline hover:bg-hover"
    >
      <span className="truncate">{name || 'user'}</span>
    </Link>
  )
}
