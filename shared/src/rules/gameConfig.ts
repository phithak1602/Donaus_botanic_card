import { DEFAULT_SETTINGS } from '../defaults';
import { GAME_IDS, MODES } from '../types';
import type { DifficultyParams, GameId, Mode, Settings, StepRule } from '../types';

export const CONFIG_TARGETS = [
  'station-1',
  'station-2',
  'station-3',
  'station-4',
  'station-5',
  'station-6',
  'station-7',
  'station-8',
  'station-9',
  'station-10',
  'explorer',
] as const;
export type ConfigTarget = (typeof CONFIG_TARGETS)[number];

export function stationIdOf(t: ConfigTarget): number | null {
  return t === 'explorer' ? null : Number(t.slice('station-'.length));
}

export function targetOfStation(id: number): ConfigTarget {
  const t = `station-${id}`;
  const found = CONFIG_TARGETS.find((c) => c === t);
  if (!found) throw new RangeError(`unknown station ${id}`);
  return found;
}

export interface GameConfig {
  game: GameId;
  fallback_game: GameId | null;
  difficulty: Partial<Record<GameId, Record<Mode, DifficultyParams>>>;
  step_rules: Partial<Record<GameId, StepRule>>;
}

export type ParamSpec = { key: string; label: string; unit?: string; nullable?: boolean; locked?: boolean } & (
  | { kind: 'number'; min: number; max: number; step: number }
  | { kind: 'choice'; options: { value: string; label: string }[] }
  | { kind: 'bool' }
);

export interface ConfigIssue {
  path: string;
  code: 'out_of_range' | 'bad_type' | 'missing' | 'locked' | 'not_ascending' | 'unreachable' | 'bad_fallback';
  message: string;
}

interface Extra {
  unit?: string;
  nullable?: boolean;
  locked?: boolean;
}

function num(key: string, label: string, min: number, max: number, step: number, extra: Extra = {}): ParamSpec {
  return { key, label, kind: 'number', min, max, step, ...extra };
}
function choice(key: string, label: string, options: [string, string][], extra: Extra = {}): ParamSpec {
  return { key, label, kind: 'choice', options: options.map(([value, l]) => ({ value, label: l })), ...extra };
}
function bool(key: string, label: string): ParamSpec {
  return { key, label, kind: 'bool' };
}
const seconds = (min = 15, max = 300): ParamSpec => num('seconds', 'เวลา', min, max, 5, { unit: 'วินาที' });
const lockedNum = (key: string, label: string, min: number, max: number, unit?: string): ParamSpec =>
  num(key, label, min, max, 1, { locked: true, unit });

const SPEED: [string, string][] = [
  ['slow', 'ช้า'],
  ['normal', 'ปกติ'],
  ['fast', 'เร็ว'],
];
const AMOUNT: [string, string][] = [
  ['few', 'น้อย'],
  ['some', 'ปานกลาง'],
  ['many', 'มาก'],
];

