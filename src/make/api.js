"use strict";

const { redact } = require("../lib/redact");
const { sleep } = require("../lib/concurrency");

const PAGE_SIZE = 100;
const MAX_PAGES = 500;
const MAX_RETRIES = 5;

const ERROR_TYPES = {
  INVALID_TOKEN: "INVALID_TOKEN",
  INVALID_ORG_OR_TEAM: "INVALID_ORG_OR_TEAM",
  RATE_LIMIT: "RATE_LIMIT",
  HTTP_ERROR: "HTTP_ERROR",
  PAGINATION: "PAGINATION",
  CONFIG: "CONFIG",
};

class MakeApiError extends Error {
  constructor(type, message, extras = {}) {
    super(message);
    this.name = "MakeApiError";
    this.type = type;
    this.status = extras.status ?? null;
    this.code = extras.code ?? null;
    this.detail = extras.detail ?? null;
  }
}

function requireEnv(name) {
  const value = (process.env[name] || "").trim();
  if (!value) {
    throw new MakeApiError(
      ERROR_TYPES.CONFIG,
      `Variável de ambiente obrigatória ausente: ${name}. Preencha o arquivo .env (veja .env.example).`
    );
  }
  return value;
}

function optionalEnv(name) {
  return (process.env[name] || "").trim();
}

function parsePositiveInt(name, value) {
  if (!/^\d+$/.test(value)) {
    throw new MakeApiError(
      ERROR_TYPES.INVALID_ORG_OR_TEAM,
      `${name} deve ser um ID numérico. Valor recebido é inválido.`
    );
  }
  return value;
}

function normalizeBaseUrl(raw) {
  let url = raw.replace(/\/+$/, "");
  if (!/\/api\/v2$/i.test(url)) {
    url = `${url}/api/v2`;
  }
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("protocolo inválido");
    }
  } catch {
    throw new MakeApiError(
      ERROR_TYPES.CONFIG,
      "MAKE_BASE_URL inválida. Use a URL da sua zona, por exemplo https://eu1.make.com/api/v2"
    );
  }
  return url;
}

function loadConfig() {
  const token = requireEnv("MAKE_API_TOKEN");
  const apiBase = optionalEnv("MAKE_API_BASE_URL") || requireEnv("MAKE_BASE_URL");
  const baseUrl = normalizeBaseUrl(apiBase);
  const organizationId = optionalEnv("MAKE_ORGANIZATION_ID");
  const teamId = optionalEnv("MAKE_TEAM_ID");

  if (!organizationId && !teamId) {
    throw new MakeApiError(
      ERROR_TYPES.INVALID_ORG_OR_TEAM,
      "Informe MAKE_TEAM_ID ou MAKE_ORGANIZATION_ID no .env. A API exige um dos dois."
    );
  }

  const scope = teamId
    ? { key: "teamId", value: parsePositiveInt("MAKE_TEAM_ID", teamId) }
    : {
        key: "organizationId",
        value: parsePositiveInt("MAKE_ORGANIZATION_ID", organizationId),
      };

  return { token, baseUrl, organizationId, teamId, scope };
}

