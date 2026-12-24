import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./ui";

interface Props { children: ReactNode; /** Changing this clears the error, e.g. when the route changes. */ resetKey?: string }
interface State { error: Error | null; key?: string }

/**
 * A page that is loaded on demand could not be fetched, usually because the app was updated and the old file is gone.
 * React remembers a failed lazy load, so trying again cannot work; only a reload does.
 */
export const isLoadFailure = (e: Error) =>
  e.name === "ChunkLoadError" || /dynamically imported module|importing a module script failed|loading chunk .* failed/i.test(e.message);

/** Shows what went wrong instead of an empty page when a screen fails to render. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> { return { error }; }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Screen failed to render", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (isLoadFailure(this.state.error)) {
      return (
        <div role="alert" className="mx-auto max-w-lg space-y-3 rounded-xl border border-amber-400/40 bg-slate-900/70 p-6">
          <h2 className="text-lg font-semibold text-amber-200">This page was updated</h2>
          <p className="text-sm text-slate-300">A newer version of Pi Controller is available, so this page could not be loaded. Reload to get it.</p>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      );
    }
    return (
      <div role="alert" className="mx-auto max-w-lg space-y-3 rounded-xl border border-rose-400/40 bg-slate-900/70 p-6">
        <h2 className="text-lg font-semibold text-rose-200">This page hit a problem</h2>
        <p className="text-sm text-slate-300">Something on this screen couldn't be drawn. The rest of the app still works.</p>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950/80 p-3 text-xs text-slate-400">{this.state.error.message}</pre>
        <div className="flex gap-2">
          <Button onClick={() => this.setState({ error: null })}>Try again</Button>
          <Button variant="outline" onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }
}
