import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameId, Lang, StationIntro } from '@bcq/shared';
import { STATION_CONTENT_LIMITS, textLength } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import en from '../../../../public/locales/en.json';
import th from '../../../../public/locales/th.json';
import zh from '../../../../public/locales/zh.json';
import IntroScreen from '../GameIntro/IntroScreen';
import { GAME_CONTENT, introContent, type TFn } from './stationContent';

const TEXTS: Record<Lang, Record<string, string>> = { th, en, zh };
const say =
  (lang: Lang): TFn =>
  (key, opts) =>
    (TEXTS[lang][key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));

const OWN: StationIntro = {
  title: { th: 'ไล่แมลงลงหม้อ' },
  tip: { th: 'ผึ้งเป็นเพื่อนเรานะ' },
  rules: [
    { img: 'ant', no: true, text: { th: 'ห้ามตีมด' } },
    { img: '/uploads/stations/s1-0123456789abcdef.webp', no: false, text: {} },
    { img: 'bee', no: false, text: { en: 'Bees are fine' } },
  ],
};

afterEach(cleanup);

describe('texts and pictures of the intro page', () => {
  it('every station game has built-in texts in the three languages when staff wrote nothing', () => {
    for (const game of Object.keys(GAME_CONTENT) as GameId[])
      for (const lang of ['th', 'en', 'zh'] as const) {
        const c = introContent(
          say(lang),
          lang,
          game,
          { bugs: 5, wrong_tap_penalty_s: 5, items_for_max: 9, flowers: 6 },
          null,
        );
        for (const text of [c.title, c.tip, ...c.rules.map((r) => r.text)]) {
          expect(text).not.toBe('');
          expect(text).not.toMatch(/gameintro_|\{\{/);
        }
        expect(c.rules.every((r) => r.src)).toBe(true);
        expect(textLength(c.title)).toBeLessThanOrEqual(STATION_CONTENT_LIMITS.title);
      }
  });

  it('staff texts and pictures win, and a language left empty keeps the built-in text', () => {
    const thai = introContent(say('th'), 'th', 'pitcher', {}, OWN);
    expect(thai).toMatchObject({ title: 'ไล่แมลงลงหม้อ', tip: 'ผึ้งเป็นเพื่อนเรานะ' });
    expect(thai.rules[0]).toMatchObject({ src: IMG.ant, no: true, text: 'ห้ามตีมด' });
    expect(thai.rules[1]).toMatchObject({ src: OWN.rules[1].img, fallback: IMG.pitcher, text: 'ให้ตกลงหม้อ' });
    expect(thai.rules[2]).toMatchObject({ no: false, text: 'ห้ามตีผึ้ง ผีเสื้อ' });
    const english = introContent(say('en'), 'en', 'pitcher', {}, OWN);
    expect(english.title).toBe('Pitcher Swat');
    expect(english.rules.map((r) => r.text)).toEqual(['Swat ants, flies', 'Into the pitcher', 'Bees are fine']);
  });

  it('the number in a rule follows the level of the player', () => {
    const intro: StationIntro = {
      title: {},
      tip: {},
      rules: [
        { img: 'horsetail', no: false, text: { th: 'หมุนกอไม้ {{n}}' } },
        { img: 'magnifier', no: false, text: { th: 'หาให้ครบ {{n}} ตัว' } },
        { img: 'stopwatch', no: true, text: {} },
      ],
    };
    const text = (bugs: number) =>
      introContent(say('th'), 'th', 'leafseeker', { bugs, wrong_tap_penalty_s: 5 }, intro).rules.map((r) => r.text);
    expect(text(3)).toEqual(['หมุนกอไม้ ', 'หาให้ครบ 3 ตัว', 'แตะผิด −5 วิ']);
    expect(text(8)[1]).toBe('หาให้ครบ 8 ตัว');
  });

  it('the page shows them in order: number, level, name, three rules, tip, mascot', () => {
    const t = say('th');
    render(
      <MemoryRouter>
        <IntroScreen
          t={t}
          lang="th"
          no={1}
          mode="medium"
          time="60 วิ"
          content={introContent(t, 'th', 'pitcher', {}, OWN)}
          bg="bg_greenhouse"
          mascot="bua"
          back="/station/1"
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('ไล่แมลงลงหม้อ');
    const rules = screen.getAllByRole('listitem');
    expect(rules.map((r) => r.textContent)).toEqual(['ห้ามตีมด', 'ให้ตกลงหม้อ', 'ห้ามตีผึ้ง ผีเสื้อ']);
    expect(within(rules[1]).getByRole('presentation', { hidden: true }).getAttribute('src')).toBe(OWN.rules[1].img);
    expect(screen.getByText('ผึ้งเป็นเพื่อนเรานะ')).toBeTruthy();
    expect(screen.getByRole('img').getAttribute('src')).toBe(IMG.mascot_bua);
  });
});
