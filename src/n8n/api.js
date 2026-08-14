"use strict";

const { redact } = require("../lib/redact");
const { sleep } = require("../lib/concurrency");

const PAGE_SIZE = 100;
const MAX_PAGES = 500;
const MAX_RETRIES = 5;

const ERROR_TYPES = {
  INVALID_API_KEY: "INVALID_API_KEY",
  INVALID_URL: "INVALID_URL",
  RATE_LIMIT: "RATE_LIMIT",
  HTTP_ERROR: "HTTP_ERROR",
  PAGINATION: "PAGINATION",
  CONNECTION: "CONNECTION",
  CONFIG: "CONFIG",
};

const SENSITIVE_KEY =
  /password|passwd|secret|token|api[_-]?key|authorization|bearer|private[_-]?key|access[_-]?token|refresh[_-]?token|oauth|client[_-]?secret|cookie|session/i;

class N8nApiError extends Error {
  constructor(type, message, extras = {}) {
    super(message);
    this.name = "N8nApiError";
    this.type = type;
    this.status = extras.status ?? null;
    this.detail = extras.detail ?? null;
  }
}

function requireEnv(name) {
  const value = (process.env[name] || "").trim();
  if (!value) {
    throw new N8nApiError(
      ERROR_TYPES.CONFIG,
      `Variável de ambiente obrigatória ausente: ${name}. Preencha o arquivo .env (veja .env.example).`
    );
  }
  return value;
}

function normalizeBaseUrl(raw) {
  let url = raw.trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("protocolo inválido");
    }
  } catch {
    throw new N8nApiError(
      ERROR_TYPES.INVALID_URL,
      "N8N_BASE_URL inválida. Use a URL da instância, por exemplo https://SEU-N8N.com"
    );
  }
  if (!/\/api\/v1$/i.test(url)) {
    url = `${url}/api/v1`;
  }
  return url;
}

function loadConfig() {
  return {
    apiKey: requireEnv("N8N_API_KEY"),
    baseUrl: normalizeBaseUrl(requireEnv("N8N_BASE_URL")),
  };
}

function classifyHttpError(status, body, requestPath) {
  const message = body?.message || body?.hint || body?.error || "";
  const detail = typeof message === "string" ? message : JSON.stringify(message);

  if (status === 429) {
    return new N8nApiError(
      ERROR_TYPES.RATE_LIMIT,
      "Rate limit da API do n8n excedido (HTTP 429). Aguarde e tente novamente.",
      { status, detail }
    );
  }

  if (status === 401) {
    return new N8nApiError(
      ERROR_TYPES.INVALID_API_KEY,
      "API key inválida ou ausente (HTTP 401). Verifique N8N_API_KEY e se a chave não expirou. Header oficial: X-N8N-API-KEY.",
      { status, detail }
    );
  }

  if (status === 403) {
    return new N8nApiError(
      ERROR_TYPES.HTTP_ERROR,
      "HTTP 403 Forbidden. A API key não tem permissão para este recurso. No plano Enterprise, confira os scopes workflow:list e workflow:read.",
      { status, detail }
    );
  }

  if (status === 404) {
    const isList = requestPath === "/workflows" || requestPath.startsWith("/workflows?");
    return new N8nApiError(
      isList ? ERROR_TYPES.INVALID_URL : ERROR_TYPES.HTTP_ERROR,
      isList
        ? "HTTP 404 ao listar workflows. Confira N8N_BASE_URL (host, HTTPS e caminho /api/v1)."
        : `HTTP 404 em ${requestPath}. Recurso não encontrado.`,
      { status, detail }
    );
  }

  const extra = detail ? `: ${detail}` : "";
  return new N8nApiError(
    ERROR_TYPES.HTTP_ERROR,
    `Erro HTTP ${status} em ${requestPath}${extra}`,
    { status, detail: detail || null }
  );
}

