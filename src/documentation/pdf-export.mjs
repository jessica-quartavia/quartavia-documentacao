function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function asList(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim());
}

function looksLikeSecret(value) {
  const text = String(value || "");
  if (!text) return true;
  if (/(api[_-]?key|secret|password|bearer\s|authorization|token=)/i.test(text)) return true;
  if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./.test(text)) return true;
  return false;
}

function looksLikeTechnicalId(value) {
  const text = String(value || "").trim();
  if (!text) return true;
  if (/^[0-9]+$/.test(text)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return true;
  return false;
}

function sanitizePdfFilename(platform, name) {
  const slug = String(name || "automacao")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const prefix = platform === "n8n" ? "n8n" : "make";
  return `${prefix}-${slug || "automacao"}.pdf`;
}

function formatPdfDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function formatPdfDay(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR").format(date);
}

function technicalSummary(technical) {
  if (!technical || typeof technical !== "object") return [];

  const items = [];
  const trigger = technical.trigger && typeof technical.trigger === "object" ? technical.trigger : null;
  const triggerType = trigger && hasText(trigger.type) ? trigger.type.trim() : "";
  const triggerIntegration = trigger && hasText(trigger.integration) ? trigger.integration.trim() : "";

  if (triggerType && !looksLikeSecret(triggerType) && !looksLikeTechnicalId(triggerType)) {
    items.push(`Tipo de trigger: ${triggerType}`);
  }
  if (triggerIntegration && !looksLikeSecret(triggerIntegration) && !looksLikeTechnicalId(triggerIntegration)) {
    items.push(`Sistema do trigger: ${triggerIntegration}`);
  }
  if (Array.isArray(technical.steps)) {
    items.push(`Quantidade de steps: ${technical.steps.length}`);
  }

  const systems = asList(technical.integrations).filter((item) => !looksLikeSecret(item) && !looksLikeTechnicalId(item));
  if (systems.length) {
    items.push(`Sistemas principais: ${systems.join(", ")}`);
  }

  return items;
}

function pushSection(sections, title, value, type) {
  if (type === "list" || type === "flow") {
    const items = asList(value).filter((item) => !looksLikeSecret(item));
    if (!items.length) return;
    sections.push({ title, type, items });
    return;
  }

  if (!hasText(value) || looksLikeSecret(value)) return;
  sections.push({ title, type: "text", body: value.trim() });
}

function buildPdfModel(item, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const doc = item?.documentation && typeof item.documentation === "object" ? item.documentation : {};
  const title = hasText(item?.displayName) ? item.displayName.trim() : hasText(item?.name) ? item.name.trim() : "Automação";
  const platform = item?.platform === "n8n" ? "n8n" : "make";
  const folder = hasText(item?.folderLabel) ? item.folderLabel.trim() : platform === "n8n" ? "Outros" : "Sem pasta";
  const created = formatPdfDate(item?.created_at_source);
  const updated = formatPdfDate(item?.updated_at_source);
  const connections = asList(item?.connections).filter((itemName) => !looksLikeSecret(itemName));
  const technical = technicalSummary(item?.technical);

  const meta = [
    { label: "Plataforma", value: platform === "n8n" ? "n8n" : "Make" },
    { label: "Status", value: item?.active ? "Ativa" : "Inativa" },
    { label: platform === "n8n" ? "Projeto" : "Pasta", value: folder },
  ];
  if (created) meta.push({ label: "Criada em", value: created });
  if (updated) meta.push({ label: "Última atualização", value: updated });

  const sections = [];
  pushSection(sections, "O que essa automação faz", doc.summary, "text");
  pushSection(sections, "Objetivo", doc.purpose, "text");
  pushSection(sections, "Como ela começa", doc.trigger_description, "text");
  pushSection(sections, "Como funciona", doc.flow_description, "text");
  pushSection(sections, "Conexões principais", connections, "flow");
  pushSection(sections, "Principais informações utilizadas", doc.inputs, "list");
  pushSection(sections, "O que ela produz", doc.outputs, "list");
  pushSection(sections, "Integrações", doc.integrations, "list");
  pushSection(sections, "Informações importantes", doc.observations, "list");
  if (technical.length) {
    sections.push({ title: "Detalhes técnicos", type: "list", items: technical });
  }

  return {
    filename: sanitizePdfFilename(platform, title),
    title,
    meta,
    sections,
    exportedAtLabel: formatPdfDay(now),
    footer: "Documentação gerada pelo sistema interno QuartaVia",
  };
}

function pdfModelContainsUnsafeText(model, needles) {
  const blob = JSON.stringify(model);
  return needles.some((needle) => blob.includes(needle));
}

export {
  asList,
  buildPdfModel,
  formatPdfDay,
  looksLikeSecret,
  sanitizePdfFilename,
  pdfModelContainsUnsafeText,
};
