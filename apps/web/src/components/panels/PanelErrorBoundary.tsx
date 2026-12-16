'use client';

// Crash isolation (Plans/6 §3.2): a render error inside one panel shows a fallback in that panel
// only; the rest of the workspace keeps running. "Reload panel" remounts the body.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { PANEL_ERROR_TEXT } from '@tcc/config/ui_text';
import { themeColor, themeFont } from '@/lib/theme-vars';

interface Props {
  /** Shown in the log line, e.g. the panel type. */
  name: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
  /** Bumped on reload so the body remounts from scratch. */
  generation: number;
}

export class PanelErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, generation: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Logged once per caught error (not per render).
    console.error(`[panel:${this.props.name}]`, error, info.componentStack);
  }

  private reload = () => this.setState((s) => ({ error: null, generation: s.generation + 1 }));

  override render() {
    const { error, generation } = this.state;
    if (!error) return <PanelBodyKey key={generation}>{this.props.children}</PanelBodyKey>;
    const showDetails = process.env.NODE_ENV !== 'production';
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-xs"
        style={{ fontFamily: themeFont('data') }}
      >
        <span style={{ color: themeColor('danger') }}>{PANEL_ERROR_TEXT.title}</span>
        <span style={{ color: themeColor('textMuted') }}>{PANEL_ERROR_TEXT.body}</span>
        {showDetails && (
          <code
            className="max-w-full truncate text-[10px]"
            style={{ color: themeColor('textFaint') }}
            title={error.message}
          >
            {error.message}
          </code>
        )}
        <button type="button" className="tcc-button rounded px-3 py-1" onClick={this.reload}>
          {PANEL_ERROR_TEXT.reload}
        </button>
      </div>
    );
  }
}

/** Keyed wrapper so a reload remounts the whole body subtree. */
function PanelBodyKey({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
