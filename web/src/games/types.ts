// MiniGame interface (docs/05). A game never calls the API, never reads routes or localStorage:
// everything arrives in mount() options and the result leaves through onEnd(raw).
import type { DifficultyParams, GameId, Lang, Mode, PlantContent, RawResult } from '@bcq/shared';

export type Capability = 'camera' | 'gyro' | 'geo' | 'webgl';

export interface MountOptions {
  mode: Mode;
  params: DifficultyParams;
  plant: PlantContent;
  lang: Lang;
  onPause(): void;
  onEnd(raw: RawResult): void;
  /** Ask the host to switch to the station's fallback game (e.g. "ไม่ใช้กล้อง" button, camera denied mid-game). */
  onFallback?(reason: string): void;
  /** Visual tests only (Game Lab ?fixture=design): start in the same state as the design screenshot, clock frozen. */
  preset?: 'design';
  /** Game Lab / tests: deterministic random. */
  seed?: number;
}

/** Calling it unmounts the game. pause/resume are called by the host around the pause overlay. */
export type Unmount = (() => void) & { pause?(): void; resume?(): void };

export interface MiniGame {
  id: GameId;
  needs: Capability[];
  mount(el: HTMLElement, opts: MountOptions): Unmount;
}

export type { RawResult };
