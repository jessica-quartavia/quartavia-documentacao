"use strict";

const {
  emptyAutomation,
  uniqueStrings,
  uniqueCredentials,
  compactParameters,
  sanitizeUrl,
} = require("./schema");

function getBlueprint(raw) {
  return raw?.blueprint?.response?.blueprint || raw?.blueprint?.blueprint || raw?.blueprint || {};
}

function parseModule(moduleName) {
  const value = String(moduleName || "");
  const [integration, ...rest] = value.split(":");
  return {
    integration: integration || null,
    operation: rest.join(":") || null,
  };
}

function moduleLabel(mod) {
  return (
    mod?.metadata?.designer?.name ||
    mod?.metadata?.restore?.parameters?.__IMTHOOK__?.label ||
    mod?.metadata?.restore?.parameters?.__IMTCONN__?.label ||
    parseModule(mod?.module).operation ||
    String(mod?.module || mod?.id)
  );
}

function connectionLabel(mod) {
  return mod?.metadata?.restore?.parameters?.__IMTCONN__?.label || null;
}

function connectionType(mod) {
  const param = (mod?.metadata?.parameters || []).find((item) => item?.name === "__IMTCONN__");
  const type = param?.type;
  if (typeof type === "string" && type.startsWith("account:")) {
    return type.slice("account:".length);
  }
  return parseModule(mod?.module).integration;
}

function extractHttp(mod) {
  const mapper = mod?.mapper || {};
  const method = mapper.method || mapper.headers?.method || null;
  const url = mapper.url ? sanitizeUrl(String(mapper.url)) : null;
  return { method, url };
}

function extractCode(mod) {
  const mapper = mod?.mapper || {};
  return mapper.code || mapper.js || mapper.javascript || null;
}

function extractSql(mod) {
  const mapper = mod?.mapper || {};
  return mapper.sql || mapper.query || mapper.sqlQuery || null;
}

function stepParameters(mod) {
  const mapper = { ...(mod?.mapper || {}) };
  const parameters = { ...(mod?.parameters || {}) };
  delete mapper.url;
  delete parameters.__IMTCONN__;
  delete parameters.__IMTHOOK__;

  const http = extractHttp(mod);
  const merged = compactParameters({
    ...parameters,
    ...mapper,
    ...(http.method ? { method: String(http.method).toUpperCase() } : {}),
    ...(http.url ? { url: http.url } : {}),
  });

  delete merged.code;
  delete merged.js;
  delete merged.javascript;
  delete merged.sql;
  delete merged.query;
  delete merged.sqlQuery;
  return merged;
}

function collectMakeCredentials(mod, credentials) {
  const name = connectionLabel(mod);
  const type = connectionType(mod);
  if (name || (type && type !== "builtin" && type !== "http")) {
    if (name) credentials.push({ type, name });
  }
}

function addErrorHandling(mod, errorHandling) {
  const handlers = Array.isArray(mod?.onerror) ? mod.onerror : [];
  for (const handler of handlers) {
    errorHandling.push({
      source_id: String(mod.id),
      type: parseModule(handler.module).operation || handler.module || "onerror",
      description: moduleLabel(handler),
      config: compactParameters({
        ...(handler.mapper || {}),
        ...(handler.parameters || {}),
      }),
    });
  }
}

