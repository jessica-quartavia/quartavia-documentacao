import type { ReactNode } from "react";
import { useAuth } from "../../contexts/AuthContext";
import AccessDenied from "../../pages/AccessDenied";
import Login from "../../pages/Login";

function AuthMessage({
  kicker,
  title,
  copy,
  action,
}: {
  kicker: string;
  title: string;
  copy: string;
  action?: ReactNode;
}) {
  return (
    <div className="auth-screen">
      <div className="auth-card">
        <p className="auth-kicker">{kicker}</p>
        <h1>{title}</h1>
        <p className="auth-copy">{copy}</p>
        {action}
      </div>
    </div>
  );
}

export default function AccessGuard({ children }: { children: ReactNode }) {
  const { status, errorMessage, retry } = useAuth();

  if (status === "authorized") {
    return children;
  }

  if (status === "loading") {
    return (
      <AuthMessage
        kicker="QuartaVia"
        title="Verificando acesso"
        copy="Aguarde enquanto confirmamos sua sessão corporativa."
      />
    );
  }

  if (status === "misconfigured") {
    return (
      <AuthMessage
        kicker="Configuração"
        title="Frontend sem variáveis do Supabase"
        copy="Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env da raiz do projeto e reinicie npm run dev:web. O Vite lê esse arquivo pelo envDir configurado em web/vite.config.ts."
      />
    );
  }

  if (status === "error") {
    return (
      <AuthMessage
        kicker="QuartaVia"
        title="Não foi possível verificar sua sessão."
        copy={errorMessage || "Tente novamente em instantes."}
        action={
          <button type="button" className="open-btn" onClick={() => void retry()}>
            Tentar novamente
          </button>
        }
      />
    );
  }

  if (status === "unauthorizedDomain") {
    return <AccessDenied />;
  }

  if (status === "unauthenticated") {
    return <Login />;
  }

  return <Login />;
}
