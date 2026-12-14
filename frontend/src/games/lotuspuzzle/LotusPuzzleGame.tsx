// Station 6 · เรียงภาพบัว (design/screens/G6LotusPuzzle.dc.html)
// Slide the pieces back into the picture. Tap a piece next to the gap, swipe it towards the gap, or use the arrow keys.
// Tap the preview to see the whole picture over the board. Easy mode shows each piece's number.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { num } from '../_shared/rng';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import { PUZZLE_IMG } from './assets';
import {
  DESIGN,
  GAP,
  gridOf,
  inPlace,
  isSolved,
  makePuzzle,
  newPlay,
  pieceCount,
  pieceForDir,
  pieceOffset,
  result,
  scrambleOf,
  showNumbers,
  swipeOk,
  tap,
  type Dir,
  type Play,
} from './logic';

const BOARD = 340; // px, design
const PAD = 6;
const GAP_PX = 6;
const SWIPE_PX = 18;
const WIN_MS = 1200;
const KEY_DIR: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

// one-shot slide of the piece that just moved, from the cell it left (offsets set per tile with CSS variables)
const LOCAL_CSS = '@keyframes lp-slide{from{transform:translate(var(--lp-dx),var(--lp-dy))}to{transform:translate(0,0)}}';

function initial(p: GameProps, seed: number): Play {
  if (p.preset === 'design') return newPlay(DESIGN, DESIGN.moves);
  const n = gridOf(p.params);
  return newPlay(makePuzzle(n, seed, scrambleOf(p.params, n)));
}