export const PARAM_SPECS: Record<GameId, ParamSpec[]> = {
  pitcher: [
    seconds(),
    choice('bug_speed', 'ความเร็วแมลง', SPEED),
    choice('bees', 'จำนวนผึ้ง', [['0', 'ไม่มี'], ...AMOUNT.slice(1)]),
    bool('lid', 'ฝาปิด'),
  ],
  leafseeker: [
    seconds(),
    lockedNum('bugs', 'จำนวนแมลง', 1, 30, 'ตัว'),
    num('hint_after_s', 'ใบ้หลังผ่านไป', 5, 120, 5, { unit: 'วินาที', nullable: true }),
    num('wrong_tap_penalty_s', 'แตะผิดหักเวลา', 0, 30, 1, { unit: 'วินาที' }),
    choice('camouflage', 'การพรางตัว', [
      ['light', 'เบา'],
      ['strong', 'แนบเนียน'],
    ]),
  ],
  cottoncatch: [
    seconds(),
    choice('fall_speed', 'ความเร็วที่ตก', SPEED),
    choice('worms', 'หนอน', AMOUNT),
    choice('green', 'ฝักสีเขียว', AMOUNT),
    num('lives', 'ชีวิต', 1, 9, 1),
    choice('events', 'เหตุการณ์พิเศษ', [['none', 'ไม่มี'], ...AMOUNT.slice(1)]),
  ],
  folkswipe: [
    seconds(),
    num('categories', 'จำนวนหมวด', 2, 8, 1, { unit: 'หมวด' }),
    lockedNum('items_for_max', 'ชิ้นที่ต้องได้เพื่อขั้นสูงสุด', 1, 50, 'ชิ้น'),
  ],
  pipes: [
    seconds(),
    lockedNum('levels', 'จำนวนด่าน', 1, 10, 'ด่าน'),
    lockedNum('grid_from', 'ตารางเริ่ม', 2, 8),
    lockedNum('grid_to', 'ตารางสุดท้าย', 2, 8),
  ],
  lotuspuzzle: [seconds(), lockedNum('grid', 'ขนาดตาราง', 2, 6), bool('numbers', 'มีเลขกำกับ')],
  rootmaze: [
    seconds(),
    lockedNum('levels', 'จำนวนด่าน', 1, 10, 'ด่าน'),
    num('hearts', 'หัวใจ', 1, 9, 1),
    bool('guide_line', 'เส้นนำทาง'),
    bool('moving_obstacles', 'อุปสรรคขยับ'),
  ],
  rainforest_ar: [
    seconds(),
    lockedNum('pieces', 'จำนวนชิ้น', 1, 30, 'ชิ้น'),
    choice('piece_size', 'ขนาดชิ้น', [
      ['small', 'เล็ก'],
      ['normal', 'ปกติ'],
      ['large', 'ใหญ่'],
    ]),
    choice('float', 'เวลาที่ลอยอยู่จุดเดิม', [
      ['normal', 'ปกติ'],
      ['long', 'นาน'],
    ]),
    bool('decoys', 'ตัวหลอก'),
  ],
  pollinator: [
    seconds(),
    lockedNum('flowers', 'จำนวนดอก', 1, 30, 'ดอก'),
    num('lives', 'ชีวิต', 1, 9, 1),
    choice('speed', 'ความเร็ว', SPEED),
    bool('moving_vines', 'เถาไม้ขยับ'),
  ],
  butterfly_ar: [
    seconds(),
    lockedNum('targets', 'เป้าหมาย', 1, 30, 'ตัว'),
    num('species', 'จำนวนชนิด', 1, 8, 1, { unit: 'ชนิด' }),
    choice('speed', 'ความเร็ว', SPEED),
    bool('erratic', 'บางตัวเปลี่ยนทิศเร็ว'),
  ],
  explorer_lens: [
    choice('frame', 'กรอบเล็ง', [
      ['wide', 'กว้าง'],
      ['standard', 'มาตรฐาน'],
      ['narrow', 'แคบ'],
    ]),
    num('hold_s', 'ต้องนิ่งค้าง', 0.5, 5, 0.5, { unit: 'วินาที' }),
    lockedNum('shots', 'จำนวนภาพ', 1, 10, 'ภาพ'),
  ],
  fb_quiz: [
    lockedNum('questions', 'จำนวนข้อ', 1, 30, 'ข้อ'),
    num('choices', 'จำนวนตัวเลือก', 2, 6, 1, { unit: 'ข้อ' }),
    num('seconds_each', 'เวลาต่อข้อ', 5, 60, 1, { unit: 'วินาที', nullable: true }),
  ],
  fb_spotdiff: [seconds(), lockedNum('differences', 'จุดต่าง', 1, 20, 'จุด')],
  fb_frog: [
    seconds(),
    lockedNum('target_pads', 'ใบบัวเป้าหมาย', 1, 40, 'ใบ'),
    choice('sink_speed', 'ความเร็วที่ใบบัวจม', SPEED),
  ],
  fb_camwater: [seconds(), num('cycle_s', 'รอบฝน', 2, 30, 1, { unit: 'วินาที' })],
  fb_rainforest: [
    seconds(),
    lockedNum('items', 'จำนวนของ', 1, 30, 'ชิ้น'),
    bool('hints', 'มีคำใบ้'),
    bool('decoys', 'ตัวหลอก'),
  ],
  fb_orchidmatch: [seconds(), lockedNum('pairs', 'จำนวนคู่', 1, 20, 'คู่')],
  fb_lotusload: [seconds(), lockedNum('target_items', 'ของเป้าหมาย', 1, 30, 'ชิ้น'), bool('wind', 'ลม')],
  fb_planthome: [
    seconds(),
    lockedNum('plants', 'จำนวนพืช', 1, 20, 'ต้น'),
    num('habitats', 'จำนวนถิ่นอาศัย', 2, 8, 1, { unit: 'ถิ่น' }),
  ],
};

type Verdict = 'ok' | 'bad_type' | 'out_of_range';

