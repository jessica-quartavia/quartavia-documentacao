export const AUTH_ACCESS_CACHE_KEY = "quartavia-documentacao:authAccess";
export const AUTH_ACCESS_TTL_MS = 60 * 60 * 1000;

export type AuthAccessCachePayload = {
  userId: string;
  email: string;
  authorized: true;
  checkedAt: number;
};

type SessionLike = {
  user?: {
    id?: string;
    email?: string | null;
  } | null;
} | null;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function normalizeEmail(email: string | null | undefined) {
  return String(email || "")
    .trim()
    .toLowerCase();
}

export function readAuthAccessCache(storage: StorageLike | null = getDefaultStorage()): AuthAccessCachePayload | null {
  if (!storage) return null;

  try {
    const raw = storage.getItem(AUTH_ACCESS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthAccessCachePayload>;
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

export function writeAuthAccessCache(
  payload: AuthAccessCachePayload,
  storage: StorageLike | null = getDefaultStorage()
) {
  if (!storage) return;
  storage.setItem(
    AUTH_ACCESS_CACHE_KEY,
    JSON.stringify({
      userId: payload.userId,
      email: payload.email,
      authorized: true,
      checkedAt: payload.checkedAt,
    })
  );
}

export function clearAuthAccessCache(storage: StorageLike | null = getDefaultStorage()) {
  if (!storage) return;
  storage.removeItem(AUTH_ACCESS_CACHE_KEY);
}

export function isAuthAccessCacheFresh(cache: AuthAccessCachePayload | null, now = Date.now()) {
  return Boolean(cache && now - cache.checkedAt < AUTH_ACCESS_TTL_MS);
}

export function isAuthAccessCacheCompatible(cache: AuthAccessCachePayload | null, session: SessionLike) {
  if (!cache || !session?.user?.id) return false;
  return cache.userId === session.user.id && normalizeEmail(cache.email) === normalizeEmail(session.user.email);
}

export function canHydrateAuthorizedUi(cache: AuthAccessCachePayload | null, session: SessionLike) {
  return isAuthAccessCacheCompatible(cache, session) && cache?.authorized === true;
}