function classifyNetworkError(err) {
  const code = err.cause?.code || err.code || "";
  const message = err.message || String(err);

  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return new N8nApiError(
      ERROR_TYPES.CONNECTION,
      "Não foi possível resolver o host de N8N_BASE_URL (DNS). Confira a URL.",
      { detail: code }
    );
  }
  if (code === "ECONNREFUSED") {
    return new N8nApiError(
      ERROR_TYPES.CONNECTION,
      "Conexão recusada em N8N_BASE_URL. Confira host, porta e se a instância está no ar.",
      { detail: code }
    );
  }
  if (code === "ETIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT") {
    return new N8nApiError(
      ERROR_TYPES.CONNECTION,
      "Timeout ao conectar em N8N_BASE_URL.",
      { detail: code }
    );
  }
  if (code === "CERT_HAS_EXPIRED" || code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" || /certificate/i.test(message)) {
    return new N8nApiError(
      ERROR_TYPES.CONNECTION,
      "Falha de certificado TLS ao conectar no n8n. Confira HTTPS e o certificado da instância.",
      { detail: code || message }
    );
  }

  return new N8nApiError(
    ERROR_TYPES.CONNECTION,
    `Erro de conexão com a API do n8n: ${message}`,
    { detail: code || null }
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

function encodeQuery(query = {}) {
  const parts = [];
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.join("&");
}

function createClient({ apiKey, baseUrl }) {
  async function request(pathname, query = {}, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    const raw = options.raw === true;
    const url = new URL(pathname.replace(/^\//, ""), `${baseUrl}/`);
    const search = encodeQuery(query);
    const href = search ? `${url.origin}${url.pathname}?${search}` : `${url.origin}${url.pathname}`;

    const headers = {
      "X-N8N-API-KEY": apiKey,
      Accept: raw ? "*/*" : "application/json",
    };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    let lastError = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      let response;
      try {
        response = await fetch(href, {
          method,
          headers,
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        });
      } catch (err) {
        throw classifyNetworkError(err);
      }

      if (raw) {
        if (response.ok) {
          return {
            buffer: Buffer.from(await response.arrayBuffer()),
            headers: response.headers,
            status: response.status,
          };
        }
        const body = await parseJsonBody(response);
        lastError = classifyHttpError(response.status, body, pathname);
      } else {
        const body = await parseJsonBody(response);
        if (response.ok) return body;
        lastError = classifyHttpError(response.status, body, pathname);
      }

      if (response.status === 429 && attempt < MAX_RETRIES) {
        await sleep(retryDelayMs(response, attempt));
        continue;
      }

      throw lastError;
    }

    throw lastError;
  }

  return { request, apiKey, baseUrl };
}

function sanitizeCredentials(credentials) {
  if (!credentials || typeof credentials !== "object" || Array.isArray(credentials)) {
    return credentials;
  }

  return Object.entries(credentials).map(([type, value]) => ({
    credential_type: type,
    credential_name: value && typeof value === "object" ? value.name ?? null : null,
  }));
}

function sanitizeValue(value, key) {
  if (key && SENSITIVE_KEY.test(key)) {
    if (value && typeof value === "object") return "[REDACTED]";
    return value == null || value === "" ? value : "[REDACTED]";
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, key));
  }

  if (value && typeof value === "object") {
    const out = {};
    for (const [childKey, childValue] of Object.entries(value)) {
      if (childKey === "credentials") {
        out[childKey] = sanitizeCredentials(childValue);
      } else {
        out[childKey] = sanitizeValue(childValue, childKey);
      }
    }
    return out;
  }

  return value;
}

function sanitizeWorkflow(workflow) {
  if (!workflow || typeof workflow !== "object") return {};
  return sanitizeValue(workflow, null);
}

function looksLikeEmailProjectName(value) {
  const text = String(value || "");
  return /<[^>]*@[^>]*>/.test(text) || /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text);
}

function folderOrProject(workflow) {
  const folderName =
    workflow?.parentFolder?.name && typeof workflow.parentFolder.name === "string"
      ? workflow.parentFolder.name.trim()
      : null;
  if (folderName && !looksLikeEmailProjectName(folderName)) return folderName;
  return null;
}

function tagNames(workflow) {
  const tags = workflow?.tags;
  if (!Array.isArray(tags) || tags.length === 0) return [];
  return tags.map((tag) => (typeof tag === "string" ? tag : tag?.name)).filter(Boolean);
}

function isTriggerType(type) {
  const t = String(type || "").toLowerCase();
  return t.includes("trigger") || t.includes("webhook") || t.endsWith(".cron");
}

