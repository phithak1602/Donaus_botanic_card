import { describe, expect, it } from 'vitest';
import { missingParts, parseStatus, splitName, statusPill, statusText, translationGap } from './cardUi';

describe('statusText and parseStatus', () => {
  it('round-trips a status with a CITES appendix', () => {
    const text = statusText({ status_iucn: 'EN', cites: 'II' });
    expect(text).toBe('EN CITES II');
    expect(parseStatus(text)).toEqual({ status_iucn: 'EN', cites: 'II' });
  });

  it('reads a status without CITES', () => {
    expect(parseStatus('VU')).toEqual({ status_iucn: 'VU', cites: null });
  });

  it('reads CITES alone', () => {
    expect(parseStatus('CITES I')).toEqual({ status_iucn: null, cites: 'I' });
  });

  it('still reads the older dot and comma forms', () => {
    expect(parseStatus('EN · CITES II')).toEqual({ status_iucn: 'EN', cites: 'II' });
    expect(parseStatus('EN, CITES II')).toEqual({ status_iucn: 'EN', cites: 'II' });
  });

  it('treats an empty field as no status', () => {
    expect(parseStatus('  ')).toEqual({ status_iucn: null, cites: null });
  });
});

describe('what a card still needs', () => {
  it('names each missing part once per language', () => {
    const missing = ['th.quiz.q', 'th.quiz.0', 'en.name', 'en.facts.0', 'en.facts.2'];
    expect(missingParts(missing, 'th')).toEqual(['คำถามโบนัส']);
    expect(missingParts(missing, 'en')).toEqual(['ชื่อพืช', 'ข้อเท็จจริงหน้าสถานี']);
    expect(missingParts(missing, 'zh')).toEqual([]);
  });

  it('says which translations have gaps', () => {
    expect(translationGap(['en.name', 'zh.place'])).toBe('ขาด EN, 中文');
    expect(translationGap(['zh.place'])).toBe('ขาด 中文');
    expect(translationGap(['th.place'])).toBe('ครบ');
  });

  it('has two states only', () => {
    expect(statusPill(true)).toEqual(['ข้อมูลครบ', 'ok']);
    expect(statusPill(false)).toEqual(['รอข้อมูล', 'neutral']);
  });

  it('splits the other name in brackets from the plant name', () => {
    expect(splitName('เขนงนายพราน (หม้อข้าวหม้อแกงลิง)')).toEqual({
      main: 'เขนงนายพราน',
      alias: 'หม้อข้าวหม้อแกงลิง',
    });
    expect(splitName('ฝ้าย')).toEqual({ main: 'ฝ้าย', alias: '' });
  });
});
