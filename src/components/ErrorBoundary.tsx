import { Component, type ReactNode } from 'react'
import { reportError } from '../lib/errors'

/** If a screen crashes: a friendly message, a way back, and the error goes to our own error log. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) { reportError(`Screen crashed: ${error.message}`) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="app"><main className="scr" id="main">
        <h1>Something went wrong</h1>
        <p>Sorry — this screen hit a problem. We've noted it so we can fix it. Your data is safe.</p>
        <button type="button" className="btn pri wide" onClick={() => window.location.reload()}>Try again</button>
        <a className="btn wide" style={{ marginTop: 8 }} href="/">Go to the start screen</a>
      </main></div>
    )
  }
}
