// Result page helper for a play saved offline (PlayResultState.queued): follows the IndexedDB entry until OfflineSync
// sends it. status: waiting (not sent yet) → sent (result = the POST /plays answer) | refused (4xx, error.code e.g.
// CHECKIN_EXPIRED: the play did not count) · missing = no such entry (already removed).
import { useEffect, useState } from 'react';
import type { PlayResponse } from '@bcq/shared';
import { getQueued, onQueueChange, type QueuedPlay } from './queue';

export type QueuedPlayStatus =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'waiting'; item: QueuedPlay }
  | { status: 'sent'; item: QueuedPlay; result: PlayResponse }
  | { status: 'refused'; item: QueuedPlay; error: { code: string; message?: string } };

export function queuedStatus(item: QueuedPlay | undefined): QueuedPlayStatus {
  if (!item) return { status: 'missing' };
  if (item.result === undefined) return { status: 'waiting', item };
  const r = item.result as { error?: { code: string; message?: string } };
  if (r && typeof r === 'object' && r.error) return { status: 'refused', item, error: r.error };
  return { status: 'sent', item, result: item.result as PlayResponse };
}

export function useQueuedPlay(clientPlayId: string | null | undefined): QueuedPlayStatus {
  const [s, setS] = useState<QueuedPlayStatus>({ status: clientPlayId ? 'loading' : 'missing' });
  useEffect(() => {
    if (!clientPlayId) return;
    let alive = true;
    const read = () =>
      void getQueued(clientPlayId).then(
        (it) => alive && setS(queuedStatus(it)),
        () => alive && setS({ status: 'missing' }),
      );
    read();
    const off = onQueueChange(read);
    return () => {
      alive = false;
      off();
    };
  }, [clientPlayId]);
  return s;
}
