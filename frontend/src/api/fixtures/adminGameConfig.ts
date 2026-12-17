import type {
  AdminConfigDraft,
  AdminConfigDraftBody,
  AdminConfigPublish,
  AdminConfigReuse,
  AdminConfigVersion,
  AdminGameConfigDetail,
  AdminGameConfigListRow,
  ConfigTarget,
  GameConfig,
  GameId,
} from '@bcq/shared';
import { CONFIG_TARGETS, FALLBACK_GAMES, PARAM_SPECS, defaultGameBlock, validateGameConfig } from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

interface Sample {
  name_th: string;
  game: GameId;
  fallback_game: GameId | null;
}

const SAMPLES: Record<ConfigTarget, Sample> = {
  'station-1': { name_th: 'จุดที่ 1 ต้นไม้กินแมลง', game: 'pitcher', fallback_game: 'fb_quiz' },
  'station-2': { name_th: 'จุดที่ 2 สวนสมุนไพร', game: 'leafseeker', fallback_game: 'fb_spotdiff' },
  'station-3': { name_th: 'จุดที่ 3 ไร่ฝ้าย', game: 'cottoncatch', fallback_game: 'fb_frog' },
  'station-4': { name_th: 'จุดที่ 4 พืชพื้นบ้าน', game: 'folkswipe', fallback_game: null },
  'station-5': { name_th: 'จุดที่ 5 ท่อน้ำสวนเกษตร', game: 'pipes', fallback_game: 'fb_camwater' },
  'station-6': { name_th: 'จุดที่ 6 บัวและไม้น้ำ', game: 'lotuspuzzle', fallback_game: 'fb_lotusload' },
  'station-7': { name_th: 'จุดที่ 7 ราก ผ่านเขาวงกต', game: 'rootmaze', fallback_game: null },
  'station-8': { name_th: 'จุดที่ 8 ป่าฝนเขตร้อน', game: 'rainforest_ar', fallback_game: 'fb_rainforest' },
  'station-9': { name_th: 'จุดที่ 9 แมลงผสมเกสร', game: 'pollinator', fallback_game: 'fb_orchidmatch' },
  'station-10': { name_th: 'จุดที่ 10 สวนผีเสื้อ', game: 'butterfly_ar', fallback_game: 'fb_planthome' },
  explorer: { name_th: 'นักสำรวจ (ใช้ทุกจุด)', game: 'explorer_lens', fallback_game: null },
};

const T0 = '2026-11-20T03:00:00.000Z';
const NOW = '2026-12-17T04:30:00.000Z';
const MIDNIGHT = '2026-12-18T00:00:00+07:00';
const PENDING_TARGET: ConfigTarget = 'station-5';
const DRAFT_TARGET: ConfigTarget = 'station-3';

function configOf(s: Sample): GameConfig {
  const blocks = [s.game, ...(s.fallback_game ? [s.fallback_game] : [])].map((g) => [g, defaultGameBlock(g)] as const);
  return {
    game: s.game,
    fallback_game: s.fallback_game,
    difficulty: Object.fromEntries(blocks.map(([g, b]) => [g, b.difficulty])),
    step_rules: Object.fromEntries(blocks.map(([g, b]) => [g, b.step_rule])),
  };
}

function bumpSeconds(cfg: GameConfig, by: number): GameConfig {
  const next = structuredClone(cfg);
  const key = PARAM_SPECS[cfg.game][0].key;
  const easy = next.difficulty[cfg.game]?.easy;
  if (easy && typeof easy[key] === 'number') easy[key] = easy[key] + by;
  return next;
}

const version = (no: number, config: GameConfig, patch: Partial<AdminConfigVersion> = {}): AdminConfigVersion => ({
  version_no: no,
  config,
  effective_at: T0,
  cancelled_at: null,
  note: null,
  created_by_name: 'ผู้ดูแลระบบ',
  created_at: T0,
  source_version_no: null,
  ...patch,
});

const history = new Map<ConfigTarget, AdminConfigVersion[]>();
const drafts = new Map<ConfigTarget, AdminConfigDraft>();

function grandfathered(cfg: GameConfig): GameConfig {
  const medium = cfg.difficulty[cfg.game]?.medium;
  if (medium && typeof medium.lives === 'number') medium.lives = 12;
  return cfg;
}

for (const t of CONFIG_TARGETS) {
  const base = t === DRAFT_TARGET ? grandfathered(configOf(SAMPLES[t])) : configOf(SAMPLES[t]);
  const list = [
    version(1, base, { note: 'ค่าเริ่มต้นของระบบ', created_by_name: null }),
    version(2, bumpSeconds(base, 5), { note: 'เพิ่มเวลาให้เด็กเล็ก', effective_at: '2026-12-01T00:00:00+07:00' }),
  ];
  if (t === PENDING_TARGET) {
    list.push(version(3, bumpSeconds(base, 10), { note: 'ปรับก่อนวันหยุดยาว', effective_at: MIDNIGHT, created_at: NOW }));
  }
  history.set(t, list);
}

function warningsOf(t: ConfigTarget, cfg: GameConfig) {
  const base = history
    .get(t)!
    .filter((v) => !v.cancelled_at && v.effective_at <= NOW)
    .at(-1)!.config;
  return validateGameConfig(cfg, base, FALLBACK_GAMES).warnings;
}

const draftConfig = bumpSeconds(history.get(DRAFT_TARGET)![1].config, 5);
drafts.set(DRAFT_TARGET, {
  config: draftConfig,
  base_version_no: 2,
  revision: 3,
  updated_by_name: 'ผู้ดูแลระบบ',
  updated_at: NOW,
  warnings: warningsOf(DRAFT_TARGET, draftConfig),
  reference: {},
});

