import { Component, type ReactNode } from 'react'

export interface PlanViewerBoundaryProps {
  children: ReactNode
}

/** Catches a part that can't be drawn and says why, instead of blanking the palette. */
export class PlanViewerBoundary extends Component<
  PlanViewerBoundaryProps,
  { error: Error | null }
> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    return this.state.error ? (
      <p className="p-4 text-sm">The part can&apos;t be drawn: {this.state.error.message}</p>
    ) : (
      this.props.children
    )
  }
}
