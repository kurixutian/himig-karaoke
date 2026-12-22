import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error captured to show reload UI instead of blank screen.
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="pair-gate" role="alert">
          <h2 style={{ margin: 0 }}>Something went wrong</h2>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.9rem' }}>
            A screen update or script chunk failed to load. Reload to continue.
          </p>
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            Reload App
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}
