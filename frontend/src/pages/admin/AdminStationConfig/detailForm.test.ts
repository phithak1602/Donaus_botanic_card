import { describe, expect, it } from 'vitest';
import type { AdminStationContent } from '@bcq/shared';
import { builtInOf, errorsOf, saveOf, shownFacts, valuesOf } from './detailForm';

const t = (lang: string) => (key: string, opts?: Record<string, unknown>) =>
  opts ? `${lang} ${key} ${String(opts.n)}` : `${lang} ${key}`;

function content(part: Partial<AdminStationContent> = {}): AdminStationContent {
  return {
    station_id: 2,
    revision: 3,
    updated_at: null,
    game: 'leafseeker',
    intro: null,
    house_name: { th: 'เฟิน', en: 'Ferns', zh: '' },
    mascot: 'pruk',
    facts: { th: ['หนึ่ง', '', ''], en: ['', '', ''], zh: ['', '', ''] },
    season: { id: 1, name_th: 'ฤดูกาลที่ 1', editable: true, has_card: true },
    preview: {
      mode: 'medium',
      params: { bugs: 8, wrong_tap_penalty_s: 3 },
      max_atk: 100,
      plays_per_day: 3,
      card_fact: { th: 'การ์ด', en: 'card', zh: '' },
      fallback_lang: 'en',
    },
    ...part,
  };
}

function form(c = content()) {
  const builtIn = builtInOf(c, t);
  const start = valuesOf(c, builtIn);
  return { builtIn, start, values: structuredClone(start) };
}

describe('station detail form', () => {
  it('shows the built-in text of the game where the station has none of its own', () => {
    const { start, builtIn } = form(
      content({
        intro: {
          title: { th: 'หาแมลง' },
          tip: {},
          rules: [
            { img: 'fly', no: true, text: { th: 'กฎ' } },
            { img: 'leaf', no: false, text: { th: 'หาให้ครบ {{n}} ตัว' } },
            { img: 'rock', no: false, text: {} },
          ],
        },
      }),
    );
    expect(start.title).toEqual({ th: 'หาแมลง', en: builtIn.title.en, zh: builtIn.title.zh });
    expect(start.rules[1].text.th).toBe('หาให้ครบ 8 ตัว');
    expect(start.rules[2].text.th).toBe(builtIn.rules[2].text.th);
  });

  it('has nothing to publish until something changes', () => {
    const { start, values, builtIn } = form();
    expect(saveOf(values, start, builtIn)).toBeNull();
  });

  it('sends only the part that changed, and only texts that differ from the built-in ones', () => {
    const { start, values, builtIn } = form();
    values.title.th = '  หา   แมลง ';
    expect(saveOf(values, start, builtIn)).toEqual({
      intro: {
        title: { th: 'หา แมลง' },
        tip: {},
        rules: builtIn.rules.map((r) => ({ img: r.img, no: r.no, text: {} })),
      },
    });
    values.title.th = '';
    values.house.zh = '蕨';
    expect(saveOf(values, start, builtIn)).toEqual({
      intro: null,
      house_name: { th: 'เฟิน', en: 'Ferns', zh: '蕨' },
    });
  });

  it('keeps the number of a rule tied to the level, and leaves other numbers alone', () => {
    const { start, values, builtIn } = form();
    values.rules[1].text.th = 'หา 8 ตัวใน 18 วินาที';
    values.rules[0].text.th = 'กด 8 ครั้ง';
    const intro = saveOf(values, start, builtIn)?.intro;
    expect(intro?.rules[1].text.th).toBe('หา {{n}} ตัวใน 18 วินาที');
    expect(intro?.rules[0].text.th).toBe('กด 8 ครั้ง');
    values.rules[1].text.th = 'ใน 18 วินาที หา8ตัว';
    expect(saveOf(values, start, builtIn)?.intro?.rules[1].text.th).toBe('ใน 18 วินาที หา{{n}}ตัว');
    values.rules[1].text.th = '8 ตัว';
    expect(saveOf(values, start, builtIn)?.intro?.rules[1].text.th).toBe('{{n}} ตัว');
  });

  it('closes the gaps between plant lines', () => {
    const { start, values, builtIn } = form();
    values.facts.th = ['', ' สอง ', 'สาม'];
    values.mascot = 'bua';
    expect(saveOf(values, start, builtIn)).toEqual({
      mascot: 'bua',
      facts: { th: ['สอง', 'สาม'], en: [], zh: [] },
    });
  });

  it('counts Thai letters as people see them and complains only about texts that changed', () => {
    const { start, values } = form(content({ house_name: { th: 'ก'.repeat(40), en: '', zh: '' } }));
    values.title.th = 'กี่'.repeat(20);
    expect([...errorsOf(values, start)]).toEqual([]);
    values.title.th += 'ก';
    values.rules[2].text.en = 'x'.repeat(25);
    values.house.th = ' ';
    expect([...errorsOf(values, start)]).toEqual([
      ['title.th', 'ยาวเกิน 20 ตัวอักษร'],
      ['rule3.en', 'ยาวเกิน 24 ตัวอักษร'],
      ['house.th', 'ต้องมีชื่อภาษาไทย'],
    ]);
  });

  it('previews the plant lines a player of that language gets', () => {
    const c = content();
    expect(shownFacts(c.facts, 'zh', c.preview)).toEqual(['หนึ่ง']);
    const empty = { th: ['', '', ''], en: ['', '', ''], zh: ['', '', ''] };
    expect(shownFacts(empty, 'en', c.preview)).toEqual(['card']);
    expect(shownFacts(empty, 'zh', c.preview)).toEqual([]);
  });
});
