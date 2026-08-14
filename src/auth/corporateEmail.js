"use strict";

const ALLOWED_GOOGLE_DOMAIN = "quartavia.com.br";

function isAllowedCorporateEmail(email) {
  if (!email) return false;

  const normalized = String(email).trim().toLowerCase();
  const parts = normalized.split("@");

  return parts.length === 2 && parts[0].length > 0 && parts[1] === ALLOWED_GOOGLE_DOMAIN;
}

module.exports = {
  ALLOWED_GOOGLE_DOMAIN,
  isAllowedCorporateEmail,
};
