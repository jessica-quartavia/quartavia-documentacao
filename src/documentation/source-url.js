"use strict";

function stripApiSuffix(raw, suffix) {
  const value = String(raw || "").trim().replace(/\/+$/, "");
  if (!value) return "";
  const escaped = suffix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return value.replace(new RegExp(`${escaped}$`, "i"), "").replace(/\/+$/, "");
}

function makeAppBaseUrl(env = process.env) {
  const explicit = String(env.MAKE_APP_BASE_URL || "").trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  const apiBase = env.MAKE_API_BASE_URL || env.MAKE_BASE_URL;
  return stripApiSuffix(apiBase, "/api/v2");
}

function makeEditorUrl(externalId, env = process.env) {
  const id = String(externalId || "").trim();
  const origin = makeAppBaseUrl(env);
  const teamId = String(env.MAKE_TEAM_ID || "").trim();
  if (!id || !origin || !teamId) return null;
  return `${origin}/${encodeURIComponent(teamId)}/scenarios/${encodeURIComponent(id)}/edit`;
}

function n8nEditorUrl(externalId, n8nBaseUrl) {
  const id = String(externalId || "").trim();
  const origin = stripApiSuffix(n8nBaseUrl, "/api/v1");
  if (!id || !origin) return null;
  return `${origin}/workflow/${encodeURIComponent(id)}`;
}

function editorUrl(platform, externalId, env = process.env) {
  if (platform === "make") return makeEditorUrl(externalId, env);
  if (platform === "n8n") return n8nEditorUrl(externalId, env.N8N_BASE_URL);
  return null;
}

module.exports = {
  makeAppBaseUrl,
  makeEditorUrl,
  n8nEditorUrl,
  editorUrl,
};
