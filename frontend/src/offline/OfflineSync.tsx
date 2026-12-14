// Sends queued game results when the device is back online (and on start, and every 30 s while items wait).
import { useEffect } from 'react';
import { api, isApiError } from '@/api/client';
import { queryClient } from '@/app/queryClient';
import { pendingPlays, updateQueued, removeQueued, onQueueChange, currentPlayerId, belongsTo } from './queue';

let running = false;

/** The server's answer is final (the play did not count): stored for the Result page, never retried. */
const FINAL_STATUS = new Set([400, 401, 403, 404, 409, 422]);

/** Wait before the next try after a temporary failure: 30 s, 1 min, 2 min … up to 10 min. */
export const backoffMs = (tries: number) => Math.min(10 * 60_000, 30_000 * 2 ** Math.max(0, tries - 1));

export async function flushQueue(): Promise<number> {
  if (running || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
  running = true;
  let sent = 0;
  try {
    const now = Date.now();
    const playerId = currentPlayerId();
    for (const item of await pendingPlays()) {
      if (item.next_try_at && item.next_try_at > now) continue;
      if (!belongsTo(item, playerId)) continue;
      try {
        const res = await api.post(item.path, item.body);
        await updateQueued({ ...item, tries: item.tries + 1, result: res });
        sent++;
      } catch (e) {
        if (isApiError(e, 'OFFLINE')) break; // still offline: stop, try later
        if (isApiError(e) && FINAL_STATUS.has(e.status)) {
          // the server refused it (e.g. CHECKIN_EXPIRED): keep the reason for the Result page, never retry
          await updateQueued({ ...item, tries: item.tries + 1, result: { error: { code: e.code, message: e.message } } });
        } else {
          // temporary (429 RATE_LIMITED, 408, 5xx …): keep it queued and try again later (POST /plays is idempotent
          // on client_play_id, so a retry can never count twice)
          const tries = item.tries + 1;
          await updateQueued({ ...item, tries, last_error: isApiError(e) ? e.code : String((e as Error)?.message ?? e), next_try_at: Date.now() + backoffMs(tries) });
          if (isApiError(e) && e.status === 429) break; // rate limited: stop sending the rest for now
        }
      }
    }
  } finally {
    running = false;
  }
  // a queued play that went through changes GP, station states and cards: refresh everything (['run'], ['cards'],
  // ['brief', id], GP history …)
  if (sent) void queryClient.invalidateQueries();
  return sent;
}

export { removeQueued };

export function OfflineSync() {
  useEffect(() => {
    const go = () => void flushQueue();
    go();
    window.addEventListener('online', go);
    // only changes made outside a flush (a new play queued): the flush's own updates must not start another
    // flush right away (a 5xx would otherwise be retried in a tight loop instead of every 30 s)
    const off = onQueueChange(() => {
      if (!running) setTimeout(go, 50);
    });
    const iv = setInterval(go, 30_000);
    return () => {
      window.removeEventListener('online', go);
      off();
      clearInterval(iv);
    };
  }, []);
  return null;
}
