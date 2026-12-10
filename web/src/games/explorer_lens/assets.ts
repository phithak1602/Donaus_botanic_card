import type { PlantContent } from '@bcq/shared';
import { IMG } from '@/assets/manifest';

/** Background when there is no camera (Lab, visual test, camera refused): the design's photo. */
export const BG = IMG.bg_start;
export const ASSETS = [IMG.bg_start, IMG.grasstree];

/** Built-in cut-outs (transparent background) by plant id: 3 หญ้าต้น = grasstree (the design's plant). */
const CUTOUT: Record<number, string> = { 3: IMG.grasstree };

/**
 * The virtual plant in the lens. The spot's plant can be changed by staff (docs/05): a cut-out uploaded in the
 * card's game_assets (slot "lens", "plant" or "cutout") wins; else the built-in cut-out; else the card art;
 * else grasstree (ASSETS-STATUS: stand-in until the garden sends cut-outs of เสม็ดขาว / ปรงเขาชะเมา).
 */
export function plantImage(plant: PlantContent | undefined): string {
  const a = plant?.gameAssets;
  for (const k of ['lens', 'plant', 'cutout']) if (a && typeof a[k] === 'string' && a[k]) return a[k];
  if (plant && CUTOUT[plant.plantId]) return CUTOUT[plant.plantId];
  return plant?.art || IMG.grasstree;
}
