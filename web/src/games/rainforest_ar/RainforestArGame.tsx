// Station 8 · AR ป่าฝน (design/screens/GameAR.dc.html). Rear camera as background, pieces placed around the player
// by DeviceOrientation (no WebXR, docs/05). Camera refused / no gyro / "ไม่ใช้กล้อง" → onFallback (FallbackNotice →
// fb_rainforest). Visual preset and the Lab's ?dragLook=1 use the design's photo instead of the camera.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood } from '../_shared/haptics';
import { cameraFallbackReason, mapCameraError, startCamera, type CameraHandle } from '../_shared/camera';
import { requestGyro, startGyro, wrap360, type GyroHandle, type View } from '../_shared/gyro';
import type { GameProps } from '../_shared/mountReact';
import {
  DESIGN_ANIM,
  DESIGN_VP,
  aimPoint,
  configFor,
  designLayout,
  emptyState,
  isComplete,
  makeLayout,
  pxPerDeg,
  resultOf,
  scoreOf,
  tapObject,
  visibleObjects,
  type ArObject,
  type Category,
  type DecoyType,
  type PieceType,
  type Viewport,
} from './logic';
import { CATEGORY_IMG, DECOY_IMG, PIECE_IMG, pieceImage } from './assets';
import { dragLookEnabled } from './devLook';

