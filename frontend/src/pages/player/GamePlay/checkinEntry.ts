export type CheckinEntry = { kind: "play"; token: string } | { kind: "scan" } | { kind: "expired" };

export function enterCheckin(held: string | null, token: string | null, expiresAt: string | null | undefined, now: number): CheckinEntry {
  if (held) return { kind: "play", token: held };
  if (!token) return { kind: "scan" };
  if (expiresAt && Date.parse(expiresAt) <= now) return { kind: "expired" };
  return { kind: "play", token };
}
