#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { createRequire } = require("module");
const { parseConnectionLine } = require("../src/documentation/connections");

const OUTPUT_DIR = path.join(__dirname, "..", "output", "pdf-tests");
const webRequire = createRequire(path.join(__dirname, "..", "web", "package.json"));

function fixture(overrides) {
  return {
    platform: "make",
    name: "Agendamentos Closer Pedro",
    displayName: "Agendamentos Closer Pedro",
    active: true,
    folderLabel: "Comercial",
    created_at_source: "2026-01-10T12:00:00.000Z",
    updated_at_source: "2026-08-01T12:00:00.000Z",
    connections: ["Google Sheets", "Make", "Supabase"],
    documentation: {
      summary: "Sincroniza agendamentos do closer.",
      purpose: "Manter a agenda comercial atualizada.",
      trigger_description: "Começa quando uma linha é adicionada na planilha.",
      flow_description: "Conexões principais: Google Sheets → Make → Supabase",
      inputs: ["Nome do lead", "Horário"],
      outputs: ["Evento criado"],
      integrations: ["Google Sheets", "Supabase"],
      observations: ["Não sobrescreve eventos manuais."],
    },
    technical: {
      trigger: { type: "watch-rows", integration: "google-sheets" },
      steps: [{ name: "Buscar linha" }, { name: "Criar evento" }],
      integrations: ["google-sheets", "supabase"],
    },
    ...overrides,
  };
}

const longFlow = Array(12)
  .fill("A automação valida o lead, enriquece dados, cria o card no Bitrix e avisa o Slack.")
  .join(" ");

const cases = [
  {
    id: "make-simples",
    item: fixture({}),
    expectedFile: "make-agendamentos-closer-pedro.pdf",
  },
  {
    id: "n8n-simples",
    item: fixture({
      platform: "n8n",
      name: "Cadastro de clientes",
      displayName: "Cadastro de clientes",
      folderLabel: "CRM",
      connections: parseConnectionLine("Conexões principais: Calendly → n8n → webhook externo"),
      documentation: {
        summary: "Recebe um novo cadastro e grava no CRM.",
        purpose: "Centralizar leads.",
        trigger_description: "Webhook do formulário.",
        flow_description: "Conexões principais: Calendly → n8n → webhook externo",
        inputs: ["E-mail"],
        outputs: ["Cliente criado"],
        integrations: ["Calendly", "webhook externo"],
        observations: ["Usa autenticação do webhook."],
      },
    }),
    expectedFile: "n8n-cadastro-de-clientes.pdf",
  },
  {
    id: "n8n-complexa",
    item: fixture({
      platform: "n8n",
      name: "Orquestração comercial / multi-sistemas",
      displayName: "Orquestração comercial / multi-sistemas",
      connections: ["Typeform", "n8n", "Bitrix24", "Slack"],
      documentation: {
        summary: `${longFlow} O fluxo cobre captação, CRM e comunicação interna.`,
        purpose: "Unificar captação, CRM e alertas do time comercial.",
        trigger_description: "Dispara quando um formulário Typeform é enviado.",
        flow_description: `${longFlow} Conexões principais: Typeform → n8n → Bitrix24 / Slack`,
        inputs: ["Nome", "E-mail", "Telefone", "Origem da campanha", "Produto de interesse"],
        outputs: ["Card no CRM", "Alerta no Slack", "Linha na planilha de controle"],
        integrations: ["Typeform", "Bitrix24", "Slack", "Google Sheets"],
        observations: [
          "Leads duplicados são mesclados pelo e-mail.",
          "Falhas no Slack não bloqueiam a criação do card.",
          "O enriquecimento depende de um serviço interno.",
        ],
      },
      technical: {
        trigger: { type: "webhook", integration: "typeform" },
        steps: Array.from({ length: 18 }, (_, index) => ({ name: `Passo ${index + 1}` })),
        integrations: ["typeform", "bitrix24", "slack", "google-sheets"],
      },
    }),
    expectedFile: "n8n-orquestracao-comercial-multi-sistemas.pdf",
  },
  {
    id: "sem-observations",
    item: fixture({
      name: "Sync simples",
      displayName: "Sync simples",
      documentation: {
        summary: "Copia dados entre sistemas.",
        purpose: "Evitar digitação duplicada.",
        trigger_description: "Agenda diária.",
        flow_description: "Lê a origem e grava o destino.",
        inputs: ["Registro origem"],
        outputs: ["Registro destino"],
        integrations: ["Supabase"],
        observations: [],
      },
      connections: [],
    }),
    expectedFile: "make-sync-simples.pdf",
  },
  {
    id: "varios-io",
    item: fixture({
      name: "Cadastro de clientes",
      displayName: "Cadastro de clientes",
      platform: "n8n",
      documentation: {
        summary: "Captura e distribui dados de onboarding.",
        purpose: "Alimentar CRM e financeiro.",
        trigger_description: "Formulário interno.",
        flow_description: "Conexões principais: Forms → n8n → CRM",
        inputs: ["Nome", "CNPJ", "Endereço", "Contato", "Plano contratado"],
        outputs: ["Cliente no CRM", "Contrato", "Pasta no Drive", "Aviso financeiro"],
        integrations: ["Forms", "CRM", "Drive"],
        observations: ["CNPJ inválido interrompe o fluxo."],
      },
      connections: ["Forms", "n8n", "CRM"],
    }),
    expectedFile: "n8n-cadastro-de-clientes.pdf",
  },
];

