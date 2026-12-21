import { MODES, PARAM_SPECS } from '@bcq/shared';
import type {
  AdminConfigVersion,
  AdminGameConfigDetail,
  ConfigIssue,
  DifficultyParams,
  GameConfig,
  GameId,
  Mode,
  ParamSpec,
  StepRule,
} from '@bcq/shared';
import { isApiError } from '@/api/client';
import { GAME_TH, MODE_TH, errorText } from '../_shared/ui';
import { bkkDateTime, fmt } from '../AdminFinance/format';

export type Effective = 'midnight' | 'now';

export const EFFECTIVE_OPTIONS: { value: Effective; label: string }[] = [
  { value: 'midnight', label: 'เที่ยงคืนนี้ (แนะนำ)' },
  { value: 'now', label: 'ทันที' },
];

export const specsOf = (detail: Pick<AdminGameConfigDetail, 'specs'>, game: GameId): ParamSpec[] =>
  detail.specs[game] ?? PARAM_SPECS[game];

export const gamesOf = (cfg: GameConfig): GameId[] =>
  cfg.fallback_game === null ? [cfg.game] : [cfg.game, cfg.fallback_game];

export const fieldPath = (game: GameId, mode: Mode, key: string) => `difficulty.${game}.${mode}.${key}`;
export const thresholdPath = (game: GameId, mode: Mode) => `step_rules.${game}.thresholds.${mode}`;

export const whenText = (iso: string) => `${bkkDateTime(iso)} น.`;

export const BOOTSTRAP_TEXT = 'ค่าเดิมก่อนมีระบบฉบับ';

export const isBootstrap = (v: Pick<AdminConfigVersion, 'version_no' | 'created_by_name'>) =>
  v.version_no === 1 && v.created_by_name === null;

export const effectiveText = (v: Pick<AdminConfigVersion, 'version_no' | 'created_by_name' | 'effective_at'>) =>
  isBootstrap(v) ? BOOTSTRAP_TEXT : whenText(v.effective_at);

export function valueText(spec: ParamSpec, v: DifficultyParams[string] | undefined): string {
  if (v === undefined) return 'ไม่ใช้ในระดับนี้';
  if (v === null) return 'ไม่มี';
  if (spec.kind === 'bool') return v === true ? 'มี' : v === false ? 'ไม่มี' : String(v);
  if (spec.kind === 'choice') return spec.options.find((o) => o.value === String(v))?.label ?? String(v);
  if (typeof v !== 'number') return String(v);
  return spec.unit ? `${fmt(v)} ${spec.unit}` : fmt(v);
}

export const rangeText = (spec: ParamSpec): string =>
  spec.kind === 'number' ? `${fmt(spec.min)} ถึง ${fmt(spec.max)}${spec.unit ? ` ${spec.unit}` : ''}` : '';

export function stepRuleText(rule: StepRule | undefined, game: GameId): string {
  if (!rule) return 'ยังไม่มีกติกาการให้ขั้น';
  switch (rule.type) {
    case 'thresholds':
      return 'ให้ขั้นตามเกณฑ์คะแนน 10 ขั้นของแต่ละระดับ';
    case 'count':
      return `ให้ขั้นตามจำนวนที่ทำได้ ครบ ${fmt(rule.max)} ได้ขั้นสูงสุด`;
    case 'ratio':
      return `ให้ขั้นตามสัดส่วนที่ทำได้จาก ${fmt(rule.of)}`;
    case 'ratio_of_param': {
      const spec = PARAM_SPECS[game].find((s) => s.key === rule.param);
      return `ให้ขั้นตามสัดส่วนที่ทำได้จาก${spec ? spec.label : 'จำนวนทั้งหมด'}`;
    }
    case 'per_level':
      return `ผ่านด่านละ ${fmt(rule.per_level)} ขั้น`;
    case 'accuracy':
      return 'ให้ขั้นตามความแม่นยำ';
    case 'moves_time':
      return 'ให้ขั้นตามจำนวนครั้งที่ขยับและเวลาที่ใช้';
    case 'levels_hearts_time':
      return 'ให้ขั้นตามด่านที่ผ่าน หัวใจที่เหลือ และเวลา';
    case 'steadiness':
      return `ให้ขั้นตามความนิ่งของภาพ ${fmt(rule.shots)} ภาพ`;
    case 'in_range_ratio':
      return 'ให้ขั้นตามสัดส่วนเวลาที่อยู่ในช่วง';
  }
}

