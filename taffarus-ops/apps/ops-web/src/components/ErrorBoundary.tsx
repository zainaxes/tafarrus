import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { errorMessage: null };

  static getDerivedStateFromError(error: Error): State {
    return { errorMessage: error?.message || "Unexpected rendering error." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ops-web] Render error:", error, info);
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div
          style={{
            padding: 32,
            maxWidth: 640,
            margin: "48px auto",
            border: "1px solid var(--border)",
            borderRadius: 12,
            background: "var(--surface)",
          }}
        >
          <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>
            Something went wrong displaying this view
          </h2>
          <p
            style={{
              margin: "0 0 16px",
              fontSize: 13,
              color: "var(--fg-secondary)",
              wordBreak: "break-word",
            }}
          >
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => this.setState({ errorMessage: null })}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
