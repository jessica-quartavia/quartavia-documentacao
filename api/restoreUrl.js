"use strict";

function headerValue(value) {
  if (Array.isArray(value)) return headerValue(value[0]);
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function splitUrl(url) {
  const raw = String(url || "/");
  const index = raw.indexOf("?");
  if (index < 0) return { pathname: raw || "/", search: "" };
  return { pathname: raw.slice(0, index) || "/", search: raw.slice(index) };
}

function isNestedApiPath(pathname) {
  return pathname.startsWith("/api/") && pathname !== "/api/";
}

function pathFromQuery(search) {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const parts = params.getAll("path").flatMap((value) =>
    String(value)
      .split("/")
      .flatMap((segment) => segment.split(","))
      .map((segment) => segment.trim())
      .filter(Boolean)
  );
  if (!parts.length) return null;
  params.delete("path");
  const rest = params.toString();
  return `/api/${parts.join("/")}${rest ? `?${rest}` : ""}`;
}

function restoreVercelApiUrl(req) {
  const current = splitUrl(req.url);
  if (isNestedApiPath(current.pathname)) {
    return req;
  }

  const fromQuery = pathFromQuery(current.search);
  if (fromQuery) {
    req.url = fromQuery;
    return req;
  }

  const forwarded = headerValue(req.headers && req.headers["x-forwarded-uri"]);
  if (forwarded) {
    const original = splitUrl(forwarded);
    if (isNestedApiPath(original.pathname)) {
      req.url = forwarded.startsWith("/") ? forwarded : `/${forwarded}`;
    }
  }

  return req;
}

module.exports = { restoreVercelApiUrl };
