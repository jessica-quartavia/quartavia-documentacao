import BrandMark from "../components/BrandMark";
import { useAuth } from "../contexts/AuthContext";

export default function Login() {
  const { signIn, errorMessage } = useAuth();

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-brand">
          <BrandMark size={40} />
          <span>QuartaVia</span>
        </div>
        <p className="auth-kicker">Acesso interno</p>
        <h1>Documentação de Ferramentas</h1>
        <p className="auth-copy">Acesse a documentação das ferramentas e automações internas da QuartaVia.</p>
        {errorMessage ? (
          <div className="notice notice--error" role="alert">
            {errorMessage}
          </div>
        ) : null}
        <button type="button" className="open-btn auth-google" onClick={() => void signIn()}>
          <GoogleMark />
          Entrar com Google
        </button>
        <p className="auth-hint">Acesso exclusivo para contas @quartavia.com.br</p>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84c-.21 1.14-.84 2.11-1.8 2.76v2.3h2.92c1.71-1.57 2.68-3.88 2.68-6.7z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.3c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.71H.96v2.38C2.44 15.98 5.48 18 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.67A5.41 5.41 0 0 1 3.69 9c0-.58.1-1.14.28-1.67V4.95H.96A8.996 8.996 0 0 0 0 9c0 1.45.35 2.82.96 4.05l3.01-2.38z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.34l2.58-2.58C13.46.89 11.43 0 9 0 5.48 0 2.44 2.02.96 4.95l3.01 2.38C4.68 5.16 6.66 3.58 9 3.58z"
      />
    </svg>
  );
}
