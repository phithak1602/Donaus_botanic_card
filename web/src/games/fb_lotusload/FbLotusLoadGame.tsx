// Fallback for station 10 (option) · บรรทุกบนบัวกระด้ง (design/screens/FBLotusLoad.dc.html). React DOM +
// requestAnimationFrame driving the fixed-step physics in logic.ts. Tap the pond (or Space / Enter / ↓) = let go.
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
  CX,
  DESIGN,
  ITEMS,
  PAD_PIVOT_Y,
  ROPE_R,
  SURFACE_Y,
  WATER_Y,
  WORLD_H,
  advance,
  balanceOf,
  balanceWord,
  configFor,
  drop,
  initState,
  makeCourse,
  predictLanding,
  resultOf,
  swingAt,
  trolleyX,
  windAt,
  type BalanceWord,
  type LoadState,
} from './logic';
import { ITEM_IMG } from './assets';

const END_DELAY_MS = 700;
const FX_MS = 900;
const BAL_KEY: Record<BalanceWord, string> = {
  level: 'fblotusload_balance_level',
  left_little: 'fblotusload_balance_tilting_left_a_little',
  left_lot: 'fblotusload_balance_tilting_left_a_lot',
  right_little: 'fblotusload_balance_tilting_right_a_little',
  right_lot: 'fblotusload_balance_tilting_right_a_lot',
};
const chip: CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, border: '3px solid #0E2419', fontWeight: 900, fontSize: 14 };
/** the design's wiggle moves the needle 10 px (the shared keyframes use 6 px) */
const KEYFRAMES = '@keyframes fblotusload-wiggle{0%,100%{transform:translateX(0)}50%{transform:translateX(10px)}}';

