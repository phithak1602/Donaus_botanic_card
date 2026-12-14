// "ค่าความยากของมินิเกม": a short Thai summary of each game's 3 levels (from settings.difficulty), the average step of
// real plays (GET /admin/settings difficulty_stats), and a dialog that edits one game's parameters (docs/05).
import { useState } from 'react';
import { FALLBACK_GAMES, STATION_GAMES, type DifficultyParams, type DifficultyStat, type GameId, type Mode } from '@bcq/shared';
import { Dialog, DialogActions } from '../_shared/Dialog';
import { C, GAME_TH, HEAD, btnOutline, btnPrimary } from '../_shared/ui';
import { NumField, bodyRow, check, linkBtn, th, theadRow } from './fields';

const MODES: Mode[] = ['easy', 'medium', 'hard'];
export const MODE_TH: Record<Mode, string> = { easy: 'ง่าย', medium: 'ปานกลาง', hard: 'ยาก' };

/** the rows shown before "ดูทุกเกม" (design: stations 1, 2, 5, 8, 9) */
const FIRST: GameId[] = ['pitcher', 'leafseeker', 'pipes', 'rainforest_ar', 'pollinator'];
const ORDER: GameId[] = [...FIRST, ...STATION_GAMES.filter((g) => !FIRST.includes(g)), 'explorer_lens', ...FALLBACK_GAMES];

export function gameName(g: GameId): string {
  const i = (STATION_GAMES as readonly string[]).indexOf(g);
  if (i >= 0) return `${i + 1} · ${GAME_TH[g]}`;
  if (g === 'explorer_lens') return `◇ · ${GAME_TH[g]}`;
  return `เกมสำรอง · ${GAME_TH[g]}`;
}

// Thai words of the parameter values
const WORD: Record<string, string> = {
  slow: 'ช้า',
  normal: 'ปกติ',
  fast: 'เร็ว',
  some: 'บ้าง',
  many: 'เยอะ',
  low: 'น้อย',
  high: 'ถี่',
  easy: 'เลี้ยงง่าย',
  standard: 'มาตรฐาน',
  hard: 'เลี้ยงยาก',
  strong: 'แนบเนียน',
  large: 'ใหญ่',
  small: 'เล็ก',
  long: 'นาน',
  wide: 'กว้าง',
  narrow: 'แคบ',
};
const w = (v: unknown) => WORD[String(v)] ?? String(v);

/** label of a parameter in the edit dialog */
export const PARAM_TH: Record<string, string> = {
  seconds: 'เวลา (วินาที)',
  bug_speed: 'ความเร็วแมลง',
  bees: 'ผึ้ง',
  lid: 'ฝาปิด',
  bugs: 'จำนวนแมลง',
  hint_after_s: 'ใบ้หลัง (วินาที, ว่าง = ไม่มีใบ้)',
  wrong_tap_penalty_s: 'แตะผิดหัก (วินาที)',
  camouflage: 'การพรางตัว',
  seed: 'เมล็ด',
  pests: 'ศัตรูพืช',
  categories: 'จำนวนหมวด',
  items_for_max: 'ชิ้นที่ต้องได้เพื่อขั้นสูงสุด',
  levels: 'จำนวนด่าน',
  grid_from: 'ตารางเริ่ม',
  grid_to: 'ตารางสุดท้าย',
  grid: 'ขนาดตาราง',
  numbers: 'มีเลขกำกับ',
  hearts: 'หัวใจ',
  guide_line: 'เส้นนำทาง',
  moving_obstacles: 'อุปสรรคขยับ',
  pieces: 'จำนวนชิ้น',
  piece_size: 'ขนาดชิ้น',
  float: 'เวลาลอย',
  decoys: 'ตัวหลอก',
  flowers: 'จำนวนดอก',
  lives: 'ชีวิต',
  speed: 'ความเร็ว',
  moving_vines: 'เถาไม้ขยับ',
  targets: 'เป้าหมาย',
  species: 'จำนวนชนิด',
  erratic: 'บางตัวเปลี่ยนทิศเร็ว',
  frame: 'กรอบเล็ง',
  hold_s: 'นิ่งค้าง (วินาที)',
  shots: 'จำนวนภาพ',
  questions: 'จำนวนข้อ',
  choices: 'ตัวเลือก',
  seconds_each: 'เวลาต่อข้อ (วินาที, ว่าง = ไม่จำกัด)',
  differences: 'จุดต่าง',
  target_pads: 'ใบบัวเป้าหมาย',
  sink_speed: 'ใบบัวจม',
  cycle_s: 'รอบฝน (วินาที)',
  items: 'จำนวนของ',
  hints: 'มีคำใบ้',
  pairs: 'จำนวนคู่',
  target_items: 'ของเป้าหมาย',
  wind: 'ลม',
  plants: 'จำนวนพืช',
  habitats: 'ถิ่นอาศัย',
};

