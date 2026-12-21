// Fixture: AdminReview (/admin/review/…). Sample values from the design (handoff/design/screens/AdminReview.dc.html):
// held scores ผึ้งน้อย99 (1 · ตีแมลงลงหม้อ, 3,690, "สูงกว่า… 3 เท่า", 10:42), TeamLeaf (5 · ต่อท่อน้ำ, 1,580,
// "จบใน 4 วิ", 11:05), ภูผา (9 · ผึ้งผสมเกสร, 2,660, "แตะ 40 ครั้ง/วิ", 11:31) and the reported name xxBadxx
// (3 players, "คำไม่สุภาพ", 09:58). The page shows times only for today's items, so the items are dated today
// (Bangkok). The history lists are made-up samples. State lives for the browser tab.
import type {
  AdminReviewCounts,
  AdminReviewName,
  AdminReviewNameDecision,
  AdminReviewPlay,
  AdminReviewPlayDecision,
  ReviewListStatus,
} from '@bcq/shared';
import { randomNickname, zonedDate, zonedTimeToUtc } from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const ZONE = 'Asia/Bangkok';
const REVIEWER = 'สมหญิง ใจดี';
const today = () => zonedDate(new Date(), ZONE);
const yesterday = () => zonedDate(new Date(Date.now() - 86_400_000), ZONE);
const at = (date: string, time: string) => zonedTimeToUtc(date, time, ZONE).toISOString();

function play(
  id: number,
  nickname: string,
  station: number,
  game: string,
  runScore: number,
  atk: number,
  time: string,
  flags: string[],
  extra: Partial<AdminReviewPlay> = {},
  date = today(),
): AdminReviewPlay {
  return {
    id,
    status: 'pending',
    player: { id: 500 + id, nickname, age_group: 'adult', nickname_status: 'ok' },
    run: {
      id: 900 + id,
      mode: 'medium',
      play_date: date,
      run_score: runScore,
      run_score_without: runScore - Math.round((atk * 0.375) / 10) * 10,
      group: null,
    },
    station_id: station,
    spot: null,
    game_type: game,
    is_fallback: false,
    raw_score: 10,
    step: 10,
    atk,
    tier: 'legend',
    gp_awarded: Math.floor(atk / 10),
    duration_ms: 45_000,
    flags,
    digest: { taps: 80, maxTapsPerSecond: 4 },
    limit_seconds: 60,
    theoretical_max: null,
    created_at: at(date, time),
    created_date: date,
    created_time: time,
    reviewed: null,
    ...extra,
  };
}

let plays: AdminReviewPlay[] = [
  play(41, 'ผึ้งน้อย99', 1, 'pitcher', 3690, 2000, '10:42', ['over_max'], { raw_score: 60, theoretical_max: 20 }),
  play(42, 'TeamLeaf', 5, 'pipes', 1580, 2000, '11:05', ['too_fast'], {
    duration_ms: 4000,
    raw_score: 5,
    theoretical_max: 5,
  }),
  play(43, 'ภูผา', 9, 'pollinator', 2660, 1750, '11:31', ['tap_rate'], {
    step: 9,
    tier: 'epic',
    digest: { taps: 900, maxTapsPerSecond: 40 },
  }),
];
let playsDone: AdminReviewPlay[] = [
  {
    ...play(31, 'ใบเตยหอม', 7, 'rootmaze', 4730, 2000, '15:12', ['too_fast'], { duration_ms: 2800 }, yesterday()),
    status: 'confirmed',
    reviewed: { by: REVIEWER, at: at(yesterday(), '15:40'), note: 'เล่นต่อหน้าเจ้าหน้าที่ ผลจริง' },
  },
];

const name = (
  id: number,
  n: string,
  reporters: number,
  reasons: string[],
  time: string,
  date = today(),
): AdminReviewName => ({
  kind: 'user',
  id,
  name: n,
  group_kind: null,
  age_group: 'adult',
  status: 'reported',
  reports: reporters,
  reporters,
  reasons,
  first_report_at: at(date, '09:12'),
  last_report_at: at(date, time),
  last_report_date: date,
  last_report_time: time,
  reviewed: null,
});

