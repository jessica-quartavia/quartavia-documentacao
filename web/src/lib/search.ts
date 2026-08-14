import type { AutomationListItem, Platform } from "../services/automations";
import {
  displayName,
  displayTags,
  isFallbackFolder,
  isPersonalProject,
  personalProjectRank,
} from "./display";

export const SCORE = {
  FOLDER_EXACT: 100,
  FOLDER_PREFIX: 90,
  FOLDER_CONTAINS: 80,
  FOLDER_TOKENS: 74,
  ITEM_EXACT: 70,
  ITEM_PREFIX: 60,
  ITEM_CONTAINS: 50,
  ITEM_TOKENS: 44,
  TAG: 40,
  OTHER: 30,
  NONE: 0,
} as const;

export function normalizeSearch(value: string | null | undefined) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_./,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function searchTokens(value: string | null | undefined) {
  return normalizeSearch(value).split(" ").filter(Boolean);
}

function fieldScore(raw: string | null | undefined, query: string, weights: {
  exact: number;
  prefix: number;
  contains: number;
  tokens: number;
}) {
  const haystack = normalizeSearch(raw);
  const q = normalizeSearch(query);
  if (!q || !haystack) return SCORE.NONE;
  if (haystack === q) return weights.exact;
  if (haystack.startsWith(q)) return weights.prefix;
  if (haystack.includes(q)) return weights.contains;
  const tokens = searchTokens(q);
  if (tokens.length > 1 && tokens.every((token) => haystack.includes(token))) {
    return weights.tokens;
  }
  return SCORE.NONE;
}

export function folderSearchScore(folder: string, query: string) {
  return fieldScore(folder, query, {
    exact: SCORE.FOLDER_EXACT,
    prefix: SCORE.FOLDER_PREFIX,
    contains: SCORE.FOLDER_CONTAINS,
    tokens: SCORE.FOLDER_TOKENS,
  });
}

export function itemSearchScore(item: AutomationListItem, _folder: string, query: string) {
  const name = displayName(item.name) || item.name;
  const nameScore = fieldScore(name, query, {
    exact: SCORE.ITEM_EXACT,
    prefix: SCORE.ITEM_PREFIX,
    contains: SCORE.ITEM_CONTAINS,
    tokens: SCORE.ITEM_TOKENS,
  });

  const tags = displayTags(item.platform, item.tags);
  const tagScore = tags.some((tag) =>
    fieldScore(tag, query, {
      exact: SCORE.TAG,
      prefix: SCORE.TAG,
      contains: SCORE.TAG,
      tokens: SCORE.TAG,
    }) > 0
  )
    ? SCORE.TAG
    : SCORE.NONE;

  return Math.max(nameScore, tagScore);
}

export function isFolderNameMatch(folder: string, query: string) {
  return folderSearchScore(folder, query) >= SCORE.FOLDER_TOKENS;
}

function latestUpdate(rows: AutomationListItem[]) {
  return rows.reduce((latest, item) => {
    const time = item.updated_at_source ? new Date(item.updated_at_source).getTime() : 0;
    return time > latest ? time : latest;
  }, 0);
}

export type RankedGroup = {
  folder: string;
  rows: AutomationListItem[];
  score: number;
};

export function rankGroups(
  groups: Array<{ folder: string; rows: AutomationListItem[] }>,
  query: string,
  platform: Platform,
  folderOrder: Map<string, number>
): RankedGroup[] {
  const q = normalizeSearch(query);

  const ranked = groups
    .map(({ folder, rows }) => {
      if (!q) {
        return {
          folder,
          rows,
          score: 0,
        };
      }

      const folderScore = folderSearchScore(folder, q);
      const scoredRows = rows.map((item) => ({
        item,
        score: itemSearchScore(item, folder, q),
      }));
      const bestItem = scoredRows.reduce((best, row) => Math.max(best, row.score), 0);
      const score = Math.max(folderScore, bestItem);
      if (score <= SCORE.NONE) return null;

      const visibleRows = isFolderNameMatch(folder, q)
        ? rows
        : scoredRows.filter((row) => row.score > SCORE.NONE).map((row) => row.item);

      const sortedRows = [...visibleRows].sort((a, b) => {
        const aScore = itemSearchScore(a, folder, q);
        const bScore = itemSearchScore(b, folder, q);
        if (aScore !== bScore) return bScore - aScore;
        const aTime = a.updated_at_source ? new Date(a.updated_at_source).getTime() : 0;
        const bTime = b.updated_at_source ? new Date(b.updated_at_source).getTime() : 0;
        if (aTime !== bTime) return bTime - aTime;
        return (a.name || "").localeCompare(b.name || "", "pt-BR");
      });

      return { folder, rows: sortedRows, score };
    })
    .filter((group): group is RankedGroup => Boolean(group));

  return ranked.sort((a, b) => {
    if (q && a.score !== b.score) return b.score - a.score;

    const aPersonal = isPersonalProject(a.folder);
    const bPersonal = isPersonalProject(b.folder);
    if (aPersonal !== bPersonal) return aPersonal ? 1 : -1;

    const aFallback = isFallbackFolder(a.folder);
    const bFallback = isFallbackFolder(b.folder);
    if (aFallback !== bFallback) return aFallback ? 1 : -1;

    if (aPersonal && bPersonal) return personalProjectRank(a.folder) - personalProjectRank(b.folder);

    if (platform === "n8n") {
      const aOrder = folderOrder.has(a.folder) ? folderOrder.get(a.folder)! : Number.MAX_SAFE_INTEGER;
      const bOrder = folderOrder.has(b.folder) ? folderOrder.get(b.folder)! : Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return latestUpdate(b.rows) - latestUpdate(a.rows);
    }

    return a.folder.localeCompare(b.folder, "pt-BR");
  });
}
