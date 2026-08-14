"use strict";

const { createClient } = require("@supabase/supabase-js");

const SCHEMA = "documentacao_quartavia";
const TABLE = "automations";
const PAGE_SIZE = 1000;
const REQUIRED_DEFINITION_KEYS = ["platform", "external_id", "name", "steps", "connections"];

function requireEnv(name) {
  const value = (process.env[name] || "").trim();
  if (!value) {
    throw new Error(
      `Variável de ambiente obrigatória ausente: ${name}. Preencha o arquivo .env (veja .env.example).`
    );
  }
  return value;
}

function throwIfError(error, context) {
  if (!error) return;
  const detail = [error.message, error.details, error.hint].filter(Boolean).join(" — ");
  throw new Error(`${context}: ${detail}`);
}

function assertNormalizedDefinition(definition, label) {
  if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
    throw new Error(`${label}: normalized_definition está vazio ou inválido.`);
  }

  if (Object.keys(definition).length === 0) {
    throw new Error(`${label}: normalized_definition está vazio.`);
  }

  for (const key of REQUIRED_DEFINITION_KEYS) {
    if (!(key in definition) || definition[key] == null) {
      throw new Error(`${label}: normalized_definition não contém "${key}".`);
    }
  }

  if (!Array.isArray(definition.steps)) {
    throw new Error(`${label}: normalized_definition.steps deve ser um array.`);
  }

  if (!Array.isArray(definition.connections) && typeof definition.connections !== "object") {
    throw new Error(`${label}: normalized_definition.connections está ausente.`);
  }
}

function mapAutomation(normalized) {
  if (!normalized?.platform) {
    throw new Error("platform ausente na automação normalizada.");
  }
  if (normalized.external_id == null || normalized.external_id === "") {
    throw new Error("external_id ausente na automação normalizada.");
  }

  if (!normalized.name) {
    normalized.name = "(sem nome)";
  }

  return {
    platform: normalized.platform,
    external_id: String(normalized.external_id),
    name: normalized.name,
    description: normalized.description ?? null,
    active: normalized.active === true,
    archived: normalized.archived === true,
    folder_id: normalized.folder?.id ?? null,
    folder_name: normalized.folder?.name ?? null,
    created_at_source: normalized.created_at ?? null,
    updated_at_source: normalized.updated_at ?? null,
    normalized_definition: normalized,
    tags: Array.isArray(normalized.tags) ? normalized.tags : [],
  };
}

function createAutomationsClient() {
  const supabaseUrl = requireEnv("SUPABASE_URL");
  const serviceKey = requireEnv("SUPABASE_SERVICE_ANON_KEY");

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    db: {
      schema: SCHEMA,
    },
  });

  const from = () => supabase.schema(SCHEMA).from(TABLE);

  return { supabase, from, supabaseUrl };
}

async function fetchExistingExternalIds(from, platform) {
  const ids = new Set();
  let start = 0;

  for (;;) {
    const { data, error } = await from()
      .select("external_id")
      .eq("platform", platform)
      .order("external_id", { ascending: true })
      .range(start, start + PAGE_SIZE - 1);

    throwIfError(error, `Falha ao consultar automações existentes (${platform})`);

    const rows = data || [];
    for (const row of rows) {
      if (row?.external_id != null) ids.add(String(row.external_id));
    }

    if (rows.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }

  return ids;
}

async function upsertAutomation(from, row) {
  const { data: existing, error: existingError } = await from()
    .select("tags")
    .eq("platform", row.platform)
    .eq("external_id", row.external_id)
    .maybeSingle();

  throwIfError(existingError, "Falha ao consultar tags existentes");

  const seen = new Set();
  const merged = [];
  for (const tag of [...(existing?.tags || []), ...(row.tags || [])]) {
    const value = String(tag || "").trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(value);
  }
  row.tags = merged;

  const { error } = await from().upsert(row, {
    onConflict: "platform,external_id",
    ignoreDuplicates: false,
  });

  throwIfError(error, "Falha no UPSERT de automations");
}

async function fetchDocumentationStats(from) {
  const stats = {
    total: 0,
    make: 0,
    n8n: 0,
    pending: 0,
    completed: 0,
    error: 0,
    processing: 0,
  };

  let start = 0;

  for (;;) {
    const { data, error } = await from()
      .select("platform, documentation_status")
      .order("id", { ascending: true })
      .range(start, start + PAGE_SIZE - 1);

    throwIfError(error, "Falha ao consultar totais de documentation_status");

    const rows = data || [];
    for (const row of rows) {
      stats.total += 1;
      if (row.platform === "make") stats.make += 1;
      if (row.platform === "n8n") stats.n8n += 1;
      if (row.documentation_status === "pending") stats.pending += 1;
      else if (row.documentation_status === "completed") stats.completed += 1;
      else if (row.documentation_status === "error") stats.error += 1;
      else if (row.documentation_status === "processing") stats.processing += 1;
    }

    if (rows.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }

  return stats;
}

module.exports = {
  SCHEMA,
  TABLE,
  REQUIRED_DEFINITION_KEYS,
  requireEnv,
  throwIfError,
  assertNormalizedDefinition,
  mapAutomation,
  createAutomationsClient,
  fetchExistingExternalIds,
  upsertAutomation,
  fetchDocumentationStats,
};
