---
name: corporate-google-login
description: >-
  Implementa login Google com e-mail corporativo (@quartavia.com.br) via Supabase Auth:
  validação de domínio exato, OAuth redirectTo pelo origin atual, AccessGuard, cache UX
  de autorização e allowlist de Redirect URLs. Use when adding/fixing auth, Google login,
  corporate email, OAuth redirect, Verificando acesso flicker, AuthContext, AccessGuard,
  or domain allowlist for QuartaVia apps.
---

# Login Google corporativo (QuartaVia)

Padrão usado no Clusterização Pharus e reutilizável em apps internos QuartaVia.

## Regras absolutas

1. Domínio permitido: **`quartavia.com.br`** (exato após o `@`).
2. Validar com split em `@` — **nunca** `includes` / `endsWith` no e-mail inteiro.
3. `hd` no Google OAuth é só orientação; a segurança real é validação no app pós-sessão.
4. `redirectTo` = origin atual (`resolveOAuthRedirectTo(window.location.origin)`).
5. **Nunca** hardcodar URL de outro app (ex.: `dash-jornada-cliente.vercel.app`).
6. SessionStorage de auth é **cache UX**, nunca fonte única de autorização.
7. Sem sessão Supabase válida → negar acesso (mesmo com cache).

## Fluxo

```
Login → Google OAuth (Supabase)
  → volta para window.location.origin
  → getSession()
  → isAllowedCorporateEmail(email)?
       não → signOut + unauthorizedDomain
       sim → check system_access (opcional)
            is_active=false → unauthorized
            ativo / sem registro → authorized (domain_default)
```

## 1. Validação de e-mail

```ts
export const ALLOWED_GOOGLE_DOMAIN = 'quartavia.com.br'

export function isAllowedCorporateEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  const parts = normalized.split('@')
  return parts.length === 2 && parts[0].length > 0 && parts[1] === ALLOWED_GOOGLE_DOMAIN
}
```

Bloquear: `evilquartavia.com.br`, `quartavia.com.br.evil.com`, gmail, etc.

## 2. OAuth (Supabase)

```ts
const redirectTo = resolveOAuthRedirectTo(window.location.origin)
// → `${origin}/`

await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: {
    redirectTo,
    queryParams: {
      hd: 'quartavia.com.br',
      prompt: 'select_account',
    },
  },
})
```

Env: só `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`. Não usar `VITE_SITE_URL` de outro projeto.

## 3. Supabase Redirect URLs (painel)

Shared project auth: Site URL / allowlist mal configurados fazem o OAuth cair em **outro** frontend.

Incluir na allowlist (sem remover apps irmãos):

- `http://localhost:5173/**`
- `https://<DOMINIO-DESTE-APP>.vercel.app/**`
- previews, se usados

Se `redirectTo` não estiver na allowlist → GoTrue usa **Site URL** (causa clássica de redirect errado).

Callback Google Cloud permanece: `https://<project-ref>.supabase.co/auth/v1/callback`

## 4. UI / estados

| Status | UI |
|--------|-----|
| `loading` (sem authorized prévio) | "Verificando acesso" |
| `unauthenticated` / `unauthorizedDomain` | Login |
| `unauthorized` | AccessDenied |
| `authorized` | App |
| `error` | tela com retry |

**AccessGuard:** checar `status === 'authorized'` **antes** de `loading`, para não flicker em `TOKEN_REFRESHED`.

## 5. Auth cache (anti-flicker)

- Chave: `pharus:authAccess` (ou `<app>:authAccess`)
- Payload mínimo: `{ userId, email, authorized: true, checkedAt }`
- TTL tipico: 1h — expirado ainda pode hidratar UI se sessão for compatível; revalidar em background
- Compatível só se `cache.userId === session.user.id` e e-mails iguais
- Logout / SIGNED_OUT / domínio inválido → limpar cache

Não setar `loading=true` em:

- `TOKEN_REFRESHED` (mesmo usuário já authorized)
- blur / visibilitychange
- revalidação silenciosa

## 6. Checklist ao implementar / corrigir

- [ ] `isAllowedCorporateEmail` com domínio exato
- [ ] `redirectTo` via origin atual (sem hardcode)
- [ ] Allowlist Supabase inclui domínio deste app
- [ ] AccessGuard: authorized > loading
- [ ] TOKEN_REFRESHED silencioso
- [ ] Logout limpa cache auth (+ estado local sensível)
- [ ] Testes: domínio válido/inválido; redirect ≠ app estrangeiro; cache compatível/incompatível

## Referência neste monorepo Pharus

- `src/lib/corporateEmail.ts`
- `src/utils/oauthRedirect.ts`
- `src/utils/authAccessCache.ts`
- `src/lib/supabase.ts` (`signInWithGoogle`, `checkSystemAccess`)
- `src/contexts/AuthContext.tsx`
- `src/components/auth/AccessGuard.tsx`

Detalhes e templates: [reference.md](reference.md)
