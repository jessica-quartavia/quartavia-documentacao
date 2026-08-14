import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ALLOWED_GOOGLE_DOMAIN } from "./corporateEmail";
import { resolveOAuthRedirectTo } from "../utils/oauthRedirect";

export function hasSupabaseConfig() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return Boolean(url && anonKey);
}

function createBrowserClient(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

const supabaseClient = createBrowserClient();

export function getSupabase() {
  return supabaseClient;
}

export async function signInWithGoogle() {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error("Configuração do Supabase ausente no frontend.");
  }

  const redirectTo = resolveOAuthRedirectTo(window.location.origin);
  return supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: {
        hd: ALLOWED_GOOGLE_DOMAIN,
        prompt: "select_account",
      },
    },
  });
}

export async function signOutLocal() {
  const supabase = getSupabase();
  if (!supabase) return;
  return supabase.auth.signOut({ scope: "local" });
}
