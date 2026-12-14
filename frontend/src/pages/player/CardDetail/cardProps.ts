// CardView (API) → PlantCard props, shared by Result, CardDetail (and Collection's tier colours).
import type { CardView, Tier } from '@bcq/shared';
import type { PlantCardProps } from '@/components/PlantCard';
import { cardArt } from '@/assets/manifest';
import { fmtDate } from '@/i18n';

/** Front + back props of an API card (back: traits, significance, status, location, did you know, date, serial). */
export function plantCardProps(c: CardView, earnedLabel?: (date: string) => string): Omit<PlantCardProps, 'width'> {
  const earned = c.earnedAt ? fmtDate(c.earnedAt, { day: 'numeric', month: 'short' }) : null;
  return {
    cardName: c.cardName,
    sci: c.sci,
    status: c.status,
    cites: c.cites,
    station: c.station,
    step: c.step,
    fact: c.fact,
    tier: c.tier,
    atk: c.atk,
    collectOnly: c.atk == null && (c.kind === 'knowledge' || c.kind === 'secret'),
    no: c.no,
    art: c.art ? cardArt(c.art) : null,
    element: c.element,
    back: {
      traits: c.back?.traits,
      significance: c.back?.significance,
      statusText: c.back?.status,
      location: c.back?.location,
      didYouKnow: c.back?.didYouKnow,
      earnedAt: earned ? (earnedLabel ? earnedLabel(earned) : earned) : undefined,
      serial: c.serial,
    },
  };
}

/** Thumbnail frame per tier (Collection.dc.html: rare #5FA8D3, epic gold #E8C95A, legend holo; 04 §2 materials). */
export const TIER_FRAME: Record<Tier, { bg: string; anim?: string }> = {
  seedling: { bg: '#C9A97A' },
  common: { bg: '#7FC8A9' },
  rare: { bg: '#5FA8D3' },
  epic: { bg: '#E8C95A', anim: 'glow 2s ease-in-out infinite' },
  legend: {
    bg: 'linear-gradient(120deg, #E8C95A, #7FC8A9, #8B5FBF, #E8B4C8, #E8C95A)',
    anim: 'holo 3s linear infinite, glow 2s ease-in-out infinite',
  },
  heritage: { bg: 'linear-gradient(120deg, #8B5FBF, #E8C95A, #8B5FBF)', anim: 'holo 3s linear infinite' },
};
