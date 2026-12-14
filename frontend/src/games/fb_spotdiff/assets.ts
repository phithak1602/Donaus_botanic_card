import { IMG, type ImageName } from '@/assets/manifest';
import { KIND_IMAGES } from './logic';

/** the picture both frames show (ASSETS-STATUS §3: one picture, the edits are drawn over it) */
export const PICTURE = IMG.bg_spotdiff;

export const spotImage = (name: string) => IMG[name as ImageName] ?? IMG.leaf;

export const ASSETS = [PICTURE, ...new Set(Object.values(KIND_IMAGES).flat().map(spotImage))];
