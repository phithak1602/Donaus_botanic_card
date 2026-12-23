import { describe, expect, it } from 'vitest';
import { describeChange, shortPair, topicOf } from './changes';

const legal = (body: string, version = '0.0-placeholder') => ({
  terms: { version, effective_date: '2026-12-01', title: { th: 'ข้อตกลงการใช้งาน' }, body: { th: body } },
});

describe('what changed, in plain Thai', () => {
  it('names a changed alert with its unit', () => {
    expect(describeChange('admin', { busy_players: 25 }, { busy_players: 30 })).toEqual([
      { what: 'เตือนว่าแน่นเมื่อมี', before: '25 คน', after: '30 คน' },
    ]);
  });

  it('writes languages by their names', () => {
    const a = { enabled: ['th', 'en', 'zh'], default: 'th', fallback: 'en' };
    expect(describeChange('languages', a, { ...a, enabled: ['th', 'en'], auto_detect: true })).toEqual([
      { what: 'ภาษาที่เปิดให้ผู้เล่น', before: 'ไทย, English, 中文', after: 'ไทย, English' },
      { what: 'ภาษาเริ่มต้น', before: 'ไทย', after: 'ตามภาษาเครื่อง' },
    ]);
  });

  it('calls the version of a document that is not in use by plain words', () => {
    expect(describeChange('legal_docs', legal('ก'), legal('ก', '1.0'))).toEqual([
      { what: 'ข้อตกลงการใช้งาน เวอร์ชัน', before: 'ยังไม่ประกาศใช้', after: '1.0' },
    ]);
  });

  it('shows the part of a long text that differs', () => {
    const start = 'ก'.repeat(300);
    const [c] = describeChange('legal_docs', legal(`${start}เดิม`), legal(`${start}ใหม่`));
    expect(c.before).toContain('เดิม');
    expect(c.after).toContain('ใหม่');
    expect(c.after.length).toBeLessThan(70);
  });

  it('tells which prize was changed, added or removed, not its place in the list', () => {
    const first = { board: 'daily', ranks: '1', gp: 300, item: 'ของที่ระลึกสวน' };
    const season = { board: 'season', ranks: '2-10', gp: 50 };
    expect(describeChange('rank_prizes', [first, season], [season])).toEqual([
      { what: 'รายวัน อันดับ 1', before: 'ของที่ระลึกสวน และ 300 GP', after: 'ไม่มี' },
    ]);
    expect(describeChange('rank_prizes', [season], [{ ...season, gp: 80 }])).toEqual([
      { what: 'ประจำฤดูกาล อันดับ 2 ถึง 10', before: '50 GP', after: '80 GP' },
    ]);
  });

  it('names the level and step of a card power', () => {
    const t = { steps: ['0-4', '5'], easy: [300, 500], medium: [400, 750], hard: [500, 1000] };
    expect(describeChange('atk_table', t, { ...t, hard: [500, 1200] })).toEqual([
      { what: 'ยาก ขั้น 5', before: '1,000', after: '1,200' },
    ]);
  });

  it('names the game GP divisor of each level', () => {
    const g = { play_divisor: 10, play_divisor_hard: 3, play_divisor_medium: 8, play_divisor_easy: 8 };
    expect(describeChange('gp_sources', g, { ...g, play_divisor_hard: 4, play_divisor_easy: 9 })).toEqual([
      { what: 'ผลเกม ระดับง่าย', before: 'ATK หาร 8', after: 'ATK หาร 9' },
      { what: 'ผลเกม ระดับยาก', before: 'ATK หาร 3', after: 'ATK หาร 4' },
    ]);
  });

  it('never shows the name of a setting or field it does not know', () => {
    expect(topicOf('duel_live')).toBe('ค่าอื่นของระบบ');
    expect(JSON.stringify(describeChange('duel_live', { queue: 1 }, { queue: 2 }))).not.toContain('queue');
    expect(JSON.stringify(describeChange('admin', { avg_step_days: 1 }, { avg_step_days: 2 }))).not.toContain('avg');
  });

  it('keeps short texts whole', () => {
    expect(shortPair('ก  ข', 'ค')).toEqual(['ก ข', 'ค']);
  });
});
