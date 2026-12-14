export const FROM_MATCH_POLL_MS = 2000;
export const FROM_MATCH_WAIT_MS = 30_000;

export type OutcomeRedirect = "play" | "lobby" | null;

export function outcomeRedirect(status: string | undefined, fromMatch: boolean, waitedMs: number): OutcomeRedirect {
  if (status !== "playing") return null;
  if (!fromMatch) return "play";
  return waitedMs >= FROM_MATCH_WAIT_MS ? "lobby" : null;
}