function judge(spec: ParamSpec, value: unknown): Verdict {
  if (value === null) return spec.nullable ? 'ok' : 'bad_type';
  if (spec.kind === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 'bad_type';
    return value >= spec.min && value <= spec.max ? 'ok' : 'out_of_range';
  }
  if (spec.kind === 'bool') return typeof value === 'boolean' ? 'ok' : 'bad_type';
  if (typeof value !== 'string' && typeof value !== 'number') return 'bad_type';
  return spec.options.some((o) => o.value === String(value)) ? 'ok' : 'bad_type';
}

export function specAccepts(game: GameId, key: string, value: unknown): boolean {
  const spec = PARAM_SPECS[game].find((s) => s.key === key);
  return spec !== undefined && judge(spec, value) === 'ok';
}

export interface GameBlock {
  difficulty: Record<Mode, DifficultyParams>;
  step_rule: StepRule;
}

export type GameReference = Partial<Record<GameId, GameBlock>>;

export function defaultGameBlock(game: GameId): GameBlock {
  return { difficulty: DEFAULT_SETTINGS.difficulty[game], step_rule: DEFAULT_SETTINGS.step_rules[game] };
}

export function withReference(base: GameConfig, reference: GameReference): GameConfig {
  const difficulty = { ...base.difficulty };
  const step_rules = { ...base.step_rules };
  for (const g of GAME_IDS) {
    const ref = reference[g];
    if (!ref || (difficulty[g] && step_rules[g])) continue;
    difficulty[g] = ref.difficulty;
    step_rules[g] = ref.step_rule;
  }
  return { ...base, difficulty, step_rules };
}

function canonicalJson(v: unknown): string | undefined {
  return JSON.stringify(v, (_k, x: unknown) =>
    x !== null && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, (x as Record<string, unknown>)[k]]),
        )
      : x,
  );
}

export function sameJson(a: unknown, b: unknown): boolean {
  return canonicalJson(a) === canonicalJson(b);
}

const same = sameJson;

const COUNT_PARAM: Partial<Record<GameId, string>> = {
  leafseeker: 'bugs',
  rainforest_ar: 'pieces',
  pollinator: 'flowers',
  butterfly_ar: 'targets',
  fb_quiz: 'questions',
  fb_rainforest: 'items',
};

const STEPS = 10;

