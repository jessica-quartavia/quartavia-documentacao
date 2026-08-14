#!/usr/bin/env node
"use strict";

/**
 * Sincroniza todas as automações Make e n8n para documentacao_quartavia.automations.
 * Não chama Gemini e não altera automation_documentation.
 */

const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { normalizeMake } = require("../src/normalizers/make");
const { normalizeN8n } = require("../src/normalizers/n8n");
const makeApi = require("../src/make/api");
const n8nApi = require("../src/n8n/api");
const { loadWorkflowFolderMap } = require("../src/n8n/folders");
const { runWithConcurrency } = require("../src/lib/concurrency");
const { redactSecrets } = require("../src/lib/redact");
const {
  SCHEMA,
  TABLE,
  assertNormalizedDefinition,
  mapAutomation,
  createAutomationsClient,
  fetchExistingExternalIds,
  upsertAutomation,
  fetchDocumentationStats,
} = require("../src/persistence/automations");

const MAKE_CONCURRENCY = Number.parseInt(process.env.SYNC_MAKE_CONCURRENCY || "2", 10) || 2;
const N8N_CONCURRENCY = Number.parseInt(process.env.SYNC_N8N_CONCURRENCY || "4", 10) || 4;

function safeMessage(err) {
  return redactSecrets(err?.message || String(err));
}

function requireNode18() {
  if (typeof fetch !== "function") {
    throw new Error("Este script requer Node.js 18 ou superior (fetch nativo).");
  }
}

async function persistNormalized(from, existingIds, normalized, label) {
  if (!normalized?.external_id) {
    throw new Error(`${label}: external_id ausente após normalização.`);
  }

  const row = mapAutomation(normalized);
  assertNormalizedDefinition(row.normalized_definition, label);
  const existed = existingIds.has(row.external_id);
  await upsertAutomation(from, row);
  existingIds.add(row.external_id);
  return existed ? "updated" : "inserted";
}

async function syncMake(from) {
  const summary = {
    found: 0,
    inserted: 0,
    updated: 0,
    errors: [],
  };

  console.log("=== MAKE ===");

  const config = makeApi.loadConfig();
  const client = makeApi.createClient(config);
  const existingIds = await fetchExistingExternalIds(from, "make");

  const folderMap = await makeApi.listScenarioFolders(client, config.scope);
  console.log(`Pastas Make mapeadas: ${folderMap.size}`);
  const scenarios = await makeApi.listAllScenarios(client, config.scope, {
    onPage: ({ page, count, total }) => {
      console.log(`  Página ${page}: ${count} cenário(s) (total acumulado ${total})`);
    },
  });

  summary.found = scenarios.length;
  console.log(`Encontrados: ${summary.found}`);

  await runWithConcurrency(scenarios, MAKE_CONCURRENCY, async (scenario, index) => {
    const position = index + 1;
    const label = scenario?.name || scenario?.id || position;
    console.log(`Processando ${position}/${summary.found}`);

    try {
      const bundle = await makeApi.fetchScenarioBundle(client, scenario.id);
      const normalized = normalizeMake(bundle);
      if (normalized.folder?.id && !normalized.folder.name) {
        normalized.folder.name = folderMap.get(String(normalized.folder.id)) || null;
      }
      const result = await persistNormalized(from, existingIds, normalized, `MAKE ${label}`);
      if (result === "inserted") summary.inserted += 1;
      else summary.updated += 1;
    } catch (err) {
      summary.errors.push({
        platform: "make",
        external_id: scenario?.id ?? null,
        name: scenario?.name ?? null,
        message: safeMessage(err),
      });
    }
  });

  console.log(`Inseridos: ${summary.inserted}`);
  console.log(`Atualizados: ${summary.updated}`);
  console.log(`Erros: ${summary.errors.length}`);
  for (const item of summary.errors) {
    console.log(`  - make/${item.external_id ?? "?"} ${item.name ?? "(sem nome)"}: ${item.message}`);
  }
  console.log("");

  return summary;
}

