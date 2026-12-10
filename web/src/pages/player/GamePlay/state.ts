// Router state shared by GamePlay, FallbackNotice and Result.
import type { GameId, PlayResponse, RawResult } from '@bcq/shared';
import type { Capability } from '@/games/types';

/** location.state of /station/:id/fallback (GameIntro sends { missing, forced }; GamePlay adds `reason`) */
export interface FallbackState {
  missing?: Capability[];
  forced?: boolean;
  /** MountOptions.onFallback reason, e.g. "missing:camera,gyro", "camera:denied", "user" */
  reason?: string;
}

/**
 * location.state of /station/:id/result.
 * - online: `result` = the POST /plays answer
 * - offline: `queued: true`, the result arrives later: follow it with useQueuedPlay(client_play_id) (offline/useQueuedPlay)
 */
export interface PlayResultState {
  station_id: number;
  game: GameId;
  is_fallback: boolean;
  raw: RawResult;
  client_play_id: string;
  result?: PlayResponse;
  queued?: true;
}

export type FallbackKind = 'camera' | 'gyro' | 'webgl' | 'staff' | 'other';

/** Why the backup game is used, from the FallbackNotice route state (default = camera, the design's case). */
export function fallbackKind(s: FallbackState | null | undefined, forcedByStation = false): FallbackKind {
  if (s?.forced || s?.reason === 'staff' || (forcedByStation && !s?.missing?.length && !s?.reason)) return 'staff';
  const parts = new Set<string>(s?.missing ?? []);
  const r = s?.reason ?? '';
  if (r.startsWith('missing:')) r.slice(8).split(',').forEach((x) => parts.add(x));
  else if (r.startsWith('camera')) parts.add('camera');
  else if (r.startsWith('gyro')) parts.add('gyro');
  if (parts.has('camera')) return 'camera';
  if (parts.has('gyro')) return 'gyro';
  if (parts.has('webgl')) return 'webgl';
  if (r || parts.size) return 'other';
  return 'camera';
}
