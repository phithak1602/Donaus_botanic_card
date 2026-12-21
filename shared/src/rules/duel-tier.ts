export const DUEL_TIERS = ['seed', 'sprout', 'bush', 'tree', 'king'] as const;
export type DuelTier = (typeof DUEL_TIERS)[number];

export const DUEL_TIER_WINS: readonly number[] = [1, 5, 15, 30, 60];

export interface NextDuelTier {
  tier: DuelTier;
  wins: number;
  left: number;
}

export function duelTierWins(raw: unknown): readonly number[] {
  const wins: unknown = raw && typeof raw === 'object' && 'wins' in raw ? raw.wins : null;
  if (!Array.isArray(wins) || wins.length !== DUEL_TIERS.length) return DUEL_TIER_WINS;
  const steps: unknown[] = wins;
  const out: number[] = [];
  for (const w of steps) {
    if (typeof w !== 'number' || !Number.isInteger(w) || w <= (out.at(-1) ?? 0)) return DUEL_TIER_WINS;
    out.push(w);
  }
  return out;
}

export function duelTierOf(wins: number, min: readonly number[]): DuelTier | null {
  return DUEL_TIERS[min.filter((m) => wins >= m).length - 1] ?? null;
}

export function nextDuelTier(wins: number, min: readonly number[]): NextDuelTier | null {
  const i = min.findIndex((m) => wins < m);
  const tier = DUEL_TIERS[i];
  return tier ? { tier, wins: min[i], left: min[i] - wins } : null;
}
