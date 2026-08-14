export function shouldKeepAuthorizedUi(
  event: string,
  status: string,
  currentUserId: string | null | undefined,
  nextUserId: string | null | undefined
) {
  return event === "TOKEN_REFRESHED" && status === "authorized" && Boolean(currentUserId) && currentUserId === nextUserId;
}
