import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const KEY = 'grapht-theme'

function initialTheme() {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // storage blocked: fall through to the OS preference
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const ThemeContext = createContext(null)

/**
 * Holds the one theme state for the whole app; wrap the app in it once
 * (App.jsx). Writes data-theme on <html> and remembers the choice.
 * (createElement rather than JSX, because this is a .js file.)
 */
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(initialTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(KEY, theme)
    } catch {
      // ignore
    }
  }, [theme])

  const toggle = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), [])
  const value = useMemo(() => ({ theme, setTheme, toggle }), [theme, toggle])
  return createElement(ThemeContext.Provider, { value }, children)
}

/** Current theme + setTheme/toggle, from the ThemeProvider. Every caller shares it. */
export function useTheme() {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used inside <ThemeProvider>')
  return value
}

/** Read token values for the Sigma canvas, which can't use CSS classes. */
export function readTokens() {
  const cs = getComputedStyle(document.documentElement)
  const get = (name) => cs.getPropertyValue(name).trim()
  return {
    nodeA: get('--node-a'),
    nodeB: get('--node-b'),
    lineA: get('--line-a'),
    lineB: get('--line-b'),
    edge: get('--edge'),
    married: get('--married'),
    ink: get('--ink'),
    accent: get('--accent'),
    path: get('--path'),
    onPath: get('--on-path'),
    kin: {
      parent: get('--kin-parent'),
      sibling: get('--kin-sibling'),
      child: get('--kin-child'),
      spouse: get('--kin-spouse'),
    },
    onNode: get('--on-node'),
    onAccent: get('--on-accent'),
    muted: get('--muted'),
    page: get('--page'),
    card: get('--card'),
    canvas: get('--canvas'),
  }
}

/** Current token values, re-read whenever the theme (data-theme on <html>) changes. */
export function useTokens() {
  const [tokens, setTokens] = useState(readTokens)
  useEffect(() => {
    const observer = new MutationObserver(() => setTokens(readTokens()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return tokens
}
