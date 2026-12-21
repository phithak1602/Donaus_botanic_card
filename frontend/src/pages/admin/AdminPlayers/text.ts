import { zonedDate, type AdminPlayerListRow } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { nameInText } from '../_shared/nameInText';
import { clockText, errorText, thaiDate } from '../_shared/ui';

export const REASON_MIN = 3;
export const REASON_SHORT = `ใส่เหตุผลอย่างน้อย ${REASON_MIN} ตัวอักษร`;
export const AGE_TH = { adult: 'ผู้ใหญ่', under15: 'เด็กต่ำกว่า 15 ปี' } as const;

export const num = (n: number) => n.toLocaleString('en-US');

export const isFullPhone = (text: string) => /^0[689]\d{8}$/.test(text.replace(/[\s\-().]/g, ''));

export function lastPlayText(at: string | null, now = new Date()): string {
  if (!at) return 'ยังไม่เคยเล่น';
  const day = zonedDate(new Date(at));
  return `${day === zonedDate(now) ? 'วันนี้' : thaiDate(day)} ${clockText(at)} น.`;
}

const NAMES_SHOWN = 5;

export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length > NAMES_SHOWN)
    return `${names.slice(0, NAMES_SHOWN).join(' ')} และอีก ${names.length - NAMES_SHOWN} คน`;
  return `${names.slice(0, -1).join(' ')} และ${nameInText(names[names.length - 1]).trimEnd()}`;
}

export const who = (p: AdminPlayerListRow) => `${p.nickname} เบอร์ ${p.phone_masked}`;

export function playerError(e: unknown): string {
  if (isApiError(e, 'PLAYER_NOT_FOUND')) return 'ไม่พบผู้เล่นนี้ อาจถูกลบไปแล้ว โหลดหน้านี้ใหม่';
  return errorText(e);
}
