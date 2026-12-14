import { IMG, cardArt, type ImageName } from '@/assets/manifest';
import type { Habitat, PlantCard } from './logic';
import { DEFAULT_DECK } from './logic';

/** habitat tile pictures (design/screens/FBPlantHome: hab_*.webp) */
export const HABITAT_IMG: Record<Habitat, string> = {
  rainforest: IMG.hab_rainforest,
  desert: IMG.hab_desert,
  wetland: IMG.hab_wetland,
  highland: IMG.hab_highland,
};

/** card picture: a manifest name (default deck) or a staff upload URL (gameItems image / plant art) */
export function cardImage(c: PlantCard): string {
  if (c.img in IMG) return IMG[c.img as ImageName];
  return cardArt(c.img);
}

export const ASSETS = [...Object.values(HABITAT_IMG), ...DEFAULT_DECK.map(cardImage)];