async function syncN8n(from) {
  const summary = {
    found: 0,
    inserted: 0,
    updated: 0,
    errors: [],
  };

  console.log("=== N8N ===");

  const config = n8nApi.loadConfig();
  const client = n8nApi.createClient(config);
  const existingIds = await fetchExistingExternalIds(from, "n8n");

  console.log("Listando workflows...");
  const workflows = await n8nApi.listAllWorkflows(client, {
    onPage: ({ page, count, total }) => {
      console.log(`  Página ${page}: ${count} workflow(s) (total acumulado ${total})`);
    },
  });

  summary.found = workflows.length;
  console.log(`Encontrados: ${summary.found}`);

  console.log("Mapeando pastas reais do n8n...");
  const folderContext = await loadWorkflowFolderMap(client, workflows);
  console.log(`Pastas no Personal: ${folderContext.folders.length}`);
  console.log(`Workflows com pasta: ${folderContext.folderByWorkflowId.size}`);

  await runWithConcurrency(workflows, N8N_CONCURRENCY, async (listed, index) => {
    const position = index + 1;
    const label = listed?.name || listed?.id || position;
    console.log(`Processando ${position}/${summary.found}`);

    try {
      const workflow = await n8nApi.fetchWorkflow(client, listed.id);
      const withProject = workflow.shared ? workflow : { ...workflow, shared: listed.shared, homeProject: listed.homeProject };
      const normalized = normalizeN8n(withProject, folderContext);
      const result = await persistNormalized(from, existingIds, normalized, `N8N ${label}`);
      if (result === "inserted") summary.inserted += 1;
      else summary.updated += 1;
    } catch (err) {
      summary.errors.push({
        platform: "n8n",
        external_id: listed?.id ?? null,
        name: listed?.name ?? null,
        message: safeMessage(err),
      });
    }
  });

  console.log(`Inseridos: ${summary.inserted}`);
  console.log(`Atualizados: ${summary.updated}`);
  console.log(`Erros: ${summary.errors.length}`);
  for (const item of summary.errors) {
    console.log(`  - n8n/${item.external_id ?? "?"} ${item.name ?? "(sem nome)"}: ${item.message}`);
  }
  console.log("");

  return summary;
}

async function main() {
  requireNode18();

  const { from, supabaseUrl } = createAutomationsClient();

  console.log("Sincronização de automações → Supabase");
  console.log(`URL: ${supabaseUrl}`);
  console.log(`Schema: ${SCHEMA}`);
  console.log(`Tabela: ${TABLE}`);
  console.log("Gemini: não chamado");
  console.log("automation_documentation: não alterada");
  console.log("Autenticação: ***\n");

  let makeSummary = { found: 0, inserted: 0, updated: 0, errors: [] };
  let n8nSummary = { found: 0, inserted: 0, updated: 0, errors: [] };

  try {
    makeSummary = await syncMake(from);
  } catch (err) {
    makeSummary = {
      found: 0,
      inserted: 0,
      updated: 0,
      errors: [
        {
          platform: "make",
          external_id: null,
          name: null,
          message: safeMessage(err),
        },
      ],
    };
    console.log("=== MAKE ===");
    console.log("Falha ao listar ou autenticar. A sincronização do n8n continua.");
    console.log(`Erros: 1`);
    console.log(`  - ${safeMessage(err)}`);
    console.log("");
  }

  try {
    n8nSummary = await syncN8n(from);
  } catch (err) {
    n8nSummary = {
      found: 0,
      inserted: 0,
      updated: 0,
      errors: [
        {
          platform: "n8n",
          external_id: null,
          name: null,
          message: safeMessage(err),
        },
      ],
    };
    console.log("=== N8N ===");
    console.log("Falha ao listar ou autenticar.");
    console.log(`Erros: 1`);
    console.log(`  - ${safeMessage(err)}`);
    console.log("");
  }

  const stats = await fetchDocumentationStats(from);
  const makePersisted = makeSummary.inserted + makeSummary.updated;
  const n8nPersisted = n8nSummary.inserted + n8nSummary.updated;

  console.log("=== RESULTADO FINAL ===");
  console.log("");
  console.log(`Make persistidos: ${makePersisted}`);
  console.log(`n8n persistidos: ${n8nPersisted}`);
  console.log(`Total: ${stats.total}`);
  console.log(`Pending: ${stats.pending}`);
  console.log(`Completed: ${stats.completed}`);
  console.log(`Error: ${stats.error}`);

  const totalErrors = makeSummary.errors.length + n8nSummary.errors.length;
  if (totalErrors > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("\n=== Erro ===");
  console.error(safeMessage(err));
  process.exitCode = 1;
});
