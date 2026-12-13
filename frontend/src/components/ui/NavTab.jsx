import { NavLink } from 'react-router-dom'

/**
 * Header tab. By default it is active when its route matches; pass `active`
 * to decide that yourself (e.g. when two tabs share a URL prefix).
 * Plain text over an accent bar: the active tab is bold and its bar is filled.
 */
export default function NavTab({ to, active, children }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `mx-1 border-b-2 px-1 py-2 text-sm text-ink no-underline [-webkit-tap-highlight-color:transparent] ${
          (active ?? isActive) ? 'border-accent font-bold' : 'border-transparent font-medium hover:border-rule'
        }`
      }
    >
      {children}
    </NavLink>
  )
}
