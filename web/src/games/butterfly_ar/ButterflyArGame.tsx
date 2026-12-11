// Station 10 · AR จับผีเสื้อ (design/screens/G10Butterfly.dc.html). Rear camera as background, butterflies placed
// around the player by DeviceOrientation (no WebXR, docs/05); aim one into the sights and tap "จับ" (or the
// butterfly). Camera refused / no gyro → onFallback (FallbackNotice → fb_frog). The visual preset and the Game Lab
// show the design's photo instead of the camera; in the Lab the view turns by dragging or with the arrow keys
// (keyboard also works in the real game). ?live=1 in the Lab uses the real camera + gyro.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { LAB_ENABLED } from '@/app/env';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import { cameraFallbackReason, mapCameraError, startCamera, type CameraHandle } from '../_shared/camera';
import { requestGyro, startGyro, wrap360, type GyroHandle, type View } from '../_shared/gyro';
import type { GameProps } from '../_shared/mountReact';
import {
  BFLY_PX,
  DESIGN,
  RING_R,
  V_FOV,
  configFor,
  designGame,
  isDone,
  guideTo,
  lockOn,
  makeGame,
  placeAll,
  posAt,
  resultOf,
  targetOf,
  tryCatch,
  type CatchOutcome,
  type Screen,
  type Species,
} from './logic';
import { BFLY_IMG, COLOR_KEY } from './assets';

const FX_MS = 1600;
const END_DELAY_MS = 700;
/** arrow keys turn the view by this many degrees (Shift = 1°) */
const KEY_STEP = 4;
const LANG_TAG = { th: 'th', en: 'en', zh: 'zh-Hans' } as const;

/** Lab without ?live=1: no camera / gyro, the design photo + drag / arrow keys */
function labSimulated(): boolean {
  if (!LAB_ENABLED || typeof location === 'undefined') return false;
  return location.pathname.startsWith('/lab/') && new URLSearchParams(location.search).get('live') !== '1';
}

interface Fx {
  key: number;
  x: number;
  y: number;
  bad: boolean;
}

const plusText: CSSProperties = {
  position: 'absolute',
  fontWeight: 900,
  fontSize: 30,
  color: '#E8C95A',
  textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B',
  pointerEvents: 'none',
};

/** The design's butterfly: wings flap (SMIL scale), optional flight path (SMIL translate) and lock ring. */
function Butterfly({
  species,
  size,
  path,
  dur,
  lock,
}: {
  species: Species;
  size: number;
  path?: string;
  dur?: string;
  lock?: boolean;
}) {
  const img = BFLY_IMG[species];
  return (
    <svg
      width={size}
      height={size}
      viewBox="-40 -40 80 80"
      aria-hidden="true"
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
    >
      <g>
        {path ? (
          <animateTransform
            attributeName="transform"
            type="translate"
            values={path}
            dur={dur}
            repeatCount="indefinite"
          />
        ) : null}
        {lock ? (
          <circle cx="0" cy="0" r="34" fill="none" stroke="#E8C95A" strokeWidth="4" strokeDasharray="8 6">
            <animateTransform
              attributeName="transform"
              type="rotate"
              values="0;360"
              dur="3s"
              repeatCount="indefinite"
            />
          </circle>
        ) : null}
        <g>
          <animateTransform
            attributeName="transform"
            type="scale"
            values="1 1;.55 1;1 1"
            dur=".35s"
            repeatCount="indefinite"
          />
          <image
            href={img.src}
            x="-30"
            y="-26"
            width="60"
            height="52"
            style={img.filter ? { filter: img.filter } : undefined}
          />
        </g>
      </g>
    </svg>
  );
}

