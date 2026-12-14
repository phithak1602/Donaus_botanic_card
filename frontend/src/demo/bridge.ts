// Demo bridge (main bundle, tiny, no demo text): a value store that only demo mode writes to (frontend/src/demo/*Impl),
// read by a few pages for a simulated device input (e.g. "you are at explorer spot 1"). Outside demo mode nothing
// ever sets a value, so every useDemoValue() stays undefined and the pages behave as before.
import { useSyncExternalStore } from 'react';

/** Pages that render a <DemoSlot page="…">: the simulate buttons of each are listed in demo/actions.tsx. */
export type DemoPage =
  | 'scanner'
  | 'login'
  | 'register'
  | 'mode'
  | 'payment'
  | 'join'
  | 'result'
  | 'fallback'
  | 'play'
  | 'duel'
  | 'map'
  | 'explore'
  | 'shopLogin'
  | 'shopScan'
  | 'adminLogin';

/** Handlers / state a page lends to its demo buttons (each page's shape is read in demo/actions.tsx). */
export type DemoApi = Record<string, unknown>;

export interface DemoValues {
  /** MapScreen: pretend the player walked into this explorer spot (at = when, so the same spot can come again) */
  'explorer.near'?: { id: number; at: number };
  /** GamePlay: pretend the player is walking (camera / gyro games pause with GamePauseWalk) */
  'play.walking'?: boolean;
}

const values: DemoValues = {};
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function setDemoValue<K extends keyof DemoValues>(key: K, value: DemoValues[K]) {
  values[key] = value;
  subs.forEach((f) => f());
}

export function useDemoValue<K extends keyof DemoValues>(key: K): DemoValues[K] {
  return useSyncExternalStore(
    subscribe,
    () => values[key],
    () => undefined,
  );
}
