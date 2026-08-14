#!/usr/bin/env node
"use strict";

/**
 * Teste de integração com a n8n Public API v1.
 * Documentação: https://docs.n8n.io/connect/n8n-api/
 * OpenAPI: GET /api/v1/workflows  e  GET /api/v1/workflows/{id}
 */

const fs = require("fs");
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const {
  N8nApiError,
  ERROR_TYPES,
  redact,
  loadConfig,
  createClient,
  folderOrProject,
  tagNames,
  listAllWorkflows,
  buildOutput,
} = require("../src/n8n/api");

function printSummary(workflows) {
  const active = workflows.filter((item) => item.active === true).length;
  const inactive = workflows.length - active;

  console.log("\n=== Resumo ===");
  console.log(`Total de workflows: ${workflows.length}`);
  console.log(`Ativos: ${active}`);
  console.log(`Inativos: ${inactive}`);
}

function printFirstTen(workflows) {
  const preview = workflows.slice(0, 10);
  console.log("\n=== Primeiros 10 workflows ===");

  if (preview.length === 0) {
    console.log("Nenhum workflow encontrado.");
    return;
  }

  preview.forEach((workflow, index) => {
    const tags = tagNames(workflow);
    console.log(`\n[${index + 1}]`);
    console.log(`  id:        ${workflow.id}`);
    console.log(`  name:      ${workflow.name ?? "(sem nome)"}`);
    console.log(`  active:    ${workflow.active === true}`);
    console.log(`  createdAt: ${workflow.createdAt ?? "(não informado)"}`);
    console.log(`  updatedAt: ${workflow.updatedAt ?? "(não informado)"}`);
    console.log(`  pasta/projeto: ${folderOrProject(workflow) ?? "(não informado)"}`);
    console.log(`  tags:      ${tags.length ? tags.join(", ") : "(sem tags)"}`);
  });
}

function printError(err, apiKey) {
  const type = err.type || ERROR_TYPES.HTTP_ERROR;
  console.error("\n=== Erro ===");
  console.error(`Tipo: ${type}`);
  console.error(`Mensagem: ${redact(err.message, apiKey)}`);
  if (err.status) console.error(`HTTP: ${err.status}`);
  if (err.detail) console.error(`Detalhe: ${redact(String(err.detail), apiKey)}`);
}

async function main() {
  if (typeof fetch !== "function") {
    throw new N8nApiError(
      ERROR_TYPES.CONFIG,
      "Este script requer Node.js 18 ou superior (fetch nativo)."
    );
  }

  const config = loadConfig();
  const client = createClient(config);

  console.log("n8n API — teste de integração");
  console.log(`Base URL: ${config.baseUrl}`);
  console.log("Autenticação: header X-N8N-API-KEY: ***");
  console.log("\nListando workflows (paginação por cursor)...");

  const workflows = await listAllWorkflows(client, {
    onPage: ({ page, count, total }) => {
      console.log(`  Página ${page}: ${count} workflow(s) (total acumulado ${total})`);
    },
  });
  printSummary(workflows);
  printFirstTen(workflows);

  if (workflows.length === 0) {
    console.log("\nNenhum workflow para buscar detalhes. Encerrando.");
    return;
  }

  const first = workflows[0];
  console.log(`\nBuscando definição completa do primeiro workflow (id ${first.id})...`);

  let raw;
  try {
    raw = await client.request(`/workflows/${first.id}`);
  } catch (err) {
    printError(err, config.apiKey);
    process.exitCode = 1;
    return;
  }

  const bundle = redact(buildOutput(raw), config.apiKey);
  const outputDir = path.join(__dirname, "..", "output");
  const outputFile = path.join(outputDir, "n8n-workflow-example.json");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(outputFile, `${JSON.stringify(bundle, null, 2)}\n`, "utf8");

  console.log(`\nResposta salva em: output/n8n-workflow-example.json`);
  console.log("API key, senhas, tokens e secrets de credenciais não são gravados nem impressos.");
}

main().catch((err) => {
  const apiKey = (process.env.N8N_API_KEY || "").trim();
  printError(err, apiKey);
  process.exitCode = 1;
});
