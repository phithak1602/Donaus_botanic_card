// Duel card labels shared by DeckBuilder, DuelLobby and DuelHistory (thumbnails, not the full PlantCard template).
import type { TFunction } from 'i18next';
import type { DuelCardView, Element, Lang, Tier } from '@bcq/shared';
import { IMG, cardArt } from '@/assets/manifest';

/** Thumbnail frame per tier as in DeckBuilder.dc.html (legend purple, epic gold, rare blue, common green) and
 *  DuelLobby.dc.html; the borrowed seedling is tan. */
const TIER_COLOR: Record<Tier, string> = {
  seedling: '#C9A97A',
  common: '#6FBF73',
  rare: '#5FA8D3',
  epic: '#E8C95A',
  legend: '#B48BE0',
  heritage: '#B48BE0',
};
export const SEEDLING_FRAME = '#C9B07E';

export const frameOf = (c: Pick<DuelCardView, 'seedling' | 'tier'>) => (c.seedling || !c.tier ? SEEDLING_FRAME : TIER_COLOR[c.tier]);

/** Plant name in the UI language (fallback th); seedlings → "ต้นกล้ายืม". */
export function duelCardName(c: Pick<DuelCardView, 'seedling' | 'name'>, t: TFunction, lang: Lang): string {
  if (c.seedling || !c.name) return t('common_seedling_loan');
  return c.name[lang] || c.name.th || c.name.en || '';
}

/** Art of a duel card; seedlings show the pot. */
export const duelCardImg = (c: Pick<DuelCardView, 'seedling' | 'art'>) => (c.seedling ? IMG.pot : cardArt(c.art));

/** Habitat chip colours (DeckBuilder.dc.html). */
export const ELEMENT_BG: Record<Element, string> = { forest: '#2F7D4A', water: '#2B7FAE', dry: '#C8553D' };
export const ELEMENT_KEY: Record<Element, string> = { forest: 'deckbuilder_forest_n', water: 'deckbuilder_water_n', dry: 'deckbuilder_dry_n' };
