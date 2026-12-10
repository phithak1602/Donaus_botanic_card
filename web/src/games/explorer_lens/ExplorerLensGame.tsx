// แว่นขยาย (explorer, between stations) · design/screens/ExplorerAR.dc.html. The lens frame stays in the middle;
// the virtual plant is placed around the player and moves on screen as the phone turns (DeviceOrientation, no
// WebXR — docs/05). Without gyro (desktop, Lab) the lens is aimed by dragging or with the arrow keys. Rear camera as
// background when available; otherwise (Lab, visual test, camera refused) the design's photo. Hold the plant in the
// frame for hold_s seconds → one photo; 3 photos → onEnd (logic.ts). "ดูผล ▶" ends early (missing photos = 0).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticGood } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import { rng } from '../_shared/rng';
import { startCamera, type CameraHandle } from '../_shared/camera';
import { angleDiff, requestGyro, startGyro, type GyroHandle } from '../_shared/gyro';
import type { GameProps } from '../_shared/mountReact';
import {
  RIM_PX,
  configFor,
  designState,
  holdLeftS,
  holdProgress,
  initialState,
  isDone,
  placeTarget,
  resetTrail,
  resultOf,
  tick,
  type Bounds,
  type LensState,
  type Vec,
} from './logic';
import { BG, plantImage } from './assets';

const DARK = '#0E2419';
const INK = '#1B3B2B';
const LANG_TAG = { th: 'th', en: 'en', zh: 'zh-Hans' } as const;
/** HUD row and bottom row heights (design: 76 px each) */
const HUD_H = 76;
const BOTTOM_H = 76;
/** lens centre = 44 % down the middle area (design) */
const LENS_TOP = 0.44;
/** vertical field of view used to turn degrees into pixels */
const V_FOV_DEG = 60;
const KEY_STEP = 10;
const CAMERA_TIMEOUT_MS = 6000;

type Aim = 'drag' | 'gyro';