export function validateGameConfig(
  cfg: GameConfig,
  base: GameConfig,
  fallbackOptions: readonly GameId[],
): { issues: ConfigIssue[]; warnings: ConfigIssue[] } {
  const issues: ConfigIssue[] = [];
  const warnings: ConfigIssue[] = [];
  const add = (list: ConfigIssue[], path: string, code: ConfigIssue['code'], message: string) =>
    list.push({ path, code, message });

  if (!GAME_IDS.includes(cfg.game)) add(issues, 'game', 'bad_type', 'ไม่รู้จักเกมนี้');
  if (cfg.fallback_game !== null) {
    if (!GAME_IDS.includes(cfg.fallback_game) || !fallbackOptions.includes(cfg.fallback_game))
      add(issues, 'fallback_game', 'bad_fallback', 'เกมสำรองนี้ใช้กับจุดนี้ไม่ได้');
  }

  const games = new Set<GameId>();
  if (GAME_IDS.includes(cfg.game)) games.add(cfg.game);
  if (cfg.fallback_game !== null && GAME_IDS.includes(cfg.fallback_game)) games.add(cfg.fallback_game);
  for (const g of GAME_IDS) if (cfg.difficulty[g] || cfg.step_rules[g]) games.add(g);

  for (const g of games) {
    const baseDiff = base.difficulty[g];
    const baseRule = base.step_rules[g];
    const def = defaultGameBlock(g);
    const cfgDiff = cfg.difficulty[g];
    const rule = cfg.step_rules[g];

    for (const mode of MODES) {
      const path = `difficulty.${g}.${mode}`;
      const p = cfgDiff?.[mode];
      if (!p) {
        add(issues, path, 'missing', 'ไม่มีค่าความยากของระดับนี้');
        continue;
      }
      const bp = baseDiff?.[mode];
      const dp = def.difficulty[mode];
      const specs = PARAM_SPECS[g];
      for (const spec of specs) {
        const kp = `${path}.${spec.key}`;
        const v = p[spec.key];
        const bv = bp?.[spec.key];
        if (v === undefined) {
          if (bv !== undefined || (!baseDiff && dp?.[spec.key] !== undefined))
            add(issues, kp, 'missing', `ต้องมีค่า ${spec.label}`);
          continue;
        }
        if (spec.locked) {
          const ref = bv !== undefined ? bv : dp?.[spec.key];
          if (!same(v, ref)) add(issues, kp, 'locked', `${spec.label} ผูกกับกติกาคะแนน แก้ไม่ได้`);
          continue;
        }
        const verdict = judge(spec, v);
        if (verdict === 'ok') continue;
        const unchanged = bv !== undefined && same(v, bv);
        const msg = verdict === 'out_of_range' ? `${spec.label} อยู่นอกช่วงที่กำหนด` : `${spec.label} ใช้ค่านี้ไม่ได้`;
        add(unchanged ? warnings : issues, kp, verdict, msg);
      }
      for (const key of Object.keys(p)) {
        if (specs.some((s) => s.key === key)) continue;
        const unchanged = bp?.[key] !== undefined && same(p[key], bp[key]);
        add(unchanged ? warnings : issues, `${path}.${key}`, 'bad_type', 'ไม่รู้จักค่านี้');
      }
    }

    const rulePath = `step_rules.${g}`;
    if (!rule) {
      add(issues, rulePath, 'missing', 'ไม่มีกติกาการให้ขั้น');
    } else {
      const refRule = baseRule ?? def.step_rule;
      if (rule.type === 'thresholds') {
        if (refRule.type !== 'thresholds') {
          add(issues, rulePath, 'locked', 'ชนิดกติกาการให้ขั้นแก้ไม่ได้');
        } else {
          for (const mode of MODES) {
            const tp = `${rulePath}.thresholds.${mode}`;
            const arr: unknown = rule.thresholds?.[mode];
            const unchanged = baseRule?.type === 'thresholds' && same(arr, baseRule.thresholds[mode]);
            const list = unchanged ? warnings : issues;
            if (
              !Array.isArray(arr) ||
              arr.length !== STEPS ||
              arr.some((n) => typeof n !== 'number' || !Number.isFinite(n))
            ) {
              add(list, tp, 'bad_type', `เกณฑ์คะแนนต้องเป็นตัวเลข ${STEPS} ค่า`);
              continue;
            }
            const nums = arr as number[];
            if (nums[0] <= 0 || nums.some((n, i) => i > 0 && n <= nums[i - 1]))
              add(list, tp, 'not_ascending', 'เกณฑ์คะแนนต้องมากกว่า 0 และเรียงจากน้อยไปมาก');
          }
        }
      } else if (!same(rule, refRule)) {
        add(issues, rulePath, 'locked', 'กติกาการให้ขั้นของเกมนี้แก้ไม่ได้');
      }

      const changed = !baseDiff || !baseRule || !same(cfgDiff, baseDiff) || !same(rule, baseRule);
      const ul = changed ? issues : warnings;
      if (rule.type === 'count') {
        const param = COUNT_PARAM[g];
        if (
          param &&
          cfgDiff &&
          MODES.some((m) => typeof cfgDiff[m]?.[param] === 'number' && rule.max > (cfgDiff[m][param] as number))
        )
          add(ul, rulePath, 'unreachable', 'ขั้นสูงสุดของเกมนี้เกินกว่าที่ผู้เล่นทำได้ในบางระดับ');
      } else if (rule.type === 'per_level') {
        if (
          cfgDiff &&
          MODES.some(
            (m) => typeof cfgDiff[m]?.levels === 'number' && rule.per_level * (cfgDiff[m].levels as number) < STEPS,
          )
        )
          add(ul, rulePath, 'unreachable', 'ขั้นสูงสุดของเกมนี้เกินกว่าที่ผู้เล่นทำได้ในบางระดับ');
      }
    }
  }

  return { issues, warnings };
}

export function withGameConfig(s: Settings, cfg: GameConfig): Settings {
  const difficulty = { ...s.difficulty };
  const step_rules = { ...s.step_rules };
  for (const g of GAME_IDS) {
    const d = cfg.difficulty[g];
    if (d) difficulty[g] = d;
    const r = cfg.step_rules[g];
    if (r) step_rules[g] = r;
  }
  return { ...s, difficulty, step_rules };
}

const BANGKOK_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

export function nextBangkokMidnight(at: Date): Date {
  const local = at.getTime() + BANGKOK_OFFSET_MS;
  const dayStart = Math.floor(local / DAY_MS) * DAY_MS;
  return new Date(dayStart + DAY_MS - BANGKOK_OFFSET_MS);
}