function classifyHttpError(status, body, requestPath) {
  const message = body?.message || body?.detail || "";
  const code = body?.code || null;
  const combined = `${code} ${message}`.toLowerCase();
  const isListOrScope =
    requestPath.startsWith("/scenarios") && !requestPath.slice("/scenarios".length).match(/^\/\d/);

  if (status === 429) {
    return new MakeApiError(
      ERROR_TYPES.RATE_LIMIT,
      "Rate limit da API do Make excedido (HTTP 429). Aguarde 1 minuto e tente novamente. Limites por plano: Core 60/min, Pro 120/min, Teams 240/min, Enterprise 1000/min.",
      { status, code, detail: body?.detail || message }
    );
  }

  if (status === 401 || code === "IM102") {
    return new MakeApiError(
      ERROR_TYPES.INVALID_TOKEN,
      "Token inválido ou ausente. Verifique MAKE_API_TOKEN e se o token tem o scope scenarios:read.",
      { status, code, detail: body?.detail || message }
    );
  }

  if (
    status === 400 &&
    /teamid|organizationid|missing required parameter|cannot be used together|not parsable to integer/i.test(
      combined
    )
  ) {
    return new MakeApiError(
      ERROR_TYPES.INVALID_ORG_OR_TEAM,
      "Organização ou time inválido. A API exige teamId OU organizationId (nunca os dois). Confira MAKE_TEAM_ID e MAKE_ORGANIZATION_ID.",
      { status, code, detail: body?.detail || message }
    );
  }

  if (status === 404 && isListOrScope) {
    return new MakeApiError(
      ERROR_TYPES.INVALID_ORG_OR_TEAM,
      "Organização ou time não encontrado (HTTP 404). Confira MAKE_ORGANIZATION_ID / MAKE_TEAM_ID e a zona em MAKE_BASE_URL.",
      { status, code, detail: body?.detail || message }
    );
  }

  if (status === 403) {
    const hint = isListOrScope
      ? "Token sem permissão, scope scenarios:read ausente, ou sem acesso à organização/time informado."
      : "Acesso negado a este recurso. Verifique o token e as permissões (scope scenarios:read).";
    return new MakeApiError(
      isListOrScope ? ERROR_TYPES.INVALID_TOKEN : ERROR_TYPES.HTTP_ERROR,
      `HTTP 403 Forbidden. ${hint}`,
      { status, code, detail: body?.detail || message }
    );
  }

  const safeMessage = message ? `: ${message}` : "";
  return new MakeApiError(
    ERROR_TYPES.HTTP_ERROR,
    `Erro HTTP ${status} em ${requestPath}${safeMessage}`,
    { status, code, detail: body?.detail || message || null }
  );
}

async function parseJsonBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text.slice(0, 300) };
  }
}

function retryDelayMs(response, attempt) {
  const header = response?.headers?.get?.("retry-after");
  const retryAfter = Number(header);
  if (Number.isFinite(retryAfter) && retryAfter >= 0) {
    return Math.min(120000, retryAfter * 1000);
  }
  return Math.min(60000, 2000 * 2 ** attempt);
}