export interface Change {
  path: string;
  label: string;
  before: string;
  after: string;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const listText = (a: unknown) =>
  Array.isArray(a) ? a.map((n) => (typeof n === 'number' ? fmt(n) : String(n))).join(' ') : '–';

export function configChanges(next: GameConfig, prev: GameConfig, specs: (g: GameId) => ParamSpec[]): Change[] {
  const out: Change[] = [];
  if (next.fallback_game !== prev.fallback_game) {
    out.push({
      path: 'fallback_game',
      label: 'เกมสำรอง',
      before: prev.fallback_game ? GAME_TH[prev.fallback_game] : 'ไม่มี',
      after: next.fallback_game ? GAME_TH[next.fallback_game] : 'ไม่มี',
    });
  }
  for (const g of gamesOf(next)) {
    const was = prev.difficulty[g];
    if (!was) continue;
    for (const mode of MODES) {
      for (const spec of specs(g)) {
        const a = next.difficulty[g]?.[mode]?.[spec.key];
        const b = was[mode]?.[spec.key];
        if (same(a, b)) continue;
        out.push({
          path: fieldPath(g, mode, spec.key),
          label: `${GAME_TH[g]} ${MODE_TH[mode]} ${spec.label}`,
          before: valueText(spec, b),
          after: valueText(spec, a),
        });
      }
      const ra = next.step_rules[g];
      const rb = prev.step_rules[g];
      if (ra?.type === 'thresholds' && rb?.type === 'thresholds' && !same(ra.thresholds[mode], rb.thresholds[mode])) {
        out.push({
          path: thresholdPath(g, mode),
          label: `${GAME_TH[g]} ${MODE_TH[mode]} เกณฑ์คะแนน`,
          before: listText(rb.thresholds[mode]),
          after: listText(ra.thresholds[mode]),
        });
      }
    }
  }
  return out;
}

export function typedChoice(value: string, samples: unknown[]): string | number {
  return samples.some((s) => typeof s === 'number' && String(s) === value) ? Number(value) : value;
}

export function choiceSamples(game: GameId, key: string, configs: (GameConfig | null | undefined)[]): unknown[] {
  const out: unknown[] = [];
  for (const c of configs) {
    const d = c?.difficulty[game];
    if (!d) continue;
    for (const mode of MODES) out.push(d[mode]?.[key]);
  }
  return out;
}

export function pendingGames(cfg: GameConfig): GameId[] {
  return gamesOf(cfg).filter((g) => !cfg.difficulty[g] || !cfg.step_rules[g]);
}

export function withoutPendingGames(list: ConfigIssue[], cfg: GameConfig): ConfigIssue[] {
  const waiting = pendingGames(cfg);
  return list.filter(
    (i) =>
      !(
        i.code === 'missing' &&
        waiting.some((g) => i.path.startsWith(`difficulty.${g}.`) || i.path === `step_rules.${g}`)
      ),
  );
}

export function issueMap(list: ConfigIssue[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const i of list) if (!m.has(i.path)) m.set(i.path, i.message);
  return m;
}

export function configErrorText(e: unknown): string {
  if (isApiError(e, 'DRAFT_CHANGED')) return 'มีคนบันทึกร่างนี้ไปก่อนแล้ว โหลดร่างล่าสุดมาให้แล้ว ตรวจแล้วบันทึกอีกครั้ง';
  if (isApiError(e, 'VERSION_CHANGED')) return 'มีคนเผยแพร่ฉบับใหม่ไปก่อนแล้ว ร่างนี้สร้างจากฉบับเก่า เริ่มร่างใหม่จากฉบับล่าสุด';
  if (isApiError(e, 'PENDING_EXISTS')) return 'มีฉบับที่รอมีผลอยู่แล้ว ยกเลิกฉบับนั้นก่อน';
  if (isApiError(e, 'NOT_PENDING')) return 'ฉบับนี้มีผลไปแล้ว ยกเลิกไม่ได้ ใช้ปุ่มย้อนกลับแทน';
  if (isApiError(e, 'VERSION_NOT_FOUND')) return 'ไม่พบฉบับนี้ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง';
  if (isApiError(e, 'TARGET_NOT_FOUND')) return 'ไม่พบสถานีนี้ กลับไปเลือกสถานีจากหน้าสถานีและเกม';
  if (isApiError(e, 'CONFIG_INVALID')) return 'มีค่าที่ใช้ไม่ได้ ดูข้อความใต้ช่องที่ขึ้นสีแดงแล้วแก้ก่อน';
  if (isApiError(e, 'ADMIN_ONLY')) return 'เกณฑ์คะแนนต่างจากที่ใช้อยู่ ให้ทีม tester เป็นคนทำ เพราะพนักงานแก้เกณฑ์คะแนนไม่ได้';
  return errorText(e);
}

export function invalidIssues(e: unknown): ConfigIssue[] {
  if (!isApiError(e, 'CONFIG_INVALID')) return [];
  const d = e.details as { issues?: ConfigIssue[] } | undefined;
  return Array.isArray(d?.issues) ? d.issues : [];
}
