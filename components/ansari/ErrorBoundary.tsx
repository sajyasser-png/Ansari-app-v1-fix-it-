'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = 'Something unexpected happened while loading Ansari.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed?.error && parsed.error.toLowerCase().includes('permission')) {
        friendly = 'Your session does not have permission for that action. Please sign in again.';
      }
    } catch {
      if (error.message && error.message.length < 180) {
        friendly = error.message;
      }
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Ansari ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--ansari-bg)] px-6 text-center text-[var(--ansari-fg)]">
          <AnsariMarkBrass height={52} className="mb-5" />
          <h1 className="font-prose text-[23px] font-semibold text-[var(--ansari-strong)]">
            Something went wrong
          </h1>
          <p className="mt-2 max-w-md text-[14.5px] leading-relaxed text-[var(--ansari-muted-fg)]">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-[var(--ansari-strong)] px-5 py-2.5 text-[14px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Reload Ansari</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
