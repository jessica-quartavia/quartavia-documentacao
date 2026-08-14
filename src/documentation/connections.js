"use strict";

function parseConnectionLine(flowDescription) {
  if (typeof flowDescription !== "string" || !flowDescription.trim()) return [];

  const match = flowDescription.match(/conex[oõ]es principais:\s*(.+)/i);
  if (!match) return [];

  return match[1]
    .split(/\s*(?:→|->|=>|\/)\s*/)
    .map((part) => part.replace(/[.\s]+$/g, "").trim())
    .filter((part) => part && !/^https?:/i.test(part) && part.toLowerCase() !== "http");
}

module.exports = {
  parseConnectionLine,
};
