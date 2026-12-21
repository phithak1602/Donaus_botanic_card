import {
  zonedDate,
  type AdminReviewDoneItem,
  type AdminReviewName,
  type AdminReviewPlay,
  type GameId,
} from '@bcq/shared';
import { isApiError } from '@/api/client';
import { GAME_TH, clockText, errorText, thaiDate } from '../_shared/ui';

export const NOTICE_TITLE = 'ชื่อเล่นของคุณถูกเปลี่ยน';
export const NOTICE_BODY = 'ชื่อเดิมไม่เหมาะกับการขึ้นอันดับ เจ้าหน้าที่จึงเปลี่ยนให้ คะแนน การ์ด และ GP ยังอยู่ครบ';
export const NO_REASON = 'ไม่ระบุเหตุผล';

export const num = (n: number) => n.toLocaleString('en-US');

const seconds = (ms: number) => {
  const s = ms / 1000;
  return String(s < 10 ? Math.round(s * 10) / 10 : Math.round(s));
};

export function flagText(p: AdminReviewPlay): string {
  const out = p.flags.map((f) => {
    if (f === 'too_fast') return `จบใน ${seconds(p.duration_ms)} วินาที`;
    if (f === 'too_long') return `เล่นนาน ${Math.max(1, Math.round(p.duration_ms / 60_000))} นาที`;
    if (f === 'tap_rate') {
      const taps = p.digest.maxTapsPerSecond ?? p.digest.max_taps_per_second;
      return taps ? `แตะ ${Math.round(taps)} ครั้งต่อวินาที` : 'แตะเร็วเกินคน';
    }
    if (f === 'over_max')
      return p.theoretical_max ? `ได้ ${num(p.raw_score)} คะแนน จากเต็ม ${num(p.theoretical_max)}` : 'คะแนนเกินที่เกมให้ได้';
    return 'ผลเล่นผิดปกติ';
  });
  return out.join(' ') || 'ผลเล่นผิดปกติ';
}

const FLAG_TH: Record<string, string> = {
  too_fast: 'จบเร็วผิดปกติ',
  too_long: 'เล่นนานผิดปกติ',
  tap_rate: 'แตะเร็วเกินคน',
  over_max: 'คะแนนเกินที่เกมให้ได้',
};

export function stationText(p: AdminReviewPlay): string {
  const game = GAME_TH[p.game_type as GameId];
  if (p.station_id == null) return 'จุดสำรวจ';
  return game ? `สถานี ${p.station_id} ${game}` : `สถานี ${p.station_id}`;
}

export function whenText(iso: string): string {
  const day = zonedDate(new Date(iso));
  return `${day === zonedDate(new Date()) ? '' : `${thaiDate(day)} `}${clockText(iso)} น.`;
}

export function waitText(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'ไม่ถึง 1 นาที';
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} ชม. ${minutes % 60} นาที` : `${hours} ชม.`;
  return `${num(Math.floor(hours / 24))} วัน`;
}

export const groupWord = (x: { group_kind: AdminReviewName['group_kind'] }) =>
  x.group_kind === 'school' ? 'กลุ่มโรงเรียน' : 'ทีม';

export function doneText(x: AdminReviewDoneItem): { subject: string; result: string; detail: string | null } {
  const why = x.kind === 'play' ? x.flags.map((f) => FLAG_TH[f] ?? 'ผลเล่นผิดปกติ') : x.reasons;
  const result = {
    ok: 'ยืนยันคะแนน',
    void: 'ตัดคะแนน',
    keep: 'ให้ใช้ชื่อนี้ต่อ',
    replace: `เปลี่ยนเป็น ${x.name}`,
  }[x.decision];
  const subject =
    x.kind === 'play'
      ? `คะแนน ${x.station_id == null ? 'จุดสำรวจ' : `สถานี ${x.station_id}`}`
      : x.kind === 'user'
        ? 'ชื่อเล่น'
        : 'ชื่อทีมหรือกลุ่ม';
  return { subject, result, detail: [...why, x.note].filter(Boolean).join(' ') || null };
}

export function reviewError(e: unknown, about: string): string {
  if (isApiError(e, 'ALREADY_REVIEWED') || isApiError(e, 'NOTHING_PENDING')) return `${about}มีคนตรวจไปแล้ว โหลดหน้านี้ใหม่`;
  if (isApiError(e, 'NAME_NOT_SUGGESTED')) return 'ใช้ชื่อนี้ไม่ได้ กดสุ่มใหม่แล้วลองอีกครั้ง';
  return errorText(e);
}