export function ButterflyArGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const sim = useMemo(() => !design && labSimulated(), [design]);
  const live = !design && !sim; // real camera + gyro
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [init] = useState(() => (design ? designGame() : makeGame(cfg, seed.current)));
  const game = init.game;
  const [st, setSt] = useState(init.st);
  const stRef = useRef(st);
  const areaRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [scr, setScr] = useState<Screen>({ w: 390, h: 500, k: 844 / V_FOV });
  /** gyro view (live) and the manual turn (drag / arrow keys) added to it */
  const gyroView = useRef<View>({ yaw: 0, pitch: 0 });
  const manual = useRef<View>({ yaw: 0, pitch: 0 });
  const [, setFrame] = useState(0);
  const [ready, setReady] = useState(!live);
  const [cleared, setCleared] = useState(false);
  const [fx, setFx] = useState<Fx[]>([]);
  const [shake, setShake] = useState(0);
  const fxKey = useRef(0);
  const ended = useRef(false);
  const alive = useRef(true);
  const digest = useRef(new EventDigest());
  const onFallback = useRef(p.onFallback);
  onFallback.current = p.onFallback;

  const finish = (timeUp: boolean) => {
    if (ended.current || !alive.current) return;
    ended.current = true;
    setCleared(true);
    p.onEnd(resultOf(game, stRef.current, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  const clock = useCountdown(
    cfg.seconds,
    ready && !p.paused && !cleared,
    () => finish(true),
    design ? DESIGN.seconds : undefined,
  );

  /** leave for the fallback game (camera refused, no gyro) */
  const leave = (reason: string) => {
    if (ended.current || !alive.current) return;
    ended.current = true;
    setCleared(true);
    onFallback.current?.(reason);
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // play area size; px per degree from the whole game height (as a phone camera's field of view)
  useEffect(() => {
    const el = areaRef.current;
    const root = rootRef.current;
    if (!el || !root) return;
    const upd = () =>
      setScr({ w: el.clientWidth || 390, h: el.clientHeight || 500, k: (root.clientHeight || 844) / V_FOV });
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // redraw every frame while playing (butterflies fly, the view follows the phone)
  useEffect(() => {
    if (design || p.paused || cleared) return;
    let id = 0;
    const loop = () => {
      setFrame((f) => (f + 1) % 1e6);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [design, p.paused, cleared]);

  // camera + gyro (real game)
  const gyro = useRef<GyroHandle | null>(null);
  const [askMotion, setAskMotion] = useState(false);
  const beginGyro = () => {
    if (gyro.current || !alive.current) return;
    gyro.current = startGyro(
      (v) => {
        gyroView.current = v;
        setReady(true);
      },
      { onUnavailable: () => leave('missing:gyro') },
    );
  };
  useEffect(() => {
    if (!live) return;
    let on = true;
    let cam: CameraHandle | null = null;
    startCamera(videoRef.current)
      .then(async (h) => {
        if (!on) return h.stop();
        cam = h;
        const ios =
          typeof (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown } | undefined)
            ?.requestPermission === 'function';
        const ok = await requestGyro();
        if (!on) return;
        if (ok) beginGyro();
        else if (ios) setAskMotion(true);
        else leave('missing:gyro');
      })
      .catch((e) => on && leave(cameraFallbackReason(mapCameraError(e))));
    return () => {
      on = false;
      cam?.stop();
      gyro.current?.stop();
      gyro.current = null;
    };
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!live || !v || !v.srcObject) return;
    if (p.paused) v.pause();
    else void v.play().catch(() => undefined);
  }, [p.paused, live]);

  const view = (): View => ({
    yaw: wrap360(gyroView.current.yaw + manual.current.yaw),
    pitch: Math.max(-85, Math.min(85, gyroView.current.pitch + manual.current.pitch)),
  });
  const turn = (dYaw: number, dPitch: number) => {
    manual.current = {
      yaw: wrap360(manual.current.yaw + dYaw),
      pitch: Math.max(-60, Math.min(60, manual.current.pitch + dPitch)),
    };
    setFrame((f) => (f + 1) % 1e6);
  };

  const addFx = (x: number, y: number, bad: boolean) => {
    const key = ++fxKey.current;
    setFx((a) => [...a, { key, x, y, bad }]);
    setTimeout(() => alive.current && setFx((a) => a.filter((f) => f.key !== key)), FX_MS);
  };

  const playing = () => !design && !p.paused && !ended.current && !cleared && ready;

  /** catch attempt: the ring (slot undefined) or a tapped butterfly */
  const attempt = (slot?: number) => {
    if (!playing()) return;
    digest.current.tap();
    const r = tryCatch(game, stRef.current, view(), scr, clock.elapsedMs(), slot);
    stRef.current = r.st;
    setSt(r.st);
    const o: CatchOutcome = r.outcome;
    if (o === 'miss') {
      hapticTap();
      setShake((s) => s + 1);
      return;
    }
    if (o === 'wrong') {
      hapticBad();
      playSound('bad');
      addFx(r.hit!.x, r.hit!.y, true);
      return;
    }
    hapticGood();
    playSound(o === 'hit' ? 'good' : o === 'mission' ? 'level' : 'win');
    addFx(r.hit!.x, r.hit!.y, false);
    if (o === 'done' || isDone(game, r.st)) {
      setCleared(true);
      setTimeout(() => finish(false), END_DELAY_MS);
    }
  };

  // keyboard: arrows turn the view (as turning the phone), Space / Enter catch (buttons handle their own keys)
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyRef.current = (e: KeyboardEvent) => {
    if (design || p.paused || ended.current || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = document.activeElement as HTMLElement | null;
    // typing in a form field (e.g. the Game Lab's settings) is not a turn
    if (el && (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable)) return;
    const s = e.shiftKey ? 1 : KEY_STEP;
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-s, 0],
      ArrowRight: [s, 0],
      ArrowUp: [0, s],
      ArrowDown: [0, -s],
    };
    if (d[e.key]) {
      e.preventDefault();
      turn(...d[e.key]);
      return;
    }
    const onControl = !!el && el !== document.body && /^(BUTTON|A)$/.test(el.tagName);
    if ((e.key === ' ' || e.key === 'Enter') && !onControl && rootRef.current?.isConnected) {
      e.preventDefault();
      attempt();
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // pointer: iOS motion permission on the first tap; Lab = drag to look around
  const askMotionNow = () => {
    setAskMotion(false);
    void requestGyro().then((ok) => (ok ? beginGyro() : leave('missing:gyro')));
  };
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  const onPointerDown = (e: ReactPointerEvent) => {
    swallowClick.current = false;
    if (sim) drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || p.paused) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 8) return;
    d.moved = true;
    d.x = e.clientX;
    d.y = e.clientY;
    turn(-dx / scr.k, dy / scr.k);
  };
  const onPointerUp = () => {
    if (drag.current?.moved) swallowClick.current = true;
    drag.current = null;
  };

  const target = targetOf(game, st);
  const missions = game.cfg.quotas.length;
  const missionNo = Math.min(st.mission + 1, missions);
  const shownTarget: Species = target ?? game.order[missions - 1];
  const colorName = (s: Species) => t(COLOR_KEY[s]);
  const tMs = design ? 0 : clock.elapsedMs();
  const v = view();
  const all = design ? [] : placeAll(game, st, v, scr, tMs);
  const locked = design ? null : lockOn(all, target);
  // the mission colour is off screen: an arrow at the edge of the play area towards the nearest one
  const guide = design ? null : guideTo(all, target, scr);
  const guideAt = guide
    ? (() => {
        const r = (guide.angle * Math.PI) / 180;
        const dx = Math.cos(r), dy = Math.sin(r);
        // inside the play area, clear of the HUD above and of the note and the catch button below
        const t = Math.min((scr.w / 2 - 52) / Math.max(Math.abs(dx), 1e-6), (dy < 0 ? scr.h / 2 - 52 : scr.h / 2 - 150) / Math.max(Math.abs(dy), 1e-6));
        return { x: scr.w / 2 + dx * t, y: scr.h / 2 + dy * t };
      })()
    : null;
  const urgent = !design && clock.left <= 10;
  const half = BFLY_PX / 2;

  const label = (s: Species, inSights: boolean) =>
    inSights
      ? t('g10butterfly_color_in_the_sights', { color: colorName(s) })
      : s === target
        ? t('g10butterfly_color_butterfly', { color: colorName(s) })
        : t('g10butterfly_color_not_a_target', { color: colorName(s) });

  return (
    <div
      ref={rootRef}
      lang={LANG_TAG[p.lang] ?? 'th'}
      data-testid="bfly-root"
      data-yaw={v.yaw.toFixed(2)}
      data-pitch={v.pitch.toFixed(2)}
      data-k={scr.k.toFixed(4)}
      data-target={target ?? ''}
      data-caught={st.caught}
      data-wrong={st.wrong}
      data-misses={st.misses}
      data-mission={st.mission}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={(e) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        height: '100dvh',
        boxSizing: 'border-box',
        background: '#1B3B2B',
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: '#F7F2E6',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        padding: 0,
        gap: 0,
        touchAction: sim ? 'none' : undefined,
        userSelect: 'none',
      }}
    >
      {live ? (
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <img
          src={IMG.card_victoria_lily}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'saturate(.85) brightness(.8)',
            animation: 'zoom 8s ease-in-out infinite',
          }}
        />
      )}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(rgba(14, 36, 25, 0.55), transparent 22%, transparent 70%, rgba(14, 36, 25, 0.8))',
          pointerEvents: 'none',
        }}
      />

      <div style={{ position: 'relative' }}>
        <GameHUD
          score={`${st.caught}/${cfg.targets}`}
          time={fmtClock(clock.left)}
          icon="flower"
          urgent={urgent}
          onPause={p.onPause}
        />
      </div>
      <div
        key={missionNo}
        role="status"
        data-testid="bfly-mission"
        style={{
          position: 'relative',
          margin: '0 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          height: 64,
          padding: '0 14px',
          borderRadius: 20,
          background: '#FFFDF8',
          color: '#1B3B2B',
          border: '3px solid #0E2419',
          boxShadow: '0 5px 0 #0E2419',
          animation: 'pop .5s ease-out both',
        }}
      >
        <span style={{ fontWeight: 900, fontSize: 22 }}>{t('g10butterfly_catch')}</span>
        <img
          src={BFLY_IMG[shownTarget].src}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ width: 56, height: 46, objectFit: 'contain', filter: BFLY_IMG[shownTarget].filter }}
        />
        <span style={{ fontWeight: 900, fontSize: 22 }}>{colorName(shownTarget)}</span>
        <span style={{ marginLeft: 'auto', fontWeight: 900, fontSize: 18, color: '#55685C' }}>
          {t('g10butterfly_mission_n', { n: missionNo, total: missions })}
        </span>
      </div>

      <div ref={areaRef} data-testid="bfly-area" style={{ position: 'relative', flex: 1 }}>
        {design
          ? DESIGN.birds.map((d, i) => (
              <div
                key={i}
                style={{ position: 'absolute', left: d.x, top: d.y }}
                role="img"
                aria-label={label(d.species, d.lock)}
              >
                <Butterfly species={d.species} size={d.size} path={d.path} dur={d.dur} lock={d.lock} />
              </div>
            ))
          : all.map((s) => {
              const isLock = locked?.b.slot === s.b.slot;
              const w = posAt(game, s.b, tMs);
              return (
                <button
                  key={`${s.b.slot}-${s.b.gen}`}
                  type="button"
                  data-testid="bfly"
                  data-slot={s.b.slot}
                  data-species={s.b.species}
                  data-wyaw={w.yaw.toFixed(2)}
                  data-wpitch={w.pitch.toFixed(2)}
                  data-in-ring={s.d <= RING_R ? 1 : 0}
                  aria-label={label(s.b.species, isLock)}
                  tabIndex={s.visible ? 0 : -1}
                  onClick={() => attempt(s.b.slot)}
                  style={{
                    position: 'absolute',
                    left: s.x - half,
                    top: s.y - half,
                    width: BFLY_PX,
                    height: BFLY_PX,
                    padding: 0,
                    border: 'none',
                    background: 'transparent',
                    display: s.visible ? 'block' : 'none',
                    animation: s.b.gen > 0 ? 'pop .5s ease-out both' : undefined,
                  }}
                >
                  <Butterfly species={s.b.species} size={isLock ? 70 : BFLY_PX} lock={isLock} />
                </button>
              );
            })}
        {guide && guideAt && target ? (
          <div
            role="img"
            data-testid="bfly-guide"
            aria-label={t('g10butterfly_turn_to', { color: colorName(target) })}
            style={{ position: 'absolute', left: guideAt.x - 40, top: guideAt.y - 40, width: 80, height: 80, pointerEvents: 'none', animation: 'pop .4s ease-out both' }}
          >
            <span
              aria-hidden="true"
              style={{ position: 'absolute', left: 6, top: 6, width: 68, height: 68, boxSizing: 'border-box', borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', boxShadow: '0 0 0 5px rgba(232, 201, 90, 0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'beat 1s ease-in-out infinite' }}
            >
              <img src={BFLY_IMG[target].src} alt="" draggable={false} style={{ width: 50, height: 40, objectFit: 'contain' }} />
            </span>
            {/* the arrow outside the circle, turned towards the butterfly */}
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, transform: `rotate(${Math.round(guide.angle)}deg)` }}>
              <svg width="80" height="80" viewBox="0 0 80 80" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
                <path d="M100 40 L78 25 L78 55 Z" fill="#E8C95A" stroke="#0E2419" strokeWidth="3.5" strokeLinejoin="round">
                  <animateTransform attributeName="transform" type="translate" values="0 0;7 0;0 0" dur=".9s" repeatCount="indefinite" />
                </path>
              </svg>
            </span>
          </div>
        ) : null}
        <div
          key={`ring-${shake}`}
          role="img"
          aria-label={t('g10butterfly_sights')}
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 150,
            height: 150,
            margin: '-75px 0 0 -75px',
            pointerEvents: 'none',
            animation: shake ? 'shake .35s ease-in-out' : undefined,
          }}
        >
          <span
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              border: '5px solid #FFFDF8',
              boxShadow: '0 0 0 3px #0E2419, inset 0 0 0 3px #0E2419',
            }}
          />
          <span
            style={{
              position: 'absolute',
              left: '50%',
              top: -12,
              width: 5,
              height: 30,
              marginLeft: -2,
              background: '#FFFDF8',
            }}
          />
          <span
            style={{
              position: 'absolute',
              left: '50%',
              bottom: -12,
              width: 5,
              height: 30,
              marginLeft: -2,
              background: '#FFFDF8',
            }}
          />
          <span
            style={{
              position: 'absolute',
              top: '50%',
              left: -12,
              height: 5,
              width: 30,
              marginTop: -2,
              background: '#FFFDF8',
            }}
          />
          <span
            style={{
              position: 'absolute',
              top: '50%',
              right: -12,
              height: 5,
              width: 30,
              marginTop: -2,
              background: '#FFFDF8',
            }}
          />
        </div>
        {design ? (
          <span
            aria-hidden="true"
            style={{
              ...plusText,
              left: DESIGN.plus.x,
              top: DESIGN.plus.y,
              animation: 'floatup 1.6s ease-out 0s infinite',
            }}
          >
            +1
          </span>
        ) : null}
        {fx.map((f) => (
          <span
            key={f.key}
            aria-hidden="true"
            style={{
              ...plusText,
              left: f.x - 14,
              top: f.y - 60,
              color: f.bad ? '#C8553D' : '#E8C95A',
              animation: `floatup ${FX_MS}ms ease-out both`,
            }}
          >
            {f.bad ? '✕' : '+1'}
          </span>
        ))}
      </div>

      <div style={{ position: 'relative', padding: '0 14px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          role="note"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'rgba(14, 36, 25, 0.7)',
            borderRadius: 18,
            padding: '6px 12px 6px 6px',
          }}
        >
          <img
            src={IMG.mascot_bua}
            alt=""
            draggable={false}
            style={{ height: 52, objectFit: 'contain', animation: 'bob 2.4s ease-in-out infinite' }}
          />
          <span style={{ fontWeight: 800, fontSize: 16 }}>{t('g10butterfly_watch_your_step_don_t_touch_real')}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ width: 54 }} />
          <button
            type="button"
            data-testid="bfly-catch"
            aria-label={t('g10butterfly_catch')}
            onClick={() => attempt()}
            style={{
              position: 'relative',
              width: 92,
              height: 92,
              borderRadius: '50%',
              border: '5px solid #0E2419',
              background: '#E8C95A',
              boxShadow: '0 6px 0 #0E2419',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              animation: 'pulse 1.2s ease-in-out infinite',
            }}
          >
            <svg
              width="44"
              height="44"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#1B3B2B"
              strokeWidth="2.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 4l6 6M20 4l-6 6M12 22v-8M7 22h10M12 14a4 4 0 0 0 4-4H8a4 4 0 0 0 4 4z" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => finish(false)}
            style={{
              boxSizing: 'content-box',
              height: 48,
              padding: '0 14px',
              margin: 0,
              borderRadius: 14,
              background: '#FFFDF8',
              border: '3px solid #0E2419',
              boxShadow: '0 4px 0 #0E2419',
              color: '#1B3B2B',
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 900,
              fontSize: 15,
            }}
          >
            {t('common_result')}
          </button>
        </div>
      </div>
      {askMotion ? (
        <button
          type="button"
          data-testid="ar-ask-motion"
          onClick={askMotionNow}
          style={{ position: 'absolute', inset: 0, zIndex: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'rgba(14, 36, 25, 0.55)', border: 'none' }}
        >
          <span style={{ maxWidth: 300, padding: '14px 22px', borderRadius: 20, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', boxShadow: '0 5px 0 #0E2419', fontWeight: 900, fontSize: 20, lineHeight: 1.6, textAlign: 'center' }}>
            {t('gamear_tap_to_start')}
          </span>
        </button>
      ) : null}
    </div>
  );
}
