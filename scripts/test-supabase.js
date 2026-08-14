#!/usr/bin/env node
"use strict";

/**
 * Persiste automações normalizadas em documentacao_quartavia.automations.
 * Não altera automation_documentation.
 */

const fs = require("fs");
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { redact } = require("../src/lib/redact");
const {
  SCHEMA,
  assertNormalizedDefinition,
  mapAutomation,
  createAutomationsClient,
  upsertAutomation,
  throwIfError,
} = require("../src/persistence/automations");

const ROOT = path.join(__dirname, "..");
const OUTPUT = path.join(ROOT, "output");

function readJson(fileName) {
  const filePath = path.join(OUTPUT, fileName);
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `Arquivo não encontrado: output/${fileName}. Rode npm run test:normalizers antes.`
    );
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function printRecord(label, row) {
  console.log(`=== ${label} ===`);
  console.log(`id: ${row.id}`);
  console.log(`external_id: ${row.external_id}`);
  console.log(`name: ${row.name}`);
  console.log(`platform: ${row.platform}`);
  console.log(`active: ${row.active}`);
  console.log(`documentation_status: ${row.documentation_status}`);
  console.log(`created_at_source: ${row.created_at_source ?? "(null)"}`);
  console.log(`updated_at_source: ${row.updated_at_source ?? "(null)"}`);
}

async function main() {
  const makeNormalized = readJson("make-normalized-example.json");
  const n8nNormalized = readJson("n8n-normalized-example.json");

  const makeRow = mapAutomation(makeNormalized);
  const n8nRow = mapAutomation(n8nNormalized);

  assertNormalizedDefinition(makeRow.normalized_definition, "MAKE");
  assertNormalizedDefinition(n8nRow.normalized_definition, "N8N");

  const { from, supabaseUrl } = createAutomationsClient();

  console.log("Supabase — teste de persistência");
  console.log(`URL: ${supabaseUrl}`);
  console.log(`Schema: ${SCHEMA}`);
  console.log("Tabela: automations");
  console.log("Autenticação: ***\n");

  await upsertAutomation(from, makeRow);
  await upsertAutomation(from, n8nRow);

  const { data: saved, error: savedError } = await from()
    .select(
      "id, external_id, name, platform, active, documentation_status, created_at_source, updated_at_source, normalized_definition"
    )
    .or(
      `and(platform.eq.${makeRow.platform},external_id.eq.${makeRow.external_id}),and(platform.eq.${n8nRow.platform},external_id.eq.${n8nRow.external_id})`
    );

  throwIfError(savedError, "Falha ao reler os registros gravados");

  const makeSaved = (saved || []).find((row) => row.platform === "make");
  const n8nSaved = (saved || []).find((row) => row.platform === "n8n");

  if (!makeSaved || !n8nSaved) {
    throw new Error(
      "UPSERT concluiu, mas não foi possível reler os dois registros no schema documentacao_quartavia."
    );
  }

  assertNormalizedDefinition(makeSaved.normalized_definition, "MAKE (Supabase)");
  assertNormalizedDefinition(n8nSaved.normalized_definition, "N8N (Supabase)");

  printRecord("MAKE", makeSaved);
  console.log("");
  printRecord("N8N", n8nSaved);
  console.log("\nnormalized_definition validado para os dois registros.");
  console.log("Tabela automation_documentation não foi alterada.");
}

main().catch((err) => {
  const secret = (process.env.SUPABASE_SERVICE_ANON_KEY || "").trim();
  console.error("\n=== Erro ===");
  console.error(redact(err.message, secret));
  process.exitCode = 1;
});
