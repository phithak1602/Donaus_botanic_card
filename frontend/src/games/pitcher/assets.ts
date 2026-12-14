import { IMG } from '@/assets/manifest';
import type { BugKind } from './logic';

export const BUG_IMG: Record<BugKind, string> = {
  ant: IMG.ant,
  fly: IMG.fly,
  bee: IMG.bee,
  bfly_blue: IMG.bfly_blue,
  bfly_yellow: IMG.bfly_yellow,
};

export const ASSETS = [IMG.bg_greenhouse, IMG.pitcher, IMG.sparkle, ...Object.values(BUG_IMG)];
