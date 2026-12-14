import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueuedPlay } from './queue';

const store = new Map<string, QueuedPlay>();
const post = vi.fn();
let player: number | undefined = 7;

vi.mock('@/api/client', async () => {
  class ApiError extends Error {
    constructor(
      public code: string,
      public status: number,
    ) {
      super(code);
    }
  }
  return { ApiError, isApiError: (e: unknown, code?: string) => e instanceof ApiError && (code == null || e.code === code), api: { post: (...a: unknown[]) => post(...a) } };
});
vi.mock('@/app/queryClient', () => ({ queryClient: { invalidateQueries: vi.fn() } }));
vi.mock('./queue', () => ({
  pendingPlays: async () => [...store.values()].filter((p) => p.result === undefined).sort((a, b) => a.created_at - b.created_at),
  updateQueued: async (p: QueuedPlay) => void store.set(p.id, p),
  removeQueued: async (id: string) => void store.delete(id),
  onQueueChange: () => () => undefined,
  currentPlayerId: () => player,
  belongsTo: (p: QueuedPlay, id: number | undefined) => p.user_id === undefined || p.user_id === id,
}));

const { flushQueue, backoffMs } = await import('./OfflineSync');
const { ApiError } = (await import('@/api/client')) as unknown as { ApiError: new (c: string, s: number) => Error };

const item = (id: string, at = 0): QueuedPlay => ({ id, path: '/plays', body: { client_play_id: id }, created_at: at, tries: 0 });

describe('flushQueue', () => {
  beforeEach(() => {
    store.clear();
    post.mockReset();
    player = 7;
  });

  it("sends only the signed-in player's plays and keeps another player's queued", async () => {
    store.set('mine', { ...item('mine', 1), user_id: 7 });
    store.set('theirs', { ...item('theirs', 2), user_id: 8 });
    store.set('old', item('old', 3));
    post.mockResolvedValue({ play_id: 1 });
    expect(await flushQueue()).toBe(2);
    expect(post.mock.calls.map((c) => (c[1] as { client_play_id: string }).client_play_id)).toEqual(['mine', 'old']);
    expect(store.get('theirs')?.result).toBeUndefined();
    expect(store.get('theirs')?.tries).toBe(0);
  });

  it('keeps every tagged play queued while nobody is signed in', async () => {
    player = undefined;
    store.set('mine', { ...item('mine', 1), user_id: 7 });
    expect(await flushQueue()).toBe(0);
    expect(post).not.toHaveBeenCalled();
  });

  it('stores the answer of a play that went through', async () => {
    store.set('a', item('a'));
    post.mockResolvedValue({ play_id: 1 });
    expect(await flushQueue()).toBe(1);
    expect(store.get('a')!.result).toEqual({ play_id: 1 });
  });

  it('a final refusal (409 CHECKIN_EXPIRED) is stored for the Result page', async () => {
    store.set('a', item('a'));
    post.mockRejectedValue(new ApiError('CHECKIN_EXPIRED', 409));
    await flushQueue();
    expect(store.get('a')!.result).toEqual({ error: { code: 'CHECKIN_EXPIRED', message: 'CHECKIN_EXPIRED' } });
  });

  it('429 / 408 / 5xx stay queued with a back-off; 429 stops the round', async () => {
    store.set('a', item('a', 1));
    store.set('b', item('b', 2));
    post.mockRejectedValueOnce(new ApiError('RATE_LIMITED', 429));
    await flushQueue();
    expect(post).toHaveBeenCalledTimes(1);
    const a = store.get('a')!;
    expect(a.result).toBeUndefined();
    expect(a.last_error).toBe('RATE_LIMITED');
    expect(a.next_try_at).toBeGreaterThan(Date.now());
    // next round: 'a' waits for its back-off, 'b' is sent; a 408 on 'b' also stays queued
    post.mockRejectedValueOnce(new ApiError('HTTP_408', 408));
    await flushQueue();
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1][1]).toEqual({ client_play_id: 'b' });
    expect(store.get('b')!.result).toBeUndefined();
  });

  it('back-off grows and is capped', () => {
    expect(backoffMs(1)).toBe(30_000);
    expect(backoffMs(2)).toBe(60_000);
    expect(backoffMs(20)).toBe(600_000);
  });
});
