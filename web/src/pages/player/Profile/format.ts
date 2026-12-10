// Run labels shared by Profile and RunHistory.
import type { TFunction } from 'i18next';
import type { Lang, Mode } from '@bcq/shared';
import { fmtDate } from '@/i18n';

/** Profile shows the difficulty as stars (design: ★★☆ for a medium run). */
export const STARS: Record<Mode, string> = { easy: '★☆☆', medium: '★★☆', hard: '★★★' };
export const MODE_KEY: Record<Mode, string> = { easy: 'common_easy', medium: 'common_medium_2', hard: 'common_hard' };
export const MODE_BG: Record<Mode, string> = { easy: '#BFE3B4', medium: '#E8C95A', hard: '#E8A08F' };
export const KIND_KEY = { solo: 'runhistory_solo', team: 'common_team', school: 'common_school' } as const;

export const bkkToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

/** "วันนี้" or "20 ธ.ค." (Bangkok date the run was bought; the list is newest first, so no year) */
export function runDay(playDate: string, t: TFunction, lang: Lang): string {
  return playDate === bkkToday()
    ? t('common_today')
    : fmtDate(`${playDate}T12:00:00+07:00`, { day: 'numeric', month: 'short' }, lang);
}