function assertSafeModel(model) {
  const blob = JSON.stringify(model);
  assert.doesNotMatch(blob, /undefined/);
  assert.doesNotMatch(blob, /normalized_definition/);
  assert.doesNotMatch(blob, /"eyJ/);
  assert.doesNotMatch(blob, /Bearer /);
  assert.doesNotMatch(blob, /api[_-]?key/i);
  assert.doesNotMatch(blob, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
}

function createPdfElement(model) {
  const { createElement } = webRequire("react");
  const { Document, Page, Text, View, StyleSheet } = webRequire("@react-pdf/renderer");
  const styles = StyleSheet.create({
    page: { padding: 48, fontSize: 10, fontFamily: "Helvetica" },
    title: { fontSize: 18, marginBottom: 12 },
    section: { marginTop: 10 },
    footer: { position: "absolute", bottom: 28, left: 48, right: 48, fontSize: 8 },
  });

  return createElement(
    Document,
    { title: model.title },
    createElement(
      Page,
      { size: "A4", style: styles.page, wrap: true },
      createElement(Text, null, "Documentação de Automação"),
      createElement(Text, { style: styles.title }, model.title),
      ...model.meta.map((item) => createElement(Text, { key: item.label }, `${item.label}: ${item.value}`)),
      ...model.sections.map((section) =>
        createElement(
          View,
          { key: section.title, style: styles.section, wrap: true, minPresenceAhead: 36 },
          createElement(Text, null, section.title),
          section.type === "text"
            ? createElement(Text, null, section.body)
            : createElement(Text, null, (section.items || []).join(section.type === "flow" ? " → " : "\n"))
        )
      ),
      createElement(
        View,
        { style: styles.footer, fixed: true },
        createElement(Text, null, `${model.footer} — Data da exportação: ${model.exportedAtLabel}`)
      )
    )
  );
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function renderPdf(model, dest) {
  const { pdf } = webRequire("@react-pdf/renderer");
  const stream = await pdf(createPdfElement(model)).toBuffer();
  const buffer = await streamToBuffer(stream);
  assert.ok(buffer.slice(0, 4).toString() === "%PDF", `${dest} deve abrir como PDF`);
  fs.writeFileSync(dest, buffer);
  return buffer;
}

async function main() {
  const { buildPdfModel, sanitizePdfFilename } = await import("../src/documentation/pdf-export.mjs");
  assert.strictEqual(sanitizePdfFilename("make", "Agendamentos Closer Pedro"), "make-agendamentos-closer-pedro.pdf");
  assert.strictEqual(sanitizePdfFilename("n8n", "Cadastro de clientes"), "n8n-cadastro-de-clientes.pdf");
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  for (const testCase of cases) {
    const model = buildPdfModel(testCase.item, { now: new Date("2026-08-13T15:00:00.000Z") });
    assert.strictEqual(model.filename, testCase.expectedFile, testCase.id);
    assert.ok(
      model.sections.every(
        (section) => section.title && ((section.body && section.body.length) || (section.items && section.items.length))
      )
    );
    if (testCase.id === "sem-observations") {
      assert.ok(!model.sections.some((section) => section.title === "Informações importantes"));
    }
    if (testCase.id === "varios-io") {
      const inputs = model.sections.find((section) => section.title === "Principais informações utilizadas");
      const outputs = model.sections.find((section) => section.title === "O que ela produz");
      assert.ok(inputs.items.length >= 5);
      assert.ok(outputs.items.length >= 4);
    }
    assertSafeModel(model);
    const dest = path.join(OUTPUT_DIR, `${testCase.id}-${model.filename}`);
    const buffer = await renderPdf(model, dest);
    assert.ok(buffer.length > 800, `${testCase.id} deve gerar um PDF com conteúdo`);
    console.log(`ok ${testCase.id} → ${path.relative(path.join(__dirname, ".."), dest)}`);
  }

  console.log("test:pdf ok");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
