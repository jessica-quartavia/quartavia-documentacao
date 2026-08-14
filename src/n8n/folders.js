"use strict";

const zlib = require("zlib");

const PERSONAL_ALIASES = {
  "marcos cardoso": "Vinicius Cardoso",
  "vinicius cardoso": "Vinicius Cardoso",
  "steffany dutra": "Steffany Dutra",
};

function looksLikeTechnicalId(value) {
  if (value == null) return true;
  const text = String(value).trim();
  if (!text) return true;
  if (/^[0-9]+$/.test(text)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return true;
  if (/^[A-Za-z0-9]{16}$/.test(text)) return true;
  return false;
}

function looksLikeEmailProjectName(value) {
  const text = String(value || "");
  return /<[^>]*@[^>]*>/.test(text) || /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text);
}

function stripPersonIdentifiers(value) {
  if (!value) return "";
  return String(value)
    .replace(/<[^>]*@[^>]*>/g, " ")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function aliasPersonalName(value) {
  const cleaned = stripPersonIdentifiers(value);
  if (!cleaned) return "";
  return PERSONAL_ALIASES[cleaned.toLowerCase()] || cleaned;
}

function workflowProject(workflow) {
  const shared = Array.isArray(workflow?.shared) ? workflow.shared : [];
  const project = workflow?.homeProject || shared[0]?.project || null;
  const id = project?.id || shared[0]?.projectId || null;
  return {
    id: id != null ? String(id) : null,
    name: project?.name || null,
    type: project?.type || null,
  };
}

function homeProjectIdFromWorkflows(workflows) {
  const counts = new Map();
  for (const workflow of workflows || []) {
    const project = workflowProject(workflow);
    if (!project.id) continue;
    if (project.type && project.type !== "personal") continue;
    counts.set(project.id, (counts.get(project.id) || 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [id, count] of counts) {
    if (count > bestCount) {
      best = id;
      bestCount = count;
    }
  }
  return best;
}

function extractFirstJsonObject(text) {
  const start = text.indexOf("{");
  if (start < 0) {
    throw new Error("Pacote n8n sem JSON de manifesto.");
  }

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return JSON.parse(text.slice(start, i + 1));
      }
    }
  }

  throw new Error("Não foi possível ler o manifesto do pacote n8n.");
}

function parsePackageManifest(buffer) {
  const unzipped = zlib.gunzipSync(buffer);
  return extractFirstJsonObject(unzipped.toString("utf8"));
}

function mapWorkflowsFromManifest(manifest) {
  const folders = Array.isArray(manifest?.folders) ? manifest.folders : [];
  const workflows = Array.isArray(manifest?.workflows) ? manifest.workflows : [];
  const byWorkflowId = new Map();

  for (const workflow of workflows) {
    const workflowId = workflow?.id != null ? String(workflow.id) : "";
    const target = String(workflow?.target || "");
    if (!workflowId || !target) continue;

    let best = null;
    for (const folder of folders) {
      const prefix = String(folder?.target || "");
      if (!prefix) continue;
      if (target === prefix || target.startsWith(`${prefix}/`)) {
        if (!best || prefix.length > String(best.target || "").length) {
          best = folder;
        }
      }
    }

    if (!best?.name || looksLikeTechnicalId(best.name) || looksLikeEmailProjectName(best.name)) {
      continue;
    }

    byWorkflowId.set(workflowId, {
      id: best.id != null ? String(best.id) : null,
      name: String(best.name),
    });
  }

  return byWorkflowId;
}

async function listProjectFolders(client, projectId, { take = 100, sortBy = "updatedAt:desc" } = {}) {
  const folders = [];
  let skip = 0;

  for (;;) {
    const body = await client.request(`/projects/${projectId}/folders`, {
      take,
      skip,
      sortBy,
    });
    const page = Array.isArray(body?.data) ? body.data : [];
    folders.push(...page);
    if (page.length < take) break;
    skip += take;
  }

  return folders.map((folder) => ({
    id: folder.id != null ? String(folder.id) : null,
    name: folder.name || null,
    parentFolderId: folder.parentFolderId != null ? String(folder.parentFolderId) : null,
    updatedAt: folder.updatedAt || null,
    workflowCount: folder.workflowCount ?? folder.totalWorkflows ?? null,
  }));
}

