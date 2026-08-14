import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { shouldKeepAuthorizedUi } from "../lib/authEvents";
import { isAllowedCorporateEmail } from "../lib/corporateEmail";
import { getSupabase, hasSupabaseConfig, signInWithGoogle, signOutLocal } from "../lib/supabase";
import {
  canHydrateAuthorizedUi,
  clearAuthAccessCache,
  readAuthAccessCache,
  writeAuthAccessCache,
} from "../utils/authAccessCache";

export type AuthStatus =
  | "loading"
  | "unauthenticated"
  | "unauthorizedDomain"
  | "authorized"
  | "error"
  | "misconfigured";

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  errorMessage: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => Promise<void>;
};

const SESSION_TIMEOUT_MS = 8000;
const AuthContext = createContext<AuthContextValue | null>(null);

function displayAuthError(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "Não foi possível verificar sua sessão.";
}

function friendlyOAuthError(message: string) {
  const text = message.toLowerCase();
  if (
    text.includes("provider") ||
    text.includes("unsupported") ||
    text.includes("disabled") ||
    text.includes("not enabled") ||
    text.includes("validation") ||
    text.includes("unsupported provider")
  ) {
    return "O login com Google ainda não está configurado neste projeto Supabase. A tela de login continua disponível.";
  }
  return message || "Não foi possível entrar com o Google.";
}

function withTimeout<T>(promise: Promise<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error("Não foi possível verificar sua sessão."));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() => (hasSupabaseConfig() ? "loading" : "misconfigured"));
  const [user, setUser] = useState<User | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const statusRef = useRef<AuthStatus>(hasSupabaseConfig() ? "loading" : "misconfigured");
  const userRef = useRef<User | null>(null);

  const setAuthStatus = useCallback((next: AuthStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const markUnauthorizedDomain = useCallback(() => {
    clearAuthAccessCache();
    userRef.current = null;
    setUser(null);
    setErrorMessage(null);
    setAuthStatus("unauthorizedDomain");
  }, [setAuthStatus]);

  const applySession = useCallback(
    async (session: Session | null, options: { fromListener?: boolean } = {}) => {
      if (!session?.user) {
        clearAuthAccessCache();
        userRef.current = null;
        setUser(null);
        setErrorMessage(null);
        setAuthStatus("unauthenticated");
        return;
      }

      if (!isAllowedCorporateEmail(session.user.email)) {
        markUnauthorizedDomain();
        if (options.fromListener) {
          queueMicrotask(() => {
            void signOutLocal();
          });
        } else {
          await signOutLocal();
        }
        return;
      }

      writeAuthAccessCache({
        userId: session.user.id,
        email: session.user.email || "",
        authorized: true,
        checkedAt: Date.now(),
      });
      userRef.current = session.user;
      setUser(session.user);
      setErrorMessage(null);
      setAuthStatus("authorized");
    },
    [markUnauthorizedDomain, setAuthStatus]
  );

  const applyResolvedSession = useCallback(
    async (session: Session | null, options: { fromListener?: boolean } = {}) => {
      try {
        const cache = readAuthAccessCache();
        if (session && canHydrateAuthorizedUi(cache, session)) {
          userRef.current = session.user;
          setUser(session.user);
          setErrorMessage(null);
          setAuthStatus("authorized");
        }
        await applySession(session, options);
      } catch (err) {
        setErrorMessage(displayAuthError(err));
        if (statusRef.current !== "authorized") {
          setAuthStatus("error");
        }
      }
    },
    [applySession, setAuthStatus]
  );

  const bootstrap = useCallback(async () => {
    if (!hasSupabaseConfig() || !getSupabase()) {
      setAuthStatus("misconfigured");
      return;
    }

    if (statusRef.current !== "authorized") {
      setAuthStatus("loading");
      setErrorMessage(null);
    }

    try {
      const supabase = getSupabase();
      if (!supabase) {
        setAuthStatus("misconfigured");
        return;
      }
      const { data, error } = await withTimeout(supabase.auth.getSession(), SESSION_TIMEOUT_MS);
      if (error) throw error;
      await applyResolvedSession(data.session);
    } catch {
      setErrorMessage("Não foi possível verificar sua sessão.");
      if (statusRef.current !== "authorized") {
        setAuthStatus("error");
      }
    }
  }, [applyResolvedSession, setAuthStatus]);

  useEffect(() => {
    if (!hasSupabaseConfig()) return;

    let cancelled = false;
    const supabase = getSupabase();
    if (!supabase) return;

    withTimeout(supabase.auth.getSession(), SESSION_TIMEOUT_MS)
      .then(async ({ data, error }) => {
        if (cancelled) return;
        if (error) throw error;
        await applyResolvedSession(data.session);
      })
      .catch(() => {
        if (cancelled) return;
        setErrorMessage("Não foi possível verificar sua sessão.");
        if (statusRef.current !== "authorized") {
          setAuthStatus("error");
        }
      });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;

      if (shouldKeepAuthorizedUi(event, statusRef.current, userRef.current?.id, session?.user?.id)) {
        userRef.current = session?.user || userRef.current;
        if (session?.user) setUser(session.user);
        return;
      }

      if (event === "SIGNED_OUT") {
        clearAuthAccessCache();
        userRef.current = null;
        setUser(null);
        setErrorMessage(null);
        if (statusRef.current !== "unauthorizedDomain") {
          setAuthStatus("unauthenticated");
        }
        return;
      }

      void applySession(session, { fromListener: true });
    });

    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, [applyResolvedSession, applySession, setAuthStatus]);

  const signIn = useCallback(async () => {
    setErrorMessage(null);
    try {
      const { error } = await signInWithGoogle();
      if (error) {
        setErrorMessage(friendlyOAuthError(error.message));
      }
    } catch (err) {
      setErrorMessage(friendlyOAuthError(displayAuthError(err)));
    }
  }, []);

  const signOut = useCallback(async () => {
    clearAuthAccessCache();
    userRef.current = null;
    setUser(null);
    setErrorMessage(null);
    setAuthStatus("unauthenticated");
    await signOutLocal();
  }, [setAuthStatus]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      errorMessage,
      signIn,
      signOut,
      retry: bootstrap,
    }),
    [bootstrap, errorMessage, signIn, signOut, status, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider");
  }
  return context;
}