const PATH = {
  leaf: 'M5 19c0-8 5-13 14-14-1 9-6 14-14 14z',
  flower: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 9V3M12 15v6M9 12H3M21 12h-6',
  fruit: 'M12 8c-4 0-6 3-6 6s2 6 6 6 6-3 6-6-2-6-6-6zM12 8c0-2 1-4 3-5',
};
const LOOK: Record<PieceType, { label: string; bg: string; fill: string; glow: string; icon: string }> = {
  joey_leaf: { label: 'gamear_joey_palm_leaf', bg: '#E4EFE3', fill: '#7FB069', glow: 'rgba(127, 176, 105, 0.6)', icon: PATH.leaf },
  banana_flower: { label: 'gamear_sri_nara_banana_flower', bg: '#FBE7EF', fill: '#E8B4C8', glow: 'rgba(232, 180, 200, 0.7)', icon: PATH.flower },
  kerri_fruit: { label: 'gamear_kerriodoxa_palm_fruit', bg: '#F6E3CF', fill: '#C8853D', glow: 'rgba(200, 133, 61, 0.6)', icon: PATH.fruit },
  golden_leaf: { label: 'gamear_golden_leaf', bg: '#F6EDCF', fill: '#E8C95A', glow: 'rgba(232, 201, 90, 0.7)', icon: PATH.leaf },
};
const DECOY_LOOK = { bg: '#E9E4DA', glow: 'rgba(120, 110, 95, 0.55)' };
const COUNTERS: { cat: Category; fill: string; d: string }[] = [
  { cat: 'leaf', fill: '#7FB069', d: PATH.leaf },
  { cat: 'flower', fill: '#E8B4C8', d: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 9c0-4 0-6 0-6M12 15v6M9 12H3M21 12h-6' },
  { cat: 'fruit', fill: '#C8853D', d: PATH.fruit },
];
const FX_MS = 1800;
const LANG_TAG = { th: 'th', en: 'en', zh: 'zh-Hans' } as const;

interface Fx {
  key: number;
  x: number;
  y: number;
  color: string;
  text: string;
  bad: boolean;
}

const chip: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, height: 52, borderRadius: 16, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', fontWeight: 900, fontSize: 20 };
const plusText: CSSProperties = { position: 'absolute', fontWeight: 900, fontSize: 32, color: '#E8C95A', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', pointerEvents: 'none' };

export function RainforestArGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const dragLook = useMemo(() => !design && dragLookEnabled(), [design]);
  const live = !design && !dragLook; // real camera + gyro
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [init] = useState(() => (design ? designLayout() : { layout: makeLayout(cfg, seed.current), st: emptyState() }));
  const layout = init.layout;
  const size = design ? 84 : cfg.size;
  const [st, setSt] = useState(init.st);
  const stRef = useRef(st);
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [vp, setVp] = useState<Viewport>(() => (design ? DESIGN_VP : { w: Math.min(window.innerWidth, 480), h: window.innerHeight }));
  const view = useRef<View>({ yaw: 0, pitch: 0 });
  const [, setFrame] = useState(0);
  const [ready, setReady] = useState(!live);
  const [cleared, setCleared] = useState(false);
  const [fx, setFx] = useState<Fx[]>([]);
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
    p.onEnd(resultOf(stRef.current, cfg, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  const clock = useCountdown(cfg.seconds, ready && !p.paused && !cleared, () => finish(true), design ? 52 : undefined);

  /** leave for the fallback game (camera refused, no gyro, or the "ไม่ใช้กล้อง" button) */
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

  // viewport = the game's own box (the Lab shows it in a 390×844 frame)
  useEffect(() => {
    if (design) return;
    const el = rootRef.current;
    if (!el) return;
    const upd = () => setVp({ w: el.clientWidth || vp.w, h: el.clientHeight || vp.h });
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [design]);  

  // redraw every frame while playing (view follows the phone; pieces float to new spots over time)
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

  // camera + gyro
  const gyro = useRef<GyroHandle | null>(null);
  const [askMotion, setAskMotion] = useState(false);
  const beginGyro = () => {
    if (gyro.current || !alive.current) return;
    gyro.current = startGyro(
      (v) => {
        view.current = v;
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
        const ios = typeof (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown } | undefined)?.requestPermission === 'function';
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

  // pointer: iOS motion permission on the first tap; Lab dragLook = drag to look around
  const askMotionNow = () => {
    setAskMotion(false);
    void requestGyro().then((ok) => (ok ? beginGyro() : leave('missing:gyro')));
  };
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  const onPointerDown = (e: ReactPointerEvent) => {
    swallowClick.current = false;
    if (dragLook) drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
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
    const k = pxPerDeg(vp);
    view.current = { yaw: wrap360(view.current.yaw - dx / k), pitch: Math.max(-80, Math.min(80, view.current.pitch + dy / k)) };
  };
  const onPointerUp = () => {
    if (drag.current?.moved) swallowClick.current = true;
    drag.current = null;
  };

  const addFx = (f: Omit<Fx, 'key'>) => {
    const key = ++fxKey.current;
    setFx((a) => [...a, { ...f, key }]);
    setTimeout(() => alive.current && setFx((a) => a.filter((x) => x.key !== key)), FX_MS);
  };

  const onPiece = (o: ArObject, x: number, y: number) => {
    if (design || p.paused || ended.current || cleared || !ready) return;
    digest.current.tap();
    const r = tapObject(stRef.current, layout, o.id);
    if (r.outcome === 'none') return;
    stRef.current = r.st;
    setSt(r.st);
    if (r.outcome === 'piece') {
      hapticGood();
      digest.current.add('hits');
      addFx({ x, y, color: LOOK[o.kind as PieceType].fill, text: '+1', bad: false });
      if (isComplete(r.st, cfg)) {
        setCleared(true);
        setTimeout(() => finish(false), 700);
      }
    } else {
      hapticBad();
      digest.current.add('decoys');
      addFx({ x, y, color: '#8A8070', text: '−1', bad: true });
    }
  };

  const elapsed = design ? 0 : clock.elapsedMs();
  const shown = visibleObjects(layout, st, view.current, vp, size, elapsed);
  const aim = aimPoint(vp);
  const urgent = design || clock.left <= 10;
  const icon = Math.round((size * 40) / 84);

  return (
    <div
      ref={rootRef}
      lang={LANG_TAG[p.lang] ?? 'th'}
      data-testid="ar-root"
      data-yaw={view.current.yaw.toFixed(2)}
      data-pitch={view.current.pitch.toFixed(2)}
      data-collected={st.collected}
      data-decoy-hits={st.decoyHits}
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
      style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#2A3A33', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', position: 'relative', overflow: 'hidden', touchAction: dragLook ? 'none' : undefined, userSelect: 'none' }}
    >
      {live ? (
        <video ref={videoRef} muted playsInline autoPlay aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <img src={IMG.bg_rainforest} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', animation: 'sway__GameAR 7s ease-in-out infinite' }} />
      )}

      {shown.map(({ o, x, y }) => {
        const piece = !o.decoy ? LOOK[o.kind as PieceType] : null;
        const img = piece ? (pieceImage(p.plant, o.kind as PieceType) ?? PIECE_IMG[o.kind as PieceType]) : DECOY_IMG[o.kind as DecoyType];
        const anim = design ? DESIGN_ANIM[o.id] : { dur: `${(2.6 + (o.id % 4) * 0.2).toFixed(1)}s`, delay: `${((o.id * 0.3) % 1).toFixed(1)}s` };
        const glow = piece ? piece.glow : DECOY_LOOK.glow;
        return (
          <button
            key={o.id}
            type="button"
            data-testid="ar-piece"
            data-id={o.id}
            data-decoy={o.decoy ? 1 : 0}
            aria-label={piece ? t(piece.label) : t('gamear_decoy')}
            onClick={() => onPiece(o, x, y)}
            style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, padding: 0, border: 'none', background: 'transparent', animation: `hover ${anim.dur} ease-in-out ${anim.delay} infinite` }}
          >
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: glow, animation: 'ping__GameAR 1.6s ease-out infinite' }} />
            <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '4px solid #FFFDF8', background: piece ? piece.bg : DECOY_LOOK.bg, boxShadow: `0 0 18px 4px ${glow}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {img ? (
                <img src={img} alt="" aria-hidden="true" draggable={false} style={{ width: Math.round(size * 0.74), height: Math.round(size * 0.74), objectFit: 'contain', filter: 'drop-shadow(0 2px 0 rgba(14, 36, 25, 0.35))' }} />
              ) : piece ? (
                <svg width={icon} height={icon} viewBox="0 0 24 24" fill={piece.fill} stroke="#1B3B2B" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d={piece.icon} />
                </svg>
              ) : null}
            </span>
          </button>
        );
      })}

      <div aria-hidden="true" style={{ position: 'absolute', left: aim.x - 45, top: aim.y - 45, width: 90, height: 90, borderRadius: '50%', border: '4px dashed rgba(247, 242, 230, 0.9)', animation: 'spin 6s linear infinite', pointerEvents: 'none' }} />
      {design ? (
        <>
          <div aria-hidden="true" style={{ position: 'absolute', left: aim.x - 14, top: aim.y - 14, width: 28, height: 28, borderRadius: '50%', background: '#E8B4C8', border: '3px solid #FFFDF8', animation: 'grab 1.8s ease-in infinite' }} />
          <span aria-hidden="true" style={{ ...plusText, left: aim.x + 43, top: aim.y - 51, animation: 'floatup__GameAR 1.8s ease-out infinite' }}>
            +1
          </span>
        </>
      ) : null}
      {fx.map((f) => (
        <span key={f.key} aria-hidden="true">
          <span style={{ position: 'absolute', left: f.x - 14, top: f.y - 14, width: 28, height: 28, borderRadius: '50%', background: f.color, border: '3px solid #FFFDF8', animation: `grab ${FX_MS}ms ease-in both`, pointerEvents: 'none' }} />
          <span style={{ ...plusText, left: f.x + 43, top: f.y - 51, color: f.bad ? '#C8553D' : '#E8C95A', animation: `floatup__GameAR ${FX_MS}ms ease-out both` }}>{f.text}</span>
        </span>
      ))}

      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: '14px 12px', display: 'flex', flexDirection: 'column', gap: 10, pointerEvents: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={p.onPause}
            aria-label={t('common_pause')}
            style={{ boxSizing: 'content-box', width: 48, height: 48, padding: 0, borderRadius: 14, border: '3px solid #0E2419', background: '#FFFDF8', boxShadow: '0 4px 0 #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'auto' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="#1B3B2B" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
          <span style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 14, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', boxSizing: 'border-box', fontWeight: 900, fontSize: 22 }}>
            {scoreOf(st)} / {cfg.pieces}
          </span>
          <span role="timer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 48, padding: '0 14px', borderRadius: 14, background: '#C8553D', border: '3px solid #0E2419', boxSizing: 'border-box', fontWeight: 900, fontSize: 22, animation: urgent ? 'beat__GameAR 1s ease-in-out infinite' : 'none' }}>
            {fmtClock(clock.left)}
          </span>
        </div>
        <div role="note" style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', borderRadius: 20, padding: '4px 14px 4px 4px', animation: 'pop__GameAR .5s cubic-bezier(.3, 1.6, .5, 1) .3s both' }}>
          <img src={IMG.mascot_bua} alt={t('common_bua')} style={{ width: 44, height: 44, objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: 17 }}>{t('gamear_stop_walking_first')}</span>
        </div>
      </div>

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '12px 12px 22px', display: 'flex', flexDirection: 'column', gap: 10, pointerEvents: 'none' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {COUNTERS.map((c) => (
            <span key={c.cat} data-testid={`ar-count-${c.cat}`} style={chip}>
              <img src={CATEGORY_IMG[c.cat]} alt="" aria-hidden="true" draggable={false} style={{ width: 30, height: 30, objectFit: 'contain' }} />
              {st.counts[c.cat]}
            </span>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => leave('camera:declined')}
            style={{ boxSizing: 'content-box', height: 46, padding: '0 14px', borderRadius: 14, background: 'rgba(27, 59, 43, 0.85)', border: '3px solid #0E2419', color: '#F7F2E6', display: 'inline-flex', alignItems: 'center', fontWeight: 800, fontSize: 15, pointerEvents: 'auto' }}
          >
            {t('gamear_no_camera')}
          </button>
          <button
            type="button"
            onClick={() => finish(false)}
            style={{ boxSizing: 'content-box', height: 46, padding: '0 16px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16, pointerEvents: 'auto' }}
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

