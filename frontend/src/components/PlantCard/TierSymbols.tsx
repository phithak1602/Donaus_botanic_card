// Rarity symbols ● / ●● / ◆◆◆ / ★★★★ / ✦✦✦✦✦ / ✿ (docs/04 §2) drawn as shapes so they look the same on every device.
import type { Tier } from '@bcq/shared';
import { INK } from './cardAssets';

const SHAPES = {
  dot: <circle cx="18" cy="18" r="17" />,
  diamond: <path d="M18 1 35 18 18 35 1 18Z" />,
  star: <path d="M18 1.5l4.9 10.4 11.3 1.4-8.3 7.8 2.1 11.2L18 26.8 7.9 32.3 10 21.1 1.7 13.3 13 11.9Z" />,
  sparkle: <path d="M18 0C19.5 11 25 16.5 36 18 25 19.5 19.5 25 18 36 16.5 25 11 19.5 0 18 11 16.5 16.5 11 18 0Z" />,
  flower: (
    <path d="M18 13a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0-12a6.5 6.5 0 0 1 6.2 8.6A6.5 6.5 0 1 1 28.7 22a6.5 6.5 0 1 1-10.7 6.9A6.5 6.5 0 1 1 7.3 22a6.5 6.5 0 1 1 4.5-12.4A6.5 6.5 0 0 1 18 1Z" fillRule="evenodd" />
  ),
};
const BY_TIER: Record<Tier, [keyof typeof SHAPES, number]> = {
  seedling: ['dot', 1],
  common: ['dot', 2],
  rare: ['diamond', 3],
  epic: ['star', 4],
  legend: ['sparkle', 5],
  heritage: ['flower', 1],
};

export function TierSymbols({ tier, size = 36, gap = 6, color }: { tier: Tier; size?: number; gap?: number; color?: string }) {
  const [shape, n] = BY_TIER[tier];
  const fill = color ?? (tier === 'heritage' ? INK.heritageSymbol : INK.symbol);
  return (
    <span aria-hidden="true" style={{ display: 'inline-flex', gap }}>
      {Array.from({ length: n }, (_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 36 36" fill={fill}>
          {SHAPES[shape]}
        </svg>
      ))}
    </span>
  );
}
