#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { isAllowedCorporateEmail } = require("../src/auth/corporateEmail");
const { shouldKeepAuthorizedUi } = require("../src/auth/authEvents");
const { resolveOAuthRedirectTo } = require("../src/auth/oauthRedirect");
const {
  AUTH_ACCESS_CACHE_KEY,
  canHydrateAuthorizedUi,
  clearAuthAccessCache,
  isAuthAccessCacheCompatible,
  readAuthAccessCache,
  writeAuthAccessCache,
} = require("../src/auth/authAccessCache");
const { createApp } = require("../server");

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
    dump() {
      return data;
    },
  };
}

function testDomain() {
  const allowed = ["usuario@quartavia.com.br", "  joao@quartavia.com.br  ", "Maria.Silva@Quartavia.com.br"];
  const denied = [
    "usuario@gmail.com",
    "usuario@evilquartavia.com.br",
    "usuario@quartavia.com.br.evil.com",
    "usuario@quartavia.com",
    "@quartavia.com.br",
    "",
    null,
    undefined,
  ];

  for (const email of allowed) {
    assert.strictEqual(isAllowedCorporateEmail(email), true, `deveria permitir ${email}`);
  }
  for (const email of denied) {
    assert.strictEqual(isAllowedCorporateEmail(email), false, `deveria negar ${email}`);
  }
}

function testFrontendBootstrapSource() {
  const authContext = fs.readFileSync(path.join(__dirname, "../web/src/contexts/AuthContext.tsx"), "utf8");
  const accessGuard = fs.readFileSync(path.join(__dirname, "../web/src/components/auth/AccessGuard.tsx"), "utf8");
  const supabaseClient = fs.readFileSync(path.join(__dirname, "../web/src/lib/supabase.ts"), "utf8");
  const main = fs.readFileSync(path.join(__dirname, "../web/src/main.tsx"), "utf8");

  assert.match(authContext, /supabase\.auth\.getSession\(\)/);
  assert.match(authContext, /onAuthStateChange/);
  assert.match(accessGuard, /status === "unauthenticated"/);
  assert.match(accessGuard, /status === "misconfigured"/);
  assert.doesNotMatch(accessGuard, /return null/);
  assert.doesNotMatch(supabaseClient, /throw new Error\("Defina VITE/);
  assert.match(main, /lazy\(\(\) => import\("\.\/App"\)\)/);
}

function testOAuthRedirect() {
  assert.strictEqual(resolveOAuthRedirectTo("http://localhost:5173"), "http://localhost:5173/");
  assert.strictEqual(resolveOAuthRedirectTo("http://127.0.0.1:5173/"), "http://127.0.0.1:5173/");
  const source = fs.readFileSync(path.join(__dirname, "../web/src/lib/supabase.ts"), "utf8");
  assert.doesNotMatch(source, /dash-jornada-cliente/);
  assert.match(source, /resolveOAuthRedirectTo\(window\.location\.origin\)/);
}

function testAuthFlowAndCache() {
  const storage = memoryStorage();
  const validSession = { user: { id: "user-1", email: "usuario@quartavia.com.br" } };
  const otherSession = { user: { id: "user-2", email: "usuario@quartavia.com.br" } };
  const invalidSession = { user: { id: "user-1", email: "usuario@gmail.com" } };

  assert.strictEqual(isAllowedCorporateEmail(validSession.user.email), true, "login válido");
  writeAuthAccessCache(storage, {
    userId: validSession.user.id,
    email: validSession.user.email,
    authorized: true,
    checkedAt: Date.now(),
  });
  assert.ok(canHydrateAuthorizedUi(readAuthAccessCache(storage), validSession), "cache compatível");
  assert.strictEqual(isAuthAccessCacheCompatible(readAuthAccessCache(storage), otherSession), false, "cache incompatível por userId");
  assert.strictEqual(canHydrateAuthorizedUi(readAuthAccessCache(storage), invalidSession), false, "cache incompatível por e-mail");

  assert.strictEqual(
    shouldKeepAuthorizedUi("TOKEN_REFRESHED", "authorized", "user-1", "user-1"),
    true,
    "TOKEN_REFRESHED do mesmo usuário"
  );
  assert.strictEqual(
    shouldKeepAuthorizedUi("TOKEN_REFRESHED", "loading", "user-1", "user-1"),
    false,
    "TOKEN_REFRESHED não hidrata se ainda não autorizado"
  );
  assert.strictEqual(
    shouldKeepAuthorizedUi("SIGNED_IN", "authorized", "user-1", "user-1"),
    false
  );

  clearAuthAccessCache(storage);
  assert.strictEqual(readAuthAccessCache(storage), null, "logout limpa cache");
  assert.strictEqual(storage.dump()[AUTH_ACCESS_CACHE_KEY], undefined);
}

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

async function request(baseUrl, pathname, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${pathname}`, { headers });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}

async function testApiAuth() {
  const app = createApp({
    getUser: async (token) => {
      if (token === "corporate-token") {
        return { data: { user: { id: "user-1", email: "usuario@quartavia.com.br" } }, error: null };
      }
      if (token === "invalid-domain-token") {
        return { data: { user: { id: "user-2", email: "usuario@gmail.com" } }, error: null };
      }
      return { data: { user: null }, error: { message: "invalid" } };
    },
  });

  const { server, baseUrl } = await listen(app);
  try {
    const health = await request(baseUrl, "/api/health");
    assert.strictEqual(health.status, 200, "health público");
    assert.strictEqual(health.body.ok, true);

    const missing = await request(baseUrl, "/api/stats");
    assert.strictEqual(missing.status, 401, "API sem Bearer → 401");

    const invalid = await request(baseUrl, "/api/stats", "bad-token");
    assert.strictEqual(invalid.status, 401, "API token inválido → 401");

    const forbidden = await request(baseUrl, "/api/stats", "invalid-domain-token");
    assert.strictEqual(forbidden.status, 403, "API domínio inválido → 403");

    const ok = await request(baseUrl, "/api/stats", "corporate-token");
    assert.strictEqual(ok.status, 200, "API token corporativo → sucesso");
    assert.ok(typeof ok.body.total === "number");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  testDomain();
  testOAuthRedirect();
  testFrontendBootstrapSource();
  testAuthFlowAndCache();
  await testApiAuth();
  console.log("test:auth ok");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