/** one parameter as a short phrase, or null when it says nothing (false switches) */
function phrase(k: string, v: unknown): string | null {
  if (v === false) return null;
  if (v === true) return PARAM_TH[k]?.replace(/\s*\(.*\)$/, '') ?? k;
  switch (k) {
    case 'seconds':
      return `${v} วิ`;
    case 'hint_after_s':
      return v == null ? 'ไม่มีใบ้' : `ใบ้ ${v} วิ`;
    case 'seconds_each':
      return v == null ? 'ไม่จับเวลา' : `ข้อละ ${v} วิ`;
    case 'bees':
      return v === 0 ? 'ไม่มีผึ้ง' : `ผึ้ง${w(v)}`;
    case 'bug_speed':
      return `แมลง${w(v)}`;
    case 'speed':
      return w(v);
    case 'lives':
      return `${v} ชีวิต`;
    case 'hearts':
      return `${v} หัวใจ`;
    case 'grid':
      return `${v}×${v}`;
    case 'categories':
      return `${v} หมวด`;
    case 'species':
      return `${v} ชนิด`;
    case 'choices':
      return `${v} ตัวเลือก`;
    case 'differences':
      return `${v} จุด`;
    case 'pairs':
      return `${v} คู่`;
    case 'habitats':
      return `${v} ถิ่น`;
    case 'cycle_s':
      return `ฝนทุก ${v} วิ`;
    case 'hold_s':
      return `นิ่ง ${v} วิ`;
    case 'target_pads':
      return `${v} ใบบัว`;
    case 'target_items':
      return `${v} ชิ้น`;
    case 'seed':
      return `เมล็ด${w(v)}`;
    case 'pests':
      return `ศัตรูพืช${w(v)}`;
    case 'piece_size':
      return `ชิ้น${w(v)}`;
    case 'frame':
      return `กรอบ${w(v)}`;
    case 'sink_speed':
      return `บัวจม${w(v)}`;
    case 'camouflage':
      return `พรางตัว${w(v)}`;
    case 'float':
      return `ลอย${w(v)}`;
    default:
      return v == null ? null : `${PARAM_TH[k]?.replace(/\s*\(.*\)$/, '') ?? k} ${w(v)}`;
  }
}

/** "75 วิ · แมลงช้า · ไม่มีผึ้ง": the time and what differs between the levels (pipes: grid from–to) */
export function summary(levels: Record<Mode, DifficultyParams>, mode: Mode): string {
  const p = levels[mode] ?? {};
  const keys = [...new Set(MODES.flatMap((m) => Object.keys(levels[m] ?? {})))];
  const differs = (k: string) => new Set(MODES.map((m) => JSON.stringify(levels[m]?.[k] ?? null))).size > 1;
  const out: string[] = [];
  for (const k of keys) {
    if (k === 'grid_to') continue;
    if (k === 'grid_from') {
      if (differs('grid_from') || differs('grid_to')) {
        const a = p.grid_from;
        const b = p.grid_to;
        out.push(a === b ? `${a}×${a}` : `${a}×${a} ถึง ${b}×${b}`);
      }
      continue;
    }
    if (p[k] === undefined || (k !== 'seconds' && !differs(k))) continue;
    const s = phrase(k, p[k]);
    if (s) out.push(s);
  }
  return out.join(' · ') || 'ค่าเดียวกันทุกระดับ';
}

function avgText(stat: Partial<Record<Mode, DifficultyStat>> | undefined): { text: string; title: string } {
  const plays = MODES.reduce((n, m) => n + (stat?.[m]?.plays ?? 0), 0);
  const parts = MODES.filter((m) => stat?.[m]?.avg != null).map((m) => `${MODE_TH[m]} ${stat![m]!.avg!.toFixed(1)}`);
  return parts.length ? { text: parts.join(' · '), title: `เล่นจริง ${plays} ครั้ง` } : { text: 'รอข้อมูล', title: `เล่นจริง ${plays} ครั้ง (ยังน้อยเกินไป)` };
}

