"use strict";

const AUTH_ACCESS_CACHE_KEY = "quartavia-documentacao:authAccess";
const AUTH_ACCESS_TTL_MS = 60 * 60 * 1000;

function normalizeEmail(email) {
  return String(email || "")
    .trim()
    .toLowerCase();
}

function readAuthAccessCache(storage) {
  if (!storage || typeof storage.getItem !== "function") return null;

  try {
    const raw = storage.getItem(AUTH_ACCESS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.userId !== "string" || !parsed.userId) return null;
    if (typeof parsed.email !== "string") return null;
    if (parsed.authorized !== true) return null;
    if (typeof parsed.checkedAt !== "number") return null;
    return {
      userId: parsed.userId,
      email: parsed.email,
      authorized: true,
      checkedAt: parsed.checkedAt,
    };
  } catch {
    return null;
  }
}

function writeAuthAccessCache(storage, payload) {
  if (!storage || typeof storage.setItem !== "function") return;
  if (!payload || payload.authorized !== true) {
    clearAuthAccessCache(storage);
    return;
  }

  storage.setItem(
    AUTH_ACCESS_CACHE_KEY,
    JSON.stringify({
      userId: payload.userId,
      email: payload.email,
      authorized: true,
      checkedAt: typeof payload.checkedAt === "number" ? payload.checkedAt : Date.now(),
    })
  );
}

function clearAuthAccessCache(storage) {
  if (!storage || typeof storage.removeItem !== "function") return;
  storage.removeItem(AUTH_ACCESS_CACHE_KEY);
}

function isAuthAccessCacheFresh(cache, now = Date.now()) {
  return Boolean(cache && now - cache.checkedAt < AUTH_ACCESS_TTL_MS);
}

function isAuthAccessCacheCompatible(cache, session) {
  if (!cache || !session || !session.user) return false;
  return cache.userId === session.user.id && normalizeEmail(cache.email) === normalizeEmail(session.user.email);
}

function canHydrateAuthorizedUi(cache, session) {
  return isAuthAccessCacheCompatible(cache, session) && cache.authorized === true;
}

module.exports = {
  AUTH_ACCESS_CACHE_KEY,
  AUTH_ACCESS_TTL_MS,
  readAuthAccessCache,
  writeAuthAccessCache,
  clearAuthAccessCache,
  isAuthAccessCacheFresh,
  isAuthAccessCacheCompatible,
  canHydrateAuthorizedUi,
};
