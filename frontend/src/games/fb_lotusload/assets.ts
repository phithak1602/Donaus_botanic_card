import { IMG } from '@/assets/manifest';
import type { ItemKind } from './logic';

// design/screens/FBLotusLoad: bg_pond, lilypad and the load pictures pot, rock, cactus, frog, thanaka, boll_open
// (ASSETS-STATUS §1, real files). Station 10 keeps its plant (บัวกระด้ง), so there are no staff-uploaded slots.
export const ITEM_IMG: Record<ItemKind, string> = { pot: IMG.pot, rock: IMG.rock, cactus: IMG.cactus, frog: IMG.frog, thanaka: IMG.thanaka, boll: IMG.boll_open };
export const ASSETS = [IMG.bg_pond, IMG.lilypad, ...Object.values(ITEM_IMG)];