function incomingTargets(connections) {
  const targets = new Set();
  if (!connections || typeof connections !== "object") return targets;

  for (const outputs of Object.values(connections)) {
    if (!outputs || typeof outputs !== "object") continue;
    for (const branches of Object.values(outputs)) {
      if (!Array.isArray(branches)) continue;
      for (const links of branches) {
        if (!Array.isArray(links)) continue;
        for (const link of links) {
          if (link?.node) targets.add(link.node);
        }
      }
    }
  }
  return targets;
}

function extractTriggers(nodes, connections) {
  const targets = incomingTargets(connections);
  return (Array.isArray(nodes) ? nodes : [])
    .filter((node) => isTriggerType(node?.type) || (node?.name && !targets.has(node.name)))
    .map((node) => ({
      id: node.id ?? null,
      name: node.name ?? null,
      type: node.type ?? null,
    }));
}

async function listAllWorkflows(client, { onPage } = {}) {
  const workflows = [];
  const seenIds = new Set();
  let cursor = undefined;
  const seenCursors = new Set();

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    if (cursor) {
      if (seenCursors.has(cursor)) {
        throw new N8nApiError(
          ERROR_TYPES.PAGINATION,
          "Paginação retornou o mesmo cursor mais de uma vez. Interrompido para evitar loop."
        );
      }
      seenCursors.add(cursor);
    }

    let data;
    try {
      data = await client.request("/workflows", {
        limit: PAGE_SIZE,
        cursor,
      });
    } catch (err) {
      if (page > 1 && err instanceof N8nApiError) {
        throw new N8nApiError(
          ERROR_TYPES.PAGINATION,
          `Falha na paginação na página ${page}: ${err.message}`,
          { status: err.status, detail: err.detail }
        );
      }
      throw err;
    }

    if (!data || !Array.isArray(data.data)) {
      throw new N8nApiError(
        ERROR_TYPES.PAGINATION,
        `Resposta inesperada na paginação (página ${page}): campo "data" ausente ou inválido.`
      );
    }

    for (const item of data.data) {
      if (item?.id == null) {
        throw new N8nApiError(
          ERROR_TYPES.PAGINATION,
          `Item sem id na página ${page}. A paginação foi interrompida.`
        );
      }
      if (seenIds.has(item.id)) {
        throw new N8nApiError(
          ERROR_TYPES.PAGINATION,
          `Paginação retornou o workflow ${item.id} mais de uma vez. Interrompido para evitar loop.`
        );
      }
      seenIds.add(item.id);
      workflows.push(item);
    }

    if (onPage) {
      onPage({
        page,
        count: data.data.length,
        total: workflows.length,
      });
    }

    const nextCursor = data.nextCursor;
    if (!nextCursor || data.data.length === 0) {
      return workflows;
    }

    cursor = nextCursor;
  }

  throw new N8nApiError(
    ERROR_TYPES.PAGINATION,
    `Limite de segurança de ${MAX_PAGES} páginas atingido. A listagem foi interrompida.`
  );
}

function buildOutput(rawWorkflow) {
  const workflow = sanitizeWorkflow(rawWorkflow);
  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  const connections =
    workflow.connections && typeof workflow.connections === "object" ? workflow.connections : {};

  return {
    workflow,
    nodes,
    connections,
    metadata: {
      id: workflow.id ?? null,
      name: workflow.name ?? null,
      active: workflow.active === true,
      createdAt: workflow.createdAt ?? null,
      updatedAt: workflow.updatedAt ?? null,
      tags: tagNames(workflow),
      folder: folderOrProject(workflow),
      settings: workflow.settings ?? {},
      trigger: extractTriggers(nodes, connections),
      pinData: workflow.pinData ?? null,
      meta: workflow.meta ?? null,
      triggerCount: workflow.triggerCount ?? null,
      versionId: workflow.versionId ?? null,
      isArchived: workflow.isArchived ?? null,
    },
  };
}

async function fetchWorkflow(client, workflowId) {
  const raw = await client.request(`/workflows/${workflowId}`);
  return sanitizeWorkflow(raw);
}

module.exports = {
  ERROR_TYPES,
  N8nApiError,
  redact,
  loadConfig,
  createClient,
  sanitizeWorkflow,
  folderOrProject,
  tagNames,
  listAllWorkflows,
  buildOutput,
  fetchWorkflow,
};
