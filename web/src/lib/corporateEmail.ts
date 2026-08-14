export const ALLOWED_GOOGLE_DOMAIN = "quartavia.com.br";

export function isAllowedCorporateEmail(email: string | null | undefined): boolean {
  if (!email) return false;

  const normalized = email.trim().toLowerCase();
  const parts = normalized.split("@");

  return parts.length === 2 && parts[0].length > 0 && parts[1] === ALLOWED_GOOGLE_DOMAIN;
}
