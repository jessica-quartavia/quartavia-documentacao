import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import AppErrorBoundary from "./components/auth/AppErrorBoundary";
import AccessGuard from "./components/auth/AccessGuard";
import { AuthProvider } from "./contexts/AuthContext";
import "./index.css";

const App = lazy(() => import("./App"));

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <AccessGuard>
            <Suspense
              fallback={
                <div className="auth-screen">
                  <div className="auth-card">
                    <p className="auth-kicker">QuartaVia</p>
                    <h1>Carregando</h1>
                    <p className="auth-copy">Abrindo a documentação interna.</p>
                  </div>
                </div>
              }
            >
              <App />
            </Suspense>
          </AccessGuard>
        </AuthProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  </React.StrictMode>
);