export function FbLotusLoadGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const course = useMemo(() => makeCourse(seed.current), []);
  const sim = useRef<LoadState>(initState(cfg));
  const carry = useRef(0);
  const [, setFrame] = useState(0);
  const [over, setOver] = useState(false);
  const ended = useRef(false);
  const digest = useRef(new EventDigest());
  const field = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 364, h: WORLD_H });
  const [fx, setFx] = useState<{ id: number; x: number; at: number }[]>([]);
  const fxId = useRef(0);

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

  useEffect(() => {
    if (design || p.paused || over) return;
    let raf = 0;
    let last: number | null = null;
    const loop = (now: number) => {
      if (last != null) {
        const r = advance(cfg, course, sim.current, carry.current, Math.min(250, now - last));
        sim.current = r.state;
        carry.current = r.carryMs;
        const splash: { id: number; x: number; at: number }[] = [];
        for (const e of r.events) {
          if (e.kind === 'landed') {
            digest.current.add('hits');
            hapticGood();
            playSound('good');
          } else if (e.kind === 'splash' || e.kind === 'slid') {
            digest.current.add(e.kind === 'splash' ? 'misses' : 'slid');
            hapticBad();
            playSound('bad');
            splash.push({ id: ++fxId.current, x: e.kind === 'splash' ? e.x : CX + e.side * 150, at: now });
          }
        }
        if (splash.length) setFx((a) => [...a.filter((f) => now - f.at < FX_MS), ...splash]);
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

  useEffect(() => {
    if (!over || ended.current) return;
    const id = setTimeout(() => finish(false), END_DELAY_MS);
    return () => clearTimeout(id);
  }, [over]);

  const doDrop = () => {
    if (design || p.paused || ended.current || over) return;
    digest.current.tap();
    const r = drop(course, sim.current);
    if (!r.ok) return;
    hapticTap();
    playSound('tap');
    sim.current = r.state;
    setFrame((f) => (f + 1) % 1e9);
  };

  useEffect(() => {
    if (design) return;
    const onDown = (e: KeyboardEvent) => {
      if (!(e.code === 'Space' || e.key === 'Enter' || e.key === 'ArrowDown')) return;
      if (e.target instanceof HTMLElement && e.target.closest('button, a, input, select, textarea')) return;
      e.preventDefault();
      if (!e.repeat) doDrop();
    };
    window.addEventListener('keydown', onDown);
    return () => window.removeEventListener('keydown', onDown);
  });

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    e.preventDefault();
    doDrop();
  };

  const s = sim.current;
  const k = box.h / WORLD_H;
  const sx = (x: number) => box.w / 2 + (x - CX) * k;
  const sy = (y: number) => y * k;
  const bal = design ? (DESIGN.needle - 0.5) / 0.46 : balanceOf(s);
  const urgent = !design && clock.left <= 10;
  const hookKind = course.seq[s.next];
  const shadow = !design && s.phase === 'ready' ? predictLanding(cfg, course, s) : null;
  const wind = design ? 0 : windAt(cfg, course, s.t);
  const nextLabel = t('fblotusload_next_item_x', { item: t(`fblotusload_item_${design ? 'pot' : hookKind}`) });

  return (
    <div lang={{ th: 'th', en: 'en', zh: 'zh-Hans' }[p.lang] ?? 'th'} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <style>{KEYFRAMES}</style>
      <GameHUD score={design ? DESIGN.score : s.items.length} time={fmtClock(clock.left)} lives={design ? DESIGN.lives : s.lives} maxlives={cfg.lives} icon="leaf" urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
        <span style={{ ...chip, background: 'rgba(247, 242, 230, 0.14)', color: '#F7F2E6' }}>{t('common_backup_game_station_10')}</span>
      </div>
      <div
        ref={field}
        data-testid="load-field"
        data-phase={design ? 'design' : s.phase}
        data-tilt={s.tilt.toFixed(2)}
        onPointerDown={onPointerDown}
        style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#E4F2F7', touchAction: 'none', userSelect: 'none' }}
      >
        <img src={IMG.bg_pond} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        {design ? (
          <>
            <div style={{ position: 'absolute', left: '50%', top: 0, marginLeft: -2, width: 4, height: 70, background: '#55685C' }} />
            <div role="img" aria-label={nextLabel} style={{ position: 'absolute', left: '50%', top: 60, width: 80, marginLeft: -40, transformOrigin: '50% -60px', animation: 'swing 1.8s ease-in-out infinite' }}>
              <img src={IMG.pot} alt="" aria-hidden="true" style={{ display: 'block', width: 80, height: 80, objectFit: 'contain' }} />
            </div>
            <div style={{ position: 'absolute', left: '50%', top: 210, width: 280, marginLeft: -140, transformOrigin: '50% 100%', animation: 'tiltpad 2.4s ease-in-out infinite' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <img src={IMG.boll_open} alt="" aria-hidden="true" style={{ width: 60, height: 56, objectFit: 'contain', marginBottom: -8 }} />
                <div style={{ display: 'flex', alignItems: 'flex-end', marginBottom: -8 }}>
                  <img src={IMG.thanaka} alt="" aria-hidden="true" style={{ width: 78, height: 56, objectFit: 'contain' }} />
                  <img src={IMG.frog} alt="" aria-hidden="true" style={{ width: 60, height: 56, objectFit: 'contain' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', marginBottom: -14 }}>
                  <img src={IMG.pot} alt="" aria-hidden="true" style={{ width: 70, height: 70, objectFit: 'contain' }} />
                  <img src={IMG.rock} alt="" aria-hidden="true" style={{ width: 80, height: 62, objectFit: 'contain' }} />
                  <img src={IMG.cactus} alt="" aria-hidden="true" style={{ width: 60, height: 60, objectFit: 'contain' }} />
                </div>
                <img src={IMG.lilypad} alt={t('common_giant_lily_pad')} style={{ width: 290, height: 80, objectFit: 'fill' }} />
              </div>
            </div>
          </>
        ) : (
          <>
            {/* trolley rope + the item on the hook */}
            <div style={{ position: 'absolute', left: sx(trolleyX(s.t)), top: 0, width: 0, height: 0, transform: `rotate(${swingAt(s.t)}rad)`, transformOrigin: '0 0', pointerEvents: 'none' }}>
              <div style={{ position: 'absolute', left: -2, top: 0, width: 4, height: (ROPE_R - (s.phase === 'ready' ? ITEMS[hookKind].img / 2 : 40)) * k, background: '#55685C' }} />
              {s.phase === 'ready' ? (
                <img
                  src={ITEM_IMG[hookKind]}
                  alt={nextLabel}
                  data-testid="load-hook"
                  data-kind={hookKind}
                  draggable={false}
                  style={{ position: 'absolute', left: (-ITEMS[hookKind].w / 2) * k, top: (ROPE_R - ITEMS[hookKind].img / 2) * k, width: ITEMS[hookKind].w * k, height: ITEMS[hookKind].img * k, objectFit: 'contain', animation: 'pop .3s ease-out both' }}
                />
              ) : null}
            </div>
            {/* the pad and its load, tilted about the pad's bottom centre */}
            <div style={{ position: 'absolute', left: sx(CX), top: sy(PAD_PIVOT_Y), width: 0, height: 0, transform: `rotate(${s.tilt}deg)`, transformOrigin: '0 0', pointerEvents: 'none' }}>
              <img src={IMG.lilypad} alt={t('common_giant_lily_pad')} draggable={false} style={{ position: 'absolute', left: -145 * k, top: -80 * k, width: 290 * k, height: 80 * k, objectFit: 'fill' }} />
              {shadow && !shadow.water ? (
                <span
                  data-testid="load-shadow"
                  data-u={shadow.u.toFixed(1)}
                  role="img"
                  aria-label={t('fblotusload_landing_spot')}
                  style={{ position: 'absolute', left: (shadow.u - ITEMS[hookKind].w / 2) * k, top: (SURFACE_Y - PAD_PIVOT_Y - shadow.v - 8) * k, width: ITEMS[hookKind].w * k, height: 16 * k, borderRadius: '50%', background: 'rgba(14, 36, 25, 0.35)', border: '2px dashed #FFFDF8', boxSizing: 'border-box' }}
                />
              ) : null}
              {s.items.map((it) => {
                const d = ITEMS[it.kind];
                return (
                  <img
                    key={it.id}
                    src={ITEM_IMG[it.kind]}
                    alt={t(`fblotusload_item_${it.kind}`)}
                    data-testid="load-item"
                    data-u={it.u.toFixed(1)}
                    data-kind={it.kind}
                    draggable={false}
                    style={{ position: 'absolute', left: (it.u - d.w / 2) * k, top: (SURFACE_Y - PAD_PIVOT_Y - it.v - d.img) * k, width: d.w * k, height: d.img * k, objectFit: 'contain' }}
                  />
                );
              })}
            </div>
            {shadow && shadow.water ? (
              <span data-testid="load-shadow" data-water="1" role="img" aria-label={t('fblotusload_landing_spot')} style={{ position: 'absolute', left: sx(shadow.x) - 24 * k, top: sy(WATER_Y) - 8 * k, width: 48 * k, height: 16 * k, borderRadius: '50%', border: '3px dashed #C8553D', boxSizing: 'border-box', pointerEvents: 'none' }} />
            ) : null}
            {s.falling ? (
              <img
                src={ITEM_IMG[s.falling.kind]}
                alt=""
                aria-hidden="true"
                draggable={false}
                style={{ position: 'absolute', left: sx(s.falling.x) - (ITEMS[s.falling.kind].w / 2) * k, top: sy(s.falling.y) - (ITEMS[s.falling.kind].img / 2) * k, width: ITEMS[s.falling.kind].w * k, height: ITEMS[s.falling.kind].img * k, objectFit: 'contain', pointerEvents: 'none' }}
              />
            ) : null}
            {fx.map((f) => (
              <span key={f.id} aria-hidden="true" style={{ position: 'absolute', left: sx(f.x) - 30 * k, top: sy(WATER_Y) - 30 * k, width: 60 * k, height: 60 * k, boxSizing: 'border-box', borderRadius: '50%', border: '4px solid #FFFDF8', animation: `ping ${FX_MS}ms ease-out both`, pointerEvents: 'none' }} />
            ))}
            {cfg.wind ? (
              <span role="img" aria-label={t(wind < 0 ? 'fblotusload_wind_left' : 'fblotusload_wind_right')} style={{ position: 'absolute', left: 12, top: 12, ...chip, height: 34, padding: '0 10px', background: '#FFFDF8', color: '#1B3B2B', pointerEvents: 'none' }}>
                <svg width="44" height="20" viewBox="0 0 44 20" aria-hidden="true" style={{ transform: `scaleX(${wind < 0 ? -1 : 1})` }}>
                  <path d={`M4 10H${8 + Math.round((Math.abs(wind) / cfg.wind) * 26)}`} stroke="#1B3B2B" strokeWidth="4" strokeLinecap="round" />
                  <path d={`M${2 + Math.round((Math.abs(wind) / cfg.wind) * 26)} 4l8 6-8 6`} fill="none" stroke="#1B3B2B" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            ) : null}
          </>
        )}
        <div role="meter" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={Math.round(bal * 100)} aria-label={t(BAL_KEY[design ? 'right_little' : balanceWord(bal)])} style={{ position: 'absolute', left: 12, right: 12, bottom: 14, height: 30, borderRadius: 999, background: 'linear-gradient(90deg, #C8553D, #E8C95A 30%, #6FBF73 42% 58%, #E8C95A 70%, #C8553D)', border: '3px solid #0E2419', pointerEvents: 'none' }}>
          <span data-testid="load-needle" style={{ position: 'absolute', left: `${(50 + bal * 46).toFixed(2)}%`, top: -10, width: 8, height: 44, borderRadius: 4, background: '#0E2419', animation: design ? 'fblotusload-wiggle 1s ease-in-out infinite' : 'none' }} />
        </div>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {t('fblotusload_tap_drop')}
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
