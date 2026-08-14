"use strict";

const {
  emptyAutomation,
  uniqueStrings,
  uniqueCredentials,
  compactParameters,
  sanitizeUrl,
} = require("./schema");
const { resolveN8nFolder } = require("../n8n/folders");

function getWorkflow(raw) {
  return raw?.workflow && typeof raw.workflow === "object" ? raw.workflow : raw || {};
}

function parseNodeType(type) {
  const value = String(type || "");
  const short = value.replace(/^n8n-nodes-base\./, "").replace(/^@n8n\/n8n-nodes-langchain\./, "langchain.");
  return { full: value, short };
}

function isTriggerType(type) {
  const t = String(type || "").toLowerCase();
  return t.includes("trigger") || t.includes("webhook") || t.endsWith(".cron");
}

function integrationFromType(type) {
  const { short } = parseNodeType(type);
  if (!short) return null;
  if (/^httpRequest$/i.test(short)) return "http";
  if (/code|function/i.test(short)) return "code";
  if (/schedule|cron|manual/i.test(short)) return "n8n";
  if (/if$|switch$/i.test(short)) return "n8n";
  return short.replace(/Trigger$/i, "").replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
}

function extractSql(parameters) {
  if (!parameters || typeof parameters !== "object") return null;
  return (
    parameters.sqlQuery ||
    parameters.query ||
    parameters.sql ||
    parameters.additionalFields?.query ||
    null
  );
}

function extractCode(parameters, type) {
  if (!parameters || typeof parameters !== "object") return null;
  const fromParams = parameters.jsCode || parameters.pythonCode || parameters.functionCode || parameters.code || null;
  if (fromParams) return fromParams;
  if (/code|function/i.test(String(type))) {
    return parameters.jsCode || null;
  }
  return null;
}

function extractHttp(parameters) {
  const method = parameters?.method || parameters?.requestMethod || null;
  const rawUrl = parameters?.url || parameters?.uri || null;
  return {
    method: method ? String(method).toUpperCase() : null,
    url: rawUrl ? sanitizeUrl(String(rawUrl).replace(/^=/, "")) : null,
  };
}

function nodeParameters(node) {
  const parameters = { ...(node?.parameters || {}) };
  delete parameters.jsCode;
  delete parameters.pythonCode;
  delete parameters.functionCode;
  delete parameters.code;
  delete parameters.sqlQuery;
  delete parameters.query;
  delete parameters.sql;

  const http = extractHttp(node?.parameters || {});
  const cleaned = compactParameters({
    ...parameters,
    ...(http.method ? { method: http.method } : {}),
    ...(http.url ? { url: http.url } : {}),
  });

  if (cleaned.url) cleaned.url = sanitizeUrl(String(cleaned.url).replace(/^=/, ""));
  if (cleaned.jsonBody && typeof cleaned.jsonBody === "string") {
    cleaned.jsonBody = sanitizeUrl(cleaned.jsonBody);
  }
  return cleaned;
}

function incomingTargets(connections) {
  const targets = new Set();
  if (!connections || typeof connections !== "object") return targets;

  for (const outputs of Object.values(connections)) {
    if (!outputs || typeof outputs !== "object") continue;
    for (const branches of Object.values(outputs)) {
      if (!Array.isArray(branches)) continue;
      for (const links of branches) {
        if (!Array.isArray(links)) continue;
        for (const link of links) {
          if (link?.node) targets.add(link.node);
        }
      }
    }
  }
  return targets;
}

function flattenConnections(connections) {
  const result = [];
  if (!connections || typeof connections !== "object") return result;

  for (const [fromName, outputs] of Object.entries(connections)) {
    if (!outputs || typeof outputs !== "object") continue;
    for (const [channel, branches] of Object.entries(outputs)) {
      if (!Array.isArray(branches)) continue;
      branches.forEach((links, branchIndex) => {
        if (!Array.isArray(links)) return;
        for (const link of links) {
          if (!link?.node) continue;
          const type = channel === "main" ? "main" : channel;
          result.push({
            from: fromName,
            to: link.node,
            type: branchIndex > 0 && channel === "main" ? `main:${branchIndex}` : type,
          });
        }
      });
    }
  }
  return result;
}

function topologicalOrder(nodes, connections) {
  const byName = new Map(nodes.map((node) => [node.name, node]));
  const incoming = new Map(nodes.map((node) => [node.name, 0]));
  const edges = flattenConnections(connections);

  for (const edge of edges) {
    if (incoming.has(edge.to)) incoming.set(edge.to, incoming.get(edge.to) + 1);
  }

  const queue = nodes.filter((node) => incoming.get(node.name) === 0).map((node) => node.name);
  const ordered = [];
  const seen = new Set();

  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    const node = byName.get(name);
    if (node) ordered.push(node);

    for (const edge of edges.filter((item) => item.from === name)) {
      if (!incoming.has(edge.to)) continue;
      incoming.set(edge.to, incoming.get(edge.to) - 1);
      if (incoming.get(edge.to) === 0) queue.push(edge.to);
    }
  }

  for (const node of nodes) {
    if (!seen.has(node.name)) ordered.push(node);
  }
  return ordered;
}

