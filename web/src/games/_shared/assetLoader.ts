// Preloads (and decodes) the images a game needs before it starts, with progress. Never rejects: an image that
// fails is listed in `failed` and the game shows its fallback image (GameImage / ASSETS-STATUS.md).
import { useEffect, useState } from 'react';

export interface PreloadResult {
  loaded: string[];
  failed: string[];
}

export type ImageLoader = (url: string) => Promise<void>;

const cache = new Map<string, Promise<boolean>>();

/** Browser loader: new Image() + decode() (decoding off the main thread where supported). */
export const loadImage: ImageLoader = (url) =>
  new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') img.decode().then(resolve, () => resolve());
      else resolve();
    };
    img.onerror = () => reject(new Error(`image failed: ${url}`));
    img.src = url;
  });

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  if (!ms) return p;
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e) => {
        clearTimeout(id);
        reject(e);
      },
    );
  });
}

/**
 * Loads every url once (duplicates and urls loaded earlier are not fetched again). onProgress(done, total) after each.
 * `timeoutMs` per image (default 15 s) so a hanging request cannot block the game forever.
 */
export async function preloadImages(
  urls: string[],
  opts: { onProgress?: (done: number, total: number) => void; load?: ImageLoader; timeoutMs?: number } = {},
): Promise<PreloadResult> {
  const list = [...new Set(urls.filter(Boolean))];
  const load = opts.load ?? loadImage;
  const timeout = opts.timeoutMs ?? 15_000;
  let done = 0;
  const loaded: string[] = [];
  const failed: string[] = [];
  opts.onProgress?.(0, list.length);
  await Promise.all(
    list.map(async (u) => {
      let p = cache.get(u);
      if (!p) {
        p = withTimeout(load(u), timeout).then(
          () => true,
          () => false,
        );
        cache.set(u, p);
        // a failure may be temporary (offline): allow a later retry
        void p.then((ok) => {
          if (!ok) cache.delete(u);
        });
      }
      if (await p) loaded.push(u);
      else failed.push(u);
      opts.onProgress?.(++done, list.length);
    }),
  );
  return { loaded, failed };
}

/** React: preload while mounted. progress 0–1; done = everything settled (loaded or failed). */
export function usePreload(urls: string[]): { progress: number; done: boolean; failed: string[] } {
  const key = urls.join('|');
  const [s, setS] = useState({ progress: urls.length ? 0 : 1, done: !urls.length, failed: [] as string[] });
  useEffect(() => {
    let alive = true;
    setS({ progress: urls.length ? 0 : 1, done: !urls.length, failed: [] });
    void preloadImages(urls, { onProgress: (d, t) => alive && setS((x) => ({ ...x, progress: t ? d / t : 1 })) }).then((r) => {
      if (alive) setS({ progress: 1, done: true, failed: r.failed });
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return s;
}

/** Tests only. */
export function __clearAssetCache() {
  cache.clear();
}
