import type { AdminStationContent, AdminStationContentSave, GameId, StationImageUploaded } from '@bcq/shared';
import { DEFAULT_SETTINGS } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const HOUSES: [game: GameId, th: string, en: string][] = [
  ['pitcher', 'พืชกินแมลง', 'Carnivorous plants'],
  ['leafseeker', 'เฟิน', 'Ferns'],
  ['cottoncatch', 'ไร่ฝ้าย', 'Cotton field'],
  ['folkswipe', 'พืชพื้นบ้าน', 'Folk plants'],
  ['pipes', 'สับปะรดสี', 'Bromeliads'],
  ['lotuspuzzle', 'บัว', 'Water lilies'],
  ['rootmaze', 'พืชทะเลทราย', 'Desert plants'],
  ['rainforest_ar', 'ป่าดิบชื้น', 'Rainforest'],
  ['pollinator', 'กล้วยไม้', 'Orchids'],
  ['butterfly_ar', 'สวนผีเสื้อ', 'Butterfly garden'],
];

const saved = new Map<number, AdminStationContent>();

function contentOf(id: string): AdminStationContent {
  const no = Number(id);
  const house = HOUSES[no - 1];
  if (!house) throw new ApiError('STATION_NOT_FOUND', 404);
  const [game, th, en] = house;
  return (
    saved.get(no) ?? {
      station_id: no,
      revision: 0,
      updated_at: null,
      game,
      intro: null,
      house_name: { th, en, zh: '' },
      mascot: 'pruk',
      facts: { th: ['', '', ''], en: ['', '', ''], zh: ['', '', ''] },
      season: { id: 1, name_th: 'ฤดูกาลที่ 1', editable: true, has_card: true },
      preview: {
        mode: 'medium',
        params: DEFAULT_SETTINGS.difficulty[game].medium,
        max_atk: 100,
        plays_per_day: DEFAULT_SETTINGS.replays_per_day,
        card_fact: { th: '', en: '', zh: '' },
        fallback_lang: 'en',
      },
    }
  );
}

export const routes: FixtureRoute[] = [
  ['GET', '/admin/stations/:id/content', ({ id }) => contentOf(id)],
  [
    'PUT',
    '/admin/stations/:id/content',
    ({ id }, body: AdminStationContentSave) => {
      const { revision, ...parts } = body;
      const now = contentOf(id);
      if (revision !== now.revision) throw new ApiError('CONTENT_CHANGED', 409);
      const next = { ...now, ...parts, revision: revision + 1, updated_at: new Date().toISOString() };
      saved.set(now.station_id, next);
      return next;
    },
  ],
  ['POST', '/admin/stations/:id/content/images', (): StationImageUploaded => ({ url: IMG.leaf })],
];
