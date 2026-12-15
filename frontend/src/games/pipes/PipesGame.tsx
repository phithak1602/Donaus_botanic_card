// Station 5 · ต่อท่อน้ำ (design/screens/G5Pipes.dc.html)
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { num } from '../_shared/rng';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticGood, hapticTap } from '../_shared/haptics';
import type { GameProps } from '../_shared/mountReact';
import { designPuzzle, flow, gridForLevel, hintTile, makePuzzle, tap, type Puzzle } from './logic';

const HINT_AFTER_MS = 8000;

export function PipesGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const levels = num(p.params.levels, 5);
  const seconds = num(p.params.seconds, 60);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [level, setLevel] = useState(design ? 2 : 0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => (design ? designPuzzle().puzzle : makePuzzle(gridForLevel(p.params, 0), seed.current)));
  const [turns, setTurns] = useState<number[]>(() => puzzle.tiles.map(() => 0));
  const [cleared, setCleared] = useState(false);
  const [idleHint, setIdleHint] = useState<number | null>(design ? designPuzzle().hint : null);
  const ended = useRef(false);
  const digest = useRef(new EventDigest());
  const lastTap = useRef(performance.now());
  const doneLevels = useRef(design ? 2 : 0);

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    p.onEnd({
      rawScore: doneLevels.current,
      finishedLevels: doneLevels.current,
      durationMs: Math.round(clock.elapsedMs()),
      events: digest.current.digest(),
      extra: { levels, time_up: timeUp ? 1 : 0 },
    });
  };
  const clock = useCountdown(seconds, !p.paused && !cleared, () => finish(true), design ? 38 : undefined);

  const { wet, solved } = useMemo(() => flow(puzzle), [puzzle]);

  useEffect(() => {
    if (!solved || design || ended.current) return;
    setCleared(true);
    hapticGood();
    doneLevels.current = level + 1;
    const id = setTimeout(() => {
      if (level + 1 >= levels) return finish(false);
      const next = makePuzzle(gridForLevel(p.params, level + 1), seed.current + level + 1);
      setLevel(level + 1);
      setPuzzle(next);
      setTurns(next.tiles.map(() => 0));
      setIdleHint(null);
      setCleared(false);
      lastTap.current = performance.now();
    }, 900);
    return () => clearTimeout(id);
  }, [solved]); // eslint-disable-line react-hooks/exhaustive-deps

  // idle hint: after a few seconds without tapping, highlight the tile that blocks the water
  useEffect(() => {
    if (design || p.paused) return;
    const iv = setInterval(() => {
      if (performance.now() - lastTap.current > HINT_AFTER_MS) setIdleHint(hintTile(puzzle));
    }, 500);
    return () => clearInterval(iv);
  }, [puzzle, p.paused, design]);

  const onTap = (i: number) => {
    if (p.paused || cleared || ended.current) return;
    digest.current.tap();
    hapticTap();
    lastTap.current = performance.now();
    setIdleHint(null);
    setPuzzle((q) => tap(q, i));
    setTurns((a) => a.map((v, k) => (k === i ? v + 1 : v)));
  };

  const n = puzzle.n;
  const cell = (312 - 4 * (n - 1)) / n; // column width (rows follow the pipe images' height, as in the design)
  const srcX = puzzle.src * (cell + 4) + cell / 2; // centre of the source column, from the grid's left edge
  const urgent = !design && clock.left <= 10;

  return (
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
      <GameHUD score={t('g5pipes_level', { n: level + 1, total: levels })} time={fmtClock(clock.left)} icon="drop" urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#DDEFE0', minHeight: 520 }}>
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(#DDEFE0, #BFE3B4)' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, top: 8, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <img src={IMG.rainleaf} alt={t('g5pipes_leaf_catches_rain')} style={{ width: 150, height: 96, objectFit: 'contain', transform: 'rotate(-20deg)' }} />
        </div>
        {[0, 1, 2].map((i) => (
          <span key={i} aria-hidden="true" style={{ position: 'absolute', left: `calc(50% - 156px + ${srcX - 14.5 + i * 6}px)`, top: 60, width: 10, height: 16, borderRadius: '50% 50% 50% 50% / 60% 60% 40% 40%', background: '#2B7FAE', pointerEvents: 'none', animation: `drip .9s linear ${(i * 0.3).toFixed(1)}s infinite` }} />
        ))}
        <div role="grid" style={{ position: 'absolute', left: '50%', top: 96, width: 312, height: 312, marginLeft: -156, display: 'grid', gridTemplateColumns: `repeat(${n}, 1fr)`, gridTemplateRows: `repeat(${n}, 1fr)`, gap: 4, zIndex: 1, touchAction: 'manipulation' }}>
          {puzzle.tiles.map((tile, i) => {
            const water = wet.has(i);
            const hint = idleHint === i && !water;
            const baseRot = tile.kind === 'straight' ? 90 : -90;
            const shown = ((tile.rot - turns[i] * 90 + 3600) % 360) + turns[i] * 90 + baseRot;
            return (
              <button
                key={`${level}-${i}`}
                type="button"
                onClick={() => onTap(i)}
                aria-label={water ? t('g5pipes_pipe_with_water') : hint ? t('g5pipes_rotate_this_pipe') : t('g5pipes_pipe')}
                style={{ position: 'relative', minWidth: 0, minHeight: 0, padding: 0, borderRadius: 14, touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', background: hint ? '#E8C95A' : water ? '#BFE3F0' : '#FFFDF8', border: `3px solid ${hint ? '#C8553D' : '#0E2419'}`, boxShadow: '0 4px 0 #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: hint ? 'beat .9s ease-in-out infinite' : 'none' }}
              >
                <img
                  src={tile.kind === 'straight' ? IMG.pipe_straight : IMG.pipe_corner}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', transform: `rotate(${shown}deg)`, transition: 'transform .18s ease-out', filter: water ? 'none' : 'grayscale(.7) brightness(1.05)' }}
                />
              </button>
            );
          })}
        </div>
        {cleared ? (
          <div role="status" style={{ position: 'absolute', left: 0, right: 0, top: 420, display: 'flex', justifyContent: 'center', zIndex: 2, pointerEvents: 'none' }}>
            <span style={{ padding: '6px 18px', borderRadius: 16, background: '#E8C95A', color: '#1B3B2B', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', fontWeight: 900, fontSize: 22, animation: 'pop .4s cubic-bezier(.3,1.6,.5,1) both' }}>{t('game_level_clear')}</span>
          </div>
        ) : null}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 10, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <img src={IMG.bromeliad} alt={t('g5pipes_bromeliad_leaf_cup')} style={{ width: 170, height: 120, objectFit: 'contain' }} />
        </div>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite', boxSizing: 'border-box' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 12a8 8 0 0 1 14-5M18 3v4h-4" />
            </svg>
          </span>
          {t('g5pipes_tap_to_rotate_pipes')}
        </span>
        <button
          type="button"
          onClick={() => finish(false)}
          style={{ boxSizing: 'content-box', height: 48, flexShrink: 0, padding: '0 16px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16 }}
        >
          {t('common_result')}
        </button>
      </div>
    </div>
  );
}
