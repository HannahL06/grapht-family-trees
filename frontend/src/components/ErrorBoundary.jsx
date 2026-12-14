import { Component } from 'react'
import { Button, Card } from './ui'

/**
 * Shown instead of a blank page when something throws while React is drawing.
 * Both buttons load the page afresh, which also clears the broken state.
 * Errors from click handlers, requests and workers don't reach it.
 */
export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="flex min-h-screen items-center justify-center bg-page px-6 text-ink">
        <Card className="max-w-md text-center">
          <div role="alert">
            <h1 className="font-display text-2xl font-medium">Something went wrong</h1>
            <p className="mt-3 text-sm text-muted">
              This page couldn’t be shown. Your saved family tree is not affected.
            </p>
          </div>
          <div className="mt-6 flex justify-center gap-3">
            <Button onClick={() => window.location.reload()}>Reload</Button>
            <Button variant="soft" onClick={() => window.location.assign('/trees')}>
              Your trees
            </Button>
          </div>
        </Card>
      </main>
    )
  }
}
