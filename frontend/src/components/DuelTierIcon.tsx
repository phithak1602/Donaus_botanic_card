import type { CSSProperties } from 'react';
import type { DuelTier } from '@bcq/shared';
import { IMG } from '@/assets/manifest';

const ART: Record<DuelTier, { small: string; large: string }> = {
  seed: { small: IMG.rank_seed_s, large: IMG.rank_seed },
  sprout: { small: IMG.rank_sprout_s, large: IMG.rank_sprout },
  bush: { small: IMG.rank_bush_s, large: IMG.rank_bush },
  tree: { small: IMG.rank_tree_s, large: IMG.rank_tree },
  king: { small: IMG.rank_king_s, large: IMG.rank_king },
};

export const DUEL_TIER_NAME: Record<DuelTier, string> = {
  seed: 'duelrank_tier_seed',
  sprout: 'duelrank_tier_sprout',
  bush: 'duelrank_tier_bush',
  tree: 'duelrank_tier_tree',
  king: 'duelrank_tier_king',
};

const SMALL_ART_MAX = 60;

interface DuelTierIconProps {
  tier: DuelTier | null;
  size: number;
  locked?: boolean;
  style?: CSSProperties;
}

export function DuelTierIcon({ tier, size, locked = false, style }: DuelTierIconProps) {
  const box: CSSProperties = { display: 'block', flexShrink: 0, width: size, height: size, ...style };
  if (!tier) return <span aria-hidden="true" style={box} />;
  return (
    <img
      src={size <= SMALL_ART_MAX ? ART[tier].small : ART[tier].large}
      alt=""
      data-tier={tier}
      width={size}
      height={size}
      decoding="async"
      draggable={false}
      style={{ ...box, filter: locked ? 'grayscale(1) brightness(.62)' : undefined }}
    />
  );
}
