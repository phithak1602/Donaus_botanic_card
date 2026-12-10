import { IMG } from '@/assets/manifest';
import type { Species } from './logic';

// bfly_orange / bfly_blue / bfly_yellow are real files (ASSETS-STATUS §1). Hard mode needs a 4th species: until the
// garden names the real species of greenhouse 10 (GDD v0.3 open item) and art comes, pink = bfly_blue recoloured into
// its own file bfly_pink.webp (owner, 2026-12-08: "sometimes the colour asked for cannot be found": the CSS filter it
// used before does nothing on an SVG <image> in iPhone Safari, so the pink butterflies flew there as blue ones).
export const ASSETS = [IMG.card_victoria_lily, IMG.mascot_bua, IMG.bfly_orange, IMG.bfly_blue, IMG.bfly_yellow, IMG.bfly_pink];

export const BFLY_IMG: Record<Species, { src: string; filter?: string }> = {
  orange: { src: IMG.bfly_orange },
  blue: { src: IMG.bfly_blue },
  yellow: { src: IMG.bfly_yellow },
  pink: { src: IMG.bfly_pink },
};

/** i18n key of each colour name (orange = the design's key) */
export const COLOR_KEY: Record<Species, string> = {
  orange: 'g10butterfly_orange',
  blue: 'g10butterfly_blue',
  yellow: 'g10butterfly_yellow',
  pink: 'g10butterfly_pink',
};
