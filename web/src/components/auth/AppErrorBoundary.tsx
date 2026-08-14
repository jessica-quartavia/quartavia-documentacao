import { Component, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { message: string | null };

export default class AppErrorBoundary extends Component<Props, State> {
  state: State = { message: null };

  static getDerivedStateFromError(error: unknown): State {
    const message = error instanceof Error && error.message ? error.message : "Erro inesperado ao carregar a interface.";
    return { message };
  }

  render() {
    if (!this.state.message) return this.props.children;

    return (
      <div className="auth-screen">
        <div className="auth-card">
          <p className="auth-kicker">QuartaVia</p>
          <h1>Não foi possível carregar o aplicativo</h1>
          <p className="auth-copy">{this.state.message}</p>
          <button type="button" className="open-btn" onClick={() => window.location.reload()}>
            Recarregar
          </button>
        </div>
      </div>
    );
  }
}
