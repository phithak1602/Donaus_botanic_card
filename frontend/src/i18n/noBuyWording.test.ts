import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const LANGS = ['th', 'en', 'zh'] as const;

function merged(): Record<(typeof LANGS)[number], Record<string, string>> {
  const out = { th: {}, en: {}, zh: {} } as Record<(typeof LANGS)[number], Record<string, string>>;
  for (const lang of LANGS) {
    Object.assign(out[lang], JSON.parse(readFileSync(join(here, 'base', `${lang}.json`), 'utf8')));
  }
  const extraDir = join(here, 'extra');
  for (const f of readdirSync(extraDir)
    .filter((n) => n.endsWith('.json'))
    .sort()) {
    const data = JSON.parse(readFileSync(join(extraDir, f), 'utf8')) as Record<string, string[]>;
    for (const [key, values] of Object.entries(data)) {
      LANGS.forEach((lang, i) => {
        out[lang][key] = values[i];
      });
    }
  }
  return out;
}

const BUY = { th: /ซื้อ/, en: /\bbuy\b/i, zh: /购买/ };

describe('player copy that also shows during free play', () => {
  const all = merged();

  it.each(['errrunexpired_buy_a_new_run', 'purchase_err_park_closed'])(
    '%s says start, not buy, in every language',
    (key) => {
      for (const lang of LANGS) {
        expect(all[lang][key]).toBeTruthy();
        expect(all[lang][key]).not.toMatch(BUY[lang]);
      }
    },
  );

  it('the run-expired button starts a new run', () => {
    expect(all.th.errrunexpired_buy_a_new_run).toBe('เริ่มรอบใหม่');
    expect(all.en.errrunexpired_buy_a_new_run).toBe('Start a new run');
    expect(all.zh.errrunexpired_buy_a_new_run).toBe('开始新一轮');
  });

  it('the park-closed error keeps the opening hours', () => {
    expect(all.th.purchase_err_park_closed).toBe('สวนปิดแล้ว เริ่มรอบได้ช่วง {{open}}–{{close}} น.');
    expect(all.en.purchase_err_park_closed).toBe('The garden is closed. Start a run between {{open}} and {{close}}');
    expect(all.zh.purchase_err_park_closed).toBe('园区已关闭，请在 {{open}}–{{close}} 开始游戏');
  });
});
