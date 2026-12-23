import { MODE_TH, thaiDate } from '../_shared/ui';
import { fmt } from '../AdminFinance/format';

export interface Change {
  what: string;
  before: string;
  after: string;
}

interface Part {
  what: string;
  read: (value: unknown) => unknown;
  show: (value: unknown) => string;
}

export const LANG_TH = { th: 'ไทย', en: 'English', zh: '中文' } as const;
export const DOC_TH = { terms: 'ข้อตกลงการใช้งาน', privacy: 'ความเป็นส่วนตัว (PDPA)' } as const;
export const BOARD_TH: Record<string, string> = { daily: 'รายวัน', season: 'ประจำฤดูกาล', alltime: 'ตลอดกาล' };
export const NOT_IN_USE = 'ยังไม่ประกาศใช้';
const NONE = 'ไม่มี';
const SHOWN = 60;
const LEAD = 12;

const TOPIC: Record<string, string> = {
  languages: 'ภาษา',
  legal_docs: 'ข้อตกลงและความเป็นส่วนตัว',
  receipt: 'ใบเสร็จ',
  admin: 'การเตือน',
  rank_prizes: 'รางวัลอันดับ',
  gp_rate: 'ใช้แต้มเป็นส่วนลด',
  redeem: 'ใช้แต้มเป็นส่วนลด',
  gp_sources: 'ผู้เล่นได้ GP จากอะไร',
  atk_table: 'พลังการ์ด',
  prices: 'ราคาต่อคน',
  payment: 'การชำระเงิน',
  group_sizes: 'ขนาดกลุ่ม',
  park_hours: 'เวลาเปิดสวน',
};

export const topicOf = (key: string): string => TOPIC[key] ?? 'ค่าอื่นของระบบ';

export const isUnnamedVersion = (version: string): boolean => /placeholder/i.test(version);

type Fields = Record<string, unknown>;
const isFields = (v: unknown): v is Fields => v !== null && typeof v === 'object' && !Array.isArray(v);

export function canon(v: unknown): string {
  const sorted = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(sorted)
      : isFields(x)
        ? Object.fromEntries(
            Object.keys(x)
              .sort()
              .map((k) => [k, sorted(x[k])]),
          )
        : typeof x === 'number' && !Number.isFinite(x)
          ? 'NaN'
          : x;
  return JSON.stringify(sorted(v) ?? null);
}

const at =
  (path: string) =>
  (value: unknown): unknown =>
    path
      .split('.')
      .reduce<unknown>(
        (v, k) => (Array.isArray(v) ? (v as unknown[])[Number(k)] : isFields(v) ? v[k] : undefined),
        value,
      );

const text = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return NONE;
  if (typeof v === 'number') return fmt(v);
  if (typeof v === 'boolean') return v ? 'ใช่' : 'ไม่ใช่';
  return String(v);
};
const unit = (name: string) => (v: unknown) => (typeof v === 'number' ? `${fmt(v)} ${name}` : text(v));
const oneOf = (names: Record<string, string>) => (v: unknown) => names[String(v)] ?? text(v);
const part = (what: string, path: string, show: (v: unknown) => string = text): Part => ({
  what,
  read: at(path),
  show,
});

const isoDay = (v: unknown) => (typeof v === 'string' && v ? thaiDate(v) : text(v));
const languageList = (v: unknown) => (Array.isArray(v) ? v.map((l) => oneOf(LANG_TH)(l)).join(', ') : text(v));

const docParts = (Object.keys(DOC_TH) as (keyof typeof DOC_TH)[]).flatMap((doc) => [
  part(`${DOC_TH[doc]} เวอร์ชัน`, `${doc}.version`, (v) =>
    typeof v === 'string' && isUnnamedVersion(v) ? NOT_IN_USE : text(v),
  ),
  part(`${DOC_TH[doc]} มีผลตั้งแต่`, `${doc}.effective_date`, isoDay),
  part(`${DOC_TH[doc]} สถานะ`, `${doc}.placeholder`, (v) => (v === false ? 'ใช้จริง' : 'ข้อความตัวอย่าง')),
  ...(Object.keys(LANG_TH) as (keyof typeof LANG_TH)[]).flatMap((lang) => [
    part(`${DOC_TH[doc]} ชื่อเอกสาร (${LANG_TH[lang]})`, `${doc}.title.${lang}`),
    part(`${DOC_TH[doc]} ข้อความเต็ม (${LANG_TH[lang]})`, `${doc}.body.${lang}`),
  ]),
]);

export const GP_SOURCES: [key: string, label: string][] = [
  ['checkin', 'เช็กอินสถานีครั้งแรก'],
  ['play_divisor_easy', 'ผลเกม ระดับง่าย'],
  ['play_divisor_medium', 'ผลเกม ระดับปานกลาง'],
  ['play_divisor_hard', 'ผลเกม ระดับยาก'],
  ['play_divisor', 'ผลเกม ระดับที่ไม่ได้ตั้ง'],
  ['explore_divisor', 'การ์ดสำรวจ'],
  ['quiz', 'ตอบคำถามหลังการ์ดถูก'],
  ['scan', 'สแกนป้ายพืช'],
  ['complete_bonus', 'โบนัสครบ 10 สถานี'],
  ['set_bonus', 'สะสมครบ 25 ชนิด (การ์ดลับ)'],
  ['perfect_bonus', 'ได้ขั้น 10 ครบทุกสถานี'],
  ['duel_win', 'ชนะการดวล ไม่นับบอท'],
  ['review', 'ตอบแบบรีวิวหลังเล่นจบ'],
];
export const isDivisor = (key: string) => key.includes('_divisor');

export const stepText = (step: string): string => `ขั้น ${step.replace(/\s*[-–]\s*/, ' ถึง ')}`;

