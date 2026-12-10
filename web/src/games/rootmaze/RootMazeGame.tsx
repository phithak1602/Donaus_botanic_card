// Station 7 · รากหาน้ำ (design/screens/G7RootMaze.dc.html)
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { num } from '../_shared/rng';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import {
  DESIGN_MISS,
  DESIGN_TRAIL,
  VB_H,
  VB_W,
  cancelDrag,
  designMaze,
  drag,
  grab,
  makeMaze,
  moverX,
  newPlay,
  nextLevel,
  release,
  result,
  solution,
  tick,
  tipOf,
  trailPath,
  type Maze,
  type Play,
  type Pt,
} from './logic';

const MARK_MS = 1200;

function initial(p: GameProps, seed: number): { maze: Maze; play: Play } {
  if (p.preset === 'design') {
    const maze = designMaze();
    const play = newPlay(p.params, maze);
    // design screenshot: level 2/3, 2 of 3 hearts, root drawn to the water, "-1 ♥" over a rock
    return { maze, play: { ...play, level: 1, finished: 1, hearts: Math.min(2, play.maxHearts), trail: DESIGN_TRAIL, lastMiss: { p: DESIGN_MISS, kind: 'rock' } } };
  }
  const maze = makeMaze(p.params, 0, seed);
  return { maze, play: newPlay(p.params, maze) };
}