function inferTrigger(nodes, connections, settings) {
  const targets = incomingTargets(connections);
  const triggerNode =
    nodes.find((node) => isTriggerType(node.type)) ||
    nodes.find((node) => node.name && !targets.has(node.name)) ||
    nodes[0] ||
    null;

  if (!triggerNode) {
    return { type: "unknown", integration: null, description: null, config: {} };
  }

  const { short } = parseNodeType(triggerNode.type);
  let type = "unknown";
  if (/schedule|cron/i.test(short)) type = "schedule";
  else if (/webhook/i.test(short)) type = "webhook";
  else if (/manual/i.test(short)) type = "manual";
  else if (/error/i.test(short)) type = "error";
  else if (isTriggerType(triggerNode.type)) type = "trigger";

  const parameters = compactParameters(triggerNode.parameters || {});
  if (settings?.errorWorkflow) parameters.errorWorkflow = settings.errorWorkflow;

  return {
    type,
    integration: integrationFromType(triggerNode.type),
    description: triggerNode.name || short,
    config: parameters,
  };
}

function normalizeN8n(raw, folderContext = {}) {
  const workflow = getWorkflow(raw);
  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  const connectionsMap = workflow.connections && typeof workflow.connections === "object" ? workflow.connections : {};
  const settings = workflow.settings || {};

  const result = emptyAutomation();
  result.platform = "n8n";
  result.external_id = workflow.id != null ? String(workflow.id) : null;
  result.name = workflow.name || null;
  result.description = workflow.description || null;
  result.active = workflow.active === true;
  result.archived = workflow.isArchived === true;
  const folder = resolveN8nFolder(workflow, folderContext);
  result.folder = {
    id: folder.id,
    name: folder.name && String(folder.name) !== String(folder.id || "") ? folder.name : null,
  };
  result.created_at = workflow.createdAt || null;
  result.updated_at = workflow.updatedAt || null;
  result.tags = uniqueStrings((workflow.tags || []).map((tag) => (typeof tag === "string" ? tag : tag?.name)));

  const ordered = topologicalOrder(nodes, connectionsMap);
  const nameToId = new Map(ordered.map((node) => [node.name, node.id || node.name]));

  result.steps = ordered.map((node, index) => {
    const parsed = parseNodeType(node.type);
    return {
      order: index + 1,
      id: String(node.id || node.name),
      name: node.name || parsed.short,
      type: parsed.short,
      integration: integrationFromType(node.type),
      operation: parsed.short,
      parameters: nodeParameters(node),
      code: extractCode(node.parameters, node.type),
      sql: extractSql(node.parameters),
    };
  });

  result.connections = flattenConnections(connectionsMap).map((edge) => ({
    from: String(nameToId.get(edge.from) || edge.from),
    to: String(nameToId.get(edge.to) || edge.to),
    type: edge.type,
  }));

  const credentials = [];
  for (const node of nodes) {
    const list = Array.isArray(node.credentials) ? node.credentials : [];
    for (const cred of list) {
      credentials.push({
        type: cred.credential_type || cred.type || null,
        name: cred.credential_name || cred.name || null,
      });
    }
  }
  result.credentials = uniqueCredentials(credentials);

  result.error_handling = nodes
    .filter((node) => node.onError || node.continueOnFail || node.retryOnFail)
    .map((node) => ({
      source_id: String(node.id || node.name),
      type: node.onError || (node.continueOnFail ? "continueOnFail" : node.retryOnFail ? "retryOnFail" : "settings"),
      description: node.name || null,
      config: compactParameters({
        onError: node.onError || null,
        continueOnFail: node.continueOnFail || null,
        retryOnFail: node.retryOnFail || null,
        maxTries: node.maxTries || null,
        errorWorkflow: settings.errorWorkflow || null,
      }),
    }));

  if (settings.errorWorkflow && !result.error_handling.length) {
    result.error_handling.push({
      source_id: result.external_id,
      type: "errorWorkflow",
      description: "workflow settings",
      config: { errorWorkflow: settings.errorWorkflow },
    });
  }

  result.trigger = inferTrigger(nodes, connectionsMap, settings);
  const fromSteps = result.steps
    .map((step) => step.integration)
    .filter((name) => name && name !== "n8n" && name !== "code");
  const fromCreds = result.credentials
    .map((item) => String(item.type || "").replace(/Api$/i, "").toLowerCase())
    .filter(Boolean);
  result.integrations = uniqueStrings([...fromSteps, ...fromCreds]);

  return result;
}

module.exports = { normalizeN8n };
