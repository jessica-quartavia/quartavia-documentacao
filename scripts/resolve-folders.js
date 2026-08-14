#!/usr/bin/env node
"use strict";

/**
 * Resolve folder_id → folder_name via APIs oficiais.
 * Make: GET /scenarios-folders
 * n8n: pastas reais do projeto Personal via GET /projects/{id}/folders
 *      e associação workflow → pasta via POST /n8n-packages/export.
 * Não altera documentation_status nem automation_documentation.
 */

const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const makeApi = require("../src/make/api");
const n8nApi = require("../src/n8n/api");
const {
  aliasPersonalName,
  loadWorkflowFolderMap,
  looksLikeTechnicalId,
  resolveN8nFolder,
  workflowProject,
} = require("../src/n8n/folders");
const { createAutomationsClient, throwIfError } = require("../src/persistence/automations");

const PAGE_SIZE = 1000;

async function fetchPlatformRows(from, platform) {
  const rows = [];
  let start = 0;

  for (;;) {
    const { data, error } = await from()
      .select("id, platform, external_id, folder_id, folder_name")
      .eq("platform", platform)
      .order("id", { ascending: true })
      .range(start, start + PAGE_SIZE - 1);

    throwIfError(error, `Falha ao listar automações (${platform})`);
    const page = data || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }

  return rows;
}

async function updateFolder(from, platform, id, folderId, folderName) {
  const { error } = await from()
    .update({
      folder_id: folderId,
      folder_name: folderName,
    })
    .eq("id", id)
    .eq("platform", platform);

  throwIfError(error, `Falha ao atualizar pasta ${platform} ${id}`);
}

async function resolveMake(from) {
  const summary = { mapped: 0, updated: 0, missing: 0, errors: [] };

  try {
    const config = makeApi.loadConfig();
    const client = makeApi.createClient(config);
    const folders = await makeApi.listScenarioFolders(client, config.scope);
    summary.mapped = folders.size;

    const rows = await fetchPlatformRows(from, "make");

    for (const row of rows) {
      if (!row.folder_id) continue;
      const name = folders.get(String(row.folder_id)) || null;
      if (!name) {
        summary.missing += 1;
        continue;
      }
      if (row.folder_name === name) continue;

      await updateFolder(from, "make", row.id, row.folder_id, name);
      summary.updated += 1;
    }
  } catch (err) {
    summary.errors.push(err.message || String(err));
  }

  return summary;
}

async function resolveN8n(from) {
  const summary = {
    folders: 0,
    mapped: 0,
    updated: 0,
    personal: 0,
    root: 0,
    errors: [],
  };

  try {
    const config = n8nApi.loadConfig();
    const client = n8nApi.createClient(config);
    const listed = await n8nApi.listAllWorkflows(client);
    const folderContext = await loadWorkflowFolderMap(client, listed);
    const byExternalId = new Map(listed.map((workflow) => [String(workflow.id), workflow]));

    summary.folders = folderContext.folders.length;
    summary.mapped = folderContext.folderByWorkflowId.size;

    const rows = await fetchPlatformRows(from, "n8n");

    for (const row of rows) {
      const workflow = byExternalId.get(String(row.external_id));
      let next = { id: null, name: null };

      if (workflow) {
        next = resolveN8nFolder(workflow, folderContext);
      } else if (folderContext.folderByWorkflowId.has(String(row.external_id))) {
        next = folderContext.folderByWorkflowId.get(String(row.external_id));
      } else if (row.folder_name) {
        const aliased = aliasPersonalName(row.folder_name);
        if (aliased && !looksLikeTechnicalId(aliased)) {
          next = { id: row.folder_id, name: aliased };
        }
      }

      const nextId = next.id || null;
      const nextName = next.name || null;
      if (row.folder_id === nextId && row.folder_name === nextName) continue;

      await updateFolder(from, "n8n", row.id, nextId, nextName);
      summary.updated += 1;

      if (!nextName) summary.root += 1;
      else if (workflow && workflowProject(workflow).id && workflowProject(workflow).id !== folderContext.homeProjectId) {
        summary.personal += 1;
      }
    }
  } catch (err) {
    summary.errors.push(err.message || String(err));
  }

  return summary;
}

async function main() {
  const { from } = createAutomationsClient();

  console.log("Resolução de pastas (folder_id → folder_name)");
  console.log("Make: GET /scenarios-folders");
  console.log("n8n: GET /projects/{id}/folders + POST /n8n-packages/export\n");

  const makeSummary = await resolveMake(from);
  console.log("=== MAKE ===");
  console.log(`Pastas mapeadas: ${makeSummary.mapped}`);
  console.log(`Atualizadas: ${makeSummary.updated}`);
  console.log(`Sem nome na API: ${makeSummary.missing}`);
  if (makeSummary.errors.length) {
    console.log("Erros:");
    for (const message of makeSummary.errors) console.log(`  - ${message}`);
  }
  console.log("");

  const n8nSummary = await resolveN8n(from);
  console.log("=== N8N ===");
  console.log(`Pastas no Personal: ${n8nSummary.folders}`);
  console.log(`Workflows com pasta real: ${n8nSummary.mapped}`);
  console.log(`Atualizadas: ${n8nSummary.updated}`);
  console.log(`Sem pasta (raiz do Personal): ${n8nSummary.root}`);
  console.log(`Projetos pessoais atualizados: ${n8nSummary.personal}`);
  if (n8nSummary.errors.length) {
    console.log("Erros:");
    for (const message of n8nSummary.errors) console.log(`  - ${message}`);
  }
}

main().catch((err) => {
  console.error(err.message || String(err));
  process.exitCode = 1;
});
