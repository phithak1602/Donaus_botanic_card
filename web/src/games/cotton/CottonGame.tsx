// Station 3 · ปลูกฝ้าย (design/screens/G3CottonPlant.dc.html → G3CottonCare.dc.html)
// One game in two phases: plant (dig → sow → water) and care (care → harvest). Rules live in logic.ts.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import {
  BOLLS,
  BOLL_AT,
  CARE,
  DIG,
  DIG_REACH,
  DIG_TAPS,
  DONE,
  FRAME_W,
  HARVEST,
  SOW,
  STAGES,
  WATER,
  WEED_AT,
  WORM_AT,
  bollOpen,
  canNext,
  catchPest,
  designCarePlay,
  designPlantPlay,
  digTap,
  holeDist,
  holeIn,
  levelAt,
  newPlay,
  nextPhase,
  pick,
  pourStart,
  pourStop,
  result,
  sow,
  specFor,
  stagesDone,
  tick,
  visiblePests,
  waterZone,
  type Play,
} from './logic';

const DESIGN_DROPS = [0, 1, 2, 3, 4].map((i) => ({ x: 236 + (i % 3) * 10, delay: `${(i * 0.18).toFixed(2)}s` }));
const SEED_START = { x: 52, y: 66 };
const PULL_PX = 36;
const FONT = "Prompt, 'Noto Sans SC', sans-serif";

/** "✓ ขุด" → "ขุด": the design has only the done label for some stages */
/** design x (364 px frame) → CSS left that stays centred on wider frames */
const fx = (x: number) => `calc(50% + ${x - FRAME_W / 2}px)`;

