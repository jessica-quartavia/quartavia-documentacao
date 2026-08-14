#!/usr/bin/env node
"use strict";

/**
 * Teste de integração com a Make API v2.
 * Endpoints oficiais: https://developers.make.com/api-documentation/api-reference/scenarios
 */

const fs = require("fs");
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const {
  MakeApiError,
  ERROR_TYPES,
  redact,
  loadConfig,
  createClient,
  mapScenario,
  listAllScenarios,
  fetchScenarioBundle,
} = require("../src/make/api");

function printSummary(mapped) {
  const active = mapped.filter((item) => item.isActive).length;
  const inactive = mapped.length - active;

  console.log("\n=== Resumo ===");
  console.log(`Total de cenários: ${mapped.length}`);
  console.log(`Ativos: ${active}`);
  console.log(`Inativos: ${inactive}`);
}

function printFirstTen(mapped) {
  const preview = mapped.slice(0, 10);
  console.log("\n=== Primeiros 10 cenários ===");

  if (preview.length === 0) {
    console.log("Nenhum cenário encontrado.");
    return;
  }

  preview.forEach((scenario, index) => {
    console.log(`\n[${index + 1}]`);
    console.log(`  id:        ${scenario.id}`);
    console.log(`  nome:      ${scenario.name ?? "(sem nome)"}`);
    console.log(`  status:    ${scenario.status}`);
    console.log(`  pasta:     ${scenario.folder ?? "(sem pasta)"}`);
    console.log(`  createdAt: ${scenario.createdAt ?? "(não informado)"}`);
    console.log(`  updatedAt: ${scenario.updatedAt ?? "(não informado)"}`);
  });
}

function printError(err, token) {
  const type = err.type || ERROR_TYPES.HTTP_ERROR;
  console.error("\n=== Erro ===");
  console.error(`Tipo: ${type}`);
  console.error(`Mensagem: ${redact(err.message, token)}`);
  if (err.status) console.error(`HTTP: ${err.status}`);
  if (err.code) console.error(`Código Make: ${err.code}`);
  if (err.detail) console.error(`Detalhe: ${redact(String(err.detail), token)}`);
}

async function main() {
  if (typeof fetch !== "function") {
    throw new MakeApiError(
      ERROR_TYPES.CONFIG,
      "Este script requer Node.js 18 ou superior (fetch nativo)."
    );
  }

  const config = loadConfig();
  const client = createClient(config);

  console.log("Make API — teste de integração");
  console.log(`Base URL: ${config.baseUrl}`);
  console.log(
    `Escopo: ${config.scope.key}=${config.scope.value}` +
      (config.teamId && config.organizationId
        ? " (MAKE_ORGANIZATION_ID ignorado: a API não aceita teamId e organizationId juntos)"
        : "")
  );
  console.log("Autenticação: header Authorization: Token ***");
  console.log("\nListando cenários (com paginação)...");

  const scenarios = await listAllScenarios(client, config.scope, {
    onPage: ({ page, count, offset, total }) => {
      console.log(
        `  Página ${page}: ${count} cenário(s) (offset ${offset}, total acumulado ${total})`
      );
    },
  });
  const mapped = scenarios.map(mapScenario);

  printSummary(mapped);
  printFirstTen(mapped);

  if (scenarios.length === 0) {
    console.log("\nNenhum cenário para buscar detalhes. Encerrando.");
    return;
  }

  const first = scenarios[0];
  console.log(`\nBuscando detalhes do primeiro cenário (id ${first.id})...`);

  const bundle = await fetchScenarioBundle(client, first.id, {
    onOptionalError: (pathname, err) => {
      console.error(`  Recurso não obtido (${pathname}): ${redact(err.message, config.token)}`);
    },
  });
  const safeBundle = redact(bundle, config.token);

  const outputDir = path.join(__dirname, "..", "output");
  const outputFile = path.join(outputDir, "make-scenario-example.json");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(outputFile, `${JSON.stringify(safeBundle, null, 2)}\n`, "utf8");

  console.log(`\nResposta completa salva em: output/make-scenario-example.json`);
  console.log("Token não é gravado no arquivo nem impresso no terminal.");
}

main().catch((err) => {
  const token = (process.env.MAKE_API_TOKEN || "").trim();
  printError(err, token);
  process.exitCode = 1;
});
