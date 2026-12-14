// Mounts one mini game and handles the overlays around it (pause, walking pause, time up).
// Used by Game Lab and by the real GamePlay page. It never talks to the API itself: the caller gets onEnd.
import { useEffect, useRef, useState } from 'react';
import type { DifficultyParams, GameId, Lang, Mode, PlantContent, RawResult } from '@bcq/shared';
import { loadGame } from './registry';
import type { Capability, Unmount } from './types';
import { missingCapabilities, type CapabilityOverrides } from './_shared/capabilities';
import { useWalking } from './_shared/walkDetector';
import { GamePause } from '@/components/GamePause';
import { GameTimeUp } from '@/components/GameTimeUp';
import { PageFallback } from '@/app/PageFallback';

export interface GameHostProps {
  gameId: GameId;
  mode: Mode;
  params: DifficultyParams;
  plant: PlantContent;
  lang: Lang;
  preset?: 'design';
  seed?: number;
  capabilities?: CapabilityOverrides;
  /** the game's result; the host already showed "time's up" if the clock ran out */
  onEnd(raw: RawResult): void;
  onQuit(): void;
  /** device lacks camera/gyro/… or the game asked for it: go to FallbackNotice */
  onFallback(reason: string): void;
  /** externally forced pause (e.g. walking detector) */
  walking?: boolean;
  /** key that remounts the game (restart) */
  runKey?: number;
  onRestart?(): void;
  /** detect walking with the motion sensor (camera / gyro games only, docs/05) and pause with GamePauseWalk */
  autoWalkPause?: boolean;
  /** the game is mounted and playing (GamePlay records client_started_at) */
  onStarted?(): void;
}

export function GameHost(p: GameHostProps) {
  const el = useRef<HTMLDivElement>(null);
  const handle = useRef<Unmount | null>(null);
  const [state, setState] = useState<'loading' | 'playing' | 'paused' | 'timeup' | 'error'>('loading');
  const [timeUpRaw, setTimeUpRaw] = useState<RawResult | null>(null);
  const cb = useRef(p);
  cb.current = p;
  const [needs, setNeeds] = useState<Capability[]>([]);
  const sensed = useWalking(!!p.autoWalkPause && state !== 'timeup' && needs.some((n) => n === 'camera' || n === 'gyro'));
  const walking = !!p.walking || sensed;

  useEffect(() => {
    let alive = true;
    setState('loading');
    loadGame(p.gameId)
      .then((g) => {
        if (!alive || !el.current) return;
        const missing = missingCapabilities(g.needs, p.capabilities);
        if (missing.length) return cb.current.onFallback(`missing:${missing.join(',')}`);
        setNeeds(g.needs);
        handle.current = g.mount(el.current, {
          mode: p.mode,
          params: p.params,
          plant: p.plant,
          lang: p.lang,
          preset: p.preset,
          seed: p.seed,
          onPause: () => {
            handle.current?.pause?.();
            setState('paused');
          },
          onEnd: (raw) => {
            if (raw.extra && (raw.extra as Record<string, unknown>).time_up) {
              setTimeUpRaw(raw);
              setState('timeup');
            } else cb.current.onEnd(raw);
          },
          onFallback: (reason) => cb.current.onFallback(reason),
        });
        setState('playing');
        cb.current.onStarted?.();
      })
      .catch(() => alive && setState('error'));
    return () => {
      alive = false;
      handle.current?.();
      handle.current = null;
    };
    // remount on game / mode / restart / changed capabilities (Lab switches) only
  }, [p.gameId, p.mode, p.runKey, p.lang, JSON.stringify(p.params), JSON.stringify(p.capabilities ?? null)]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (walking) {
      handle.current?.pause?.();
      setState((s) => (s === 'playing' ? 'paused' : s));
    }
  }, [walking]);

  const resume = () => {
    if (walking) return;
    handle.current?.resume?.();
    setState('playing');
  };

  return (
    // data-sfx="none": the app's button sound stays out of the games (they play their own, app/uiSound.ts)
    <div data-sfx="none" style={{ position: 'relative', minHeight: '100dvh', background: '#1B3B2B' }}>
      <div ref={el} />
      {state === 'loading' ? <PageFallback /> : null}
      {state === 'error' ? <PageFallback /> : null}
      {state === 'paused' ? <GamePause reason={walking ? 'walking' : undefined} onResume={resume} onRestart={p.onRestart} onQuit={p.onQuit} /> : null}
      {state === 'timeup' && timeUpRaw ? <GameTimeUp onNext={() => p.onEnd(timeUpRaw)} /> : null}
    </div>
  );
}
