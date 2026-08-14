"use strict";

function shouldKeepAuthorizedUi(event, status, currentUserId, nextUserId) {
  return (
    event === "TOKEN_REFRESHED" &&
    status === "authorized" &&
    Boolean(currentUserId) &&
    currentUserId === nextUserId
  );
}

module.exports = {
  shouldKeepAuthorizedUi,
};
