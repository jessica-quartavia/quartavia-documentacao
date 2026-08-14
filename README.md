# Documentação de Automações — Quarta Via

MVP para documentar automações **Make** e **n8n**, persistir o catálogo no Supabase e consultar tudo em um frontend interno.

## Objetivo

Gerar documentação simples e didática de cada automação, em português, para a equipe entender o que o fluxo faz sem abrir o Make ou o n8n.

## Arquitetura

```
Make API          n8n API
    \                /
     normalizadores
            |
         Supabase
  schema documentacao_quartavia
            |
     n8n + Gemini
            |
   automation_documentation
            |
     API local + frontend
```

## Tecnologias

- Node.js 18+
- Make API v2 e n8n Public API v1
- Supabase / Postgres (`documentacao_quartavia`)
- n8n (workflow não publicado) + Google Gemini `models/gemini-3.5-flash`
- React + Vite + TypeScript (frontend)
- Express (API local)
- Supabase Auth (Google OAuth, domínio `@quartavia.com.br`)
- `@react-pdf/renderer` (exportação de documentação)

## Como configurar o `.env`

Copie `.env.example` para `.env` e preencha:

- `MAKE_API_TOKEN`, `MAKE_API_BASE_URL` ou `MAKE_BASE_URL` (API), `MAKE_APP_BASE_URL` (editor no navegador), `MAKE_TEAM_ID` ou `MAKE_ORGANIZATION_ID`
- `N8N_BASE_URL`, `N8N_API_KEY`
- `SUPABASE_URL`, `SUPABASE_SERVICE_ANON_KEY` (neste projeto essa variável guarda a **anon key**, não uma service role)
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (mesmos valores das variáveis acima, para o frontend)
- `API_PORT` (opcional, padrão `8787`)

### Variáveis de backend

O servidor Express continua usando `SUPABASE_URL`, `SUPABASE_SERVICE_ANON_KEY`, tokens Make/n8n e `API_PORT`. Essas credenciais não devem ir ao browser.

### Variáveis de frontend

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

O Vite lê o `.env` da raiz do repositório (`envDir` em `web/vite.config.ts`).

- A **anon key** pode ser usada no frontend. Ela só permite o que as políticas do Supabase Auth/API autorizarem.
- Uma **service role** futura nunca deve ir ao browser, nem em variável `VITE_*`.
- Não coloque `MAKE_API_TOKEN`, `N8N_API_KEY`, chave Gemini ou credenciais Postgres no frontend.

Nunca coloque service role, tokens Make, API key n8n ou chave Gemini no frontend.

## Como testar as APIs

```bash
npm run test:make
npm run test:n8n
npm run test:normalizers
npm run test:supabase
npm run test:auth
npm run test:pdf
```

## Como sincronizar automações

```bash
npm run sync:automations
```

Isso grava/atualiza `documentacao_quartavia.automations` e **não** chama o Gemini. O status `completed` é preservado.

Resolver nomes de pasta (Make: `GET /scenarios-folders`; n8n: nome de projeto/pasta, nunca ID técnico):

```bash
npm run resolve:folders
```

## Como gerar documentação

Workflow n8n (não publicado):

`[Documentação] Gerar documentação Make + n8n - MVP CORRIGIDO`

Ele busca até 100 automações `pending` por execução, processa em lotes de 20 no Gemini, valida o JSON e grava em `automation_documentation`. Em sucesso: `completed`. Em erro individual: `error`. Não reprocessa `completed`. Processing travado volta para `pending` no início de cada execução.

Execute manualmente no n8n até `pending = 0`. Não publique o workflow neste MVP.

## Como rodar o frontend (local)

Em dois terminais:

```bash
npm run dev:api
npm run dev:web
```

Abra `http://localhost:5173` ou `http://127.0.0.1:5173`. A API escuta em `http://127.0.0.1:8787`.

O login é Google OAuth (contas `@quartavia.com.br`). Sem sessão corporativa válida o catálogo não abre e a API Express responde 401/403.

## Autenticação

O app usa o **mesmo** projeto Supabase já conectado (`documentacao_quartavia`), com **Supabase Auth** e **Google OAuth**. Não é necessário criar outro projeto.

Fluxo:

1. Tela de login → `Entrar com Google`
2. Supabase Auth redireciona ao Google e volta para `window.location.origin`
3. O frontend lê a sessão (`getSession()`), valida o e-mail com split em `@` e comparação exata do domínio `quartavia.com.br`
4. Domínio inválido → `signOut()` e tela de acesso negado
5. Domínio válido → aplicação
6. Chamadas `/api` enviam `Authorization: Bearer <access_token>`
7. O Express valida o token com `supabase.auth.getUser(token)` e repete a checagem de domínio

`hd=quartavia.com.br` no Google é só orientação. A segurança real é sessão + e-mail + validação de domínio no frontend e no backend.

### Redirect URLs no Supabase

Em Authentication → URL Configuration, inclua (sem remover apps irmãos neste mesmo projeto):

```text
http://localhost:5173/**
http://127.0.0.1:5173/**
```

No futuro, acrescente o domínio de produção deste app. Não apague Redirect URLs de outros frontends.

Callback do Google Cloud Console permanece:

```text
https://rckpuebaiswrxzmywllv.supabase.co/auth/v1/callback
```

### Google Provider

Ative Google em Authentication → Providers e informe Client ID / Client Secret do Google Cloud. Este repositório não contém essas credenciais.

## Exportação PDF

Na página de detalhe de cada automação há **Exportar PDF**, ao lado de Abrir no Make / Abrir no n8n.

- Biblioteca: `@react-pdf/renderer`
- Gera um documento A4 a partir dos dados da documentação (não é screenshot)
- Inclui cabeçalho QuartaVia, metadados, seções preenchidas, conexões principais já extraídas do texto, e um resumo técnico curto
- Omite seções vazias, JSON bruto, `normalized_definition`, secrets e IDs técnicos
- O arquivo baixa no navegador com nome sanitizado, por exemplo `make-agendamentos-closer-pedro.pdf`

## Estrutura do banco

Schema: `documentacao_quartavia`

- `automations` — catálogo Make/n8n, status da documentação, pastas e tags
- `automation_documentation` — texto gerado (1:1 com a automação)

Não há GRANT para `anon` / `authenticated` nas tabelas de documentação. O catálogo continua sendo lido pelo servidor Express. O frontend só usa a anon key para **Auth** (sessão Google).

## Estrutura do repositório

```
src/api/              reexporta clientes Make e n8n
src/make/             cliente Make
src/n8n/              cliente n8n
src/normalizers/      Make + n8n → schema comum
src/auth/             domínio corporativo, cache UX e middleware Express
src/documentation/    URL do editor, conexões e modelo de PDF
src/supabase/         reexporta persistência
src/persistence/      UPSERT de automations
scripts/              testes, sync e pastas
prompts/              cópia de referência do prompt aprovado
supabase/schema.sql
server/               API local do frontend
web/                  React + Vite + TypeScript
```

## Limitações do MVP

- Só Make e n8n
- Autenticação Google corporativa (`@quartavia.com.br`); Google Provider precisa ser ativado no painel do Supabase
- Sem deploy público
- Sem classificação automática por Marketing/área
- Workflow de documentação não publicado
- Timeout da instância n8n: 3600s por execução (lotes de 20)

## Próximos upgrades (V2)

- Sincronização semanal
- Regenerar somente workflows novos/modificados
- Outras plataformas
- Busca com IA
- Histórico de versões
- Grafo de dependências
- Deploy interno com Redirect URL de produção no Supabase
