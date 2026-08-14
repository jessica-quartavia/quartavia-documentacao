import { getSupabase } from "../lib/supabase";

export class ApiAuthError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiAuthError";
    this.status = status;
  }
}

export async function authenticatedFetch(path: string, init: RequestInit = {}) {
  const supabase = getSupabase();
  if (!supabase) {
    throw new ApiAuthError("Configuração do Supabase ausente no frontend.", 500);
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new ApiAuthError("Sessão expirada. Entre novamente.", 401);
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(path, { ...init, headers });

  if (response.status === 401) {
    throw new ApiAuthError("Sessão expirada. Entre novamente.", 401);
  }
  if (response.status === 403) {
    throw new ApiAuthError("Acesso negado para este domínio.", 403);
  }

  return response;
}
