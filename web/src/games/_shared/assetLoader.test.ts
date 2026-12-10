import { beforeEach, describe, expect, it, vi } from 'vitest';
import { __clearAssetCache, preloadImages } from './assetLoader';

describe('preloadImages', () => {
  beforeEach(() => __clearAssetCache());

  it('loads each url once, reports progress and never rejects', async () => {
    const load = vi.fn(async (u: string) => {
      if (u.includes('bad')) throw new Error('404');
    });
    const progress: [number, number][] = [];
    const r = await preloadImages(['a.webp', 'b.webp', 'a.webp', 'bad.webp', ''], { load, onProgress: (d, t) => progress.push([d, t]) });
    expect(load).toHaveBeenCalledTimes(3);
    expect(r.loaded.sort()).toEqual(['a.webp', 'b.webp']);
    expect(r.failed).toEqual(['bad.webp']);
    expect(progress[0]).toEqual([0, 3]);
    expect(progress.at(-1)).toEqual([3, 3]);
  });

  it('does not fetch a loaded image again, but retries a failed one', async () => {
    const load = vi.fn(async (u: string) => {
      if (u === 'x.webp' && load.mock.calls.filter((c) => c[0] === 'x.webp').length === 1) throw new Error('offline');
    });
    await preloadImages(['ok.webp', 'x.webp'], { load });
    const r = await preloadImages(['ok.webp', 'x.webp'], { load });
    expect(load.mock.calls.filter((c) => c[0] === 'ok.webp')).toHaveLength(1);
    expect(r.loaded.sort()).toEqual(['ok.webp', 'x.webp']);
  });

  it('times out a hanging image', async () => {
    const r = await preloadImages(['slow.webp'], { load: () => new Promise(() => undefined), timeoutMs: 20 });
    expect(r.failed).toEqual(['slow.webp']);
  });
});
