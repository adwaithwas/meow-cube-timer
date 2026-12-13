import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('MeowTimer ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--fg-strong)]">
          <div className="max-w-md w-full p-6 border border-[var(--danger-border)] bg-[var(--danger-soft)] rounded-[var(--radius-card)] space-y-4 text-center">
            <h1 className="text-xl text-[var(--danger)]">Something went wrong</h1>
            <p className="text-sm text-[var(--fg-muted)]">
              MeowTimer encountered an unexpected error while rendering.
            </p>
            {import.meta.env.DEV && this.state.error && (
              <pre className="text-left text-xs p-3 bg-[var(--surface-2)] rounded-[var(--radius-control)] overflow-auto max-h-48">
                {this.state.error.message}
              </pre>
            )}
            <button
              onClick={() => window.location.reload()}
              className="btn btn-primary"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
