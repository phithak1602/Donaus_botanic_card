// Downloads what the walk needs before the greenhouses (weak signal inside, docs/01): every image in the asset
// manifest + the card template files, the current language file, and the game chunks (warmed through the game
// registry). The service worker / HTTP cache keeps them. Failures are counted and skipped.
// Used to be its own page (/preload); now one download per app version, shown as a popup over the map
// (owner, 2026-12-08: "no separate page, a popup, then the map"). It lives at module level, so it keeps going
// when the popup closes or the player moves on, and the popup can come back to the same progress.
import { useSyncExternalStore } from 'react';
import { ELEMENTS, TIERS } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { currentLang } from '@/i18n';
import { frameSrc, habitatSrc, shineSrc, badgeFor } from '@/components/PlantCard/cardAssets';
import { builtGames, loadGame } from '@/games/registry';

export type PartState = 'waiting' | 'loading' | 'done';
export type PartId = 'cards' | 'games' | '3d';
interface Task {
  part: PartId;
  run: () => Promise<number>; // bytes downloaded (0 when unknown)
}

export interface PreloadProgress {
  done: number;
  total: number;
  bytes: number;
  estBytes: number;
  parts: Record<PartId, PartState>;
  /** every task ran (some may have failed: offline / missing file) */
  finished: boolean;
}

/** 3D models (low-poly placeholders, docs/11 C4): none are shipped yet; add their URLs here. */
const MODELS: string[] = [];
const PARALLEL = 4;
const KEY = 'bcq.preloaded';

async function fetchBytes(url: string): Promise<number> {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.blob()).size;
}

function files(): string[] {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const card = [
    ...TIERS.map((t) => frameSrc(t)),
    ...ELEMENTS.map((e) => habitatSrc(e)),
    shineSrc(),
    ...['LC', 'NT', 'VU', 'EN', 'VU (TH)', 'CITES II', 'cultivated', 'hybrid'].map((c) => badgeFor(c)?.src).filter((s): s is string => !!s),
  ];
  return [...new Set([...Object.values(IMG), ...card, `${base}/locales/${currentLang()}.json`])];
}

function buildTasks(): Task[] {
  return [
    ...files().map((u) => ({ part: 'cards' as const, run: () => fetchBytes(u) })),
    ...builtGames().map((id) => ({ part: 'games' as const, run: () => loadGame(id).then(() => 0) })),
    ...MODELS.map((u) => ({ part: '3d' as const, run: () => fetchBytes(u) })),
  ];
}

/** what this version of the app downloads (file list + games): a new list = download again */
export function preloadSignature(): string {
  const s = [...files(), ...builtGames(), ...MODELS].join('|');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${(h >>> 0).toString(36)}-${s.length}`;
}

/** true when this app version's files were all downloaded before (no popup needed) */
export function preloadedBefore(): boolean {
  try {
    return localStorage.getItem(KEY) === preloadSignature();
  } catch {
    return false;
  }
}

const IDLE: PreloadProgress = { done: 0, total: 1, bytes: 0, estBytes: 0, parts: { cards: 'waiting', games: 'waiting', '3d': 'waiting' }, finished: false };
let state: PreloadProgress = IDLE;
let started = false;
const listeners = new Set<() => void>();
const set = (p: PreloadProgress) => {
  state = p;
  listeners.forEach((l) => l());
};

/** start the download once per page load (later calls do nothing) */
export function startPreload() {
  if (started) return;
  started = true;
  const tasks = buildTasks();
  const left: Record<PartId, number> = { cards: 0, games: 0, '3d': 0 };
  tasks.forEach((t) => left[t.part]++);
  const total = tasks.length;
  let done = 0;
  let bytes = 0;
  let byteTasks = 0;
  const byteTotal = tasks.filter((t) => t.part !== 'games').length;
  const startedParts = new Set<PartId>();
  const partState = (id: PartId): PartState => (left[id] === 0 ? 'done' : startedParts.has(id) ? 'loading' : 'waiting');
  const publish = () =>
    set({
      done,
      total,
      bytes,
      estBytes: byteTasks ? Math.max(bytes, (bytes / byteTasks) * byteTotal) : 0,
      parts: { cards: partState('cards'), games: partState('games'), '3d': partState('3d') },
      finished: done >= total,
    });
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next++];
      startedParts.add(task.part);
      publish();
      try {
        bytes += await task.run();
      } catch {
        /* offline / missing file: skip it, the page that needs it shows its fallback */
      }
      if (task.part !== 'games') byteTasks++;
      left[task.part]--;
      done++;
      publish();
    }
  };
  publish();
  void Promise.all(Array.from({ length: PARALLEL }, worker)).then(() => {
    try {
      localStorage.setItem(KEY, preloadSignature());
    } catch {
      /* private mode: the popup shows again next time, quickly (files are cached) */
    }
  });
}

export function usePreloadProgress(): PreloadProgress {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => state,
  );
}

/** the design's frozen state (Preload.dc.html: 72 %, 8.6 / 12 MB, games loading) for ?fixture=design */
export const DESIGN_PROGRESS: PreloadProgress = { done: 72, total: 100, bytes: 8.6e6, estBytes: 12e6, parts: { cards: 'done', games: 'loading', '3d': 'waiting' }, finished: false };

export const mb = (bytes: number) => {
  const v = Math.round(bytes / 1e5) / 10;
  return v.toFixed(1).replace(/\.0$/, '');
};
