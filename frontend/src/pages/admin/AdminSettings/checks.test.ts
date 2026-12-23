import { describe, expect, it } from 'vitest';
import { problemsOf } from './checks';

const doc = (patch: object = {}) => ({
  version: '1.0',
  effective_date: '2026-12-01',
  placeholder: false,
  title: { th: 'ข้อตกลง' },
  body: { th: 'ข้อความจริง' },
  ...patch,
});
const receipt = {
  issuer_name: 'สวน',
  issuer_address: '',
  issuer_tax_id: '',
  vat_registered: false,
  vat_rate_pct: 7,
  footer_note: '',
};
const alerts = { busy_players: 25, camera_issue_pct: 20, camera_issue_min_plays: 5, gp_adjust_max: 5000 };
const redeem = { min_gp: 500, step_gp: 100, max_bill_pct: 50, token_minutes: 5 };
const ids = (edits: Record<string, unknown>) => problemsOf(edits).map((p) => p.id);

describe('checks before publishing', () => {
  it('finds nothing in good values', () => {
    expect(problemsOf({ legal_docs: { terms: doc(), privacy: doc() }, receipt, admin: alerts, redeem })).toEqual([]);
  });

  it('refuses to put a document in use while its version or text is only a sample, and says where', () => {
    const terms = doc({ version: '0.0-placeholder', body: { th: 'จริง', en: '[Placeholder] Waiting' } });
    expect(problemsOf({ legal_docs: { terms, privacy: doc() } })).toMatchObject([
      { id: 'terms.version', tab: 'docs', doc: 'terms', lang: 'th' },
      { id: 'terms.body.en', tab: 'docs', doc: 'terms', lang: 'en' },
    ]);
    const waiting = { ...terms, placeholder: true };
    expect(problemsOf({ legal_docs: { terms: waiting, privacy: doc() } })).toEqual([]);
  });

  it('needs a Thai title and text', () => {
    const privacy = doc({ title: { th: ' ' }, body: { th: '' } });
    expect(ids({ legal_docs: { terms: doc(), privacy } })).toEqual(['privacy.title.th', 'privacy.body.th']);
  });

  it('needs a 13-digit tax id once VAT is registered', () => {
    expect(ids({ receipt: { ...receipt, vat_registered: true } })).toEqual(['receipt.issuer_tax_id']);
    expect(ids({ receipt: { ...receipt, issuer_tax_id: '123' } })).toEqual(['receipt.issuer_tax_id']);
  });

  it('puts the alert numbers and the adjust limit on their own tabs', () => {
    const wrong = { busy_players: NaN, camera_issue_pct: 101, camera_issue_min_plays: 0, gp_adjust_max: 1.5 };
    expect(problemsOf({ admin: wrong }).map((p) => p.tab)).toEqual(['alerts', 'alerts', 'alerts', 'points']);
  });

  it('wants the least redeem to be a multiple of the step', () => {
    expect(problemsOf({ redeem: { ...redeem, min_gp: 550 } })).toMatchObject([
      { id: 'redeem.min_gp', text: 'ต้องหารด้วย 100 ลงตัว' },
    ]);
  });

  it('does not let card power fall with a higher step, nor divide by zero', () => {
    const table = { steps: ['0-4', '5'], easy: [300, 200], medium: [400, 750], hard: [500, NaN] };
    expect(ids({ atk_table: table })).toEqual(['atk_table.easy.1', 'atk_table.hard.1']);
    expect(ids({ gp_sources: { checkin: 0, play_divisor: 0 } })).toEqual(['gp_sources.play_divisor']);
    expect(ids({ gp_sources: { play_divisor_hard: 0, play_divisor_medium: 1, play_divisor_easy: 8 } })).toEqual([
      'gp_sources.play_divisor_hard',
    ]);
  });

  it('lets a divisor take one decimal place but keeps other GP sources whole', () => {
    expect(problemsOf({ gp_sources: { play_divisor_hard: 1.7, play_divisor_easy: 1.9, checkin: 20 } })).toEqual([]);
    expect(problemsOf({ gp_sources: { play_divisor_hard: 1.75, play_divisor_easy: 0.9 } })).toMatchObject([
      { id: 'gp_sources.play_divisor_easy', text: 'ผลเกม ระดับง่าย ใส่ตัวเลขตั้งแต่ 1 ทศนิยมได้ 1 ตำแหน่ง' },
      { id: 'gp_sources.play_divisor_hard', text: 'ผลเกม ระดับยาก ใส่ตัวเลขตั้งแต่ 1 ทศนิยมได้ 1 ตำแหน่ง' },
    ]);
    expect(problemsOf({ gp_sources: { checkin: 1.5 } })).toMatchObject([
      { id: 'gp_sources.checkin', text: 'เช็กอินสถานีครั้งแรก ใส่จำนวนเต็มตั้งแต่ 0' },
    ]);
  });
});
