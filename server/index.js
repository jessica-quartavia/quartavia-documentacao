"use strict";

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const express = require("express");
const { createAutomationsClient, throwIfError } = require("../src/persistence/automations");
const { editorUrl } = require("../src/documentation/source-url");
const { parseConnectionLine } = require("../src/documentation/connections");
const { createRequireCorporateAuth } = require("../src/auth/requireCorporateAuth");

const PORT = Number.parseInt(process.env.API_PORT || "8787", 10) || 8787;
const SCHEMA = "documentacao_quartavia";

function createApp(options = {}) {
  const app = express();
  const { supabase } = createAutomationsClient();
  const getUser =
    typeof options.getUser === "function"
      ? options.getUser
      : (token) => supabase.auth.getUser(token);
  const requireCorporateAuth = createRequireCorporateAuth(getUser);

  const automations = () => supabase.schema(SCHEMA).from("automations");
  const docs = () => supabase.schema(SCHEMA).from("automation_documentation");

  app.use(express.json({ limit: "1mb" }));

  const n8nFolderCache = { expiresAt: 0, payload: null };

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, schema: SCHEMA });
  });

  app.use("/api", requireCorporateAuth);

  app.get("/api/n8n/folders", async (_req, res) => {
    try {
      const now = Date.now();
      if (n8nFolderCache.payload && n8nFolderCache.expiresAt > now) {
        res.json(n8nFolderCache.payload);
        return;
      }

      const n8nApi = require("../src/n8n/api");
      const { homeProjectIdFromWorkflows, listProjectFolders } = require("../src/n8n/folders");
      const config = n8nApi.loadConfig();
      const client = n8nApi.createClient(config);
      const listed = await client.request("/workflows", { limit: 100 });
      const homeProjectId = homeProjectIdFromWorkflows(listed?.data || []);
      const folders = homeProjectId ? await listProjectFolders(client, homeProjectId) : [];
      const payload = {
        projectId: homeProjectId,
        folders: folders.map((folder, index) => ({
          id: folder.id,
          name: folder.name,
          parentFolderId: folder.parentFolderId,
          updatedAt: folder.updatedAt,
          sortIndex: index,
        })),
      };
      n8nFolderCache.payload = payload;
      n8nFolderCache.expiresAt = now + 5 * 60 * 1000;
      res.json(payload);
    } catch (err) {
      console.error(err.message || err);
      res.json({ projectId: null, folders: [] });
    }
  });

  app.get("/api/stats", async (_req, res, next) => {
    try {
      const { data, error } = await automations().select("platform, active, documentation_status");
      throwIfError(error, "Falha ao carregar estatísticas");
      const rows = data || [];

      const emptyPlatform = () => ({
        total: 0,
        active: 0,
        inactive: 0,
        documented: 0,
      });

      const stats = {
        total: rows.length,
        documented: 0,
        active: 0,
        inactive: 0,
        make: emptyPlatform(),
        n8n: emptyPlatform(),
      };

      for (const row of rows) {
        const platform = row.platform === "n8n" ? "n8n" : "make";
        stats[platform].total += 1;
        if (row.active) {
          stats.active += 1;
          stats[platform].active += 1;
        } else {
          stats.inactive += 1;
          stats[platform].inactive += 1;
        }
        if (row.documentation_status === "completed") {
          stats.documented += 1;
          stats[platform].documented += 1;
        }
      }

      res.json(stats);
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/tags", async (_req, res, next) => {
    try {
      const { data, error } = await automations().select("tags");
      throwIfError(error, "Falha ao carregar tags");
      const counts = new Map();
      for (const row of data || []) {
        for (const tag of row.tags || []) {
          if (!tag) continue;
          counts.set(tag, (counts.get(tag) || 0) + 1);
        }
      }
      const tags = [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
      res.json({ tags });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/automations", async (req, res, next) => {
    try {
      const platform = String(req.query.platform || "").trim();
      const q = String(req.query.q || "").trim();
      const status = String(req.query.status || "all").trim();
      const tag = String(req.query.tag || "").trim();

      let query = automations().select(
        "id, platform, external_id, name, active, archived, folder_id, folder_name, tags, documentation_status, created_at_source, updated_at_source, created_at, updated_at"
      );

      if (platform === "make" || platform === "n8n") {
        query = query.eq("platform", platform);
      }
      if (status === "active") query = query.eq("active", true);
      if (status === "inactive") query = query.eq("active", false);
      const marketingOnMake = tag.toLowerCase() === "marketing" && platform === "make";
      if (tag && !marketingOnMake) query = query.contains("tags", [tag]);

      const { data, error } = await query.order("folder_name", { ascending: true, nullsFirst: false }).order("name", { ascending: true });
      throwIfError(error, "Falha ao listar automações");

      let rows = data || [];
      if (q) {
        const needle = q.toLowerCase();
        const safe = q.replace(/[%_,()]/g, " ").trim();
        let docIds = new Set();
        if (safe) {
          const { data: docHits, error: docError } = await docs()
            .select("automation_id")
            .or(
              `summary.ilike.%${safe}%,purpose.ilike.%${safe}%,trigger_description.ilike.%${safe}%,flow_description.ilike.%${safe}%`
            );
          throwIfError(docError, "Falha ao buscar na documentação");
          docIds = new Set((docHits || []).map((row) => row.automation_id));
        }
        rows = rows.filter((row) => {
          const folder = String(row.folder_name || "")
            .replace(/<[^>]*@[^>]*>/g, " ")
            .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, " ");
          const haystack = [
            row.name,
            row.platform,
            folder,
            ...(row.tags || []),
            row.platform === "make" ? "Marketing" : "",
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(needle) || docIds.has(row.id);
        });
      }

      res.json({ automations: rows });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/automations/:id", async (req, res, next) => {
    try {
      const { data: automation, error } = await automations()
        .select(
          "id, platform, external_id, name, description, active, archived, folder_id, folder_name, tags, documentation_status, documentation_error, created_at_source, updated_at_source, created_at, updated_at, normalized_definition"
        )
        .eq("id", req.params.id)
        .maybeSingle();

      throwIfError(error, "Falha ao carregar automação");
      if (!automation) {
        res.status(404).json({ error: "Automação não encontrada" });
        return;
      }

      const { data: documentation, error: docError } = await docs()
        .select(
          "summary, purpose, trigger_description, flow_description, inputs, outputs, integrations, observations, ai_model, generated_at"
        )
        .eq("automation_id", automation.id)
        .maybeSingle();
      throwIfError(docError, "Falha ao carregar documentação");

      const { normalized_definition: normalized, ...safeAutomation } = automation;
      const technical = sanitizeTechnical(normalized);

      res.json({
        ...safeAutomation,
        source_url: editorUrl(automation.platform, automation.external_id),
        documentation: documentation || null,
        connections: parseConnectionLine(documentation?.flow_description),
        technical,
      });
    } catch (err) {
      next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    console.error(err.message || err);
    res.status(500).json({ error: "Falha interna ao consultar automações" });
  });

  return app;
}

function sanitizeTechnical(normalized) {
  if (!normalized || typeof normalized !== "object") return null;

  const steps = Array.isArray(normalized.steps)
    ? normalized.steps.map((step) => ({
        order: step.order ?? null,
        name: step.name ?? null,
        type: step.type ?? step.module ?? null,
        integration: step.integration ?? null,
      }))
    : [];

  return {
    trigger: normalized.trigger || null,
    steps,
    connections: normalized.connections || [],
    credentials: Array.isArray(normalized.credentials)
      ? normalized.credentials.map((item) => ({
          type: item?.type ?? null,
          name: item?.name ?? null,
        }))
      : [],
    integrations: normalized.integrations || [],
  };
}

if (require.main === module) {
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`API local em http://127.0.0.1:${PORT}`);
    console.log("Uso interno. Não faça deploy público sem autenticação.");
  });
}

module.exports = { createApp };
