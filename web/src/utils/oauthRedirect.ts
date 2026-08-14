export function resolveOAuthRedirectTo(origin: string): string {
  const base = String(origin || "").replace(/\/+$/, "");
  if (!base) return "/";
  return `${base}/`;
}