export function LotusPuzzleGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const seconds = num(p.params.seconds, 180);
  const numbers = showNumbers(p.params);
  const picture = p.plant?.gameAssets?.puzzle ?? PUZZLE_IMG;
  const title = p.plant?.name || t('g6lotuspuzzle_queen_sirikit_water_lily');
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [play, setPlay] = useState<Play>(() => initial(p, seed.current));
  const playRef = useRef(play);
  const [won, setWon] = useState(false);
  const [peek, setPeek] = useState(false);
  const [shake, setShake] = useState<{ cell: number; key: number } | null>(null);
  const ended = useRef(false);
  const digest = useRef(new EventDigest());
  const drag = useRef<{ cell: number; x: number; y: number; id: number } | null>(null);
  const swallowClick = useRef(false);
  const timers = useRef<number[]>([]);

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    const raw = result(playRef.current, { elapsedMs: clock.elapsedMs(), timeUp });
    p.onEnd({ ...raw, events: digest.current.digest() });
  };
  const clock = useCountdown(seconds, !p.paused && !won, () => finish(true), design ? DESIGN.secondsLeft : undefined);

  useEffect(() => () => timers.current.forEach((id) => clearTimeout(id)), []);
  useEffect(() => {
    if (p.paused) {
      drag.current = null;
      setPeek(false);
    }
  }, [p.paused]);

  const blocked = () => p.paused || won || ended.current;

  /** a piece that cannot slide (not next to the gap / swiped the wrong way): shake it, it is not a move */
  const refuse = (cell: number) => {
    digest.current.tap();
    digest.current.add('misses');
    playSound('bad');
    setShake((s) => ({ cell, key: (s?.key ?? 0) + 1 }));
  };

  const tryMove = (cell: number) => {
    if (blocked()) return;
    const prev = playRef.current;
    const next = tap(prev, cell);
    if (next === prev) {
      if (prev.tiles[cell] !== GAP) refuse(cell);
      return;
    }
    digest.current.tap();
    digest.current.add('moves');
    setShake(null);
    setPeek(false);
    playRef.current = next;
    setPlay(next);
    if (isSolved(next.tiles)) {
      setWon(true);
      hapticGood();
      playSound('win');
      timers.current.push(window.setTimeout(() => finish(false), WIN_MS));
    } else {
      hapticTap();
      playSound('tap');
    }
  };

  // keyboard: arrow = the piece that slides that way into the gap
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = KEY_DIR[e.key];
      if (!d) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const cell = pieceForDir(playRef.current.tiles, playRef.current.n, d);
      e.preventDefault();
      if (cell != null) tryMove(cell);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // re-bound every render so tryMove sees the current paused/won state

  const onDown = (cell: number) => (e: ReactPointerEvent) => {
    drag.current = { cell, x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onUp = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return; // a tap: handled by click
    swallowClick.current = true;
    window.setTimeout(() => (swallowClick.current = false), 0);
    const dir: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    const s = playRef.current;
    if (swipeOk(s.tiles, s.n, d.cell, dir)) tryMove(d.cell);
    else if (!blocked() && s.tiles[d.cell] !== GAP) refuse(d.cell); // not towards the gap: shake, no move
  };
  const onClick = (cell: number) => () => {
    if (swallowClick.current) {
      swallowClick.current = false;
      return;
    }
    tryMove(cell);
  };

  const { n, tiles, moves, last } = play;
  const total = pieceCount(n);
  const placed = inPlace(tiles);
  const urgent = !design && clock.left <= 20;
  const cellPx = (BOARD - 2 * PAD - (n - 1) * GAP_PX) / n;

  return (
    <div lang={p.lang === 'zh' ? 'zh-Hans' : p.lang} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <style>{LOCAL_CSS}</style>
      <GameHUD score={`${placed}/${total}`} time={fmtClock(clock.left)} extra={t('g6lotuspuzzle_moves', { n: moves })} icon="flower" urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', flex: 1, margin: '0 10px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            onClick={() => !blocked() && setPeek((v) => !v)}
            aria-pressed={peek}
            aria-label={t('g6lotuspuzzle_preview')}
            style={{ boxSizing: 'content-box', width: 92, height: 92, padding: 0, margin: 0, background: 'transparent', borderRadius: 16, overflow: 'hidden', border: '3px solid #E8C95A', boxShadow: '0 4px 0 #0E2419', flexShrink: 0, display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start' }}
          >
            <img src={picture} alt="" draggable={false} style={{ width: 86, height: 86, objectFit: 'cover', display: 'block' }} />
          </button>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 900, fontSize: 22 }}>{title}</div>
            <div style={{ display: 'inline-flex', marginTop: 6, height: 34, padding: '0 12px', borderRadius: 999, background: '#8B5FBF', border: '2px solid #0E2419', alignItems: 'center', fontWeight: 900, fontSize: 14 }}>{t('g6lotuspuzzle_royal_tribute_card')}</div>
          </div>
        </div>
        <div
          role="group"
          aria-label={t('g6lotuspuzzle_tap_a_piece_next_to_the_gap')}
          data-testid="lotus-board"
          onPointerUp={onUp}
          onPointerCancel={() => (drag.current = null)}
          style={{ position: 'relative', width: BOARD, height: BOARD, margin: '0 auto', padding: PAD, boxSizing: 'border-box', borderRadius: 24, background: '#0E2419', display: 'grid', gridTemplateColumns: `repeat(${n}, 1fr)`, gridTemplateRows: `repeat(${n}, 1fr)`, gap: GAP_PX, touchAction: 'none', userSelect: 'none' }}
        >
          {tiles.map((v, i) => {
            if (v === GAP)
              return <span key="gap" role="img" aria-label={t('g6lotuspuzzle_empty_slot')} style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', background: 'rgba(247,242,230,0.08)', border: '3px solid #3A5446', boxSizing: 'border-box' }} />;
            const ok = v === i;
            const moving = design ? i === DESIGN.moving : last?.piece === v && !won;
            const off = pieceOffset(n, v);
            let anim = 'none';
            const vars: Record<string, string> = {};
            if (design && moving) anim = 'slidein .5s ease-out infinite alternate';
            else if (shake?.cell === i) anim = 'shake .3s ease-in-out';
            else if (moving && last) {
              const dc = (last.from % n) - (last.to % n), dr = Math.floor(last.from / n) - Math.floor(last.to / n);
              vars['--lp-dx'] = `${dc * (cellPx + GAP_PX)}px`;
              vars['--lp-dy'] = `${dr * (cellPx + GAP_PX)}px`;
              anim = 'lp-slide .16s ease-out';
            }
            const key = moving && !design ? `${v}:${moves}` : shake?.cell === i ? `${v}:s${shake.key}` : String(v);
            return (
              <button
                key={key}
                type="button"
                onPointerDown={onDown(i)}
                onClick={onClick(i)}
                aria-label={ok ? t('g6lotuspuzzle_piece_in_place_n', { n: v + 1 }) : t('g6lotuspuzzle_piece_n', { n: v + 1 })}
                data-cell={i}
                style={{ position: 'relative', padding: 0, margin: 0, borderRadius: 14, overflow: 'hidden', background: '#2E6E8E', border: `3px solid ${moving ? '#E8C95A' : '#0E2419'}`, boxSizing: 'border-box', animation: anim, touchAction: 'none', ...(vars as CSSProperties) }}
              >
                <img src={picture} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', left: off.left, top: off.top, width: `${n * 100}%`, height: `${n * 100}%`, maxWidth: 'none', pointerEvents: 'none' }} />
                {numbers ? (
                  <span aria-hidden="true" style={{ position: 'absolute', left: 4, bottom: 4, minWidth: 18, height: 22, padding: '0 3px', borderRadius: 11, background: '#FFFDF8', color: '#1B3B2B', border: '2px solid #0E2419', fontWeight: 900, fontSize: 16, lineHeight: '22px', textAlign: 'center' }}>
                    {v + 1}
                  </span>
                ) : null}
                {ok ? (
                  <span aria-hidden="true" style={{ position: 'absolute', right: 4, top: 4, width: 22, height: 22, borderRadius: '50%', background: '#2F7D4A', border: '2px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round">
                      <path d="M5 12l5 5 9-10" />
                    </svg>
                  </span>
                ) : null}
              </button>
            );
          })}
          {peek || won ? (
            <div
              onClick={() => setPeek(false)}
              aria-hidden={!won}
              style={{ position: 'absolute', inset: 0, padding: PAD, borderRadius: 24, background: '#0E2419', animation: won ? 'rise .4s ease-out both' : 'none' }}
            >
              <img src={picture} alt={t('g6lotuspuzzle_preview')} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', borderRadius: 14, border: `3px solid ${won ? '#E8C95A' : '#3A5446'}`, boxSizing: 'border-box' }} />
            </div>
          ) : null}
          {won ? (
            <div role="status" style={{ position: 'absolute', left: 0, right: 0, top: '50%', marginTop: -24, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
              <span style={{ padding: '6px 18px', borderRadius: 16, background: '#E8C95A', color: '#1B3B2B', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', fontWeight: 900, fontSize: 22, animation: 'pop .4s cubic-bezier(.3,1.6,.5,1) both' }}>{t('result_excellent')}</span>
            </div>
          ) : null}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
          {[3, 4].map((g) => {
            const on = g === n;
            return (
              <button
                key={g}
                type="button"
                disabled
                aria-pressed={on}
                style={{ height: 44, padding: '0 16px', borderRadius: 14, border: '3px solid #0E2419', background: on ? '#E8C95A' : 'rgba(247, 242, 230, 0.14)', fontWeight: 900, fontSize: 16, color: on ? '#1B3B2B' : '#F7F2E6', cursor: 'default' }}
              >
                {g === 3 ? '3×3' : t('g6lotuspuzzle_4_4_challenge')}
              </button>
            );
          })}
        </div>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {t('g6lotuspuzzle_tap_a_piece_next_to_the_gap')}
        </span>
        <button
          type="button"
          onClick={() => !p.paused && finish(false)}
          style={{ boxSizing: 'content-box', height: 48, flexShrink: 0, padding: '0 16px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16 }}
        >
          {t('common_result')}
        </button>
      </div>
    </div>
  );
}