export function RootMazeGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const seconds = num(p.params.seconds, 60);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [init] = useState(() => initial(p, seed.current));
  const [maze, setMaze] = useState(init.maze);
  const [play, setPlay] = useState(init.play);
  const playRef = useRef(init.play);
  const mazeRef = useRef(init.maze);
  const [mark, setMark] = useState<{ p: Pt; key: number } | null>(design ? { p: DESIGN_MISS, key: 0 } : null);
  const [now, setNow] = useState(0);
  const pointerId = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: VB_W, h: 674 });
  const ended = useRef(false);
  const digest = useRef(new EventDigest());
  const timers = useRef<number[]>([]);

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    const raw = result(playRef.current, { elapsedMs: clock.elapsedMs(), seconds, timeUp });
    p.onEnd({ ...raw, events: digest.current.digest() });
  };
  const clock = useCountdown(seconds, !p.paused && play.status === 'play', () => finish(true), design ? 29 : undefined);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach((id) => clearTimeout(id)), []);

  /** apply a new play state + its side effects (sound, vibration, level change, end of game) */
  const commit = (next: Play) => {
    const prev = playRef.current;
    if (next === prev || ended.current) return;
    playRef.current = next;
    setPlay(next);
    if (next.misses > prev.misses && next.lastMiss) {
      digest.current.add('misses');
      if (next.lastMiss.kind !== 'lift') digest.current.add('hits');
      hapticBad();
      playSound('bad');
      const key = next.misses;
      setMark({ p: next.lastMiss.p, key });
      later(() => setMark((m) => (m && m.key === key ? null : m)), MARK_MS);
      pointerId.current = null;
    }
    if (next.status === 'over' && prev.status !== 'over') later(() => finish(false), 700);
    if (next.status === 'won' && prev.status !== 'won') {
      hapticGood();
      playSound('win');
      later(() => finish(false), 900);
    }
    if (next.status === 'cleared' && prev.status !== 'cleared') {
      hapticGood();
      playSound('level');
      pointerId.current = null;
      later(() => {
        const m = makeMaze(p.params, next.level + 1, seed.current + next.level + 1);
        mazeRef.current = m;
        setMaze(m);
        setMark(null);
        commit(nextLevel(playRef.current, m));
      }, 900);
    }
  };

  // pause: drop the root without a penalty, input is ignored until resumed
  useEffect(() => {
    if (!p.paused) return;
    pointerId.current = null;
    commit(cancelDrag(playRef.current));
  }, [p.paused]);

  // sliding pebbles (hard): move with the game clock (stops while paused) and may run into a still tip
  useEffect(() => {
    if (design || !maze.movers.length) return;
    let id = 0;
    const loop = () => {
      const tm = clock.elapsedMs();
      setNow(tm);
      commit(tick(playRef.current, mazeRef.current, tm));
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [maze, design]);

  // frame size → where SVG points land in the frame (for the HTML "-1 ♥" mark)
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = Math.min(box.w / VB_W, box.h / VB_H);
  const toFrame = (q: Pt) => ({ x: (box.w - VB_W * scale) / 2 + q.x * scale, y: (box.h - VB_H * scale) / 2 + q.y * scale });

  const toSvg = (e: React.PointerEvent): Pt | null => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return null;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  };
  const live = () => !p.paused && !ended.current && playRef.current.status === 'play';

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!live() || pointerId.current != null) return;
    const q = toSvg(e);
    if (!q) return;
    digest.current.tap();
    const next = grab(playRef.current, q);
    if (!next.dragging) return;
    e.preventDefault();
    pointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    hapticTap();
    commit(next);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== pointerId.current || !live()) return;
    const q = toSvg(e);
    if (q) commit(drag(playRef.current, mazeRef.current, q, clock.elapsedMs()));
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== pointerId.current) return;
    pointerId.current = null;
    if (live()) commit(release(playRef.current));
  };

  const guide = useMemo(() => (p.params.guide_line && !design ? trailPath(solution(maze)) : null), [maze, p.params.guide_line, design]);
  const d = trailPath(play.trail);
  const tip = tipOf(play);
  const urgent = !design && clock.left <= 10;
  const markAt = mark ? toFrame(mark.p) : null;
  const plantName = t('common_golden_barrel_cactus');

  return (
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
      <GameHUD score={t('g7rootmaze_level', { n: play.level + 1, total: play.levels })} time={fmtClock(clock.left)} lives={play.hearts} maxlives={play.maxHearts} icon="drop" urgent={urgent} onPause={p.onPause} />
      <div ref={frameRef} style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#E3C489', minHeight: 420 }}>
        <img src={IMG.bg_rootsoil} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <img src={IMG.card_golden_barrel} alt={plantName} draggable={false} style={{ position: 'absolute', left: 'calc(50% - 46px)', top: 6, width: 92, height: 92, objectFit: 'cover', borderRadius: '50%', border: '3px solid #0E2419', animation: 'bob 2.4s ease-in-out infinite' }} />
        <svg
          ref={svgRef}
          width="100%"
          height="100%"
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          preserveAspectRatio="xMidYMid meet"
          role="application"
          aria-label={t('g7rootmaze_maze_under_the_sand')}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onLostPointerCapture={onUp}
          style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
        >
          <g>
            {maze.rocks.map((r, i) => (
              <image key={`${play.level}-${i}`} href={IMG.rock} x={r.x} y={r.y} width={r.w} height={r.h} />
            ))}
            {maze.movers.map((m, i) => (
              <image key={`m${play.level}-${i}`} data-mover={i} href={IMG.rock} x={moverX(m, now)} y={m.y} width={m.w} height={m.h} />
            ))}
          </g>
          {guide ? <path d={guide} fill="none" stroke="#FFFDF8" strokeOpacity={0.75} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 10" style={{ animation: 'flow 1.2s linear infinite' }} /> : null}
          <path d={d} fill="none" stroke="#7A4A1E" strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={design ? 600 : undefined} style={design ? { animation: 'draw 4s ease-out infinite' } : undefined} />
          <path d={d} fill="none" stroke="#C99A6B" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={design ? 600 : undefined} style={design ? { animation: 'draw 4s ease-out infinite' } : undefined} />
          {!design && play.status === 'play' ? (
            <g aria-hidden="true">
              {!play.dragging ? (
                <circle cx={tip.x} cy={tip.y} r={14} fill="none" stroke="#E8C95A" strokeWidth={3} style={{ transformBox: 'fill-box', transformOrigin: 'center', animation: 'ping 1.4s ease-out infinite' }} />
              ) : null}
              <circle cx={tip.x} cy={tip.y} r={7} fill="#C99A6B" stroke="#7A4A1E" strokeWidth={3} />
            </g>
          ) : null}
        </svg>
        {markAt && mark ? (
          <div key={mark.key} aria-hidden="true">
            <span style={{ position: 'absolute', left: markAt.x - 23, top: markAt.y - 23, width: 46, height: 46, borderRadius: '50%', background: 'rgba(200, 85, 61, 0.35)', border: '3px solid #C8553D', animation: 'shake .5s ease-in-out infinite', pointerEvents: 'none' }} />
            <span style={{ position: 'absolute', left: markAt.x + 7, top: markAt.y - 55, fontWeight: 900, fontSize: 30, color: '#C8553D', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', animation: 'floatup 1.6s ease-out 0s infinite', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
              -1 ♥
            </span>
          </div>
        ) : null}
        {play.status === 'cleared' || play.status === 'won' ? (
          <div role="status" style={{ position: 'absolute', left: 0, right: 0, top: '45%', display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
            <span style={{ padding: '6px 18px', borderRadius: 16, background: '#E8C95A', color: '#1B3B2B', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', fontWeight: 900, fontSize: 22, animation: 'pop .4s cubic-bezier(.3,1.6,.5,1) both' }}>{t('game_level_clear')}</span>
          </div>
        ) : null}
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 5c4 0 4 6 8 6s4 6 8 6" />
            </svg>
          </span>
          {t('g7rootmaze_drag_the_root_avoid_rocks')}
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
