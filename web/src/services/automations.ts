import { authenticatedFetch } from "../lib/authenticatedFetch";

export type Platform = "make" | "n8n";
export type DocumentationStatus = "pending" | "processing" | "completed" | "error";

export type PlatformStats = {
  total: number;
  active: number;
  inactive: number;
  documented: number;
};

export type AutomationStats = {
  total: number;
  documented: number;
  active: number;
  inactive: number;
  make: PlatformStats;
  n8n: PlatformStats;
};

export type AutomationListItem = {
  id: string;
  platform: Platform;
  external_id: string;
  name: string;
  active: boolean;
  archived: boolean;
  folder_id: string | null;
  folder_name: string | null;
  tags: string[];
  documentation_status: DocumentationStatus;
  created_at_source: string | null;
  updated_at_source: string | null;
  created_at: string;
  updated_at: string;
};

export type AutomationDocumentation = {
  summary: string | null;
  purpose: string | null;
  trigger_description: string | null;
  flow_description: string | null;
  inputs: string[];
  outputs: string[];
  integrations: string[];
  observations: string[];
  ai_model: string | null;
  generated_at: string | null;
};

export type AutomationDetail = AutomationListItem & {
  description: string | null;
  documentation_error: string | null;
  source_url: string | null;
  documentation: AutomationDocumentation | null;
  connections: string[];
  technical: {
    trigger: unknown;
    steps: Array<{ order: number | null; name: string | null; type: string | null; integration: string | null }>;
    connections: unknown;
    credentials: Array<{ type: string | null; name: string | null }>;
    integrations: string[];
  } | null;
};

async function request<T>(path: string): Promise<T> {
  const response = await authenticatedFetch(path);
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "Falha ao carregar dados");
  }
  return response.json() as Promise<T>;
}

export function getAutomationStats() {
  return request<AutomationStats>("/api/stats");
}

export function getAutomations(params: { platform?: Platform; q?: string; status?: string; tag?: string } = {}) {
  const search = new URLSearchParams();
  if (params.platform) search.set("platform", params.platform);
  if (params.q) search.set("q", params.q);
  if (params.status && params.status !== "all") search.set("status", params.status);
  if (params.tag) search.set("tag", params.tag);
  const suffix = search.toString() ? `?${search}` : "";
  return request<{ automations: AutomationListItem[] }>(`/api/automations${suffix}`);
}

export function getAutomationsByPlatform(platform: Platform, params: { q?: string; status?: string; tag?: string } = {}) {
  return getAutomations({ ...params, platform });
}

export function getAutomationById(id: string) {
  return request<AutomationDetail>(`/api/automations/${id}`);
}

export type N8nFolder = {
  id: string | null;
  name: string | null;
  parentFolderId: string | null;
  updatedAt: string | null;
  sortIndex: number;
};

export function getN8nFolders() {
  return request<{ projectId: string | null; folders: N8nFolder[] }>("/api/n8n/folders");
}

export function getTags() {
  return request<{ tags: Array<{ name: string; count: number }> }>("/api/tags");
}
