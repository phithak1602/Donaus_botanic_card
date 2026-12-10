import { IMG } from '@/assets/manifest';
import { DEFAULT_DECK, type FolkItem } from './logic';

/** Item image: a key of IMG (default deck) or a URL (staff content). */
export const itemImage = (it: FolkItem) => (IMG as Record<string, string>)[it.img] ?? it.img;

export const ASSETS = DEFAULT_DECK.filter((it) => !it.emoji).map(itemImage);
