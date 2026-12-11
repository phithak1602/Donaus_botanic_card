import { IMG } from '@/assets/manifest';
import type { ItemKind } from './logic';

export const ITEM_IMG: Record<ItemKind, string> = {
  puff: IMG.boll_open,
  worm: IMG.worm,
  green: IMG.boll_closed,
};

export const ASSETS = [IMG.bg_cottonsoil, IMG.cotton_plant, IMG.basket, IMG.sparkle, ...Object.values(ITEM_IMG)];
