#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { normalizeMake } = require("../src/normalizers/make");
const { normalizeN8n } = require("../src/normalizers/n8n");

const ROOT = path.join(__dirname, "..");
const OUTPUT = path.join(ROOT, "output");

function readJson(fileName) {
  const filePath = path.join(OUTPUT, fileName);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Arquivo não encontrado: output/${fileName}. Rode npm run test:make e npm run test:n8n antes.`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(fileName, data) {
  fs.mkdirSync(OUTPUT, { recursive: true });
  const filePath = path.join(OUTPUT, fileName);
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function printSummary(label, automation) {
  const trigger = automation.trigger || {};
  console.log(label);
  console.log(`Nome: ${automation.name || "(sem nome)"}`);
  console.log(`Steps: ${automation.steps.length}`);
  console.log(`Integrações: ${automation.integrations.length ? automation.integrations.join(", ") : "(nenhuma)"}`);
  console.log(`Trigger: ${trigger.type || "unknown"}${trigger.integration ? ` (${trigger.integration})` : ""}`);
}

function main() {
  const makeRaw = readJson("make-scenario-example.json");
  const n8nRaw = readJson("n8n-workflow-example.json");

  const makeNormalized = normalizeMake(makeRaw);
  const n8nNormalized = normalizeN8n(n8nRaw);

  writeJson("make-normalized-example.json", makeNormalized);
  writeJson("n8n-normalized-example.json", n8nNormalized);

  printSummary("MAKE", makeNormalized);
  console.log("");
  printSummary("N8N", n8nNormalized);
  console.log("\nSalvos em:");
  console.log("  output/make-normalized-example.json");
  console.log("  output/n8n-normalized-example.json");
}

try {
  main();
} catch (err) {
  console.error("\n=== Erro ===");
  console.error(err.message);
  process.exitCode = 1;
}
