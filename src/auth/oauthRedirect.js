"use strict";

function resolveOAuthRedirectTo(origin) {
  const base = String(origin || "").replace(/\/+$/, "");
  if (!base) return "/";
  return `${base}/`;
}

module.exports = {
  resolveOAuthRedirectTo,
};
