"use strict";

function redact(value, secret) {
  if (!secret || value == null) return value;
  if (typeof value === "string") {
    return value.includes(secret) ? value.split(secret).join("[REDACTED]") : value;
  }
  try {
    return JSON.parse(JSON.stringify(value).split(secret).join("[REDACTED]"));
  } catch {
    return value;
  }
}

function collectSecrets() {
  return [
    process.env.MAKE_API_TOKEN,
    process.env.N8N_API_KEY,
    process.env.SUPABASE_SERVICE_ANON_KEY,
  ]
    .map((value) => (value || "").trim())
    .filter(Boolean);
}

function redactSecrets(value) {
  let current = value;
  for (const secret of collectSecrets()) {
    current = redact(current, secret);
  }
  return current;
}

module.exports = {
  redact,
  collectSecrets,
  redactSecrets,
};