const tabBase: CSSProperties = { flex: 1, height: 38, borderRadius: 12, border: '2px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 14 };
const chipBase: CSSProperties = { flex: 1, height: 40, borderRadius: 12, border: '2px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 14, color: '#1B3B2B' };
const plainBtn: CSSProperties = { position: 'absolute', boxSizing: 'content-box', padding: 0, margin: 0, border: 'none', background: 'transparent', font: 'inherit', color: 'inherit', textAlign: 'start', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' };

function initial(p: GameProps, seed: number, care: boolean): Play {
  if (p.preset === 'design') return care ? designCarePlay(p.params) : designPlantPlay(p.params);
  return newPlay(p.params, seed);
}

export function CottonGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  // visual tests only: the second design screenshot (G3CottonCare) is the same game in its care phase
  const carePreset = design && typeof location !== 'undefined' && new URLSearchParams(location.search).get('phase') === 'care';
  const seconds = specFor(p.params).seconds;
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [play, setPlay] = useState(() => initial(p, seed.current, carePreset));
  const playRef = useRef(play);
  const [now, setNow] = useState(0);
  const [box, setBox] = useState({ w: FRAME_W, h: 622 });
  const frameRef = useRef<HTMLDivElement>(null);
  const ended = useRef(false);
  const [over, setOver] = useState(false);
  const digest = useRef(new EventDigest());
  const timers = useRef<number[]>([]);
  const [seedPos, setSeedPos] = useState(SEED_START);
  const seedDrag = useRef<{ id: number; x0: number; y0: number; moved: boolean } | null>(null);
  const [seedHeld, setSeedHeld] = useState(false);
  const pourPointer = useRef<number | null>(null);
  const [weedDrag, setWeedDrag] = useState<{ pest: number; pointer: number; x0: number; y0: number; dx: number; dy: number } | null>(null);
  const [puffs, setPuffs] = useState<{ key: number; x: number; y: number }[]>(design && carePreset ? [{ key: -1, x: 150, y: 70 }] : []);

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    setOver(true);
    const tm = clock.elapsedMs();
    const s = pourStop(playRef.current, tm);
    const raw = result(s, { t: tm, elapsedMs: tm, seconds, timeUp });
    p.onEnd({ ...raw, events: digest.current.digest() });
  };
  const running = !p.paused && !over && play.stage !== DONE;
  const clock = useCountdown(seconds, running, () => finish(true), design ? (carePreset ? 41 : 82) : undefined);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach((id) => clearTimeout(id)), []);

  /** apply a new state + its side effects (sound, vibration, +1 fluff, end of game) */
  const commit = (next: Play) => {
    const prev = playRef.current;
    if (next === prev || ended.current) return;
    playRef.current = next;
    setPlay(next);
    if (next.digHits > prev.digHits) {
      hapticTap();
      playSound('tap');
    }
    if (next.digMisses > prev.digMisses || next.wrong > prev.wrong) {
      digest.current.add('misses');
      hapticBad();
      playSound('bad');
    }
    const caught = next.pests.filter((q) => q.state === 'done').length - prev.pests.filter((q) => q.state === 'done').length;
    const gone = next.pests.filter((q) => q.state === 'gone').length - prev.pests.filter((q) => q.state === 'gone').length;
    if (caught > 0) {
      digest.current.add('pests', caught);
      hapticGood();
      playSound('good');
    }
    if (gone > 0) {
      digest.current.add('escaped', gone);
      hapticBad();
      playSound('bad');
    }
    if (next.fluff > prev.fluff) {
      const b = BOLL_AT[next.bolls.findIndex((q, i) => q.picked && !prev.bolls[i].picked)] ?? BOLL_AT[0];
      const key = next.fluff;
      setPuffs((l) => [...l, { key, x: FRAME_W / 2 - 150 + b.x - 30, y: 20 + b.y - 50 }]);
      later(() => setPuffs((l) => l.filter((q) => q.key !== key)), 1600);
      digest.current.add('fluff');
      hapticGood();
      playSound('good');
    }
    if (next.stage !== prev.stage && next.stage < DONE && next.stage > prev.stage) playSound('level');
    if (next.stage === DONE && prev.stage !== DONE) {
      hapticGood();
      playSound('win');
      later(() => finish(false), 900);
    }
  };

  // game clock → water level, pests coming and going, bolls opening (stops while paused)
  const liveTime = !design && running && (play.pourFrom != null || play.stage === CARE || play.stage === HARVEST);
  useEffect(() => {
    if (!liveTime) return;
    let id = 0;
    const loop = () => {
      const tm = clock.elapsedMs();
      setNow(tm);
      commit(tick(playRef.current, tm));
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [liveTime]);

  // pause: stop pouring, drop whatever is being dragged
  useEffect(() => {
    if (!p.paused) return;
    pourPointer.current = null;
    seedDrag.current = null;
    setSeedHeld(false);
    setWeedDrag(null);
    commit(pourStop(playRef.current, clock.elapsedMs()));
  }, [p.paused]);

  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hole = holeIn(box.w, box.h);
  const live = () => !p.paused && !ended.current && !design;
  const local = (e: { clientX: number; clientY: number }) => {
    const el = frameRef.current!;
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left - el.clientLeft, y: e.clientY - r.top - el.clientTop };
  };

  // ---- plant phase input ----
  const onFrameDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!live()) return;
    const s = playRef.current;
    if (s.stage === DIG) {
      digest.current.tap();
      const q = local(e);
      commit(digTap(s, holeDist(hole, q.x, q.y) <= DIG_REACH));
    } else if (s.stage === WATER && pourPointer.current == null) {
      digest.current.tap();
      pourPointer.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
      commit(pourStart(s, clock.elapsedMs()));
    }
  };
  const onFrameUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== pourPointer.current) return;
    pourPointer.current = null;
    commit(pourStop(playRef.current, clock.elapsedMs()));
  };
  const canKey = (e: KeyboardEvent, down: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (!live() || e.repeat) return;
    const tm = clock.elapsedMs();
    commit(down ? pourStart(playRef.current, tm) : pourStop(playRef.current, tm));
  };

  const onSeedDown = (e: RPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!live() || playRef.current.stage !== SOW || seedDrag.current) return;
    digest.current.tap();
    seedDrag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false };
    setSeedHeld(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
  };
  const onSeedMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = seedDrag.current;
    if (!d || d.id !== e.pointerId || !live()) return;
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= 8) d.moved = true;
    if (d.moved) setSeedPos(local(e));
  };
  const onSeedUp = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = seedDrag.current;
    if (!d || d.id !== e.pointerId) return;
    seedDrag.current = null;
    setSeedHeld(false);
    if (!d.moved || !live()) return;
    const q = local(e);
    setSeedPos(q);
    commit(sow(playRef.current, holeDist(hole, q.x, q.y)));
  };
  const onSeedKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
    if (!step || !live()) return;
    e.preventDefault();
    setSeedPos((q) => ({ x: Math.max(0, Math.min(box.w, q.x + step[0])), y: Math.max(0, Math.min(box.h, q.y + step[1])) }));
  };

  // ---- care phase input ----
  const tapBoll = (slot: number) => {
    if (!live()) return;
    digest.current.tap();
    commit(pick(playRef.current, slot, clock.elapsedMs()));
  };
  const tapWorm = (id: number) => {
    if (!live()) return;
    digest.current.tap();
    commit(catchPest(playRef.current, id, clock.elapsedMs()));
  };
  const onWeedDown = (e: RPointerEvent<HTMLButtonElement>, id: number) => {
    if (!live() || weedDrag) return;
    digest.current.tap();
    setWeedDrag({ pest: id, pointer: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
  };
  const onWeedMove = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!weedDrag || weedDrag.pointer !== e.pointerId || !live()) return;
    const dx = e.clientX - weedDrag.x0;
    const dy = e.clientY - weedDrag.y0;
    if (Math.hypot(dx, dy) >= PULL_PX) {
      setWeedDrag(null);
      commit(catchPest(playRef.current, weedDrag.pest, clock.elapsedMs()));
    } else setWeedDrag({ ...weedDrag, dx, dy });
  };
  const onWeedUp = (e: RPointerEvent<HTMLButtonElement>) => {
    if (weedDrag && weedDrag.pointer === e.pointerId) setWeedDrag(null);
  };

  // ---- view ----
  const s = play;
  const tm = design ? 0 : now;
  const plantPhase = s.stage <= WATER;
  const level = levelAt(s, tm);
  const pouring = design || s.pourFrom != null;
  const zone = waterZone(level, s.spec.band);
  const band = s.spec.band;
  const pests = visiblePests(s, tm);
  const urgent = !design && clock.left <= 10;
  const harvesting = s.stage >= HARVEST;
  const nextOk = design || canNext(s, tm);

  const tabLabels = [
    [t('g3cotton_dig'), t('common_dig')],
    [t('g3cotton_sow'), t('common_sow')],
    [t('g3cottonplant_water'), t('g3cottoncare_water')],
    [t('g3cottonplant_care'), t('g3cottoncare_care')],
    [t('common_harvest'), t('common_harvest')],
  ];
  const hint = s.stage < SOW ? t('g3cotton_dig_hint') : s.stage === SOW ? t('g3cotton_sow_hint') : s.stage === WATER ? t('g3cottonplant_hold_water') : s.stage === CARE ? t('gameintro_s3_r2') : t('g3cottoncare_tap_fluff_catch_worms');

  return (
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: FONT, color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <GameHUD
        score={`${stagesDone(s)}/${STAGES.length}`}
        time={fmtClock(clock.left)}
        icon="leaf"
        urgent={urgent}
        extra={harvesting ? t('g3cottoncare_fluff_n', { n: s.fluff, total: BOLLS }) : undefined}
        onPause={p.onPause}
      />
      <ol style={{ display: 'flex', gap: 6, padding: '0 12px 10px', margin: 0, listStyle: 'none' }}>
        {STAGES.map((id, i) => {
          const done = s.stage > i;
          const active = s.stage === i;
          return (
            <li
              key={id}
              aria-current={active ? 'step' : undefined}
              style={{ ...tabBase, background: done ? '#2F7D4A' : active ? '#E8C95A' : 'rgba(247, 242, 230, 0.12)', color: done ? '#FFFFFF' : active ? '#1B3B2B' : '#CFE0D2', animation: active ? 'beat 1s ease-in-out infinite' : undefined }}
            >
              {tabLabels[i][done ? 1 : 0]}
            </li>
          );
        })}
      </ol>
      <div
        ref={frameRef}
        onPointerDown={onFrameDown}
        onPointerUp={onFrameUp}
        onPointerCancel={onFrameUp}
        onLostPointerCapture={onFrameUp}
        style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: plantPhase ? '#E4F2F7' : '#FFF6DC', minHeight: 420, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
      >
        <img src={IMG.bg_cottonsoil} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        {plantPhase ? (
          <>
            {s.stage === DIG ? (
              <>
                <span aria-hidden="true" style={{ position: 'absolute', left: hole.cx - hole.rx * 1.15, top: hole.cy - hole.ry * 1.25, width: hole.rx * 2.3, height: hole.ry * 2.3, borderRadius: '50%', background: 'radial-gradient(ellipse at 50% 40%, #9A6234 0%, #7A4724 62%, rgba(122, 71, 36, 0) 72%)', opacity: 1 - s.digHits / DIG_TAPS, pointerEvents: 'none' }} />
                <button
                  type="button"
                  data-hole=""
                  aria-label={t('g3cotton_dig_progress_n', { n: s.digHits, total: DIG_TAPS })}
                  onClick={(e) => {
                    if (e.detail === 0 && live()) commit(digTap(playRef.current, true));
                  }}
                  style={{ ...plainBtn, left: hole.cx - hole.rx, top: hole.cy - hole.ry, width: hole.rx * 2, height: hole.ry * 2, borderRadius: '50%', border: '3px dashed #E8C95A', boxSizing: 'border-box' }}
                >
                  <span aria-hidden="true" style={{ position: 'absolute', inset: -3, borderRadius: '50%', border: '3px solid #E8C95A', animation: 'ping 1.4s ease-out infinite', pointerEvents: 'none' }} />
                </button>
              </>
            ) : null}
            {s.stage === SOW ? (
              <>
                <span data-hole="" aria-hidden="true" style={{ position: 'absolute', left: hole.cx - hole.rx * s.spec.sowOk, top: hole.cy - hole.ry * s.spec.sowOk, width: hole.rx * 2 * s.spec.sowOk, height: hole.ry * 2 * s.spec.sowOk, boxSizing: 'border-box', borderRadius: '50%', border: '3px dashed #E8C95A', pointerEvents: 'none' }} />
                <button
                  type="button"
                  data-seed=""
                  aria-label={t('g3cotton_seed')}
                  onPointerDown={onSeedDown}
                  onPointerMove={onSeedMove}
                  onPointerUp={onSeedUp}
                  onPointerCancel={onSeedUp}
                  onKeyDown={onSeedKey}
                  onClick={(e) => {
                    if (e.detail === 0 && live()) commit(sow(playRef.current, holeDist(hole, seedPos.x, seedPos.y)));
                  }}
                  style={{ ...plainBtn, left: seedPos.x - 28, top: seedPos.y - 28, width: 50, height: 50, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: seedHeld ? undefined : 'bob 1.6s ease-in-out infinite' }}
                >
                  <svg width="30" height="22" viewBox="0 0 30 22" aria-hidden="true">
                    <ellipse cx="15" cy="11" rx="12" ry="8" fill="#5A3A1E" stroke="#0E2419" strokeWidth="2" />
                    <ellipse cx="11" cy="8" rx="4" ry="2" fill="#F7F2E6" opacity=".7" />
                  </svg>
                </button>
              </>
            ) : null}
            {s.stage === WATER ? (
              <>
                <button
                  type="button"
                  aria-label={t('g3cottonplant_watering_can')}
                  aria-pressed={pouring}
                  onKeyDown={(e) => canKey(e, true)}
                  onKeyUp={(e) => canKey(e, false)}
                  onBlur={() => {
                    if (!design) commit(pourStop(playRef.current, clock.elapsedMs()));
                  }}
                  style={{ ...plainBtn, left: fx(150), top: 30, width: 120, height: 100, transformOrigin: '20% 80%', animation: pouring ? 'tilt 1.6s ease-in-out infinite' : undefined, transform: pouring ? undefined : 'rotate(-10deg)' }}
                >
                  <img src={IMG.wateringcan} alt="" aria-hidden="true" draggable={false} style={{ width: 120, height: 100, objectFit: 'contain' }} />
                </button>
                {pouring
                  ? DESIGN_DROPS.map((d, i) => (
                      <span key={i} aria-hidden="true" style={{ position: 'absolute', left: fx(d.x), top: 150, width: 10, height: 16, borderRadius: '50% 50% 50% 50% / 60% 60% 40% 40%', background: '#2B7FAE', animation: `drip .9s linear ${d.delay} infinite`, pointerEvents: 'none' }} />
                    ))
                  : null}
                <div
                  role="meter"
                  aria-label={t('g3cotton_water_level')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(level * 100)}
                  aria-valuetext={zone === 'ok' ? t('g3cottonplant_just_right') : zone === 'high' ? t('g3cotton_too_much_water') : `${Math.round(level * 100)}%`}
                  data-level={level.toFixed(3)}
                  data-zone={zone}
                  style={{ position: 'absolute', right: 12, top: 20, bottom: 20, width: 56, borderRadius: 18, background: '#FFFDF8', border: '3px solid #0E2419', overflow: 'hidden', pointerEvents: 'none' }}
                >
                  <span style={{ position: 'absolute', left: 0, right: 0, top: `${(1 - band[1]) * 100}%`, height: `${(band[1] - band[0]) * 100}%`, background: '#BFE3B4', borderTop: '3px dashed #2F7D4A', borderBottom: '3px dashed #2F7D4A' }} />
                  <span style={{ position: 'absolute', left: 6, right: 6, bottom: 6, height: `${level * 100}%`, borderRadius: 12, background: zone === 'high' ? 'linear-gradient(#E07A5F, #C8553D)' : 'linear-gradient(#5FA8D3, #2B7FAE)', animation: pouring ? 'pulse 1s ease-in-out infinite' : undefined }} />
                  <span style={{ position: 'absolute', left: 0, right: 0, top: `${(1 - band[1]) * 100 + 3}%`, textAlign: 'center', fontWeight: 900, fontSize: 13, color: '#1B3B2B' }}>{t('g3cottonplant_just_right')}</span>
                </div>
                {design || (level > 0 && zone !== 'high') ? (
                  <span role="status" style={{ position: 'absolute', left: 12, bottom: 14, height: 40, padding: '0 12px', borderRadius: 999, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16, pointerEvents: 'none' }}>
                    {design || zone === 'low' ? t('g3cottonplant_a_bit_more') : zone === 'high' ? t('g3cotton_too_much_water') : t('g3cottonplant_just_right')}
                  </span>
                ) : null}
              </>
            ) : null}
          </>
        ) : (
          <>
            <div style={{ position: 'absolute', left: '50%', top: 20, width: 300, height: 420, marginLeft: -150, transformOrigin: '50% 100%', animation: 'sway 4s ease-in-out infinite' }}>
              <img src={IMG.cotton_plant} alt={t('g3cottoncare_cotton_plant_with_bolls')} draggable={false} style={{ width: 300, height: 420, objectFit: 'contain' }} />
              {s.bolls.map((b) => {
                if (b.picked) return null;
                const at = BOLL_AT[b.slot];
                const open = bollOpen(s, b, tm);
                const img = <img src={open ? IMG.boll_open : IMG.boll_closed} alt={open ? t('g3cottoncare_cotton_fluff_tap_to_pick') : t('g3cottoncare_boll_not_open_yet')} draggable={false} style={{ width: 62, height: 62, objectFit: 'contain' }} />;
                const pos: CSSProperties = { position: 'absolute', left: at.x, top: at.y, width: 62, height: 56, margin: '-28px 0 0 -31px', animation: open ? 'pulse 1.2s ease-in-out infinite' : 'none' };
                return s.stage === HARVEST ? (
                  <button key={b.slot} type="button" data-boll={b.slot} data-open={open ? '1' : '0'} onClick={() => tapBoll(b.slot)} style={{ ...plainBtn, ...pos }}>
                    {img}
                  </button>
                ) : (
                  <span key={b.slot} aria-hidden="true" style={pos}>
                    {img}
                  </span>
                );
              })}
            </div>
            {pests.map((q) => {
              if (q.kind === 'worm') {
                const at = WORM_AT[q.slot];
                return (
                  <button
                    key={q.id}
                    type="button"
                    data-pest="worm"
                    aria-label={t('g3cottoncare_bollworm_tap_to_catch')}
                    onClick={() => tapWorm(q.id)}
                    style={{ ...plainBtn, left: fx(at.x), top: at.y, width: 56, height: 34, animation: 'wiggle .6s ease-in-out infinite' }}
                  >
                    <img src={IMG.worm} alt="" aria-hidden="true" draggable={false} style={{ width: 64, height: 44, objectFit: 'contain' }} />
                    <span aria-hidden="true" style={{ position: 'absolute', inset: -10, borderRadius: '50%', border: '4px solid #C8553D', animation: 'ping 1.2s ease-out infinite' }} />
                  </button>
                );
              }
              const at = WEED_AT[q.slot];
              const drag = weedDrag && weedDrag.pest === q.id ? weedDrag : null;
              return (
                <button
                  key={q.id}
                  type="button"
                  data-pest="weed"
                  aria-label={t('g3cottoncare_weed_drag_to_pull_out')}
                  onPointerDown={(e) => onWeedDown(e, q.id)}
                  onPointerMove={onWeedMove}
                  onPointerUp={onWeedUp}
                  onPointerCancel={onWeedUp}
                  onClick={(e) => {
                    if (e.detail === 0 && live()) commit(catchPest(playRef.current, q.id, clock.elapsedMs()));
                  }}
                  style={{ ...plainBtn, left: fx(at.x), top: Math.min(at.y, box.h - 116), width: 50, height: 46, transform: drag ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined }}
                >
                  <img src={IMG.weed} alt="" aria-hidden="true" draggable={false} style={{ width: 56, height: 64, objectFit: 'contain' }} />
                </button>
              );
            })}
            {puffs.map((f) => (
              <span key={f.key} aria-hidden="true" style={{ position: 'absolute', left: fx(f.x), top: f.y, fontWeight: 900, fontSize: 30, color: '#E8C95A', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', animation: 'floatup 1.6s ease-out 0s infinite', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
                {t('g3cottoncare_1_fluff')}
              </span>
            ))}
            <div style={{ position: 'absolute', left: 12, right: 12, bottom: 12, display: 'flex', gap: 6, pointerEvents: 'none' }}>
              <span style={{ ...chipBase, background: '#F3D9E3' }}>{t('g3cottoncare_flower')}</span>
              <span style={{ ...chipBase, background: harvesting ? '#BFE3B4' : '#FFFDF8', animation: harvesting ? undefined : 'beat 1s ease-in-out infinite' }}>{harvesting ? t('g3cottoncare_boll') : t('g3cotton_boll')}</span>
              <span style={{ ...chipBase, background: '#FFFDF8', opacity: harvesting ? 1 : 0.6, animation: harvesting ? 'beat 1s ease-in-out infinite' : undefined }}>{t('g3cottoncare_fluff')}</span>
            </div>
          </>
        )}
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {hint}
        </span>
        {plantPhase ? (
          <button
            type="button"
            disabled={!nextOk}
            onClick={() => {
              if (live()) commit(nextPhase(playRef.current, clock.elapsedMs()));
            }}
            style={{ boxSizing: 'content-box', height: 48, flexShrink: 0, padding: '0 16px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16, opacity: nextOk ? 1 : 0.5 }}
          >
            {t('g3cottonplant_next_stage')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (!design) finish(false);
            }}
            style={{ boxSizing: 'content-box', height: 48, flexShrink: 0, padding: '0 16px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16 }}
          >
            {t('common_result')}
          </button>
        )}
      </div>
    </div>
  );
}
