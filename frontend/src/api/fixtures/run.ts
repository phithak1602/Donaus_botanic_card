// Fixture: GET /me/runs/:id/summary (RunComplete, ARPhoto) with the design's sample values (RunComplete.dc.html:
// run score 13,750 · #12 today · 1,940 GP = 38 ฿; ARPhoto.dc.html: explorer 10/10 · season 1). Medium run, all 10
// stations passed, +200 "all 10" bonus paid; ATK per station adds up to the run score.
import { DEFAULT_SETTINGS, tierForStep } from '@bcq/shared';
import type { RunSummary, Tier } from '@bcq/shared';
import type { FixtureRoute } from './index';

const NAMES: RunSummary['stations'][number]['name'][] = [
  { th: 'พืชกินแมลง', en: 'Carnivorous Plants', zh: '食虫植物' },
  { th: 'ไม้ใบ', en: 'Foliage Plants', zh: '观叶植物' },
  { th: 'พฤกษศาสตร์พื้นบ้าน', en: 'Ethnobotany', zh: '民族植物' },
  { th: 'พืชสมุนไพร', en: 'Medicinal Plants', zh: '药用植物' },
  { th: 'วงศ์สับปะรด', en: 'Bromeliads', zh: '凤梨科' },
  { th: 'บัว', en: 'Lotuses & Water Lilies', zh: '莲花' },
  { th: 'พืชทนแล้ง', en: 'Arid Plants', zh: '耐旱植物' },
  { th: 'ป่าดิบชื้น', en: 'Tropical Rainforest', zh: '热带雨林' },
  { th: 'กล้วยไม้', en: 'Orchids', zh: '兰花' },
  { th: 'พรรณไม้น้ำและผีเสื้อ', en: 'Aquatic Plant & Butterfly', zh: '水生植物与蝴蝶' },
];
// best step / ATK per station (station 6 = heritage card, no ATK): 9 hero cards = 12,250 + explorer 1,500 = 13,750
const STEPS = [7, 6, 8, 5, 7, 6, 6, 7, 8, 6];
const ATK = [1400, 1250, 1600, 1100, 1450, null, 1300, 1400, 1600, 1150];
const tierOf = (step: number): Tier => tierForStep(step, DEFAULT_SETTINGS.step_to_tier);

function summary(id: number): RunSummary {
  const base = `${location.origin}/api/share/run/${id}`;
  return {
    run: {
      id,
      mode: 'medium',
      status: 'completed',
      play_date: '2026-12-06',
      valid_until: '2026-12-06T10:30:00Z',
      run_score: 13750,
      group_id: null,
      stations_done: 10,
      stations_total: 10,
      completed_at: '2026-12-06T07:42:00Z',
      season_id: 1,
    },
    stations: NAMES.map((name, i) => ({
      station_id: i + 1,
      name,
      passed: true,
      best_step: STEPS[i],
      atk: ATK[i],
      tier: ATK[i] == null ? 'heritage' : tierOf(STEPS[i]),
      plays: 1,
      gp: 20 + Math.floor((ATK[i] ?? 0) / 10),
    })),
    explorer: [
      {
        spot_id: 1,
        code: 'E1',
        name: { th: 'ปาล์มเจ้าเมืองถลาง', en: 'Kerriodoxa palm', zh: '攀牙棕' },
        found_in_run: true,
        best_step: 6,
        atk: 800,
        tier: tierOf(6),
        gp: 40,
      },
      {
        spot_id: 2,
        code: 'E2',
        name: { th: 'พลูช้าง', en: 'Siamese vanilla', zh: '暹罗香荚兰' },
        found_in_run: true,
        best_step: 5,
        atk: 700,
        tier: tierOf(5),
        gp: 35,
      },
      {
        spot_id: 3,
        code: 'E3',
        name: { th: 'ใบบัวกระด้ง', en: 'Giant lily pad', zh: '王莲' },
        found_in_run: false,
        best_step: null,
        atk: null,
        tier: null,
        gp: 0,
      },
    ],
    stations_passed: 10,
    stations_total: 10,
    perfect_stations: 0,
    step_sum: STEPS.reduce((a, b) => a + b, 0),
    total_atk: 13750,
    run_score: 13750,
    run_score_cap: 24000,
    mode: 'medium',
    bonuses: [
      { kind: 'complete_bonus', gp: 200, awarded: true },
      { kind: 'perfect_bonus', gp: 300, awarded: false },
      { kind: 'set_bonus', gp: 100, awarded: false },
    ],
    gp: { total: 1715, by_reason: { checkin: 200, play: 1240, explorer: 75, complete_bonus: 200 } },
    gp_balance: 1940,
    discount_baht: 38,
    rank_today: 12,
    cards_in_run: 12,
    share: { image: `${base}.png`, page: base },
  };
}

export const routes: FixtureRoute[] = [['GET', '/me/runs/:id/summary', (p) => summary(Number(p.id) || 101)]];
