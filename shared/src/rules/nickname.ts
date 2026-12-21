// Nickname filter (players include children). Leaderboards only ever show nicknames.

const BLOCKED = [
  // Thai
  'ควย',
  'หี',
  'เหี้ย',
  'สัส',
  'สัด',
  'เย็ด',
  'แตด',
  'ระยำ',
  'ชาติหมา',
  'อีดอก',
  'ไอ้สัตว์',
  'มึง',
  'กู',
  'ส้นตีน',
  'จัญไร',
  'ดอกทอง',
  'กะหรี่',
  // English
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'dick',
  'pussy',
  'asshole',
  'bastard',
  'slut',
  'whore',
  'nigger',
  'nigga',
  'porn',
  'sex',
  // Chinese
  '操',
  '傻逼',
  '妈的',
  '他妈',
  '屄',
  '鸡巴',
  '婊子',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' };

function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[013457@$]/g, (c) => LEET[c] ?? c)
    .replace(/[\s._\-*·]+/g, '');
}

export function isNicknameClean(name: string): boolean {
  const n = normalise(name);
  return !BLOCKED.some((w) => n.includes(normalise(w)));
}

export type NicknameCheck =
  { ok: true; value: string } | { ok: false; code: 'NICKNAME_EMPTY' | 'NICKNAME_LONG' | 'NICKNAME_BAD' };

export function checkNickname(raw: string, maxLen = 20): NicknameCheck {
  const value = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!value) return { ok: false, code: 'NICKNAME_EMPTY' };
  if ([...value].length > maxLen) return { ok: false, code: 'NICKNAME_LONG' };
  if (!isNicknameClean(value)) return { ok: false, code: 'NICKNAME_BAD' };
  return { ok: true, value };
}

const ADJ = ['นักสำรวจ', 'นักพฤกษ์', 'ผู้พิทักษ์', 'นักเดินป่า', 'นักสะสม'];
const NOUN = ['ใบไม้', 'กล้วยไม้', 'บัวหลวง', 'เฟิน', 'กระบองเพชร', 'ผีเสื้อ', 'หม้อข้าว'];

export interface NicknameWords {
  adj: string[];
  noun: string[];
}

export function isRandomNickname(name: string, words: NicknameWords = { adj: ADJ, noun: NOUN }): boolean {
  const base = /^(.+)[1-9]\d$/u.exec(name)?.[1];
  if (!base || !isNicknameClean(name)) return false;
  return words.adj.some((a) => base.startsWith(a) && words.noun.includes(base.slice(a.length)));
}

/** Random safe nickname used when staff replace a reported name. */
export function randomNickname(rnd: () => number = Math.random): string {
  const a = ADJ[Math.floor(rnd() * ADJ.length)];
  const b = NOUN[Math.floor(rnd() * NOUN.length)];
  return `${a}${b}${Math.floor(rnd() * 90 + 10)}`;
}
