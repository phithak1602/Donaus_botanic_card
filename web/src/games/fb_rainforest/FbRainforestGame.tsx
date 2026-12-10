// Fallback for station 8 · ค้นหาในป่าฝน (design/screens/FBRainforest.dc.html): pan / pinch-zoom (wheel on desktop)
// a rainforest picture and tap the flowers, leaves, fruits and bracts hidden in it.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import type { GameProps } from '../_shared/mountReact';
import {
  BASE_ZOOM,
  FB_KINDS,
  ITEM_PX,
  baseXform,
  clampXform,
  configFor,
  counts,
  designScene,
  emptyState,
  hintItem,
  hitTest,
  isComplete,
  makeScene,
  panBy,
  resultOf,
  scoreOf,
  tap,
  toScreen,
  zoomAt,
  type DecoyKind,
  type FbKind,
  type FbState,
  type Frame,
  type Xform,
} from './logic';
import { DECOY_IMG, kindImage } from './assets';

/** this fallback replaces station 8 only (docs/05) */
const STATION = 8;
const HINT_AFTER_MS = 10000;
const FX_MS = 1600;
const KEY: Record<FbKind, string> = { flower: 'fbrainforest_flowers_n', leaf: 'fbrainforest_leaves_n', fruit: 'fbrainforest_fruits_n', bract: 'fbrainforest_bracts_n' };
/** the lens centre inside the 96 × 110 magnifier picture */
const LENS = { x: 37, y: 32 };
const plusText: CSSProperties = { position: 'absolute', fontWeight: 900, fontSize: 30, color: '#E8C95A', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', pointerEvents: 'none' };

export function FbRainforestGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const frameRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame>({ w: 364, h: 527 });
  const frameNow = useRef(frame);
  frameNow.current = frame;
  const [xf, setXf] = useState<Xform | null>(null);
  const [playScene] = useState(() => makeScene(cfg, seed.current));
  const designed = useMemo(() => (design ? designScene(frame) : null), [design, frame]);
  const scene = designed?.scene ?? playScene;
  const [st, setSt] = useState<FbState>(() => (design ? designScene(frame).st : emptyState()));
  const stRef = useRef(st);
  const [last, setLast] = useState<number | null>(design ? 1 : null);
  const [fx, setFx] = useState<{ key: number; id: number; text: string; bad: boolean }[]>([]);
  const fxKey = useRef(0);
  const [lens, setLens] = useState<{ x: number; y: number } | null>(null);
  const [hint, setHint] = useState<number | null>(null);
  const lastFind = useRef(performance.now());
  const [cleared, setCleared] = useState(false);
  const ended = useRef(false);
  const alive = useRef(true);
  const digest = useRef(new EventDigest());

  const finish = (timeUp: boolean) => {
    if (ended.current || !alive.current) return;
    ended.current = true;
    setCleared(true);
    p.onEnd(resultOf(stRef.current, cfg, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  const clock = useCountdown(cfg.seconds, !p.paused && !cleared, () => finish(true), design ? 58 : undefined);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const upd = () => setFrame((f) => (f.w === el.clientWidth && f.h === el.clientHeight ? f : { w: el.clientWidth, h: el.clientHeight }));
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cur = (x: Xform | null) => clampXform(x ?? baseXform(frameNow.current), frameNow.current);
  const xform = cur(xf);

  // wheel zoom (desktop); a native listener so the page does not scroll
  useEffect(() => {
    const el = frameRef.current;
    if (!el || design) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left - el.clientLeft;
      const y = e.clientY - r.top - el.clientTop;
      setXf((x0) => zoomAt(cur(x0), Math.exp(-e.deltaY * 0.0015), x, y, frameNow.current));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [design]);  

  // easy: after a while without finding anything, the magnifier shows where to look
  useEffect(() => {
    if (design || !cfg.hints || p.paused || cleared) return;
    lastFind.current = Math.max(lastFind.current, performance.now() - HINT_AFTER_MS / 2);
    const iv = setInterval(() => {
      if (performance.now() - lastFind.current > HINT_AFTER_MS) setHint(hintItem(scene, stRef.current)?.id ?? null);
    }, 500);
    return () => clearInterval(iv);
  }, [design, cfg.hints, p.paused, cleared, scene]);

  const onTap = (q: { x: number; y: number }) => {
    if (design || p.paused || ended.current || cleared) return;
    digest.current.tap();
    const it = hitTest(scene, stRef.current, q.x, q.y, xform, frame);
    const r = tap(stRef.current, it);
    stRef.current = r.st;
    setSt(r.st);
    setLens(q);
    if (r.outcome === 'miss') {
      hapticTap();
      digest.current.add('misses');
      return;
    }
    const key = ++fxKey.current;
    setFx((a) => [...a, { key, id: it!.id, text: r.outcome === 'found' ? '+1' : '−1', bad: r.outcome === 'decoy' }]);
    setTimeout(() => alive.current && setFx((a) => a.filter((f) => f.key !== key)), FX_MS);
    if (r.outcome === 'decoy') {
      hapticBad();
      digest.current.add('decoys');
      return;
    }
    hapticGood();
    digest.current.add('hits');
    setLast(it!.id);
    setHint(null);
    lastFind.current = performance.now();
    if (isComplete(r.st, cfg)) {
      setCleared(true);
      setTimeout(() => finish(false), 700);
    }
  };

  // gestures: 1 finger = pan (or tap if it did not move), 2 fingers = pinch zoom
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; multi: boolean; sx: number; sy: number } | null>(null);
  const local = (e: { clientX: number; clientY: number }) => {
    const el = frameRef.current!;
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left - el.clientLeft, y: e.clientY - r.top - el.clientTop };
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    if (design) return;
    try {
      frameRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    const q = local(e);
    ptrs.current.set(e.pointerId, q);
    if (ptrs.current.size === 1) gesture.current = { moved: false, multi: false, sx: q.x, sy: q.y };
    else if (gesture.current) gesture.current.multi = true;
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const prev = ptrs.current.get(e.pointerId);
    const g = gesture.current;
    if (!prev || !g) return;
    const q = local(e);
    if (ptrs.current.size === 1) {
      if (!g.moved && Math.hypot(q.x - g.sx, q.y - g.sy) < 8) return;
      g.moved = true;
      ptrs.current.set(e.pointerId, q);
      setXf((x0) => panBy(cur(x0), q.x - prev.x, q.y - prev.y, frameNow.current));
      return;
    }
    const other = [...ptrs.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
    ptrs.current.set(e.pointerId, q);
    if (!other) return;
    const od = Math.hypot(prev.x - other.x, prev.y - other.y);
    const nd = Math.hypot(q.x - other.x, q.y - other.y);
    if (od < 1) return;
    const om = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 };
    const nm = { x: (q.x + other.x) / 2, y: (q.y + other.y) / 2 };
    setXf((x0) => panBy(zoomAt(cur(x0), nd / od, om.x, om.y, frameNow.current), nm.x - om.x, nm.y - om.y, frameNow.current));
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size) return;
    const g = gesture.current;
    gesture.current = null;
    if (g && !g.moved && !g.multi && e.type === 'pointerup') onTap(local(e));
  };

  const score = scoreOf(st);
  const cnt = counts(scene, st);
  const k = xform.s / BASE_ZOOM;
  /** found ring: 60 px + 5 px border at the design zoom, grows with the zoom */
  const ring = 70 * k;
  const urgent = !design && clock.left <= 10;
  const hintIt = hint != null ? scene.items[hint] : null;
  const lensAt = hintIt ? toScreen(hintIt, xform, frame) : lens;
  const lastIt = design && last != null ? scene.items[last] : null;

  return (
    <div lang={{ th: 'th', en: 'en', zh: 'zh-Hans' }[p.lang] ?? 'th'} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <GameHUD score={`${score}/${cfg.items}`} time={fmtClock(clock.left)} icon="leaf" urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, background: 'rgba(247, 242, 230, 0.14)', color: '#F7F2E6', border: '3px solid #0E2419', fontWeight: 900, fontSize: 14 }}>
          {t('fbrainforest_backup_game_station_n', { n: STATION })}
        </span>
      </div>
      <div
        ref={frameRef}
        data-testid="fb-frame"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#1B3B2B', touchAction: 'none', userSelect: 'none' }}
      >
        <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', transformOrigin: '0 0', transform: `translate(${xform.tx}px, ${xform.ty}px) scale(${xform.s})` }}>
          <img src={IMG.bg_rainforest} alt={t('fbrainforest_rainforest_scene_zoom_and_pan')} draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          {scene.items.map((it) => {
            // found: the ring marks the spot (design); tapped decoys stay visible under their red ring
            if (st.found.includes(it.id)) return null;
            return (
              <img
                key={it.id}
                src={it.decoy ? DECOY_IMG[it.kind as DecoyKind] : kindImage(p.plant, it.kind as FbKind)}
                alt=""
                aria-hidden="true"
                draggable={false}
                style={{ position: 'absolute', left: `calc(${(it.x * 100).toFixed(3)}% - ${ITEM_PX / 2}px)`, top: `calc(${(it.y * 100).toFixed(3)}% - ${ITEM_PX / 2}px)`, width: ITEM_PX, height: ITEM_PX, objectFit: 'contain', transform: `rotate(${it.rot}deg)`, opacity: 0.5, filter: 'saturate(.4) brightness(.8)', pointerEvents: 'none' }}
              />
            );
          })}
        </div>
        {[...st.found, ...st.decoyHits].map((id) => {
          const it = scene.items[id];
          const c = toScreen(it, xform, frame);
          const pop = id === last || st.decoyHits.includes(id);
          return (
            <span
              key={id}
              role="img"
              aria-label={it.decoy ? t('fbrainforest_decoy') : t('common_found')}
              style={{ position: 'absolute', left: c.x - ring / 2, top: c.y - ring / 2, width: ring, height: ring, boxSizing: 'border-box', borderRadius: '50%', border: `5px solid ${it.decoy ? '#C8553D' : '#E8C95A'}`, background: it.decoy ? 'rgba(200, 85, 61, 0.2)' : 'rgba(232, 201, 90, 0.2)', animation: pop ? 'pop .4s ease-out both' : 'none', pointerEvents: 'none' }}
            />
          );
        })}
        {hintIt ? (
          <span aria-hidden="true" style={{ position: 'absolute', left: lensAt!.x - ring * 0.6, top: lensAt!.y - ring * 0.6, width: ring * 1.2, height: ring * 1.2, boxSizing: 'border-box', borderRadius: '50%', border: '4px dashed #FFFDF8', animation: 'pulse 1s ease-in-out infinite', pointerEvents: 'none' }} />
        ) : null}
        {lastIt ? (
          <span aria-hidden="true" style={{ ...plusText, left: toScreen(lastIt, xform, frame).x - 15, top: toScreen(lastIt, xform, frame).y - 75, animation: 'floatup 1.6s ease-out 0s infinite' }}>
            +1
          </span>
        ) : null}
        {fx.map((f) => {
          const c = toScreen(scene.items[f.id], xform, frame);
          return (
            <span key={f.key} aria-hidden="true" style={{ ...plusText, left: c.x - 15, top: c.y - 75, color: f.bad ? '#C8553D' : '#E8C95A', animation: `floatup ${FX_MS}ms ease-out both` }}>
              {f.text}
            </span>
          );
        })}
        <div aria-hidden="true" style={{ position: 'absolute', left: lensAt ? lensAt.x - LENS.x : 140, top: lensAt ? lensAt.y - LENS.y : 360, width: 96, height: 96, animation: 'bob 2s ease-in-out infinite', transition: 'left .25s ease-out, top .25s ease-out', pointerEvents: 'none' }}>
          <img src={IMG.magnifier} alt="" aria-hidden="true" draggable={false} style={{ width: 96, height: 110, objectFit: 'contain' }} />
        </div>
      </div>
      <div style={{ padding: '10px 12px 0', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
        {FB_KINDS.map((kind) => {
          const c = cnt[kind];
          const done = c.total > 0 && c.n >= c.total;
          return (
            <div key={kind} data-testid={`fb-count-${kind}`} style={{ position: 'relative', height: 74, borderRadius: 16, background: done ? '#BFE3B4' : '#FFFDF8', border: '3px solid #0E2419', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#1B3B2B' }}>
              <img src={kindImage(p.plant, kind)} alt="" aria-hidden="true" style={{ width: 36, height: 36, objectFit: 'contain' }} />
              <span style={{ fontWeight: 900, fontSize: 14 }}>
                {t(KEY[kind], { n: c.n, total: c.total })}
                {done ? ' ✓' : ''}
              </span>
            </div>
          );
        })}
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5" />
            </svg>
          </span>
          {t('fbrainforest_tap_hidden_things')}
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
