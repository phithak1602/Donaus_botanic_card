// Station 2 · ส่องใบหาแมลง 3D (design/screens/G2LeafSeeker.dc.html). Three.js clump in a canvas, HUD and
// buttons in React DOM over it. Touch: one finger drag = rotate, pinch = zoom (+ two-finger pan up/down), tap = look
// for a bug. Mouse: drag, wheel, shift/right drag = pan. Keyboard: arrows rotate, shift+↑/↓ pan, +/− zoom,
// Enter/Space taps the centre crosshair (bugs are never in the Tab order: that would give them away).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { LAB_ENABLED } from '@/app/env';
import { Countdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import {
  DESIGN,
  KEY_ROT,
  KEY_ZOOM,
  RAD_PER_PX,
  clampView,
  configFor,
  defaultView,
  designPlay,
  hintOrder,
  hintUnlockInS,
  hintsReady,
  lerpView,
  newPlay,
  panBy,
  placeBugs,
  resolveTap,
  result,
  rotateBy,
  takeHint,
  timeLeftMs,
  viewFacing,
  zoomBy,
  type Play,
  type View,
} from './logic';
import type { BugOnScreen, LeafScene } from './scene';

const MARK_MS = 1300;
const TAP_SLOP_PX = 8;
const TAP_MAX_MS = 700;
const HINT_TURN_MS = 700;

declare global {
  interface Window {
    /** Game Lab / dev only: where the bugs are on the page (e2e auto-play). Never set in production. */
    __leafseekerDebug?: { bugs(): (BugOnScreen & { visible: boolean; found: boolean })[]; view(): View };
  }
}
const debugEnabled = () => LAB_ENABLED && typeof location !== 'undefined' && location.pathname.startsWith('/lab/');

const btn: React.CSSProperties = { boxSizing: 'content-box', padding: 0, width: 46, height: 46, borderRadius: 16, border: '3px solid #0E2419', background: '#FFFDF8', boxShadow: '0 4px 0 #0E2419', fontWeight: 900, fontSize: 28, color: '#1B3B2B', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center' };
const srOnly: React.CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };

export function LeafSeekerGame(p: GameProps) {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const design = p.preset === 'design';
  const [cfg] = useState(() => configFor(p.params));
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [play, setPlay] = useState<Play>(() => (design ? designPlay(cfg) : newPlay()));
  const playRef = useRef(play);
  const [ready, setReady] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [marks, setMarks] = useState<BugOnScreen[]>([]);
  const [wrong, setWrong] = useState<{ x: number; y: number; key: number } | null>(null);
  const [say, setSay] = useState('');
  const [kbd, setKbd] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<LeafScene | null>(null);
  const viewRef = useRef<View | null>(null);
  const anim = useRef<{ from: View; to: View; t0: number } | null>(null);
  const dirty = useRef(true);
  const clock = useRef(new Countdown(cfg.seconds * 1000));
  const ended = useRef(false);
  const digest = useRef(new EventDigest());
  const timers = useRef<number[]>([]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; t: number; moved: boolean; pinch?: { d: number; my: number } } | null>(null);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach((id) => clearTimeout(id)), []);

  const finish = (timeUp: boolean) => {
    if (ended.current || design) return;
    ended.current = true;
    clock.current.pause();
    const raw = result(playRef.current, cfg, { elapsedMs: clock.current.elapsedMs(), timeUp });
    p.onEnd({ ...raw, events: digest.current.digest() });
  };
  const live = () => !p.paused && !ended.current && !design && ready && playRef.current.status === 'play';

  const commit = (next: Play) => {
    playRef.current = next;
    setPlay(next);
    sceneRef.current?.setFound(next.found);
    dirty.current = true;
  };
  const setView = (v: View) => {
    const s = sceneRef.current;
    if (!s) return;
    viewRef.current = clampView(v, s.layout);
    anim.current = null;
    dirty.current = true;
  };

  // ---------------------------------------------------------------- scene (three.js chunk loaded on demand)
  useEffect(() => {
    let alive = true;
    let made: LeafScene | null = null;
    import('./scene')
      .then(({ createLeafScene }) =>
        createLeafScene(canvasRef.current!, {
          camouflage: cfg.camouflage,
          images: { fly: IMG.fly, ant: IMG.ant },
          placeBugs: (m) => placeBugs(m.anchors, m.layout, cfg.bugs, seed.current, cfg.camouflage),
        }),
      )
      .then((s) => {
        made = s;
        if (!alive) return s.dispose();
        sceneRef.current = s;
        viewRef.current = defaultView(s.layout);
        const el = frameRef.current!;
        s.resize(el.clientWidth, el.clientHeight);
        s.setView(viewRef.current);
        s.setFound(playRef.current.found);
        dirty.current = true;
        setReady(true);
      })
      .catch(() => alive && p.onFallback?.('webgl'));
    return () => {
      alive = false;
      sceneRef.current = null;
      made?.dispose();
    };
  }, []);

  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      sceneRef.current?.resize(el.clientWidth, el.clientHeight);
      dirty.current = true;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---------------------------------------------------------------- render loop (stops while paused)
  useEffect(() => {
    if (!ready || p.paused) return;
    let id = 0;
    const loop = () => {
      const s = sceneRef.current;
      if (s && viewRef.current) {
        const a = anim.current;
        if (a) {
          const k = (performance.now() - a.t0) / HINT_TURN_MS;
          const e = k >= 1 ? 1 : 1 - (1 - k) ** 3;
          viewRef.current = lerpView(a.from, a.to, e);
          if (k >= 1) anim.current = null;
          dirty.current = true;
        }
        if (dirty.current) {
          dirty.current = false;
          s.setView(viewRef.current);
          s.render();
          setMarks(s.screen());
        }
      }
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [ready, p.paused]);

  // ---------------------------------------------------------------- clock (wrong taps take time off)
  useEffect(() => {
    if (design || !ready) return;
    if (p.paused || play.status !== 'play') {
      clock.current.pause();
      return;
    }
    clock.current.start();
    const iv = setInterval(() => {
      const e = clock.current.elapsedMs();
      setElapsed(e);
      if (timeLeftMs(cfg, playRef.current, e) <= 0) {
        clearInterval(iv);
        playSound('timeup');
        finish(true);
      }
    }, 200);
    return () => clearInterval(iv);
  }, [p.paused, ready, play.status]);

  // ---------------------------------------------------------------- Game Lab debug hook (e2e only)
  useEffect(() => {
    if (!debugEnabled() || !ready) return;
    window.__leafseekerDebug = {
      bugs: () => {
        const s = sceneRef.current, el = canvasRef.current;
        if (!s || !el) return [];
        const r = el.getBoundingClientRect();
        return s.screen().map((b) => ({ ...b, x: b.x + r.left, y: b.y + r.top, visible: s.visible(b.id), found: playRef.current.found.includes(b.id) }));
      },
      view: () => viewRef.current!,
    };
    return () => {
      delete window.__leafseekerDebug;
    };
  }, [ready]);

  // ---------------------------------------------------------------- actions
  const tap = (x: number, y: number) => {
    const s = sceneRef.current;
    if (!s || !live()) return;
    digest.current.tap();
    const { cands, onPlant } = s.tapAt(x, y);
    const { play: next, outcome } = resolveTap(playRef.current, cfg, cands, onPlant);
    if (outcome.type === 'none') return;
    commit(next);
    if (outcome.type === 'found') {
      digest.current.add('hits');
      hapticGood();
      playSound(next.status === 'won' ? 'win' : 'good');
      setSay(tRef.current('g2leafseeker_found_n', { n: next.found.length, total: cfg.bugs }));
      if (next.status === 'won') later(() => finish(false), 900);
    } else {
      digest.current.add('misses');
      hapticBad();
      playSound('bad');
      const key = next.misses;
      setWrong({ x, y, key });
      setSay(`${tRef.current('g2leafseeker_wrong_tap')} ${tRef.current('g2leafseeker_minus_s', { n: cfg.penaltyS })}`);
      later(() => setWrong((w) => (w && w.key === key ? null : w)), MARK_MS);
    }
  };

  const hint = () => {
    const s = sceneRef.current;
    if (!s || !live() || !viewRef.current) return;
    const e = clock.current.elapsedMs();
    const order = hintOrder(s.bugs, playRef.current, s.camera(), s.target());
    const next = takeHint(playRef.current, cfg, e, order);
    if (next === playRef.current || next.hint == null) return;
    hapticTap();
    commit(next);
    const b = s.bugs.find((x) => x.id === next.hint)!;
    anim.current = { from: viewRef.current, to: viewFacing(b, viewRef.current, s.layout), t0: performance.now() };
  };

  const zoom = (f: number) => {
    const s = sceneRef.current;
    if (!s || !viewRef.current || p.paused || design) return;
    setView(zoomBy(viewRef.current, s.layout, f));
  };

  // wheel needs a non-passive listener to stop the page scrolling
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = sceneRef.current;
      if (!s || !viewRef.current || p.paused || design) return;
      setView(zoomBy(viewRef.current, s.layout, Math.exp(-e.deltaY * 0.0015)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [p.paused]);

  const local = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const worldPerPx = () => {
    const s = sceneRef.current, el = frameRef.current;
    if (!s || !el || !viewRef.current) return 0;
    const cam = s.camera(), tg = s.target();
    const d = Math.hypot(cam[0] - tg[0], cam[1] - tg[1], cam[2] - tg[2]);
    return (2 * d * Math.tan((20 * Math.PI) / 180)) / el.clientHeight; // half of scene.FOV (40°)
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (design || p.paused || !ready) return;
    setKbd(false);
    const q = local(e);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    pointers.current.set(e.pointerId, q);
    if (pointers.current.size === 1) gesture.current = { x: q.x, y: q.y, t: performance.now(), moved: false };
    else if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { ...gesture.current, moved: true, pinch: { d: Math.hypot(a.x - b.x, a.y - b.y), my: (a.y + b.y) / 2 } };
    }
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    const g = gesture.current, s = sceneRef.current;
    if (!prev || !g || !s || !viewRef.current) return;
    const q = local(e);
    pointers.current.set(e.pointerId, q);
    if (pointers.current.size >= 2 && g.pinch) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), my = (a.y + b.y) / 2;
      let v = zoomBy(viewRef.current, s.layout, d / Math.max(1, g.pinch.d));
      v = panBy(v, s.layout, (my - g.pinch.my) * worldPerPx());
      g.pinch = { d, my };
      setView(v);
      return;
    }
    if (!g.moved && Math.hypot(q.x - g.x, q.y - g.y) > TAP_SLOP_PX) g.moved = true;
    if (!g.moved) return;
    const dx = q.x - prev.x, dy = q.y - prev.y;
    const panning = e.pointerType === 'mouse' && (e.shiftKey || (e.buttons & 2) === 2);
    setView(panning ? panBy(viewRef.current, s.layout, dy * worldPerPx()) : rotateBy(viewRef.current, s.layout, dx, dy));
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const q = local(e);
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size === 0) {
      gesture.current = null;
      if (g && !g.moved && performance.now() - g.t < TAP_MAX_MS && e.type === 'pointerup') tap(q.x, q.y);
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const s = sceneRef.current, v = viewRef.current;
    if (!s || !v || p.paused || design) return;
    const step = KEY_ROT / RAD_PER_PX;
    let next: View;
    if (e.key === 'ArrowLeft') next = rotateBy(v, s.layout, step, 0);
    else if (e.key === 'ArrowRight') next = rotateBy(v, s.layout, -step, 0);
    else if (e.key === 'ArrowUp') next = e.shiftKey ? panBy(v, s.layout, 0.25) : rotateBy(v, s.layout, 0, step);
    else if (e.key === 'ArrowDown') next = e.shiftKey ? panBy(v, s.layout, -0.25) : rotateBy(v, s.layout, 0, -step);
    else if (e.key === '+' || e.key === '=') next = zoomBy(v, s.layout, KEY_ZOOM);
    else if (e.key === '-' || e.key === '_') next = zoomBy(v, s.layout, 1 / KEY_ZOOM);
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setKbd(true);
      const el = frameRef.current!;
      tap(el.clientWidth / 2, el.clientHeight / 2);
      return;
    } else return;
    e.preventDefault();
    setKbd(true);
    setView(next);
  };

  // ---------------------------------------------------------------- view
  const left = design ? DESIGN.secondsLeft : timeLeftMs(cfg, play, elapsed) / 1000;
  const hasHints = cfg.hintAfterS != null;
  const ready_ = design ? DESIGN.hintsReady : hintsReady(cfg, play, elapsed);
  const unlockIn = design ? 0 : hintUnlockInS(cfg, play, elapsed);
  const urgent = !design && left <= 10;
  const byId = new Map(marks.map((m) => [m.id, m]));

  return (
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
      <GameHUD score={`${play.found.length}/${cfg.bugs}`} time={fmtClock(left)} extra={hasHints ? t('g2leafseeker_hints_n', { n: ready_ }) : undefined} icon="bug" urgent={urgent} onPause={p.onPause} />
      <div data-testid="leaf-frame" data-found={play.found.length} data-misses={play.misses} style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#BFE3B4', minHeight: 360 }}>
        <img src={IMG.bg_greenhouse} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'rgba(255, 253, 248, 0.35)' }} />
        <div
          ref={frameRef}
          role="application"
          tabIndex={0}
          aria-label={`${t('g2leafseeker_horsetail_clump_rotate_to_see_al')} · ${t('g2leafseeker_drag_to_rotate_tap_bugs')} · ${t('g2leafseeker_keys')}`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={onKey}
          onBlur={() => setKbd(false)}
          style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', outline: 'none' }}
        >
          <canvas ref={canvasRef} data-testid="leaf-canvas" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
        </div>
        {design ? (
          // design screenshot: the marks of its 320×420 plant box (the 3D clump under them is not compared: data-visual-mask)
          <div data-visual-mask="" aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '48%', width: 320, height: 420, margin: '-210px 0 0 -160px', pointerEvents: 'none' }}>
            {DESIGN.marks.map((m, i) => (
              <Mark key={i} x={m.x} y={m.y} ok={m.ok} />
            ))}
          </div>
        ) : null}
        {!design
          ? play.found.map((id) => {
              const m = byId.get(id);
              return m && m.onScreen ? <Mark key={id} x={m.x} y={m.y} ok label={t('common_found')} faded={!m.facing} /> : null;
            })
          : null}
        {!design && play.hint != null && byId.get(play.hint)?.onScreen ? (
          <span aria-hidden="true" style={{ position: 'absolute', left: byId.get(play.hint)!.x - 26, top: byId.get(play.hint)!.y - 26, width: 52, height: 52, boxSizing: 'border-box', borderRadius: '50%', border: '4px solid #E8C95A', animation: 'ping 1.4s ease-out infinite', pointerEvents: 'none' }} />
        ) : null}
        {wrong ? <Mark key={`w${wrong.key}`} x={wrong.x} y={wrong.y} ok={false} label={t('g2leafseeker_wrong_tap')} /> : null}
        {design || wrong ? (
          <span key={wrong?.key ?? 'd'} aria-hidden="true" style={{ position: 'absolute', left: design ? DESIGN.minus.x : wrong!.x - 2, top: design ? DESIGN.minus.y : wrong!.y - 110, fontWeight: 900, fontSize: 30, color: '#C8553D', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', animation: 'floatup 1.6s ease-out .5s infinite', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
            {t('g2leafseeker_minus_s', { n: cfg.penaltyS })}
          </span>
        ) : null}
        {kbd && !design ? (
          <span aria-hidden="true" style={{ position: 'absolute', left: 'calc(50% - 22px)', top: 'calc(50% - 22px)', width: 44, height: 44, boxSizing: 'border-box', borderRadius: '50%', border: '3px solid #FFFDF8', boxShadow: '0 0 0 3px #0E2419', pointerEvents: 'none' }} />
        ) : null}
        <div style={{ position: 'absolute', left: 12, bottom: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" aria-label={t('g2leafseeker_zoom_in')} onClick={() => zoom(1.25)} style={btn}>
            +
          </button>
          <button type="button" aria-label={t('g2leafseeker_zoom_out')} onClick={() => zoom(0.8)} style={btn}>
            −
          </button>
        </div>
        {hasHints ? (
          <button
            type="button"
            onClick={hint}
            disabled={ready_ <= 0}
            aria-label={ready_ > 0 ? t('g2leafseeker_hint') : t('g2leafseeker_hint_in_s', { n: unlockIn ?? 0 })}
            style={{ position: 'absolute', right: 12, bottom: 12, height: 46, boxSizing: 'content-box', padding: '0 16px', borderRadius: 16, border: '3px solid #0E2419', background: '#E8C95A', boxShadow: '0 4px 0 #0E2419', fontWeight: 900, fontSize: 18, color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: 'inherit', opacity: ready_ > 0 ? 1 : 0.7, animation: ready_ > 0 ? 'pulse 1.4s ease-in-out infinite' : undefined }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
              <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z" />
            </svg>
            {ready_ > 0 ? t('g2leafseeker_hint') : t('g2leafseeker_hint_in_s', { n: unlockIn ?? 0 })}
          </button>
        ) : null}
        <span role="status" aria-live="polite" style={srOnly}>
          {say}
        </span>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 12a8 8 0 0 1 14-5M20 12a8 8 0 0 1-14 5M18 3v4h-4M6 21v-4h4" />
            </svg>
          </span>
          {t('g2leafseeker_drag_to_rotate_tap_bugs')}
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

/** ✓ (found) or ✕ (wrong tap) ring, 44 px, centred on (x, y) */
function Mark({ x, y, ok, label, faded }: { x: number; y: number; ok: boolean; label?: string; faded?: boolean }) {
  const color = ok ? '#2F7D4A' : '#C8553D';
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ position: 'absolute', left: x, top: y, width: 44, height: 44, margin: '-22px 0 0 -22px', boxSizing: 'border-box', borderRadius: '50%', border: `4px solid ${color}`, background: 'rgba(255,253,248,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: ok ? 'pop .4s ease-out both' : 'shake .5s ease-in-out infinite', pointerEvents: 'none', opacity: faded ? 0.45 : 1 }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" aria-hidden="true">
        <path d={ok ? 'M5 12l5 5 9-10' : 'M6 6l12 12M18 6L6 18'} />
      </svg>
    </span>
  );
}
