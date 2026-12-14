import type { PlantContent } from '@bcq/shared';
import { IMG } from '@/assets/manifest';

/**
 * Card pictures, in deal order (design/screens/FBOrchidMatch: orchid, fern, bromeliad). There is one orchid and one
 * fern picture so far (ASSETS-STATUS §1), so the other pairs use plant pictures that exist as stand-ins.
 * Station 9's plant is changed by staff (docs/05): pictures uploaded in card_templates.game_assets slots
 * pair_1 … pair_10 (transparent cut-outs of orchids / ferns) replace the stand-in of the same position.
 */
export const PAIR_IMG = [IMG.orchid, IMG.fern, IMG.bromeliad, IMG.rainleaf, IMG.leaf, IMG.horsetail, IMG.pitcher, IMG.lilypad, IMG.cactus, IMG.grasstree];
export const SLOTS = PAIR_IMG.map((_, i) => `pair_${i + 1}`);

export const ASSETS = [IMG.cardback, ...PAIR_IMG];

export function faceImage(plant: PlantContent | undefined, face: number): string {
  const v = plant?.gameAssets?.[SLOTS[face]];
  return typeof v === 'string' && v ? v : PAIR_IMG[face % PAIR_IMG.length];
}
