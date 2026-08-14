"use strict";

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { createApp } = require("./app");

const PORT = Number.parseInt(process.env.API_PORT || "8787", 10) || 8787;

if (require.main === module) {
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`API local em http://127.0.0.1:${PORT}`);
    console.log("Uso interno. Não faça deploy público sem autenticação.");
  });
}

module.exports = { createApp };
