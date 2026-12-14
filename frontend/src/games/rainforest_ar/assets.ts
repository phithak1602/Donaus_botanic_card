import type { PlantContent } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import type { Category, DecoyType, PieceType } from './logic';

export const ASSETS = [IMG.bg_rainforest, IMG.mascot_bua, IMG.cactus, IMG.weed, IMG.rock, IMG.rainleaf, IMG.orchid, IMG.kerri_fruit, IMG.leaf_gold];

/**
 * Pictures of the 4 pieces while staff have uploaded none (ASSETS-STATUS §3 stand-ins; owner, 2026-12-08: "the icons
 * to collect are plain geometric shapes, use real pictures"): joey palm leaf = the big rainforest leaf, Sri Nara banana
 * flower = the orchid, Kerriodoxa fruit = kerri_fruit, golden leaf (Phanera aureifolia) = leaf_gold.
 */
export const PIECE_IMG: Record<PieceType, string> = {
  joey_leaf: IMG.rainleaf,
  banana_flower: IMG.orchid,
  kerri_fruit: IMG.kerri_fruit,
  golden_leaf: IMG.leaf_gold,
};

/** the counters at the bottom (leaf / flower / fruit) show the same pictures */
export const CATEGORY_IMG: Record<Category, string> = { leaf: IMG.rainleaf, flower: IMG.orchid, fruit: IMG.kerri_fruit };

/** Decoys (hard): things that do not belong to the 4 rainforest plants. */
export const DECOY_IMG: Record<DecoyType, string> = { cactus: IMG.cactus, weed: IMG.weed, rock: IMG.rock };

/**
 * Staff can upload cut-out images per piece in card_templates.game_assets (station 8 card). Slots looked up in order:
 * joey_leaf | leaf, banana_flower | flower, kerriodoxa_fruit | fruit, golden_leaf | leaf. None → PIECE_IMG.
 */
const SLOTS: Record<PieceType, string[]> = {
  joey_leaf: ['joey_leaf', 'leaf'],
  banana_flower: ['banana_flower', 'flower'],
  kerri_fruit: ['kerriodoxa_fruit', 'fruit'],
  golden_leaf: ['golden_leaf', 'leaf'],
};

export function pieceImage(plant: PlantContent | undefined, kind: PieceType): string | null {
  const a = plant?.gameAssets;
  if (!a) return null;
  for (const s of SLOTS[kind]) if (typeof a[s] === 'string' && a[s]) return a[s];
  return null;
}