function walkFlow(flow, steps, connections, credentials, errorHandling, previousId) {
  let prev = previousId ?? null;
  const modules = Array.isArray(flow) ? flow : [];

  for (const mod of modules) {
    if (!mod || mod.id == null) continue;

    const parsed = parseModule(mod.module);
    const http = extractHttp(mod);
    const id = String(mod.id);

    steps.push({
      order: steps.length + 1,
      id,
      name: moduleLabel(mod),
      type: parsed.operation || parsed.integration || "module",
      integration: parsed.integration,
      operation: parsed.operation,
      parameters: stepParameters(mod),
      code: extractCode(mod),
      sql: extractSql(mod),
    });

    if (prev != null) {
      connections.push({ from: String(prev), to: id, type: "main" });
    }

    collectMakeCredentials(mod, credentials);
    addErrorHandling(mod, errorHandling);

    const errorHandlers = Array.isArray(mod.onerror) ? mod.onerror : [];
    for (const handler of errorHandlers) {
      if (handler?.id == null) continue;
      walkFlow([handler], steps, connections, credentials, errorHandling, null);
      connections.push({
        from: id,
        to: String(handler.id),
        type: "error",
      });
    }

    const routes = Array.isArray(mod.routes) ? mod.routes : [];
    for (const route of routes) {
      walkFlow(route?.flow || [], steps, connections, credentials, errorHandling, id);
    }

    prev = routes.length > 0 ? null : id;
  }
}

function inferTrigger(scenario, blueprint, triggers, firstStep) {
  const scheduling = blueprint?.scheduling || scenario?.scheduling || {};
  const integration = firstStep?.integration || null;
  const hookName = triggers?.name || null;

  let type = "unknown";
  if (triggers?.type === "web" || scenario?.hookId || /watch|hook|instant/i.test(firstStep?.operation || "")) {
    type = "webhook";
  } else if (scheduling?.type && !["immediately", "on-demand"].includes(scheduling.type)) {
    type = "schedule";
  } else if (scheduling?.type === "immediately") {
    type = "instant";
  } else if (scheduling?.type === "on-demand") {
    type = "manual";
  }

  return {
    type,
    integration: integration || null,
    description: hookName || firstStep?.name || null,
    config: compactParameters({
      module: firstStep ? `${firstStep.integration}:${firstStep.operation}` : null,
      scheduling,
      hook_name: hookName,
      hook_type: triggers?.typeName || triggers?.type || null,
    }),
  };
}

function normalizeMake(raw) {
  const scenario = raw?.scenario || {};
  const blueprint = getBlueprint(raw);
  const triggers = raw?.triggers || {};
  const iface = raw?.interface?.interface || raw?.interface || {};

  const result = emptyAutomation();
  result.platform = "make";
  result.external_id = scenario.id != null ? String(scenario.id) : null;
  result.name = scenario.name || blueprint.name || null;
  result.description = scenario.description || null;
  result.active = scenario.isActive === true;
  result.archived = scenario.deleted === true;
  result.folder = {
    id: scenario.folderId != null ? String(scenario.folderId) : null,
    name: scenario.folderPath || null,
  };
  result.created_at = scenario.created || blueprint.created || null;
  result.updated_at = scenario.lastEdit || blueprint.last_edit || null;
  result.tags = uniqueStrings((scenario.labels || []).map((label) => label?.name || label));

  const steps = [];
  const connections = [];
  const credentials = [];
  const errorHandling = [];

  walkFlow(blueprint.flow || [], steps, connections, credentials, errorHandling, null);

  result.steps = steps;
  result.connections = connections;
  result.credentials = uniqueCredentials(credentials);
  result.error_handling = errorHandling;
  result.trigger = inferTrigger(scenario, blueprint, triggers, steps[0]);

  if (Array.isArray(iface.input) && iface.input.length) {
    result.trigger.config.inputs = iface.input.map((item) => item?.name || item).filter(Boolean);
  }
  if (Array.isArray(iface.output) && iface.output.length) {
    result.trigger.config.outputs = iface.output.map((item) => item?.name || item).filter(Boolean);
  }

  const fromModules = steps
    .map((step) => step.integration)
    .filter((name) => name && name !== "builtin");
  const fromScenario = Array.isArray(scenario.usedPackages)
    ? scenario.usedPackages.filter((name) => name && name !== "builtin")
    : [];
  result.integrations = uniqueStrings([...fromModules, ...fromScenario]);

  return result;
}

module.exports = { normalizeMake };
