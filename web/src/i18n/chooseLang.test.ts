import { describe, expect, it } from 'vitest';
import type { LanguageSettings } from '@bcq/shared';
import { chooseLang } from './index';

const cfg = (c: Partial<LanguageSettings>): LanguageSettings => ({ enabled: ['th', 'en', 'zh'], default: 'th', fallback: 'en', ...c });

describe('chooseLang (settings.languages)', () => {
  it('a language the player picked wins', () => {
    expect(chooseLang('zh', 'en', cfg({ auto_detect: true }))).toBe('zh');
    expect(chooseLang('en', null, cfg({ default: 'th' }))).toBe('en');
  });
  it('auto_detect: the device language when it is enabled, else default', () => {
    expect(chooseLang(null, 'en', cfg({ auto_detect: true }))).toBe('en');
    expect(chooseLang(null, 'zh', cfg({ auto_detect: true, enabled: ['th', 'en'] }))).toBe('th');
    expect(chooseLang(null, null, cfg({ auto_detect: true, default: 'en' }))).toBe('en');
  });
  it('no auto_detect: default', () => {
    expect(chooseLang(null, 'zh', cfg({ default: 'en' }))).toBe('en');
    expect(chooseLang(null, 'zh', cfg({ auto_detect: false }))).toBe('th');
  });
  it('a disabled pick or default falls through to an enabled language', () => {
    expect(chooseLang('zh', 'en', cfg({ enabled: ['th', 'en'], auto_detect: true }))).toBe('en');
    expect(chooseLang(null, null, cfg({ enabled: ['en'], default: 'th' }))).toBe('en');
  });
  it('without settings: pick, else last used, else device, else Thai', () => {
    expect(chooseLang('en', 'zh', null, 'th')).toBe('en');
    expect(chooseLang(null, 'zh', null, 'en')).toBe('en');
    expect(chooseLang(null, 'zh', null, null)).toBe('zh');
    expect(chooseLang(null, null, null, null)).toBe('th');
  });
});