function createClient({ token, baseUrl }) {
  async function request(pathname, query = {}) {
    const url = new URL(pathname.replace(/^\//, ""), `${baseUrl}/`);
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      params.set(key, String(value));
    }

    const search = params.toString();
    if (search) url.search = search;

    let lastError = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      let response;
      try {
        response = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Token ${token}`,
            Accept: "application/json",
          },
        });
      } catch (err) {
        throw new MakeApiError(
          ERROR_TYPES.HTTP_ERROR,
          `Falha de rede ao chamar a API do Make (${pathname}): ${err.message}`
        );
      }

      const body = await parseJsonBody(response);

      if (response.ok) {
        return body;
      }

      lastError = classifyHttpError(response.status, body, pathname);
      if (response.status === 429 && attempt < MAX_RETRIES) {
        await sleep(retryDelayMs(response, attempt));
        continue;
      }

      throw lastError;
    }

    throw lastError;
  }

  return { request };
}

function mapScenario(raw) {
  const isActive = raw?.isActive === true;
  return {
    id: raw?.id ?? null,
    name: raw?.name ?? null,
    status: isActive ? "ativo" : "inativo",
    isActive,
    folder: raw?.folderPath ?? (raw?.folderId != null ? String(raw.folderId) : null),
    folderId: raw?.folderId ?? null,
    folderPath: raw?.folderPath ?? null,
    createdAt: raw?.created ?? null,
    updatedAt: raw?.lastEdit ?? null,
  };
}

async function listAllScenarios(client, scope, { onPage } = {}) {
  const scenarios = [];
  const seenIds = new Set();
  let offset = 0;

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    let data;
    try {
      data = await client.request("/scenarios", {
        [scope.key]: scope.value,
        "pg[offset]": offset,
        "pg[limit]": PAGE_SIZE,
      });
    } catch (err) {
      if (page > 1 && err instanceof MakeApiError) {
        throw new MakeApiError(
          ERROR_TYPES.PAGINATION,
          `Falha na paginação na página ${page} (offset ${offset}): ${err.message}`,
          { status: err.status, code: err.code, detail: err.detail }
        );
      }
      throw err;
    }

    if (!data || !Array.isArray(data.scenarios)) {
      throw new MakeApiError(
        ERROR_TYPES.PAGINATION,
        `Resposta inesperada na paginação (página ${page}): campo "scenarios" ausente ou inválido.`
      );
    }

    const pageItems = data.scenarios;
    const pageLimit =
      Number.isInteger(data.pg?.limit) && data.pg.limit > 0 ? data.pg.limit : PAGE_SIZE;

    for (const item of pageItems) {
      if (item?.id == null) {
        throw new MakeApiError(
          ERROR_TYPES.PAGINATION,
          `Item sem id na página ${page}. A paginação foi interrompida para evitar dados incompletos.`
        );
      }
      if (seenIds.has(item.id)) {
        throw new MakeApiError(
          ERROR_TYPES.PAGINATION,
          `Paginação retornou o cenário ${item.id} mais de uma vez (offset ${offset}). Interrompido para evitar loop.`
        );
      }
      seenIds.add(item.id);
      scenarios.push(item);
    }

    if (onPage) {
      onPage({
        page,
        count: pageItems.length,
        offset,
        total: scenarios.length,
      });
    }

    if (pageItems.length === 0 || pageItems.length < pageLimit) {
      return scenarios;
    }

    const nextOffset = offset + pageItems.length;

    if (nextOffset <= offset) {
      throw new MakeApiError(
        ERROR_TYPES.PAGINATION,
        `Offset de paginação não avançou (permaneceu em ${offset}).`
      );
    }

    offset = nextOffset;
  }

  throw new MakeApiError(
    ERROR_TYPES.PAGINATION,
    `Limite de segurança de ${MAX_PAGES} páginas atingido. A listagem foi interrompida.`
  );
}

async function fetchOptionalResource(client, pathname, onError) {
  try {
    const body = await client.request(pathname);
    return { ok: true, data: body && typeof body === "object" ? body : {} };
  } catch (err) {
    if (onError) onError(pathname, err);
    return { ok: false, data: {} };
  }
}

async function fetchScenarioBundle(client, scenarioId, { onOptionalError } = {}) {
  const details = await client.request(`/scenarios/${scenarioId}`);
  const scenario =
    details && typeof details === "object" && details.scenario && typeof details.scenario === "object"
      ? details.scenario
      : details && typeof details === "object"
        ? details
        : {};

  const blueprint = await fetchOptionalResource(
    client,
    `/scenarios/${scenarioId}/blueprint`,
    onOptionalError
  );
  const triggers = await fetchOptionalResource(
    client,
    `/scenarios/${scenarioId}/triggers`,
    onOptionalError
  );
  const iface = await fetchOptionalResource(
    client,
    `/scenarios/${scenarioId}/interface`,
    onOptionalError
  );

  return {
    scenario,
    blueprint: blueprint.data,
    triggers: triggers.data,
    interface: iface.data,
  };
}

function flattenScenarioFolders(folders, acc = new Map()) {
  if (!Array.isArray(folders)) return acc;

  for (const folder of folders) {
    if (folder?.id == null) continue;
    const id = String(folder.id);
    const name =
      (typeof folder.path === "string" && folder.path.trim()) ||
      (typeof folder.name === "string" && folder.name.trim()) ||
      null;
    if (name) acc.set(id, name);
    if (Array.isArray(folder.children) && folder.children.length > 0) {
      flattenScenarioFolders(folder.children, acc);
    }
  }

  return acc;
}

async function listScenarioFolders(client, scope) {
  const query = {
    [scope.key]: scope.value,
    childrenDepth: "all",
  };

  const body = await client.request("/scenarios-folders", query);
  const folders = Array.isArray(body?.scenariosFolders)
    ? body.scenariosFolders
    : Array.isArray(body?.scenarioFolders)
      ? body.scenarioFolders
      : [];

  return flattenScenarioFolders(folders);
}

module.exports = {
  ERROR_TYPES,
  MakeApiError,
  redact,
  loadConfig,
  createClient,
  mapScenario,
  listAllScenarios,
  listScenarioFolders,
  flattenScenarioFolders,
  fetchOptionalResource,
  fetchScenarioBundle,
};
