// Fallback for station 10 · กบกระโดดข้ามใบบัว (design/screens/FBFrog.dc.html). React DOM + requestAnimationFrame
// driving the fixed-step simulation in logic.ts. Tap the pond (or Space / Enter / →) = jump.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import {
  DESIGN,
  JUMP_DX,
  WORLD_H,
  Y_MID,
  advance,
  cameraX,
  configFor,
  frogView,
  initState,
  jump,
  makeCourse,
  padViews,
  resultOf,
  type FrogState,
} from './logic';

const END_DELAY_MS = 700;
const FROG_W = 84;
const FROG_H = 80;
const RING = 56;
const chip: CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, border: '3px solid #0E2419', fontWeight: 900, fontSize: 14 };

export function FbFrogGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const course = useMemo(() => makeCourse(cfg, seed.current), [cfg]);
  const sim = useRef<FrogState>(initState(cfg));
  const carry = useRef(0);
  const [, setFrame] = useState(0);
  const [over, setOver] = useState(false);
  const ended = useRef(false);
  const digest = useRef(new EventDigest());
  const field = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 364, h: WORLD_H });

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    setOver(true);
    p.onEnd(resultOf(cfg, sim.current, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  const clock = useCountdown(cfg.seconds, !p.paused && !over, () => finish(true), design ? DESIGN.clock : undefined);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth || 364, h: el.clientHeight || WORLD_H });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // simulation loop
  useEffect(() => {
    if (design || p.paused || over) return;
    let raf = 0;
    let last: number | null = null;
    const loop = (now: number) => {
      if (last != null) {
        const r = advance(cfg, course, sim.current, carry.current, Math.min(250, now - last));
        sim.current = r.state;
        carry.current = r.carryMs;
        for (const e of r.events) {
          if (e.kind === 'landed') {
            digest.current.add('hits');
            hapticGood();
            playSound('good');
          } else if (e.kind === 'splash') {
            digest.current.add(e.reason === 'miss' ? 'misses' : 'sank');
            hapticBad();
            playSound('bad');
          }
        }
        if (r.state.over) {
          if (r.state.over === 'cleared') playSound('win');
          setOver(true);
          setFrame((f) => f + 1);
          return;
        }
      }
      last = now;
      setFrame((f) => (f + 1) % 1e9);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [design, p.paused, over, cfg, course]);

  // target reached or lives gone: show the last moment, then report
  useEffect(() => {
    if (!over || ended.current) return;
    const id = setTimeout(() => finish(false), END_DELAY_MS);
    return () => clearTimeout(id);
  }, [over]);

  const doJump = () => {
    if (design || p.paused || ended.current || over) return;
    digest.current.tap();
    const r = jump(course, sim.current);
    if (r.outcome === 'ignored') return;
    hapticTap();
    playSound('tap');
    sim.current = r.state;
    setFrame((f) => (f + 1) % 1e9);
  };

  // keyboard: Space / Enter / → / ↑ = jump (not while a button has focus: the key presses the button there)
  useEffect(() => {
    if (design) return;
    const onDown = (e: KeyboardEvent) => {
      if (!(e.code === 'Space' || e.key === 'Enter' || e.key === 'ArrowRight' || e.key === 'ArrowUp')) return;
      if (e.target instanceof HTMLElement && e.target.closest('button, a, input, select, textarea')) return;
      e.preventDefault();
      if (!e.repeat) doJump();
    };
    window.addEventListener('keydown', onDown);
    return () => window.removeEventListener('keydown', onDown);
  }); // re-bound each render: doJump reads the latest props

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    e.preventDefault();
    doJump();
  };

  const s = sim.current;
  const k = box.h / WORLD_H;
  const cam = cameraX(course, s);
  const sx = (x: number) => (x - cam) * k;
  const sy = (y: number) => y * k;
  const fv = frogView(course, s);
  const pads = design ? [] : padViews(cfg, course, s);
  const urgent = !design && clock.left <= 10;
  const score = design ? DESIGN.crossed : s.crossed;
  const lives = design ? DESIGN.lives : Math.max(0, s.lives);
  const ring = { x: sx(course[s.at].x + JUMP_DX), y: sy(Y_MID) };
  const frogC = { x: sx(fv.x), y: sy(fv.y) - 20 * k };
  const showAim = !design && s.phase === 'stand';

  return (
    <div lang={{ th: 'th', en: 'en', zh: 'zh-Hans' }[p.lang] ?? 'th'} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <GameHUD score={score} time={fmtClock(clock.left)} lives={lives} maxlives={cfg.lives} icon="leaf" urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
        <span style={{ ...chip, background: 'rgba(247, 242, 230, 0.14)', color: '#F7F2E6' }}>{t('common_backup_game_station_10')}</span>
      </div>
      <div
        ref={field}
        data-testid="frog-field"
        data-phase={design ? 'design' : s.phase}
        onPointerDown={onPointerDown}
        style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#2E6E8E', touchAction: 'none', userSelect: 'none' }}
      >
        <img src={IMG.bg_pond} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        {design ? (
          <>
            {DESIGN.pads.map((q, i) => (
              <img key={i} src={IMG.lilypad} alt={t('common_giant_lily_pad')} draggable={false} style={{ position: 'absolute', left: q.x, top: q.y, width: q.s, height: q.s, objectFit: 'contain' }} />
            ))}
            <div role="img" aria-label={t('fbfrog_your_frog')} style={{ position: 'absolute', left: DESIGN.frog.left, top: DESIGN.frog.top }}>
              <img src={IMG.frog} alt="" aria-hidden="true" draggable={false} style={{ display: 'block', width: FROG_W, height: FROG_H, objectFit: 'contain' }} />
            </div>
            <svg aria-hidden="true" width="160" height="120" viewBox="0 0 160 120" style={{ position: 'absolute', left: DESIGN.arc.left, top: DESIGN.arc.top }}>
              <path d={DESIGN.arc.d} stroke="#FFFDF8" strokeWidth="5" strokeDasharray="10 10" fill="none" />
            </svg>
          </>
        ) : (
          <>
            {pads.map((q) => (
              <img
                key={q.i}
                src={IMG.lilypad}
                alt={q.next ? t('common_giant_lily_pad') : ''}
                aria-hidden={q.next ? undefined : true}
                draggable={false}
                data-testid={q.next ? 'frog-pad-next' : undefined}
                data-size={q.s}
                style={{
                  position: 'absolute',
                  left: sx(q.x) - (q.s * k) / 2,
                  top: sy(q.y) - (q.s * k) / 2,
                  width: q.s * k,
                  height: q.s * k,
                  objectFit: 'contain',
                  opacity: 1 - q.sink,
                  transform: `scale(${1 - q.sink * 0.35})`,
                  filter: q.sink > 0 ? `brightness(${1 - q.sink * 0.4})` : undefined,
                  animation: q.wobble ? 'tiltpad .5s ease-in-out infinite' : 'none',
                  pointerEvents: 'none',
                }}
              />
            ))}
            {showAim ? (
              <>
                <span data-testid="frog-ring" aria-hidden="true" style={{ position: 'absolute', left: ring.x - (RING * k) / 2, top: ring.y - (RING * k) / 2, width: RING * k, height: RING * k, boxSizing: 'border-box', borderRadius: '50%', border: '4px dashed #FFFDF8', pointerEvents: 'none' }} />
                <svg aria-hidden="true" width={box.w} height={box.h} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}>
                  <path d={`M${frogC.x + 20 * k} ${frogC.y} Q${(frogC.x + ring.x) / 2 + 10 * k} ${Math.min(frogC.y, ring.y) - 110 * k} ${ring.x} ${ring.y}`} stroke="#FFFDF8" strokeWidth="5" strokeDasharray="10 10" fill="none" />
                </svg>
              </>
            ) : null}
            {fv.inWater ? (
              <span aria-hidden="true" style={{ position: 'absolute', left: sx(fv.x) - 40 * k, top: sy(fv.y) - 40 * k, width: 80 * k, height: 80 * k, boxSizing: 'border-box', borderRadius: '50%', border: '4px solid #FFFDF8', animation: 'ping .9s ease-out infinite', pointerEvents: 'none' }} />
            ) : (
              <div role="img" aria-label={t('fbfrog_your_frog')} data-testid="frog" style={{ position: 'absolute', left: frogC.x - (FROG_W * k) / 2, top: frogC.y - (FROG_H * k) / 2, pointerEvents: 'none' }}>
                <img src={IMG.frog} alt="" aria-hidden="true" draggable={false} style={{ display: 'block', width: FROG_W * k, height: FROG_H * k, objectFit: 'contain', transform: `scale(${1 + fv.air * 0.12})` }} />
              </div>
            )}
          </>
        )}
        <span style={{ position: 'absolute', left: 12, bottom: 12, pointerEvents: 'none' }}>
          <span style={{ ...chip, background: '#FFFDF8', color: '#1B3B2B' }}>{t('fbfrog_big_pad_stays_longer')}</span>
        </span>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, boxSizing: 'content-box', borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {t('fbfrog_tap_jump')}
        </span>
        <button
          type="button"
          onClick={() => finish(false)}
          style={{ boxSizing: 'content-box', height: 48, flexShrink: 0, padding: '0 16px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16, fontFamily: 'inherit' }}
        >
          {t('common_result')}
        </button>
      </div>
    </div>
  );
}