async function exportFolderMembership(client, folderIds) {
  const ids = [...new Set((folderIds || []).map((id) => String(id)).filter(Boolean))];
  if (ids.length === 0) return new Map();

  const { buffer } = await client.request(
    "/n8n-packages/export",
    {},
    {
      method: "POST",
      raw: true,
      body: { folderIds: ids },
    }
  );

  return mapWorkflowsFromManifest(parsePackageManifest(buffer));
}

async function loadProjectDisplayNames(client, workflows, homeProjectId) {
  const names = new Map();
  const sampleWorkflowId = new Map();

  for (const workflow of workflows || []) {
    const project = workflowProject(workflow);
    if (!project.id || (homeProjectId && project.id === String(homeProjectId))) continue;
    if (project.name) {
      const display = aliasPersonalName(project.name);
      if (display) names.set(project.id, display);
      continue;
    }
    if (!names.has(project.id) && workflow?.id != null) {
      sampleWorkflowId.set(project.id, String(workflow.id));
    }
  }

  for (const [projectId, workflowId] of sampleWorkflowId) {
    if (names.has(projectId)) continue;
    const raw = await client.request(`/workflows/${workflowId}`);
    const name = raw?.shared?.[0]?.project?.name || raw?.homeProject?.name || null;
    const display = aliasPersonalName(name);
    if (display) names.set(projectId, display);
  }

  return names;
}

async function loadWorkflowFolderMap(client, workflows) {
  const homeProjectId = homeProjectIdFromWorkflows(workflows);
  if (!homeProjectId) {
    return {
      homeProjectId: null,
      folders: [],
      folderByWorkflowId: new Map(),
      projectDisplayNames: new Map(),
    };
  }

  const folders = await listProjectFolders(client, homeProjectId);
  const folderIds = folders.map((folder) => folder.id).filter(Boolean);
  const folderByWorkflowId = await exportFolderMembership(client, folderIds);
  const projectDisplayNames = await loadProjectDisplayNames(client, workflows, homeProjectId);

  return { homeProjectId, folders, folderByWorkflowId, projectDisplayNames };
}

function resolveN8nFolder(workflow, { homeProjectId, folderByWorkflowId, projectDisplayNames } = {}) {
  const parentName =
    workflow?.parentFolder?.name && typeof workflow.parentFolder.name === "string"
      ? workflow.parentFolder.name.trim()
      : "";
  const parentId = workflow?.parentFolderId || workflow?.parentFolder?.id || null;
  if (parentName && !looksLikeTechnicalId(parentName) && !looksLikeEmailProjectName(parentName)) {
    return {
      id: parentId != null ? String(parentId) : null,
      name: parentName,
    };
  }

  const workflowId = workflow?.id != null ? String(workflow.id) : "";
  if (workflowId && folderByWorkflowId?.has(workflowId)) {
    return folderByWorkflowId.get(workflowId);
  }

  const project = workflowProject(workflow);
  if (homeProjectId && project.id && project.id === String(homeProjectId)) {
    return { id: null, name: null };
  }

  const displayName =
    aliasPersonalName(project.name) || projectDisplayNames?.get(project.id) || "";
  if (displayName && !looksLikeTechnicalId(displayName)) {
    return {
      id: project.id,
      name: displayName,
    };
  }

  return { id: null, name: null };
}

module.exports = {
  PERSONAL_ALIASES,
  looksLikeTechnicalId,
  looksLikeEmailProjectName,
  stripPersonIdentifiers,
  aliasPersonalName,
  workflowProject,
  homeProjectIdFromWorkflows,
  parsePackageManifest,
  mapWorkflowsFromManifest,
  listProjectFolders,
  exportFolderMembership,
  loadProjectDisplayNames,
  loadWorkflowFolderMap,
  resolveN8nFolder,
};
