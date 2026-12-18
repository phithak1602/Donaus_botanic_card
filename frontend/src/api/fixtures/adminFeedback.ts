import type {
  AdminFeedbackComment,
  AdminFeedbackComments,
  AdminFeedbackSummary,
  FeedbackFilter,
  GameId,
} from '@bcq/shared';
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
      stations: i % 5 === 4 ? 7 : 10,
      comment: TEXTS[i % TEXTS.length],
      created_at: new Date(nowMs - i * 5_400_000).toISOString(),
    };
  });
};

const DAY_MS = 86_400_000;
const inDays = (days: number) => comments().filter((c) => Date.now() - Date.parse(c.created_at) < days * DAY_MS);

const cursorOf = (r: AdminFeedbackComment) => `${Date.parse(r.created_at)}_${r.run_id}`;

const pick = (rows: AdminFeedbackComment[], f: FeedbackFilter) =>
  f === 'text' ? rows.filter((r) => r.comment) : f === 'low' ? rows.filter((r) => r.stars <= 2) : rows;

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/admin/feedback',
    (_p, _b, query): AdminFeedbackSummary => {
      const days = Number(query.get('days') ?? 7);
      const rows = inDays(days);
      const stars = [1, 2, 3, 4, 5].map((k) => rows.filter((r) => r.stars === k).length);
      const sum = rows.reduce((a, r) => a + r.stars, 0);
      const fav = STATIONS.map(([id, game]) => ({
        station_id: id,
        game,
        n: rows.filter((r) => r.fav_game === game).length,
      }))
        .filter((f) => f.n)
        .sort((a, b) => b.n - a.n);
      return {
        from: zonedDate(new Date(Date.now() - (days - 1) * DAY_MS), ZONE),
        to: zonedDate(new Date(), ZONE),
        reviews: rows.length,
        finished_runs: Math.round(rows.length * 2.4),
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
      const base = inDays(Number(query.get('days') ?? 7));
      const filter = (query.get('filter') ?? 'all') as FeedbackFilter;
      const before = Number((query.get('before') ?? '').split('_')[1] ?? 0);
      const limit = Number(query.get('limit') ?? 20);
      const all = pick(base, filter).filter((r) => !before || r.run_id < before);
      const rows = all.slice(0, limit);
      return {
        rows,
        counts: { all: base.length, text: pick(base, 'text').length, low: pick(base, 'low').length },
        next: all.length > limit ? cursorOf(rows[rows.length - 1]) : null,
      };
    },
  ],
];