const PARTS: Record<string, Part[]> = {
  languages: [
    part('ภาษาที่เปิดให้ผู้เล่น', 'enabled', languageList),
    {
      what: 'ภาษาเริ่มต้น',
      read: (v) => (at('auto_detect')(v) ? 'auto' : at('default')(v)),
      show: oneOf({ ...LANG_TH, auto: 'ตามภาษาเครื่อง' }),
    },
    part('ภาษาเมื่อยังไม่มีคำแปล', 'fallback', oneOf(LANG_TH)),
  ],
  legal_docs: docParts,
  receipt: [
    part('ชื่อผู้ออกใบเสร็จ', 'issuer_name'),
    part('ที่อยู่', 'issuer_address'),
    part('เลขประจำตัวผู้เสียภาษี', 'issuer_tax_id'),
    part('อัตรา VAT', 'vat_rate_pct', (v) => `${text(v)}%`),
    part('จดทะเบียน VAT', 'vat_registered', (v) => (v ? 'จดแล้ว' : 'ยังไม่จด')),
    part('ข้อความท้ายใบเสร็จ', 'footer_note'),
    part('สถานะ', 'placeholder', (v) => (v === false ? 'ฝ่ายการเงินยืนยันแล้ว' : 'รอฝ่ายการเงินยืนยัน')),
  ],
  admin: [
    part('เตือนว่าแน่นเมื่อมี', 'busy_players', unit('คน')),
    part('เตือนเมื่อใช้เกมสำรองเกิน', 'camera_issue_pct', (v) => `${text(v)}%`),
    part('นับเมื่อเล่นวันนี้อย่างน้อย', 'camera_issue_min_plays', unit('ครั้ง')),
    part('พนักงานปรับแต้มได้ครั้งละ', 'gp_adjust_max', unit('GP')),
  ],
  gp_rate: [part('จำนวนแต้มที่ใช้เทียบ', 'gp', unit('GP')), part('มูลค่าของแต้ม', 'baht', unit('บาท'))],
  redeem: [
    part('แลกขั้นต่ำ', 'min_gp', unit('GP')),
    part('แลกทีละ', 'step_gp', unit('GP')),
    part('ส่วนลดสูงสุดต่อบิล', 'max_bill_pct', (v) => `${text(v)}%`),
    part('โค้ดหมดอายุ', 'token_minutes', unit('นาที')),
  ],
  gp_sources: [
    ...GP_SOURCES.map(([key, label]) => part(label, key, isDivisor(key) ? (v) => `ATK หาร ${text(v)}` : unit('GP'))),
    part('การ์ดสำรวจ ไม่เกินต่อใบ', 'explore_cap', unit('GP')),
    part('ชนะการดวล ไม่เกินต่อวัน', 'duel_daily_cap', unit('GP')),
  ],
  prices: [
    part('คนเดียว ผู้ใหญ่', 'solo_adult', unit('บาท')),
    part('คนเดียว เด็ก', 'solo_child', unit('บาท')),
    part('ทีม', 'team', unit('บาท')),
    part('โรงเรียน', 'school', unit('บาท')),
  ],
  park_hours: [
    part('เปิด', 'open'),
    part('ปิด', 'close'),
    part('เปิดสวน 24 ชั่วโมง', 'always_open', (v) => (v ? 'ใช่' : 'ไม่ใช่')),
  ],
};

function atkParts(value: unknown): Part[] {
  const steps = at('steps')(value);
  if (!Array.isArray(steps)) return [];
  return Object.entries(MODE_TH).flatMap(([mode, name]) =>
    steps.map((step, i) => part(`${name} ${stepText(String(step))}`, `${mode}.${i}`)),
  );
}

function prizeChanges(before: unknown, after: unknown): Change[] {
  const byRank = (list: unknown) =>
    new Map(
      (Array.isArray(list) ? list.filter(isFields) : []).map((p) => [
        `${BOARD_TH[String(p.board)] ?? 'กระดานอื่น'} อันดับ ${text(p.ranks).replace(/\s*[-–]\s*/, ' ถึง ')}`,
        [p.item, p.gp ? `${text(p.gp)} GP` : ''].filter(Boolean).join(' และ ') || NONE,
      ]),
    );
  const a = byRank(before);
  const b = byRank(after);
  return [...new Set([...a.keys(), ...b.keys()])]
    .map((what) => ({ what, before: a.get(what) ?? NONE, after: b.get(what) ?? NONE }))
    .filter((c) => c.before !== c.after);
}

export function shortPair(before: string, after: string): [string, string] {
  const a = before.replace(/\s+/g, ' ');
  const b = after.replace(/\s+/g, ' ');
  let same = 0;
  while (same < Math.min(a.length, b.length) && a[same] === b[same]) same += 1;
  const cut = (t: string) => {
    if (t.length <= SHOWN) return t;
    const start = Math.min(Math.max(0, same - LEAD), t.length - 1);
    const end = start + SHOWN;
    return `${start > 0 ? '…' : ''}${t.slice(start, end)}${end < t.length ? '…' : ''}`;
  };
  return [cut(a), cut(b)];
}

export function describeChange(key: string, before: unknown, after: unknown): Change[] {
  if (key === 'rank_prizes') return prizeChanges(before, after);
  const parts = key === 'atk_table' ? atkParts(after) : (PARTS[key] ?? []);
  const found = parts
    .filter((p) => canon(p.read(before)) !== canon(p.read(after)))
    .map((p): Change => {
      const [a, b] = shortPair(p.show(p.read(before)), p.show(p.read(after)));
      return { what: p.what, before: a, after: b };
    })
    .filter((c) => c.before !== c.after);
  return found.length ? found : [{ what: 'รายละเอียดอื่น', before: '', after: '' }];
}