export function DifficultyTable({
  table,
  stats,
  onEdit,
  minPlays,
  days,
}: {
  table: Record<string, Record<Mode, DifficultyParams>>;
  stats: Record<string, Partial<Record<Mode, DifficultyStat>>>;
  onEdit: (game: GameId) => void;
  minPlays: number;
  days: number;
}) {
  const [all, setAll] = useState(false);
  const games = ORDER.filter((g) => table[g]);
  const rows = all ? games : games.filter((g) => FIRST.includes(g));
  return (
    <>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse', fontSize: 14, lineHeight: '22px' }}>
          <colgroup>
            {['25.2%', '17.1%', '15.8%', '19.9%', '22%'].map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr style={theadRow}>
              <th style={th}>สถานี · เกม</th>
              <th style={th}>ง่าย</th>
              <th style={th}>ปานกลาง</th>
              <th style={th}>ยาก</th>
              <th style={th} title={`เฉลี่ย ${days} วันล่าสุด เมื่อมีผลเล่นอย่างน้อย ${minPlays} ครั้งต่อระดับ`}>
                ขั้นเฉลี่ยจากผู้เล่นจริง
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => {
              const avg = avgText(stats[g]);
              return (
                <tr key={g} style={bodyRow}>
                  <td style={{ padding: '9px 6px', fontWeight: 600 }}>
                    <button
                      type="button"
                      onClick={() => onEdit(g)}
                      aria-label={`แก้ค่าความยาก ${gameName(g)}`}
                      title="แก้ค่าความยาก"
                      style={{ border: 0, padding: 0, background: 'none', font: 'inherit', fontWeight: 600, color: 'inherit', textAlign: 'left', cursor: 'pointer' }}
                    >
                      {gameName(g)}
                    </button>
                  </td>
                  {MODES.map((m) => (
                    <td key={m} style={{ paddingRight: 8 }}>
                      {summary(table[g], m)}
                    </td>
                  ))}
                  <td style={{ fontFamily: HEAD, fontWeight: 600 }} title={avg.title}>
                    {avg.text}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all} style={{ ...linkBtn, marginTop: 10 }}>
        {all ? 'ย่อ' : 'ดูทุกเกม (10 สถานี แว่นขยาย เกมสำรอง)'}
      </button>
    </>
  );
}

/** edit one game's 3 levels: numbers, switches and the word values it already has (no new parameters) */
export function DifficultyDialog({
  game,
  levels,
  onClose,
  onApply,
}: {
  game: GameId | null;
  levels: Record<Mode, DifficultyParams> | undefined;
  onClose: () => void;
  onApply: (next: Record<Mode, DifficultyParams>) => void;
}) {
  const [draft, setDraft] = useState<Record<Mode, DifficultyParams> | null>(null);
  const [forGame, setForGame] = useState<GameId | null>(null);
  if (game !== forGame) {
    setForGame(game);
    setDraft(levels ? structuredClone(levels) : null);
  }
  const keys = draft ? [...new Set(MODES.flatMap((m) => Object.keys(draft[m] ?? {})))] : [];
  const set = (m: Mode, k: string, v: DifficultyParams[string]) => setDraft((d) => (d ? { ...d, [m]: { ...d[m], [k]: v } } : d));
  const bad = draft ? MODES.some((m) => Object.values(draft[m] ?? {}).some((v) => typeof v === 'number' && !Number.isFinite(v))) : false;

  return (
    <Dialog open={game != null} onClose={onClose} title={game ? `ค่าความยาก · ${gameName(game)}` : 'ค่าความยาก'} labelledBy="set-diff-title">
      {draft && game ? (
        <>
          <div style={{ maxHeight: '55vh', overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={theadRow}>
                  <th style={th}>ค่า</th>
                  {MODES.map((m) => (
                    <th key={m} style={th}>
                      {MODE_TH[m]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k} style={bodyRow}>
                    <td style={{ padding: '6px 6px 6px 0', fontSize: 13.5 }}>{PARAM_TH[k] ?? k}</td>
                    {MODES.map((m) => {
                      const has = draft[m] && k in draft[m];
                      const v = draft[m]?.[k];
                      const label = `${PARAM_TH[k] ?? k} ${MODE_TH[m]}`;
                      if (!has) return <td key={m} style={{ color: C.muted }}>–</td>;
                      return (
                        <td key={m} style={{ padding: '4px 4px' }}>
                          {typeof v === 'boolean' ? (
                            <input type="checkbox" aria-label={label} checked={v} onChange={(e) => set(m, k, e.target.checked)} style={check} />
                          ) : typeof v === 'string' ? (
                            <input aria-label={label} value={v} onChange={(e) => set(m, k, e.target.value)} style={{ width: 80, height: 36, borderRadius: 8, border: `1px solid ${C.field}`, padding: '0 6px', boxSizing: 'border-box' }} />
                          ) : (
                            <NumField
                              label={label}
                              value={v as number | null}
                              nullable={v === null || MODES.some((x) => draft[x]?.[k] === null) || levels?.[m]?.[k] === null}
                              nullText=""
                              onChange={(n) => set(m, k, n)}
                              style={{ width: 80 }}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 13, color: C.muted }}>
            มีผลกับเกมที่เริ่มหลังกดเผยแพร่ · คำในช่องข้อความเป็นค่าที่เกมรู้จัก (เช่น slow / normal / fast) อย่าเปลี่ยนเป็นคำใหม่
          </div>
          <DialogActions>
            <button type="button" onClick={onClose} style={btnOutline}>
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={bad}
              onClick={() => {
                onApply(draft);
                onClose();
              }}
              style={{ ...btnPrimary, opacity: bad ? 0.5 : 1 }}
            >
              ใช้ค่านี้
            </button>
          </DialogActions>
        </>
      ) : null}
    </Dialog>
  );
}
