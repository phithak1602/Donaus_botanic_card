import type { AdminFeedbackComment, AdminFeedbackComments, AdminFeedbackSummary, GameId } from '@bcq/shared';
import { zonedDate } from '@bcq/shared';
import type { FixtureRoute } from './index';

const ZONE = 'Asia/Bangkok';
const NAMES = ['ฟ้าใส', 'ต้นกล้า', 'ใบเตย', 'น้องหมี', 'ภูผา', 'มะลิ', 'TeamLeaf', 'ผึ้งน้อย99', 'ดาวเหนือ', 'ข้าวหอม'];
const STATIONS: [number, GameId][] = [
  [8, 'rainforest_ar'],
  [10, 'butterfly_ar'],
  [3, 'cottoncatch'],
  [5, 'pipes'],
  [1, 'pitcher'],
];
const TEXTS = [
  'สนุกมาก อยากให้มีจุดนั่งพักเพิ่ม',
  'ลูกชอบเกมผีเสื้อที่สุด จะกลับมาอีก',
  null,
  'สถานีที่ 6 กล้องโหลดช้าไปหน่อย',
  null,
  'ป้ายบอกทางชัดเจนดี แต่แดดร้อนช่วงบ่าย',
  'เบอร์ xxx-xxx-1234 ติดต่อกลับได้ครับ',
  null,
];
const STARS = [5, 5, 4, 5, 3, 4, 5, 2, 5, 4, 1, 5];

const comments = (): AdminFeedbackComment[] => {
  const nowMs = Date.now();
  return Array.from({ length: 64 }, (_, i) => {
    const fav = i % 4 === 3 ? null : STATIONS[i % STATIONS.length][1];
    return {
      run_id: 900 - i,
      nickname: NAMES[i % NAMES.length],
      stars: STARS[i % STARS.length],
      fav_game: fav,
      comment: TEXTS[i % TEXTS.length],
      created_at: new Date(nowMs - i * 5_400_000).toISOString(),
    };
  });
};

const DAY_MS = 86_400_000;
const PER_PAGE = 10;
const dayOf = (iso: string) => zonedDate(new Date(iso), ZONE);

function asked(query: URLSearchParams) {
  const to = query.get('to') ?? zonedDate(new Date(), ZONE);
  const from = query.get('from') ?? zonedDate(new Date(Date.now() - 6 * DAY_MS), ZONE);
  const rows = comments().filter((c) => dayOf(c.created_at) >= from && dayOf(c.created_at) <= to);
  return { from, to, rows };
}

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/admin/feedback',
    (_p, _b, query): AdminFeedbackSummary => {
      const { from, to, rows } = asked(query);
      const stars = [1, 2, 3, 4, 5].map((k) => rows.filter((r) => r.stars === k).length);
      const sum = rows.reduce((a, r) => a + r.stars, 0);
      const fav = STATIONS.map(([id, game]) => ({
        station_id: id,
        game,
        n: rows.filter((r) => r.fav_game === game).length,
      }))
        .filter((f) => f.n)
        .sort((a, b) => b.n - a.n)
        .slice(0, 3);
      return {
        from,
        to,
        season_start: '2026-12-01',
        reviews: rows.length,
        finished_runs: Math.round(rows.length * 1.25),
        avg_stars: rows.length ? Math.round((sum / rows.length) * 10) / 10 : null,
        stars,
        fav,
      };
    },
  ],
  [
    'GET',
    '/admin/feedback/comments',
    (_p, _b, query): AdminFeedbackComments => {
      const stars = Number(query.get('stars') ?? 0);
      const rows = asked(query).rows.filter(
        (r) => (!stars || r.stars === stars) && (query.get('text') !== '1' || r.comment),
      );
      if (query.get('sort') === 'low') rows.sort((a, b) => a.stars - b.stars);
      const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
      const page = Math.min(pages, Number(query.get('page') ?? 1));
      return {
        rows: rows.slice((page - 1) * PER_PAGE, page * PER_PAGE),
        total: rows.length,
        page,
        per_page: PER_PAGE,
      };
    },
  ],
];