const slot: CSSProperties = { width: 54, height: 54, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' };

export function ExplorerLensGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const rand = useRef(rng(p.seed ?? Math.floor(Math.random() * 1e9)));
  const rootRef = useRef<HTMLDivElement>(null);
  const midRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [vp, setVp] = useState({ w: 390, h: 844, mid: 844 - HUD_H - BOTTOM_H });
  const vpRef = useRef(vp);
  vpRef.current = vp;
  const view = useRef<Vec>({ x: 0, y: 0 });
  const st = useRef<LensState>(design ? designState(cfg) : initialState({ x: 0, y: 0 }, { x: 0, y: 0 }));
  const placed = useRef(design);
  const [, setFrame] = useState(0);
  const [aim, setAim] = useState<Aim>('drag');
  const aimRef = useRef<Aim>('drag');
  const [camOn, setCamOn] = useState(false);
  const [flash, setFlash] = useState(0);
  const [ended, setEnded] = useState(false);
  const endedRef = useRef(false);
  const alive = useRef(true);
  const digest = useRef(new EventDigest());
  const pausedRef = useRef(p.paused);
  pausedRef.current = p.paused;
  const onEnd = useRef(p.onEnd);
  onEnd.current = p.onEnd;
  const plantSrc = useMemo(() => plantImage(p.plant), [p.plant]);
  const rerender = () => setFrame((f) => (f + 1) % 1e6);

  const finish = (timeUp: boolean) => {
    if (design || endedRef.current || !alive.current) return;
    endedRef.current = true;
    setEnded(true);
    onEnd.current(resultOf(st.current, cfg, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  // countdown only when settings give the game a time limit; otherwise the clock counts up
  const clock = useCountdown(cfg.seconds ?? 24 * 3600, !design && !p.paused && !ended, () => finish(true), design ? 52 : undefined);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // size of the game box (the Lab shows it in a 390×844 frame) and of the middle area
  useEffect(() => {
    if (design) return;
    const el = rootRef.current;
    const mid = midRef.current;
    if (!el || !mid) return;
    const upd = () => setVp({ w: el.clientWidth || 390, h: el.clientHeight || 844, mid: mid.clientHeight || 692 });
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [design]);

  /** where the plant may appear, as offsets from the lens centre */
  const bounds = (): Bounds => {
    const v = vpRef.current;
    const lensY = HUD_H + v.mid * LENS_TOP;
    return { minX: -(v.w / 2 - 50), maxX: v.w / 2 - 50, minY: -(lensY - HUD_H - 40), maxY: v.h - BOTTOM_H - 40 - lensY };
  };

  // first plant
  useEffect(() => {
    if (design || placed.current) return;
    placed.current = true;
    st.current = { ...st.current, target: placeTarget(view.current, cfg, bounds(), rand.current) };
    rerender();
  }, []);

  // rear camera (optional): any failure keeps the photo background
  useEffect(() => {
    if (design) return;
    let on = true;
    let cam: CameraHandle | null = null;
    const giveUp = setTimeout(() => {
      on = false;
    }, CAMERA_TIMEOUT_MS);
    startCamera(videoRef.current)
      .then((h) => {
        if (!on || !alive.current) return h.stop();
        cam = h;
        setCamOn(true);
      })
      .catch(() => undefined);
    return () => {
      on = false;
      clearTimeout(giveUp);
      cam?.stop();
    };
  }, [design]);

  useEffect(() => {
    const v = videoRef.current;
    if (!camOn || !v) return;
    if (p.paused) v.pause();
    else void v.play().catch(() => undefined);
  }, [p.paused, camOn]);

  // gyro (optional): the view follows the phone; until it answers (or without it) drag / arrow keys aim
  const gyro = useRef<GyroHandle | null>(null);
  const needTap = useRef(false);
  const gyroBase = useRef<{ yaw: number; acc: number; off: Vec } | null>(null);
  const beginGyro = () => {
    if (gyro.current || !alive.current) return;
    gyro.current = startGyro((g) => {
      if (endedRef.current) return;
      const k = vpRef.current.h / V_FOV_DEG;
      const b = gyroBase.current;
      if (!b) {
        // first event: keep the plant where it is on screen
        gyroBase.current = { yaw: g.yaw, acc: 0, off: { x: view.current.x, y: view.current.y + g.pitch * k } };
        aimRef.current = 'gyro';
        setAim('gyro');
        st.current = resetTrail(st.current, view.current, performance.now());
        return;
      }
      b.acc += angleDiff(g.yaw, b.yaw);
      b.yaw = g.yaw;
      view.current = { x: b.off.x + b.acc * k, y: b.off.y - g.pitch * k };
    });
  };
  useEffect(() => {
    if (design) return;
    const ios = typeof (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown } | undefined)?.requestPermission === 'function';
    if (ios) needTap.current = true; // iOS asks only from a tap: the first touch on the screen asks
    else beginGyro();
    return () => {
      gyro.current?.stop();
      gyro.current = null;
    };
  }, [design]);

  // the game loop
  useEffect(() => {
    if (design || p.paused || ended) return;
    let id = 0;
    let last = performance.now();
    st.current = resetTrail(st.current, view.current, last);
    const loop = (now: number) => {
      const dt = now - last;
      last = now;
      const r = tick(st.current, cfg, view.current, now, dt);
      st.current = r.st;
      if (r.shot != null) {
        digest.current.add('shots');
        hapticGood();
        playSound('good');
        setFlash((f) => f + 1);
        if (isDone(r.st, cfg)) {
          rerender();
          setTimeout(() => finish(false), 700);
          return;
        }
        st.current = { ...st.current, target: placeTarget(view.current, cfg, bounds(), rand.current) };
      }
      rerender();
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [design, p.paused, ended]);

  // arrow keys (no gyro): move the lens
  useEffect(() => {
    if (design) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (pausedRef.current || endedRef.current || aimRef.current !== 'drag') return;
      const s = e.shiftKey ? KEY_STEP * 4 : KEY_STEP;
      const d: Record<string, Vec> = { ArrowLeft: { x: -s, y: 0 }, ArrowRight: { x: s, y: 0 }, ArrowUp: { x: 0, y: -s }, ArrowDown: { x: 0, y: s } };
      const m = d[e.key];
      if (!m) return;
      e.preventDefault();
      view.current = { x: view.current.x + m.x, y: view.current.y + m.y };
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [design]);

  // drag (no gyro): the scene follows the finger, like moving the world under the lens
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent) => {
    if (design) return;
    digest.current.tap();
    if (needTap.current) {
      needTap.current = false;
      void requestGyro().then((ok) => ok && beginGyro());
    }
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* not capturable */
    }
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || p.paused || aimRef.current !== 'drag') return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    view.current = { x: view.current.x - dx, y: view.current.y - dy };
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const s = st.current;
  const n = s.shots.length;
  const done = n >= cfg.shots;
  const off = design ? { x: 0, y: 0 } : { x: s.target.x - view.current.x, y: s.target.y - view.current.y };
  const D = cfg.lensPx;
  const img = D - 50;
  const progress = done ? 1 : holdProgress(s, cfg);
  const steady = s.steady;
  const steadyKey = steady >= 0.7 ? 'explorerar_steadiness_good' : steady >= 0.4 ? 'explorerar_steadiness_ok' : 'explorerar_steadiness_low';
  const timeText = design ? fmtClock(52) : cfg.seconds ? fmtClock(clock.left) : fmtClock(Math.floor(clock.elapsedMs() / 1000));
  const holding = s.inFrame && !done;
  const label = done
    ? t('explorerar_all_saved')
    : holding
      ? t('explorerar_hold_still_n', { n: design ? 2 : holdLeftS(s, cfg) })
      : t('explorerar_aim_hint');
  const plantAlt = t('explorerar_plant_in_magnifier', { name: p.plant?.name ?? '' });

  return (
    <div
      ref={rootRef}
      lang={LANG_TAG[p.lang] ?? 'th'}
      data-testid="lens-root"
      data-aim={aim}
      data-dx={off.x.toFixed(1)}
      data-dy={off.y.toFixed(1)}
      data-shots={n}
      data-hold={progress.toFixed(3)}
      data-in-frame={s.inFrame ? 1 : 0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        height: '100dvh',
        boxSizing: 'border-box',
        background: INK,
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: '#F7F2E6',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        padding: 0,
        gap: 0,
        touchAction: aim === 'drag' ? 'none' : undefined,
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      <style>{'@keyframes bcqlens-flash{0%{opacity:.85}100%{opacity:0}}'}</style>
      <img src={BG} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(.7) blur(1px)', visibility: camOn ? 'hidden' : 'visible' }} />
      {!design ? (
        <video ref={videoRef} muted playsInline autoPlay aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', visibility: camOn ? 'visible' : 'hidden' }} />
      ) : null}

      <div style={{ position: 'relative', zIndex: 2 }}>
        <GameHUD
          score={`${n}/${cfg.shots}`}
          time={timeText}
          extra={t('explorerar_photo_n', { n: Math.min(n + 1, cfg.shots), total: cfg.shots })}
          icon="leaf"
          urgent={!design && cfg.seconds != null && clock.left <= 10}
          onPause={design ? undefined : p.onPause}
        />
      </div>

      <div ref={midRef} style={{ position: 'relative', flex: 1 }}>
        <div style={{ position: 'absolute', left: '50%', top: `${LENS_TOP * 100}%`, width: D, height: D, margin: `${-D / 2}px 0 0 ${-D / 2}px` }}>
          {/* the plant outside the glass: a dark shape to look for */}
          {!design ? (
            <div aria-hidden="true" style={{ position: 'absolute', left: RIM_PX, top: RIM_PX, transform: `translate(${off.x}px, ${off.y}px)`, pointerEvents: 'none' }}>
              <img src={plantSrc} alt="" draggable={false} style={{ width: img, height: img, margin: 15, objectFit: 'contain', filter: 'brightness(0) opacity(.5)', animation: 'bob 3s ease-in-out infinite' }} />
            </div>
          ) : null}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              overflow: 'hidden',
              border: `${RIM_PX}px solid #E8C95A`,
              boxShadow: `0 0 0 4px ${DARK}, inset 0 0 0 4px ${DARK}, 0 10px 0 4px ${DARK}`,
              background: 'radial-gradient(circle, rgba(255, 253, 248, 0.25), rgba(255, 253, 248, 0.05))',
            }}
          >
            <div style={{ transform: `translate(${off.x}px, ${off.y}px)` }}>
              <img src={plantSrc} alt={plantAlt} draggable={false} style={{ width: img, height: img, margin: 15, objectFit: 'contain', animation: 'bob 3s ease-in-out infinite' }} />
            </div>
          </div>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: -22,
              borderRadius: '50%',
              background: `conic-gradient(#E8C95A 0deg ${progress * 360}deg, rgba(247, 242, 230, 0.2) ${progress * 360}deg 360deg)`,
              WebkitMaskImage: 'radial-gradient(circle, transparent 66%, #000 67%, #000 71%, transparent 72%)',
              maskImage: 'radial-gradient(circle, transparent 66%, #000 67%, #000 71%, transparent 72%)',
            }}
          />
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: '72%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <span
            role="status"
            style={{
              maxWidth: 360,
              textAlign: 'center',
              fontWeight: 900,
              fontSize: holding || done ? 44 : 26,
              lineHeight: holding || done ? undefined : 1.25,
              color: '#E8C95A',
              textShadow: `0 3px 0 ${DARK}, 2px 0 0 ${DARK}, -2px 0 0 ${DARK}`,
              animation: holding ? 'beat 1s ease-in-out infinite' : 'none',
            }}
          >
            {label}
          </span>
          <div
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(steady * 100)}
            aria-label={t(steadyKey)}
            style={{ width: 220, height: 22, borderRadius: 999, background: 'rgba(14, 36, 25, 0.7)', border: `3px solid ${DARK}`, overflow: 'hidden' }}
          >
            <span style={{ display: 'block', width: `${Math.round(steady * 100)}%`, height: '100%', background: 'linear-gradient(90deg, #C8553D, #E8C95A 45%, #6FBF73 70%)' }} />
          </div>
        </div>
      </div>

      <div style={{ position: 'relative', zIndex: 2, padding: '0 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div role="img" style={{ display: 'flex', gap: 8 }} aria-label={t('explorerar_photos_saved_n', { n, total: cfg.shots })}>
          {Array.from({ length: cfg.shots }, (_, i) =>
            i < n ? (
              <span key={i} data-testid="lens-shot" style={{ ...slot, background: '#2F7D4A', border: `3px solid ${DARK}`, animation: design ? undefined : 'pop .4s cubic-bezier(.3, 1.6, .5, 1) both' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M5 12l5 5 9-10" />
                </svg>
              </span>
            ) : i === n ? (
              <span key={i} style={{ ...slot, background: '#E8C95A', border: `3px solid ${DARK}`, animation: 'beat 1s ease-in-out infinite' }} />
            ) : (
              <span key={i} style={{ ...slot, background: 'rgba(247, 242, 230, 0.2)', border: '3px dashed #CFE0D2' }} />
            ),
          )}
        </div>
        <button
          type="button"
          onClick={() => finish(false)}
          disabled={ended}
          style={{
            boxSizing: 'content-box',
            height: 48,
            padding: '0 14px',
            borderRadius: 14,
            background: '#E8C95A',
            border: `3px solid ${DARK}`,
            boxShadow: `0 4px 0 ${DARK}`,
            color: INK,
            display: 'inline-flex',
            alignItems: 'center',
            fontFamily: 'inherit',
            fontWeight: 900,
            fontSize: 16,
          }}
        >
          {t('common_result')}
        </button>
      </div>

      {flash ? (
        <span key={flash} aria-hidden="true" style={{ position: 'absolute', inset: 0, background: '#FFFDF8', pointerEvents: 'none', animation: 'bcqlens-flash .45s ease-out both' }} />
      ) : null}
    </div>
  );
}
