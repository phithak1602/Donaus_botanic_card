// Fixture: the player's own area. Sample values from the designs:
//   Profile.dc.html     stats 2 รอบ · 8/25 การ์ด · 3-1 ดวล, "ทีมใบเตย", runs ★★☆ วันนี้ · ทีม 13,750 / ★☆☆ 20 ธ.ค. 6,900
//   RunHistory.dc.html  3 รอบ · best 19,850 · season #12; วันนี้ ยาก คนเดียว 7/10 12,400 receipt 120 ฿ /
//                       12 พ.ย. ปานกลาง ทีม 10/10 19,850 receipt 100 ฿ / 2 ต.ค. ง่าย โรงเรียน 10/10 13,300 ครูจ่าย
//   Legal.dc.html       ปรับปรุง 1 ธ.ค. 2569
// The two pages show different samples for the same endpoints, so the answer depends on the page path.
import type { LegalDoc, LegalDocId, Me, MyRunItem, MyRunsResponse, MyStats } from '@bcq/shared';
import type { FixtureRoute } from './index';

/** Bangkok date of today − nothing / a past month-day (this year if already passed, else last year). */
function bkkToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
}
function past(month: number, day: number): string {
  const today = bkkToday();
  const y = Number(today.slice(0, 4));
  const md = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return `${md < today.slice(5) ? y : y - 1}-${md}`;
}

const onProfile = () => location.pathname.replace(/\/+$/, '') === '/me';

const run = (
  r: Partial<MyRunItem> & Pick<MyRunItem, 'id' | 'play_date' | 'mode' | 'kind' | 'run_score' | 'stations_done'>,
): MyRunItem => ({
  status: 'completed',
  stations_total: 10,
  group_name: null,
  is_buyer: true,
  order_code: `BCQ-${r.id}`,
  amount_paid: null,
  order_status: 'paid',
  receipt_path: `/me/runs/${r.id}/receipt.pdf`,
  ...r,
});

function runs(): MyRunsResponse {
  if (onProfile())
    return {
      items: [
        run({
          id: 101,
          play_date: bkkToday(),
          mode: 'medium',
          kind: 'team',
          status: 'active',
          run_score: 13750,
          stations_done: 7,
          group_name: 'ทีมใบเตย',
          amount_paid: 300,
        }),
        run({
          id: 88,
          play_date: past(12, 20),
          mode: 'easy',
          kind: 'solo',
          run_score: 6900,
          stations_done: 10,
          amount_paid: 80,
        }),
      ],
    };
  return {
    items: [
      run({
        id: 101,
        play_date: bkkToday(),
        mode: 'hard',
        kind: 'solo',
        status: 'active',
        run_score: 12400,
        stations_done: 7,
        amount_paid: 120,
      }),
      run({
        id: 77,
        play_date: past(11, 12),
        mode: 'medium',
        kind: 'team',
        run_score: 19850,
        stations_done: 10,
        group_name: 'ทีมใบเตย',
        amount_paid: 100,
      }),
      run({
        id: 64,
        play_date: past(10, 2),
        mode: 'easy',
        kind: 'school',
        status: 'expired',
        run_score: 13300,
        stations_done: 10,
        group_name: 'โรงเรียนบ้านสวน',
        is_buyer: false,
        order_code: null,
        amount_paid: null,
        order_status: null,
        receipt_path: null,
      }),
    ],
  };
}

function stats(): MyStats {
  const base: MyStats = {
    runs: 2,
    best_score: 13750,
    season_rank: 12,
    cards: { owned: 8, total: 25 },
    duels: { won: 3, lost: 1, draw: 0 },
    gp_balance: 1940,
    group_name: 'ทีมใบเตย',
  };
  return onProfile() ? base : { ...base, runs: 3, best_score: 19850 };
}

const TITLE: Record<LegalDocId, [string, string, string]> = {
  terms: ['ข้อตกลงการใช้งาน', 'Terms of use', '使用条款'],
  privacy: ['นโยบายความเป็นส่วนตัว (PDPA)', 'Privacy notice (PDPA)', '隐私声明（PDPA）'],
};
const BODY: [string, string, string] = [
  '[ข้อความตัวอย่าง] รอข้อความจากฝ่ายกฎหมาย',
  '[Placeholder] Waiting for the text from the legal team',
  '[占位文本] 等待法务部门提供文本',
];

function legal(doc: string, lang: string | null): LegalDoc {
  const d: LegalDocId = doc === 'privacy' ? 'privacy' : 'terms';
  const l = lang === 'en' || lang === 'zh' ? lang : 'th';
  const i = { th: 0, en: 1, zh: 2 }[l];
  return {
    doc: d,
    lang: l,
    version: '0.0-placeholder',
    effective_date: '2026-12-01',
    title: TITLE[d][i],
    body: BODY[i],
    placeholder: true,
  };
}

export const routes: FixtureRoute[] = [
  ['GET', '/me/runs', () => runs()],
  ['GET', '/me/stats', () => stats()],
  ['GET', '/legal/:doc', (p, _b, q) => legal(p.doc, q.get('lang'))],
  [
    'PATCH',
    '/me',
    (_p, body: Partial<Me>) => ({
      id: 1,
      nickname: body?.nickname ?? 'นักสำรวจใบไม้',
      age_group: 'adult',
      locale: 'th',
      prefs: {},
      phone_masked: '081-xxx-4521',
      gp_balance: 1940,
    }),
  ],
  ['DELETE', '/me', () => ({ ok: true })],
];
