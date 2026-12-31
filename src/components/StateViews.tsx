import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, FileQuestion, Loader2 } from 'lucide-react';

export function LoadingState() {
  return (
    <div
      className="mx-auto flex min-h-[60vh] max-w-[1200px] items-center justify-center px-4 py-16 sm:px-6 lg:px-8"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 rounded-xl border border-[#E5E2DB] bg-white px-6 py-4 text-sm text-[#606B79]">
        <Loader2 className="h-4 w-4 animate-spin text-[#182C44]" aria-hidden="true" />
        <span>Preparing company filing report…</span>
      </div>
    </div>
  );
}

interface NoticeStateProps {
  title: string;
  description: string;
  kind: 'empty' | 'error';
  detail?: string | null;
}

export function NoticeState({ title, description, kind, detail }: NoticeStateProps) {
  const isError = kind === 'error';
  return (
    <section className="mx-auto max-w-[720px] px-4 py-16 sm:px-6" aria-live="polite">
      <div className="rounded-xl border border-[#E5E2DB] bg-white p-6 sm:p-8">
        <div className="flex items-start gap-3">
          {isError ? (
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#AD4046]"
              aria-hidden="true"
            />
          ) : (
            <FileQuestion
              className="mt-0.5 h-5 w-5 shrink-0 text-[#966533]"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0 space-y-2">
            <h1 className="font-serif text-2xl font-semibold text-[#182C44]">{title}</h1>
            <p className="text-sm leading-relaxed text-[#242A31]">{description}</p>
            {detail && (
              <p className="rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] px-3 py-2 text-xs text-[#606B79]">
                {detail}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ReportErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error intentionally kept out of customer-facing UI to avoid leaking stack traces.
  }

  render() {
    if (this.state.hasError) {
      return (
        <NoticeState
          kind="error"
          title="Unable to display this company report"
          description="Something unexpected happened while preparing the view. Refresh the page to try again, or verify that the supplied filing data is valid."
        />
      );
    }
    return this.props.children;
  }
}
