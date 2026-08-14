"use strict";

const { isAllowedCorporateEmail } = require("./corporateEmail");

function readBearerToken(req) {
  const header = String(req.headers.authorization || "");
  const match = header.match(/^Bearer\s+(\S+)/i);
  return match ? match[1] : "";
}

function createRequireCorporateAuth(getUser) {
  if (typeof getUser !== "function") {
    throw new Error("createRequireCorporateAuth requer getUser(token)");
  }

  return async function requireCorporateAuth(req, res, next) {
    try {
      const token = readBearerToken(req);
      if (!token) {
        res.status(401).json({ error: "Não autenticado" });
        return;
      }

      const result = await getUser(token);
      const user = result?.data?.user || null;
      if (result?.error || !user) {
        res.status(401).json({ error: "Não autenticado" });
        return;
      }

      if (!isAllowedCorporateEmail(user.email)) {
        res.status(403).json({ error: "Domínio não permitido" });
        return;
      }

      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  createRequireCorporateAuth,
  readBearerToken,
};
