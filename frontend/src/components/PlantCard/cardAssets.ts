// Card template assets built by tools/card-frames.mjs from handoff/card-template/ (owner's template).
import type { Element, Tier } from '@bcq/shared';

const base = () => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/assets/card`;
export const frameSrc = (tier: Tier) => `${base()}/frame_${tier}.webp`;
export const habitatSrc = (el: Element) => `${base()}/habitat_${el}.webp`;
export const shineSrc = () => `${base()}/shine_overlay.webp`;

/** Status badge images from the template (height 201 px in the source, drawn 69 px high on the card). */
const BADGES: Record<string, [file: string, w: number]> = {
  LC: ['badge_LC', 279],
  NT: ['badge_NT', 297],
  VU: ['badge_VU', 321],
  EN: ['badge_EN', 291],
  'VU (TH)': ['badge_VU_thai', 651],
  'CITES II': ['badge_CITES_II', 573],
  II: ['badge_CITES_II', 573],
  cultivated: ['badge_cultivated', 549],
  hybrid: ['badge_hybrid', 777],
};
export function badgeFor(code: string | null | undefined): { src: string; w: number } | null {
  if (!code) return null;
  const b = BADGES[code.trim()];
  return b ? { src: `${base()}/${b[0]}.webp`, w: Math.round((b[1] * 69) / 201) } : null;
}

/** Element given as forest|water|dry or the Thai words used by the design (ป่า|น้ำ|แล้ง). */
export function normElement(e: string | null | undefined): Element | null {
  if (!e) return null;
  const m: Record<string, Element> = { forest: 'forest', water: 'water', dry: 'dry', ป่า: 'forest', น้ำ: 'water', แล้ง: 'dry' };
  return m[e] ?? null;
}

export const TIER_LABEL_KEY: Record<Tier, string> = {
  seedling: 'plantcard_seedling',
  common: 'plantcard_green_leaf',
  rare: 'plantcard_bloom',
  epic: 'plantcard_full_bloom',
  legend: 'plantcard_botanic_legend',
  heritage: 'plantcard_royal_tribute',
};

/** Colours sampled from the template's own baked labels (kept identical). */
export const INK = {
  name: '#1B3B2B',
  sci: '#4A5A50',
  fact: '#2A3A30',
  atk: '#B23A1F',
  atkLabel: '#68584F',
  tierName: '#584828',
  symbol: '#C8A020',
  heritageSymbol: '#8858B8',
  heritageLabel: '#683AA0',
  stepText: '#FFE08A',
};

/** Background under the transparent art window when there is no art yet. */
export const ART_BG: Record<Tier, string> = {
  seedling: '#F1EADB',
  common: '#E4EFE3',
  rare: '#E2EEF5',
  epic: '#F6EDCF',
  legend: '#EFE7F5',
  heritage: '#EFE7F5',
};
