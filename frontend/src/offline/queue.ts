// Offline queue (docs/03 · "ถ้าออฟไลน์ตอนจบเกม"): game results are stored in IndexedDB and sent when online.
// Each entry carries a client id so the server can ignore a duplicate if a send succeeded but the reply was lost.
import { openDB, type IDBPDatabase } from 'idb';
import type { Me } from '@bcq/shared';
import { queryClient } from '@/app/queryClient';

export interface QueuedPlay {
  id: string; // client_play_id (uuid)
  path: string; // '/plays' or '/explore/:spot/plays'
  user_id?: number;
  body: Record<string, unknown>;
  created_at: number;
  tries: number;
  last_error?: string;
  /** back-off after a temporary failure (429 / 408 / 5xx): not sent again before this time (ms) */
  next_try_at?: number;
  /** Filled in once the server accepted it, so the Result page can show the final outcome. */
  result?: unknown;
}

const DB = 'bcq-offline';
const STORE = 'plays';
let dbp: Promise<IDBPDatabase> | null = null;
const db = () =>
  (dbp ??= openDB(DB, 1, {
    upgrade(d) {
      d.createObjectStore(STORE, { keyPath: 'id' });
    },
  }));

export const currentPlayerId = (): number | undefined => queryClient.getQueryData<Me | null>(['me'])?.id;

export const belongsTo = (item: QueuedPlay, playerId: number | undefined) => item.user_id === undefined || item.user_id === playerId;

export const newClientId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export async function enqueuePlay(path: string, body: Record<string, unknown>, id = newClientId(), userId = currentPlayerId()): Promise<QueuedPlay> {
  const item: QueuedPlay = { id, path, body: { ...body, client_play_id: id }, created_at: Date.now(), tries: 0, user_id: userId };
  await (await db()).put(STORE, item);
  notify();
  return item;
}

export async function pendingPlays(): Promise<QueuedPlay[]> {
  const all = (await (await db()).getAll(STORE)) as QueuedPlay[];
  return all.filter((p) => p.result === undefined).sort((a, b) => a.created_at - b.created_at);
}

export async function getQueued(id: string): Promise<QueuedPlay | undefined> {
  return (await (await db()).get(STORE, id)) as QueuedPlay | undefined;
}

export async function updateQueued(item: QueuedPlay) {
  await (await db()).put(STORE, item);
  notify();
}

export async function removeQueued(id: string) {
  await (await db()).delete(STORE, id);
  notify();
}

type Listener = () => void;
const listeners = new Set<Listener>();
export function onQueueChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  listeners.forEach((f) => f());
}
