import type { Platform } from "../services/automations";

export const MARKETING_TAG = "Marketing";

export const PERSONAL_PROJECT_ORDER = ["Vinicius Cardoso", "Steffany Dutra"] as const;

const EMAIL_IN_BRACKETS = /<[^>]*@[^>]*>/g;
const BARE_EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

const PERSONAL_ALIASES: Record<string, string> = {
  "marcos cardoso": "Vinicius Cardoso",
  "vinicius cardoso": "Vinicius Cardoso",
  "steffany dutra": "Steffany Dutra",
};

export type PeriodFilter = "all" | "week" | "month" | "quarter" | "year";

export const PERIOD_OPTIONS: Array<{ value: PeriodFilter; label: string }> = [
  { value: "all", label: "Todo o período" },
  { value: "week", label: "Última semana" },
  { value: "month", label: "Último mês" },
  { value: "quarter", label: "Último trimestre" },
  { value: "year", label: "Último ano" },
];

export function stripPersonIdentifiers(value: string | null | undefined) {
  if (!value) return "";
  return value.replace(EMAIL_IN_BRACKETS, " ").replace(BARE_EMAIL, " ").replace(/\s{2,}/g, " ").trim();
}

export function displayName(value: string | null | undefined) {
  return stripPersonIdentifiers(value);
}

function looksLikeTechnicalId(value: string) {
  const text = value.trim();
  if (!text) return true;
  if (/^[0-9]+$/.test(text)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return true;
  if (/^[A-Za-z0-9]{16}$/.test(text)) return true;
  return false;
}

export function folderLabel(folderName: string | null | undefined, platform: Platform) {
  const cleaned = stripPersonIdentifiers(folderName);
  if (!cleaned || looksLikeTechnicalId(cleaned)) {
    return platform === "n8n" ? "Outros" : "Sem pasta";
  }
  return PERSONAL_ALIASES[cleaned.toLowerCase()] || cleaned;
}

export function isFallbackFolder(label: string) {
  return label === "Sem pasta" || label === "Outros";
}

export function isPersonalProject(label: string) {
  const normalized = PERSONAL_ALIASES[label.toLowerCase()] || label;
  return PERSONAL_PROJECT_ORDER.some((name) => name.toLowerCase() === normalized.toLowerCase());
}

export function personalProjectRank(label: string) {
  const normalized = PERSONAL_ALIASES[label.toLowerCase()] || label;
  const index = PERSONAL_PROJECT_ORDER.findIndex((name) => name.toLowerCase() === normalized.toLowerCase());
  return index >= 0 ? index : PERSONAL_PROJECT_ORDER.length;
}

export function matchesPeriod(updatedAtSource: string | null | undefined, period: PeriodFilter, now = new Date()) {
  if (!period || period === "all") return true;
  if (!updatedAtSource) return false;
  const updated = new Date(updatedAtSource);
  if (Number.isNaN(updated.getTime())) return false;

  const start = new Date(now);
  if (period === "week") start.setTime(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  else if (period === "month") start.setMonth(start.getMonth() - 1);
  else if (period === "quarter") start.setMonth(start.getMonth() - 3);
  else start.setFullYear(start.getFullYear() - 1);

  return updated.getTime() >= start.getTime();
}

export function displayTags(platform: Platform, tags: string[] | null | undefined) {
  const next = [...(tags || [])].filter((tag) => typeof tag === "string" && tag.trim());
  if (platform === "make" && !next.some((tag) => tag.toLowerCase() === MARKETING_TAG.toLowerCase())) {
    next.unshift(MARKETING_TAG);
  }
  return next;
}

export function hasDisplayTag(platform: Platform, tags: string[] | null | undefined, tag: string) {
  if (!tag) return true;
  return displayTags(platform, tags).some((item) => item.toLowerCase() === tag.toLowerCase());
}

export function isMarketingFolder(
  platform: Platform,
  _folder: string,
  rows: Array<{ tags?: string[] | null; platform?: Platform }> = []
) {
  if (platform === "make") return true;
  return rows.some((row) =>
    displayTags(row.platform || platform, row.tags).some((tag) => tag.toLowerCase() === MARKETING_TAG.toLowerCase())
  );
}
