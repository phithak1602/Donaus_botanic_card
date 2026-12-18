import { exec, getPool, type Db } from '../db';
import { addMinutes, now } from '../lib/time';

export const REVIEW_KEEP_DAYS = 180;

export async function sweepRunReviews(db: Db, at: Date): Promise<number> {
  const r = await exec(db, 'DELETE FROM run_reviews WHERE created_at < ?', [
    addMinutes(at, -REVIEW_KEEP_DAYS * 24 * 60),
  ]);
  return r.affectedRows;
}

export function sweepRunReviewsJob(): Promise<number> {
  return sweepRunReviews(getPool(), now());
}
