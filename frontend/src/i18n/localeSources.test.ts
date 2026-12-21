import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(process.cwd(), 'src/i18n');
const PUBLIC = resolve(process.cwd(), 'public/locales');
const LANGS = ['th', 'en', 'zh'] as const;

type Texts = Record<string, string>;
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

describe('locale files are rebuilt from src/i18n on every build', () => {
  it.each(LANGS.map((lang, i) => [lang, i] as const))('%s: no text lives only in public/locales', (lang, i) => {
    const built = readJson<Texts>(resolve(SRC, 'base', `${lang}.json`));
    for (const file of readdirSync(resolve(SRC, 'extra')).sort()) {
      const extra = readJson<Record<string, string[]>>(resolve(SRC, 'extra', file));
      for (const [key, texts] of Object.entries(extra)) built[key] = texts[i];
    }
    expect(readJson<Texts>(resolve(PUBLIC, `${lang}.json`))).toEqual(built);
  });
});
