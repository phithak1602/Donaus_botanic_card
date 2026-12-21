import { describe, expect, it } from 'vitest';
import { cardMissing, missingByLang, type AdminCardContent, type CardTextState } from '../api-admin-cards';
import type { Lang } from '../types';

const per = <T>(f: (l: Lang) => T): Record<Lang, T> => ({ th: f('th'), en: f('en'), zh: f('zh') });
const text = (): AdminCardContent => ({ front_fact: 'a', traits: 'b', significance: 'c', did_you_know: 'd' });
const full = (): CardTextState => ({
  kind: 'hero',
  station: true,
  names: per(() => 'name'),
  places: per(() => 'place'),
  content: per(text),
  quiz: { ...per(() => ({ q: 'q?', choices: ['yes', 'no'] })), answer: 0 },
  facts: per(() => ['1', '2', '3']),
  lines: per(() => ['hello']),
});

describe('cardMissing', () => {
  it('finds nothing in a card with every text in three languages', () => {
    expect(cardMissing(full())).toEqual([]);
  });

  it('names each empty field with its language, and spaces do not count as text', () => {
    const card = full();
    card.names.zh = null;
    card.content.en.traits = '   ';
    card.facts.th = ['1', '', '3'];
    card.lines.en = [' '];
    expect(cardMissing(card)).toEqual(['th.facts.1', 'en.traits', 'en.lines', 'zh.name']);
  });

  it('asks every language for as many choices as the Thai question has', () => {
    const card = full();
    card.quiz!.th.choices = ['1', '2', '3'];
    expect(cardMissing(card)).toEqual(['en.quiz.2', 'zh.quiz.2']);
    card.quiz = null;
    expect(cardMissing(card).filter((k) => k.startsWith('th.'))).toEqual(['th.quiz.q', 'th.quiz.0', 'th.quiz.1']);
  });

  it('does not ask a secret card for a question, nor a card without a station for facts and a greeting', () => {
    const card = { ...full(), kind: 'secret' as const, station: false, quiz: null };
    card.facts = per(() => []);
    card.lines = per(() => []);
    expect(cardMissing(card)).toEqual([]);
  });

  it('counts the empty fields of each language', () => {
    expect(missingByLang(['th.name', 'zh.name', 'zh.quiz.q'])).toEqual({ th: 1, en: 0, zh: 2 });
    expect(missingByLang([])).toEqual({ th: 0, en: 0, zh: 0 });
  });
});
