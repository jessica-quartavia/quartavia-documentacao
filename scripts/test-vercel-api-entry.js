#!/usr/bin/env node
"use strict";

const assert = require("assert");
const http = require("http");
const { restoreVercelApiUrl } = require("../api/restoreUrl");
const { createApp } = require("../server");

function testRestore() {
  const collapsed = { url: "/api?path=automations/abc-uuid", headers: {} };
  restoreVercelApiUrl(collapsed);
  assert.strictEqual(collapsed.url, "/api/automations/abc-uuid");

  const multi = { url: "/api?path=automations&path=abc-uuid&platform=make", headers: {} };
  restoreVercelApiUrl(multi);
  assert.strictEqual(multi.url, "/api/automations/abc-uuid?platform=make");

  const nested = { url: "/api/n8n/folders", headers: {} };
  restoreVercelApiUrl(nested);
  assert.strictEqual(nested.url, "/api/n8n/folders");

  const forwarded = {
    url: "/api",
    headers: { "x-forwarded-uri": "/api/automations/abc-uuid" },
  };
  restoreVercelApiUrl(forwarded);
  assert.strictEqual(forwarded.url, "/api/automations/abc-uuid");
}

function listen(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

async function request(baseUrl, pathname) {
  const response = await fetch(`${baseUrl}${pathname}`);
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body, contentType: response.headers.get("content-type") };
}

async function testCollapsedApiPathsReachExpress() {
  const app = createApp({
    getUser: async () => ({ data: { user: null }, error: { message: "invalid" } }),
  });
  const handler = (req, res) => {
    restoreVercelApiUrl(req);
    return app(req, res);
  };

  const { server, baseUrl } = await listen(handler);
  try {
    const health = await request(baseUrl, "/api/health");
    assert.strictEqual(health.status, 200);

    const list = await request(baseUrl, "/api/automations");
    assert.strictEqual(list.status, 401, "lista sem Bearer continua 401");

    const detailCollapsed = await request(baseUrl, "/api?path=automations/00000000-0000-0000-0000-000000000000");
    assert.strictEqual(detailCollapsed.status, 401, "detalhe colapsado pela rewrite da Vercel deve chegar no Express");
    assert.notStrictEqual(detailCollapsed.status, 404);

    const foldersCollapsed = await request(baseUrl, "/api?path=n8n/folders");
    assert.strictEqual(foldersCollapsed.status, 401, "rota aninhada /api/n8n/folders deve chegar no Express");

    const detailOriginal = await request(baseUrl, "/api/automations/00000000-0000-0000-0000-000000000000");
    assert.strictEqual(detailOriginal.status, 401, "path original do detalhe continua válido localmente");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  testRestore();
  await testCollapsedApiPathsReachExpress();
  console.log("test:vercel-api-entry ok");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
