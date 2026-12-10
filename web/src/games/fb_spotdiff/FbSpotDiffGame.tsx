// Fallback for stations 2 / 9 · จับผิดภาพพืช (design/screens/FBSpotDiff.dc.html): tap the differences between the
// original (top) and the edited picture (bottom); taps on either picture count. Keyboard: focus a picture, move the
// aim with the arrow keys, Enter / Space taps.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticGood, hapticTap } from '../_shared/haptics';
import type { GameProps } from '../_shared/mountReact';
import {
  RECOLOR_FILTER,
  configFor,
  designScene,
  emptyState,
  hitTest,
  isComplete,
  makeScene,
  resultOf,
  staffPair,
  staffScene,
  tap,
  type Scene,
  type Spot,
  type SpotState,
} from './logic';
import { PICTURE, spotImage } from './assets';

const FX_MS = 1200;
const KEY_STEP = 0.04;
const plusText: CSSProperties = { position: 'absolute', fontWeight: 900, fontSize: 30, color: '#E8C95A', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', pointerEvents: 'none' };
const pct = (f: number) => `${(f * 100).toFixed(3)}%`;
const LABEL: Record<Spot['kind'], string> = { added: 'common_found', missing: 'fbspotdiff_found_a_leaf_is_missing', recolor: 'fbspotdiff_found_flower_changed_color' };

type Frame = { w: number; h: number };

export function FbSpotDiffGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [dz] = useState(() => (design ? designScene() : null));
  const pair = useMemo(() => (design ? null : staffPair(p.plant, cfg)), []);
  const [drawn] = useState(() => dz?.scene ?? makeScene(cfg, seed.current));
  const frameRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame>({ w: 360, h: 300 });
  const [pairSize, setPairSize] = useState<Frame | null>(null);
  const [pairFailed, setPairFailed] = useState(false);
  const usePair = !!pair && !pairFailed;
  const scene: Scene = useMemo(
    () => (usePair ? (pairSize ? staffScene(pair!, pairSize, frame) : { spots: [], original: pair!.original, edited: pair!.edited }) : drawn),
    [usePair, pair, pairSize, frame, drawn],
  );
  const [st, setSt] = useState<SpotState>(dz?.st ?? emptyState());
  const stRef = useRef(st);
  const [fx, setFx] = useState<{ key: number; x: number; y: number; hit: boolean }[]>([]);
  const fxKey = useRef(0);
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);
  const [cleared, setCleared] = useState(false);
  const ended = useRef(false);
  const alive = useRef(true);
  const digest = useRef(new EventDigest());

  const finish = (timeUp: boolean) => {
    if (ended.current || !alive.current || design) return;
    ended.current = true;
    setCleared(true);
    p.onEnd(resultOf(stRef.current, scene, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  const clock = useCountdown(cfg.seconds, !design && !p.paused && !cleared, () => finish(true), design ? 44 : undefined);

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

  /** a tap at frame px (both pictures have the same size) */
  const tapAt = (x: number, y: number) => {
    if (design || p.paused || ended.current || cleared || !scene.spots.length) return;
    digest.current.tap();
    const spot = hitTest(scene, stRef.current.found, x, y, frame);
    const r = tap(stRef.current, spot);
    stRef.current = r.st;
    setSt(r.st);
    const key = ++fxKey.current;
    const at = spot ? { x: spot.cx * frame.w, y: spot.cy * frame.h } : { x, y };
    setFx((a) => [...a, { key, ...at, hit: !!spot }]);
    setTimeout(() => alive.current && setFx((a) => a.filter((f) => f.key !== key)), FX_MS);
    if (!spot) {
      hapticTap();
      digest.current.add('misses');
      return;
    }
    hapticGood();
    digest.current.add('hits');
    if (isComplete(r.st, scene)) {
      setCleared(true);
      setTimeout(() => finish(false), 700);
    }
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    tapAt(e.clientX - r.left - el.clientLeft, e.clientY - r.top - el.clientTop);
  };
  const onKey = (e: ReactKeyboardEvent) => {
    const a = aim ?? { x: 0.5, y: 0.5 };
    const mv: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (mv[e.key]) {
      e.preventDefault();
      const [dx, dy] = mv[e.key];
      setAim({ x: Math.min(1, Math.max(0, a.x + dx * KEY_STEP)), y: Math.min(1, Math.max(0, a.y + dy * KEY_STEP)) });
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setAim(a);
      tapAt(a.x * frame.w, a.y * frame.h);
    }
  };

  const urgent = !design && clock.left <= 10;
  const found = new Set(st.found);
  const total = scene.spots.length || (usePair ? pair!.points.length : cfg.differences);

  /** drawn edits of one picture */
  const overlays = (edited: boolean) =>
    scene.spots.map((s) => {
      if (!s.img) return null;
      const show = s.kind === 'recolor' || (s.kind === 'added') === edited;
      if (!show) return null;
      return (
        <img
          key={s.id}
          src={spotImage(s.img)}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ position: 'absolute', left: pct(s.left), top: pct(s.top), width: pct(s.w), objectFit: 'contain', transform: s.rot ? `rotate(${s.rot}deg)` : undefined, filter: edited && s.kind === 'recolor' ? RECOLOR_FILTER : undefined, pointerEvents: 'none' }}
        />
      );
    });

  const frameStyle: CSSProperties = { position: 'relative', flex: 1, borderRadius: 22, overflow: 'hidden', touchAction: 'manipulation', userSelect: 'none', outlineOffset: 2 };
  const frameProps = (name: string) => ({
    tabIndex: 0,
    role: 'button' as const,
    'aria-label': `${name} · ${t('fbspotdiff_tap_the_differences')}`,
    onPointerUp,
    onKeyDown: onKey,
    onBlur: () => setAim(null),
  });

  return (
    <div lang={{ th: 'th', en: 'en', zh: 'zh-Hans' }[p.lang] ?? 'th'} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <GameHUD score={`${st.found.length}/${design ? 5 : total}`} time={fmtClock(clock.left)} icon="star" urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, background: 'rgba(247, 242, 230, 0.14)', color: '#F7F2E6', border: '3px solid #0E2419', fontWeight: 900, fontSize: 14 }}>
          {t('fbspotdiff_backup_game_stations_2_9')}
        </span>
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0, margin: '0 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div data-testid="fbspotdiff-original" {...frameProps(t('fbspotdiff_original'))} style={{ ...frameStyle, border: '3px solid #0E2419' }}>
          <img
            src={scene.original ?? PICTURE}
            alt=""
            aria-hidden="true"
            draggable={false}
            onLoad={(e) => usePair && !pairSize && setPairSize({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })}
            onError={() => usePair && setPairFailed(true)}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }}
          />
          {overlays(false)}
          <span style={{ position: 'absolute', left: 8, top: 8 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', fontWeight: 900, fontSize: 13 }}>{t('fbspotdiff_original')}</span>
          </span>
          {aim ? <Aim x={aim.x} y={aim.y} /> : null}
        </div>
        <div ref={frameRef} data-testid="fbspotdiff-edited" {...frameProps(t('fbspotdiff_tap_the_differences'))} style={{ ...frameStyle, border: '3px solid #E8C95A', boxShadow: '0 6px 0 #0E2419' }}>
          <img src={scene.edited ?? PICTURE} alt="" aria-hidden="true" draggable={false} onError={() => usePair && setPairFailed(true)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }} />
          {overlays(true)}
          {dz
            ? dz.rings.map((r) => (
                <span key={r.id} role="img" aria-label={r.id === 0 ? t('fbspotdiff_found_flower_changed_color') : t('fbspotdiff_found_a_leaf_is_missing')} style={{ position: 'absolute', left: pct(r.cx), top: pct(r.cy), width: r.w, height: r.h, margin: `${-r.h / 2}px 0 0 ${-r.w / 2}px`, borderRadius: '50%', border: '5px solid #2F7D4A', animation: r.id === 0 ? 'pop .4s ease-out both' : undefined, pointerEvents: 'none' }} />
              ))
            : scene.spots
                .filter((s) => found.has(s.id))
                .map((s) => (
                  <span key={s.id} role="img" aria-label={t(LABEL[s.kind])} style={{ position: 'absolute', left: pct(s.cx), top: pct(s.cy), width: 64, height: 64, margin: '-32px 0 0 -32px', borderRadius: '50%', border: '5px solid #2F7D4A', animation: 'pop .4s ease-out both', pointerEvents: 'none' }} />
                ))}
          {dz ? (
            <>
              <span aria-hidden="true" style={{ position: 'absolute', left: pct(dz.ping.x), top: pct(dz.ping.y), width: 50, height: 50, margin: '-25px 0 0 -25px', borderRadius: '50%', border: '5px solid #E8C95A', animation: 'ping 1.2s ease-out infinite' }} />
              <span aria-hidden="true" style={{ ...plusText, left: 220, top: 60, animation: 'floatup 1.6s ease-out 0s infinite' }}>
                +1
              </span>
            </>
          ) : null}
          {fx.map((f) =>
            f.hit ? (
              <span key={f.key} aria-hidden="true" style={{ ...plusText, left: f.x - 15, top: f.y - 70, animation: `floatup ${FX_MS}ms ease-out both` }}>
                +1
              </span>
            ) : (
              <span key={f.key} aria-hidden="true" style={{ position: 'absolute', left: f.x, top: f.y, width: 50, height: 50, margin: '-25px 0 0 -25px', borderRadius: '50%', border: '5px solid #E8C95A', animation: 'ping 1.2s ease-out both', pointerEvents: 'none' }} />
            ),
          )}
          {aim ? <Aim x={aim.x} y={aim.y} /> : null}
        </div>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, boxSizing: 'border-box', borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {t('fbspotdiff_tap_the_differences')}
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

/** keyboard aim (shown on both pictures while one has focus) */
function Aim({ x, y }: { x: number; y: number }) {
  return (
    <span aria-hidden="true" style={{ position: 'absolute', left: pct(x), top: pct(y), width: 44, height: 44, margin: '-22px 0 0 -22px', borderRadius: '50%', border: '3px dashed #FFFDF8', boxShadow: '0 0 0 2px #1B3B2B', pointerEvents: 'none' }} />
  );
}
