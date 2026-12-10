import type { PlantContent } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import type { DecoyKind, FbKind } from './logic';

/** counter tiles and hidden pictures (design/screens/FBRainforest: orchid, leaf, boll_closed, bromeliad) */
export const KIND_IMG: Record<FbKind, string> = { flower: IMG.orchid, leaf: IMG.leaf, fruit: IMG.boll_closed, bract: IMG.bromeliad };
/** decoys (hard): things that are not flower / leaf / fruit / bract of the rainforest plants */
export const DECOY_IMG: Record<DecoyKind, string> = { weed: IMG.weed, rock: IMG.rock, cactus: IMG.cactus };

export const ASSETS = [IMG.bg_rainforest, IMG.magnifier, ...Object.values(KIND_IMG), ...Object.values(DECOY_IMG)];

/** Staff-uploaded cut-outs in card_templates.game_assets (slots flower / leaf / fruit / bract) replace the stand-ins. */
export function kindImage(plant: PlantContent | undefined, kind: FbKind): string {
  const v = plant?.gameAssets?.[kind];
  return typeof v === 'string' && v ? v : KIND_IMG[kind];
}