let names: AdminReviewName[] = [name(71, 'xxBadxx', 3, ['คำไม่สุภาพ'], '09:58')];
let namesDone: AdminReviewName[] = [
  {
    ...name(61, 'นักสำรวจใบไม้12', 2, ['ชื่อหยาบ'], '14:20', yesterday()),
    status: 'replaced',
    reviewed: { decision: 'replace', by: REVIEWER, at: at(yesterday(), '14:31'), old_name: 'ชื่อไม่สุภาพ', note: null },
  },
];

const counts = (): AdminReviewCounts => ({ plays: plays.length, names: names.length });

function page<T>(all: T[], q: URLSearchParams) {
  const p = Math.max(1, Number(q.get('page') ?? 1) || 1);
  const per = 50;
  return { items: all.slice((p - 1) * per, p * per), paging: { page: p, per_page: per, total: all.length } };
}
const statusOf = (q: URLSearchParams): ReviewListStatus => (q.get('status') === 'done' ? 'done' : 'pending');

export const routes: FixtureRoute[] = [
  ['GET', '/admin/review/counts', () => counts()],
  [
    'GET',
    '/admin/review/plays',
    (_p, _b, q) => {
      const status = statusOf(q);
      return { status, ...page(status === 'done' ? playsDone : plays, q), counts: counts() };
    },
  ],
  [
    'POST',
    '/admin/review/plays/:id',
    ({ id }, body: AdminReviewPlayDecision) => {
      if (body?.decision !== 'ok' && body?.decision !== 'void') throw new ApiError('VALIDATION', 400);
      const p = plays.find((x) => x.id === Number(id));
      if (!p) {
        if (playsDone.some((x) => x.id === Number(id))) throw new ApiError('ALREADY_REVIEWED', 409);
        throw new ApiError('PLAY_NOT_FOUND', 404);
      }
      const voided = body.decision === 'void';
      const done: AdminReviewPlay = {
        ...p,
        status: voided ? 'voided' : 'confirmed',
        run: { ...p.run, run_score: voided ? p.run.run_score_without : p.run.run_score },
        reviewed: { by: REVIEWER, at: new Date().toISOString(), note: body.note ?? null },
      };
      plays = plays.filter((x) => x !== p);
      playsDone = [done, ...playsDone];
      return {
        ok: true,
        id: p.id,
        status: done.status,
        run_score: done.run.run_score,
        gp_reversed: voided ? p.gp_awarded : 0,
        gp_uncollected: 0,
        bonuses_reversed: [],
        card: voided ? { id: 7000 + p.id, step: 6, atk: 1000, tier: 'common' } : null,
        counts: counts(),
      };
    },
  ],
  [
    'GET',
    '/admin/review/names',
    (_p, _b, q) => {
      const status = statusOf(q);
      return { status, ...page(status === 'done' ? namesDone : names, q), counts: counts() };
    },
  ],
  [
    'POST',
    '/admin/review/names/:kind/:id',
    ({ kind, id }, body: AdminReviewNameDecision) => {
      if (body?.decision !== 'keep' && body?.decision !== 'replace') throw new ApiError('VALIDATION', 400);
      const n = names.find((x) => x.kind === kind && x.id === Number(id));
      if (!n) throw new ApiError('NOTHING_PENDING', 409);
      const replace = body.decision === 'replace';
      const newName = replace ? randomNickname() : n.name;
      names = names.filter((x) => x !== n);
      namesDone = [
        {
          ...n,
          name: newName,
          status: replace ? 'replaced' : 'ok',
          reviewed: {
            decision: body.decision,
            by: REVIEWER,
            at: new Date().toISOString(),
            old_name: replace ? n.name : null,
            note: body.note ?? null,
          },
        },
        ...namesDone,
      ];
      return {
        ok: true,
        kind: n.kind,
        id: n.id,
        status: replace ? 'replaced' : 'ok',
        name: newName,
        old_name: n.name,
        reports: n.reports,
        counts: counts(),
      };
    },
  ],
];
