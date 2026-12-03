import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  onError?: () => void;
}
interface State { error: Error | null }

/** Keeps a reader render failure from turning the whole window into a blank frame. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("studyGuide reader failed", error, info.componentStack);
    this.props.onError?.();
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="reader-crash" role="alert">
        <div>
          <h1>This view stopped responding</h1>
          <p>Your document and notes are still saved. Reload the reader to continue.</p>
          <div className="reader-crash-actions">
            <button className="btn primary" onClick={() => window.location.reload()}>Reload reader</button>
            <button className="btn" onClick={() => this.setState({ error: null })}>Try again</button>
          </div>
        </div>
      </div>
    );
  }
}
