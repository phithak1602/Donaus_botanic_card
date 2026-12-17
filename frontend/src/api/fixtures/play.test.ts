import type { PlayResponse } from '@bcq/shared';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const { resolveFixture } = await import('./index');
  return { ...real, api: { ...real.api, get: (path: string) => resolveFixture('GET', path) } };
});

const { resolveFixture } = await import('./index');

let n = 0;
async function playAt(station: number): Promise<PlayResponse> {
  n++;
  return (await resolveFixture('POST', '/plays', {
    checkin_token: `demo-checkin-${station}`,
    client_play_id: `quiz-test-${station}-${n}`,
  })) as PlayResponse;
}

describe('demo play result', () => {
  it('offers the bonus quiz only where the quiz page can open it', async () => {
    for (let station = 1; station <= 10; station++) {
      const r = await playAt(station);
      if (!r.quiz_available) continue;
      await expect(resolveFixture('GET', `/cards/${r.card_id}/quiz`), `station ${station}`).resolves.toBeTruthy();
    }
  });

  it('still offers the quiz on station 9, the design sample', async () => {
    const r = await playAt(9);
    expect(r.quiz_available).toBe(true);
  });

  it('offers the quiz on an explorer spot only where the quiz page can open it', async () => {
    const list = (await resolveFixture('GET', '/explore/spots')) as { id: number }[];
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) {
      n++;
      const r = (await resolveFixture('POST', `/explore/${s.id}/plays`, {
        game_type: 'explorer_lens',
        raw: { rawScore: 50, durationMs: 0, extra: { shots: [0.5, 0.5, 0.5] } },
        duration_ms: 0,
        events_digest: null,
        client_started_at: new Date(0).toISOString(),
        client_play_id: `explore-quiz-test-${s.id}-${n}`,
      })) as PlayResponse;
      if (!r.quiz_available) continue;
      await expect(resolveFixture('GET', `/cards/${r.card_id}/quiz`), `spot ${s.id}`).resolves.toBeTruthy();
    }
  });

  it('stops offering the quiz once it is answered', async () => {
    const before = await playAt(9);
    expect(before.quiz_available).toBe(true);
    await resolveFixture('POST', `/cards/${before.card_id}/quiz`, { choice: 1 });
    const after = await playAt(9);
    expect(after.quiz_available).toBe(false);
  });
});
