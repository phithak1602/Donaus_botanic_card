import type {
  AtkTable,
  GpRate,
  GpSources,
  Lang,
  LegalDocId,
  LegalDocsSetting,
  Mode,
  ReceiptSetting,
  RedeemSettings,
} from '@bcq/shared';
import { MODE_TH } from '../_shared/ui';
import { DOC_TH, GP_SOURCES, isDivisor, isUnnamedVersion } from './changes';

export type SettingsTab = 'lang' | 'docs' | 'alerts' | 'history' | 'points';

export interface AlertNumbers {
  busy_players: number;
  camera_issue_pct: number;
  camera_issue_min_plays: number;
  gp_adjust_max: number;
}

export interface Problem {
  id: string;
  tab: SettingsTab;
  text: string;
  doc?: LegalDocId;
  lang?: Lang;
}

const SAMPLE_TEXT = /^\s*\[(ข้อความตัวอย่าง|Placeholder|占位文本)\]/;
const LANGS: Lang[] = ['th', 'en', 'zh'];

const whole = (n: number, min: number, max = Infinity) => Number.isInteger(n) && n >= min && n <= max;
const tenth = (n: number, min: number) =>
  Number.isFinite(n) && n >= min && Math.abs(Math.round(n * 10) - n * 10) < 1e-6;

type Found = (id: string, text: string, where?: Pick<Problem, 'doc' | 'lang'>) => void;

function docs(value: LegalDocsSetting, found: Found) {
  for (const doc of Object.keys(DOC_TH) as LegalDocId[]) {
    const d = value[doc];
    const say = (field: string, text: string, lang: Lang = 'th') => found(`${doc}.${field}`, text, { doc, lang });
    if (!d.version.trim()) say('version', 'ใส่เวอร์ชัน เช่น 1.0');
    if (!d.title.th?.trim()) say('title.th', 'ใส่ชื่อเอกสารภาษาไทย');
    if (!d.body.th?.trim()) say('body.th', 'ใส่ข้อความภาษาไทย');
    if (d.placeholder !== false) continue;
    if (isUnnamedVersion(d.version)) say('version', 'ใส่เวอร์ชัน เช่น 1.0');
    const sample = LANGS.find((l) => SAMPLE_TEXT.test(d.body[l] ?? ''));
    if (sample) say(`body.${sample}`, 'ยังเป็นข้อความตัวอย่าง ใส่ข้อความจริงก่อน', sample);
  }
}

function receipt(r: ReceiptSetting, found: Found) {
  if (!r.issuer_name.trim()) found('receipt.issuer_name', 'ใส่ชื่อผู้ออกใบเสร็จ');
  if (r.issuer_tax_id && !/^\d{13}$/.test(r.issuer_tax_id)) found('receipt.issuer_tax_id', 'ต้องมีตัวเลข 13 หลัก');
  else if (r.vat_registered && !r.issuer_tax_id) found('receipt.issuer_tax_id', 'จดทะเบียน VAT ต้องใส่เลขนี้');
  if (!(r.vat_rate_pct >= 0 && r.vat_rate_pct <= 30)) found('receipt.vat_rate_pct', 'ใส่ตัวเลข 0 ถึง 30');
}

function redeem(r: RedeemSettings, found: Found) {
  if (!whole(r.min_gp, 1)) found('redeem.min_gp', 'ใส่จำนวนเต็มตั้งแต่ 1');
  else if (whole(r.step_gp, 1) && r.min_gp % r.step_gp !== 0) found('redeem.min_gp', `ต้องหารด้วย ${r.step_gp} ลงตัว`);
  if (!whole(r.step_gp, 1)) found('redeem.step_gp', 'ใส่จำนวนเต็มตั้งแต่ 1');
  if (!(r.max_bill_pct >= 1 && r.max_bill_pct <= 100)) found('redeem.max_bill_pct', 'ใส่ตัวเลข 1 ถึง 100');
  if (!whole(r.token_minutes, 1, 60)) found('redeem.token_minutes', 'ใส่ตัวเลข 1 ถึง 60');
}

function gpSources(g: GpSources, found: Found) {
  const rows = [
    ...GP_SOURCES,
    ['explore_cap', 'การ์ดสำรวจ ไม่เกิน'] as const,
    ['duel_daily_cap', 'ชนะการดวล ไม่เกิน'] as const,
  ];
  for (const [key, label] of rows) {
    if (!(key in g)) continue;
    if (isDivisor(key)) {
      if (!tenth(g[key], 1)) found(`gp_sources.${key}`, `${label} ใส่ตัวเลขตั้งแต่ 1 ทศนิยมได้ 1 ตำแหน่ง`);
    } else if (!whole(g[key], 0)) found(`gp_sources.${key}`, `${label} ใส่จำนวนเต็มตั้งแต่ 0`);
  }
}

function atk(t: AtkTable, found: Found) {
  for (const mode of Object.keys(MODE_TH) as Mode[])
    t[mode].forEach((n, i) => {
      const id = `atk_table.${mode}.${i}`;
      if (!whole(n, 1)) found(id, `ระดับ${MODE_TH[mode]} ใส่จำนวนเต็มตั้งแต่ 1`);
      else if (i > 0 && n < t[mode][i - 1]) found(id, `ระดับ${MODE_TH[mode]} พลังต้องไม่ลดลงเมื่อขั้นสูงขึ้น`);
    });
}

export function problemsOf(edits: Record<string, unknown>): Problem[] {
  const out: Problem[] = [];
  const on =
    (tab: SettingsTab): Found =>
    (id, text, where) =>
      out.push({ id, tab, text, ...where });
  if ('legal_docs' in edits) docs(edits.legal_docs as LegalDocsSetting, on('docs'));
  if ('receipt' in edits) receipt(edits.receipt as ReceiptSetting, on('docs'));
  if ('admin' in edits) {
    const a = edits.admin as AlertNumbers;
    if (!whole(a.busy_players, 1)) on('alerts')('admin.busy_players', 'ใส่จำนวนเต็มตั้งแต่ 1');
    if (!(a.camera_issue_pct >= 0 && a.camera_issue_pct <= 100))
      on('alerts')('admin.camera_issue_pct', 'ใส่ตัวเลข 0 ถึง 100');
    if (!whole(a.camera_issue_min_plays, 1)) on('alerts')('admin.camera_issue_min_plays', 'ใส่จำนวนเต็มตั้งแต่ 1');
    if (!whole(a.gp_adjust_max, 0)) on('points')('admin.gp_adjust_max', 'ใส่จำนวนเต็มตั้งแต่ 0');
  }
  if ('gp_rate' in edits && !((edits.gp_rate as GpRate).baht > 0)) on('points')('gp_rate.baht', 'ใส่ตัวเลขมากกว่า 0');
  if ('redeem' in edits) redeem(edits.redeem as RedeemSettings, on('points'));
  if ('gp_sources' in edits) gpSources(edits.gp_sources as GpSources, on('points'));
  if ('atk_table' in edits) atk(edits.atk_table as AtkTable, on('points'));
  return out;
}
