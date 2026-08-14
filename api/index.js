"use strict";

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { createApp } = require("../server/app");
const { restoreVercelApiUrl } = require("./restoreUrl");

const app = createApp();

module.exports = (req, res) => {
  restoreVercelApiUrl(req);
  return app(req, res);
};
