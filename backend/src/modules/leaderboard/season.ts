import { zonedDate, type I18nText } from '@bcq/shared';
import { one, type Db } from '../../db';
import { notFound } from '../../lib/errors';
import { now } from '../../lib/time';
import { seasonFor } from '../runs/service';

export interface BoardSeason {
  id: number;
  name: I18nText;
  startsAt: Date;
  endsAt: Date;
}

interface SeasonRow {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  starts_at: Date;
  ends_at: Date;
}

const COLS = 'id, name_th, name_en, name_zh, starts_at, ends_at';

export async function resolveSeason(db: Db, requested?: number): Promise<BoardSeason | null> {
  let s: SeasonRow | null;
  if (requested != null) {
    s = await one<SeasonRow>(db, `SELECT ${COLS} FROM seasons WHERE id = ?`, [requested]);
    if (!s) throw notFound('SEASON_NOT_FOUND');
  } else {
    const id = await seasonFor(db, now());
    s =
      id != null
        ? await one<SeasonRow>(db, `SELECT ${COLS} FROM seasons WHERE id = ?`, [id])
        : await one<SeasonRow>(
            db,
            `SELECT ${COLS} FROM seasons ORDER BY (status = 'live') DESC, starts_at DESC LIMIT 1`,
          );
  }
  if (!s) return null;
  const name: I18nText = { th: s.name_th };
  if (s.name_en) name.en = s.name_en;
  if (s.name_zh) name.zh = s.name_zh;
  return { id: Number(s.id), name, startsAt: s.starts_at, endsAt: s.ends_at };
}

export async function seasonStartDay(db: Db): Promise<string | null> {
  const season = await resolveSeason(db);
  return season ? zonedDate(season.startsAt) : null;
}
