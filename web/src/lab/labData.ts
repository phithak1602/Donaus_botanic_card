// Sample content for Game Lab only (the real game gets this from GET /stations/:id/brief).
import type { CardKind, GameId, PlantContent } from '@bcq/shared';
import { GAME_IDS } from '@bcq/shared';
import { IMG } from '@/assets/manifest';

interface LabStation {
  station: number | null;
  game: GameId;
  fallback: GameId | null;
  kind: CardKind;
  plant: PlantContent;
}

const plant = (plantId: number, name: string, scientific: string, element: PlantContent['element'], art: string | null): PlantContent => ({
  plantId,
  name,
  scientific,
  element,
  art,
  facts: ['ข้อเท็จจริงตัวอย่าง 1', 'ข้อเท็จจริงตัวอย่าง 2', 'ข้อเท็จจริงตัวอย่าง 3'],
  quiz: [
    { q: 'พืชชนิดนี้อยู่สถานีไหน', choices: ['1', '5', '9', '10'], answer: 2 },
    { q: 'ข้อใดเป็นพืชกินแมลง', choices: ['เขนงนายพราน', 'ฝ้าย', 'ถังทอง', 'บัวกระด้ง'], answer: 0 },
  ],
});

export const LAB_STATIONS: LabStation[] = [
  { station: 1, game: 'pitcher', fallback: 'fb_quiz', kind: 'hero', plant: plant(25, 'เขนงนายพราน', 'Nepenthes mirabilis', 'water', null) },
  { station: 2, game: 'leafseeker', fallback: 'fb_spotdiff', kind: 'hero', plant: plant(24, 'หญ้าถอดบ้อง', 'Equisetum diffusum', 'water', null) },
  { station: 3, game: 'cottoncatch', fallback: 'fb_quiz', kind: 'hero', plant: plant(23, 'ฝ้าย', 'Gossypium herbaceum', 'dry', null) },
  { station: 4, game: 'folkswipe', fallback: 'fb_planthome', kind: 'hero', plant: plant(22, 'กระแจะ (ทานาคา)', 'Naringi crenulata', 'forest', null) },
  { station: 5, game: 'pipes', fallback: 'fb_planthome', kind: 'hero', plant: plant(26, 'สับปะรดสี', 'Bromeliaceae', 'forest', null) },
  { station: 6, game: 'lotuspuzzle', fallback: 'fb_quiz', kind: 'heritage', plant: plant(21, 'บัวควีนสิริกิติ์', "Nymphaea 'Queen Sirikit'", null, null) },
  { station: 7, game: 'rootmaze', fallback: 'fb_camwater', kind: 'hero', plant: plant(4, 'ถังทอง', 'Kroenleinia grusonii', 'dry', IMG.card_golden_barrel) },
  { station: 8, game: 'rainforest_ar', fallback: 'fb_rainforest', kind: 'hero', plant: plant(12, 'ปาล์มเจ้าเมืองถลาง', 'Kerriodoxa elegans', 'forest', IMG.card_kerriodoxa_palm) },
  { station: 9, game: 'pollinator', fallback: 'fb_orchidmatch', kind: 'hero', plant: plant(13, 'พลูช้าง', 'Vanilla siamensis', 'forest', IMG.card_vanilla_siamensis) },
  { station: 10, game: 'butterfly_ar', fallback: 'fb_frog', kind: 'hero', plant: plant(16, 'บัวกระด้ง', 'Victoria amazonica', 'water', IMG.card_victoria_lily) },
  { station: null, game: 'explorer_lens', fallback: 'fb_quiz', kind: 'explorer', plant: plant(3, 'หญ้าต้น', 'Xanthorrhoea glauca', 'dry', null) },
];

/** The station a game belongs to (fallback games borrow the first station that uses them). */
export function labStationFor(game: GameId): LabStation {
  const own = LAB_STATIONS.find((s) => s.game === game);
  if (own) return own;
  const host = LAB_STATIONS.find((s) => s.fallback === game) ?? LAB_STATIONS[0];
  return { ...host, game, fallback: null };
}

export const LAB_GAMES = GAME_IDS;
