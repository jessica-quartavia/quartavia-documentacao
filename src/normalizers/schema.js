"use strict";

/**
 * Schema interno compartilhado pelos normalizadores Make e n8n.
 * Os dois devem devolver exatamente esta forma.
 */

const SENSITIVE_KEY =
  /password|passwd|secret|token|api[_-]?key|authorization|bearer|private[_-]?key|access[_-]?token|refresh[_-]?token|oauth|client[_-]?secret|cookie|session|__imtconn__|__imthook__/i;

function emptyAutomation() {
  return {
    platform: null,
    external_id: null,
    name: null,
    description: null,
    active: false,
    archived: false,
    folder: {
      id: null,
      name: null,
    },
    created_at: null,
    updated_at: null,
    trigger: {
      type: null,
      integration: null,
      description: null,
      config: {},
    },
    integrations: [],
    steps: [],
    connections: [],
    credentials: [],
    error_handling: [],
    tags: [],
  };
}

function uniqueStrings(values) {
  return [...new Set(values.filter((value) => typeof value === "string" && value.trim()))].sort();
}

function uniqueCredentials(list) {
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const type = item?.type || null;
    const name = item?.name || null;
    const key = `${type}::${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ type, name });
  }
  return result;
}

function isSensitiveKey(key) {
  return typeof key === "string" && SENSITIVE_KEY.test(key);
}

function looksLikeWebhookHost(hostname) {
  return /(^|\.)hook\./i.test(hostname) || /make\.com$/i.test(hostname) && hostname.startsWith("hook.");
}

function looksLikeTokenSegment(segment) {
  if (!segment || segment.length < 16) return false;
  return /^[a-zA-Z0-9_-]+$/.test(segment);
}

function sanitizeParsedUrl(url) {
  const hostname = url.hostname;
  let pathname = url.pathname || "/";

  if (looksLikeWebhookHost(hostname) || /webhook/i.test(pathname)) {
    pathname = "/[webhook]";
  } else {
    pathname = pathname
      .split("/")
      .map((segment) => (looksLikeTokenSegment(segment) ? "[id]" : segment))
      .join("/");
  }

  return `${url.protocol}//${hostname}${pathname === "/" ? "" : pathname}`;
}

function sanitizeUrl(value) {
  if (typeof value !== "string" || !value.trim()) return value;

  return value.replace(/https?:\/\/[^\s"'<>\\]+/gi, (raw) => {
    const cleaned = raw.replace(/[),.;]+$/g, "");
    try {
      const parsed = new URL(cleaned.replace(/^=/, ""));
      return sanitizeParsedUrl(parsed);
    } catch {
      return "[url]";
    }
  });
}

function sanitizeValue(value, key) {
  if (isSensitiveKey(key)) return "[REDACTED]";

  if (typeof value === "string") {
    return sanitizeUrl(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, key));
  }

  if (value && typeof value === "object") {
    const out = {};
    for (const [childKey, childValue] of Object.entries(value)) {
      if (isSensitiveKey(childKey)) continue;
      if (["designer", "expect", "validate", "interface", "samples"].includes(childKey)) continue;
      out[childKey] = sanitizeValue(childValue, childKey);
    }
    return out;
  }

  return value;
}

function compactParameters(parameters) {
  if (!parameters || typeof parameters !== "object") return {};
  const cleaned = sanitizeValue(parameters, null);
  if (!cleaned || typeof cleaned !== "object") return {};

  for (const key of Object.keys(cleaned)) {
    const value = cleaned[key];
    if (value == null || value === "" || (typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0)) {
      delete cleaned[key];
    }
  }
  return cleaned;
}

module.exports = {
  emptyAutomation,
  uniqueStrings,
  uniqueCredentials,
  isSensitiveKey,
  sanitizeUrl,
  sanitizeValue,
  compactParameters,
};