function lookup(params: Record<string, string>): ConfigTarget {
  const t = CONFIG_TARGETS.find((c) => c === params.target);
  if (!t) throw new ApiError('NOT_FOUND', 404, 'ไม่พบจุดนี้');
  return t;
}

const liveOf = (t: ConfigTarget): AdminConfigVersion => {
  const list = history.get(t)!.filter((v) => !v.cancelled_at && v.effective_at <= NOW);
  return list[list.length - 1];
};
const pendingOf = (t: ConfigTarget): AdminConfigVersion | null =>
  history.get(t)!.find((v) => !v.cancelled_at && v.effective_at > NOW) ?? null;

function detail(t: ConfigTarget): AdminGameConfigDetail {
  const live = liveOf(t);
  const games = [live.config.game, ...(live.config.fallback_game ? [live.config.fallback_game] : [])];
  return {
    target: t,
    name_th: SAMPLES[t].name_th,
    live,
    pending: pendingOf(t),
    draft: drafts.get(t) ?? null,
    specs: Object.fromEntries([...games, ...FALLBACK_GAMES.slice(0, 2)].map((g) => [g, PARAM_SPECS[g]])),
    fallback_options: t === 'explorer' ? [] : [...FALLBACK_GAMES],
    stats: { [live.version_no]: { easy: { plays: 128, avg_step: 6.4 }, medium: { plays: 212, avg_step: 5.1 } } },
    card:
      t === 'explorer'
        ? null
        : { template_id: 100 + CONFIG_TARGETS.indexOf(t), plant_name_th: 'ต้นกาบหอยแครง', review_status: 'approved' },
  };
}

function row(t: ConfigTarget): AdminGameConfigListRow {
  const live = liveOf(t);
  const pending = pendingOf(t);
  return {
    target: t,
    name_th: SAMPLES[t].name_th,
    game: live.config.game,
    fallback_game: live.config.fallback_game,
    live_version_no: live.version_no,
    pending: pending ? { version_no: pending.version_no, effective_at: pending.effective_at } : null,
    has_draft: drafts.has(t),
    active: true,
    force_fallback: false,
  };
}

function made(
  t: ConfigTarget,
  config: GameConfig,
  effective: 'now' | 'midnight',
  note: string | undefined,
  source: number | null,
) {
  const list = history.get(t)!;
  const v = version(list.length + 1, config, {
    effective_at: effective === 'now' ? NOW : MIDNIGHT,
    note: note ?? null,
    created_at: NOW,
    source_version_no: source,
  });
  list.push(v);
  return v;
}

export const routes: FixtureRoute[] = [
  ['GET', '/admin/game-config', () => CONFIG_TARGETS.map(row)],
  ['GET', '/admin/game-config/:target', (p) => detail(lookup(p))],
  [
    'GET',
    '/admin/game-config/:target/versions',
    (p, _b, q) => {
      const before = Number(q.get('before') ?? Infinity);
      const limit = Number(q.get('limit') ?? 20);
      const older = history
        .get(lookup(p))!
        .filter((v) => v.version_no < before)
        .reverse();
      return { versions: older.slice(0, limit), has_more: older.length > limit };
    },
  ],
  [
    'PUT',
    '/admin/game-config/:target/draft',
    (p, body) => {
      const t = lookup(p);
      const b = body as AdminConfigDraftBody;
      const prev = drafts.get(t);
      const saved: AdminConfigDraft = {
        config: b.config,
        base_version_no: prev?.base_version_no ?? (pendingOf(t) ?? liveOf(t)).version_no,
        revision: (prev?.revision ?? 0) + 1,
        updated_by_name: 'ผู้ดูแลระบบ',
        updated_at: NOW,
        warnings: warningsOf(t, b.config),
        reference: {},
      };
      drafts.set(t, saved);
      return saved;
    },
  ],
  [
    'DELETE',
    '/admin/game-config/:target/draft',
    (p) => {
      drafts.delete(lookup(p));
      return { ok: true };
    },
  ],
  [
    'POST',
    '/admin/game-config/:target/publish',
    (p, body) => {
      const t = lookup(p);
      const b = body as AdminConfigPublish;
      const draft = drafts.get(t);
      const latest = pendingOf(t) ?? liveOf(t);
      if (b.base_version_no !== latest.version_no || (draft && draft.base_version_no !== latest.version_no))
        throw new ApiError('VERSION_CHANGED', 409, 'มีฉบับใหม่กว่าร่างนี้', { version_no: latest.version_no });
      if (!draft || draft.revision !== b.revision)
        throw new ApiError('DRAFT_CHANGED', 409, 'ร่างเปลี่ยนไปแล้ว', { draft: draft ?? null });
      drafts.delete(t);
      return made(t, draft.config, b.effective, b.note, null);
    },
  ],
  [
    'POST',
    '/admin/game-config/:target/versions/:no/reuse',
    (p, body) => {
      const t = lookup(p);
      const b = body as AdminConfigReuse;
      const src = history.get(t)!.find((v) => v.version_no === Number(p.no));
      if (!src) throw new ApiError('NOT_FOUND', 404, 'ไม่พบเวอร์ชันนี้');
      return made(t, src.config, b.effective, b.note, src.version_no);
    },
  ],
  [
    'POST',
    '/admin/game-config/:target/versions/:no/cancel',
    (p) => {
      const v = history.get(lookup(p))!.find((x) => x.version_no === Number(p.no));
      if (!v) throw new ApiError('NOT_FOUND', 404, 'ไม่พบเวอร์ชันนี้');
      v.cancelled_at = NOW;
      return v;
    },
  ],
];
