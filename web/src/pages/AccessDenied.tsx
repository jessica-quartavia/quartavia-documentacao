import BrandMark from "../components/BrandMark";
import { useAuth } from "../contexts/AuthContext";

export default function AccessDenied() {
  const { signIn } = useAuth();

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-brand">
          <BrandMark size={40} />
          <span>QuartaVia</span>
        </div>
        <p className="auth-kicker">Acesso negado</p>
        <h1>Domínio não permitido</h1>
        <p className="auth-copy">
          Este sistema é exclusivo para contas corporativas <strong>@quartavia.com.br</strong>. A sessão foi encerrada.
        </p>
        <button type="button" className="open-btn auth-google" onClick={() => void signIn()}>
          Entrar com outra conta Google
        </button>
      </div>
    </div>
  );
}
