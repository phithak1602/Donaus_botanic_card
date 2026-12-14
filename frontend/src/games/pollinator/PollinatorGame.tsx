// Station 9 · ผึ้งผสมเกสร (design/screens/GamePollinator.dc.html). React DOM + requestAnimationFrame: the fixed-step
// simulation lives in logic.ts; this file draws it in "world" pixels (the design phone's playfield, 364×674) scaled
// to the real playfield height, and turns finger / mouse / Space key holds into press/release.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { num } from '../_shared/rng';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import {
  advance,
  configFor,
  Course,
  DESIGN,
  gapCenter,
  initState,
  orchidPos,
  press,
  release,
  visibleGates,
  WORLD_H,
  type Gate,
  type State,
} from './logic';

const END_DELAY_MS = 700;
const POP_MS = 1600;
// the design HUD row is 78 px tall (its pause button is 48 px + border, content-box), GameHUD defaults to 76
const HUD_STYLE: CSSProperties = { height: 78 };

interface Pop {
  id: number;
  kind: 'flower' | 'hit';
  x: number;
  y: number;
  at: number; // performance.now()
}

const srOnly: CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };

/** Orchid as in the design: spinning dashed ring, ping halo, blooming flower (64×64 box, top-left at x/y). */
function Orchid({ x, y, delay, label, done }: { x: number; y: number; delay: number; label: string; done?: boolean }) {
  return (
    <div data-testid="pollinator-orchid" data-done={done ? 1 : 0} style={{ position: 'absolute', left: x, top: y, width: 64, height: 64, pointerEvents: 'none' }}>
      {done ? null : (
        <>
          <span aria-hidden="true" style={{ position: 'absolute', inset: -6, borderRadius: '50%', border: '4px dashed #E8C95A', animation: 'spin 4s linear infinite' }} />
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#E8C95A', animation: `ping__GamePollinator 1.6s ease-out ${delay}s infinite` }} />
        </>
      )}
      <img
        src={IMG.orchid}
        alt={done ? '' : label}
        aria-hidden={done ? true : undefined}
        draggable={false}
        style={{ position: 'relative', width: 64, height: 64, objectFit: 'contain', animation: done ? 'none' : `bloom 1.6s ease-in-out ${delay}s infinite`, transform: done ? 'scale(1.12)' : undefined, opacity: done ? 0.75 : 1 }}
      />
    </div>
  );
}

function PlusOne({ x, y }: { x: number; y: number }) {
  return (
    <span aria-hidden="true" style={{ position: 'absolute', left: x, top: y, fontWeight: 900, fontSize: 30, color: '#E8C95A', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', animation: 'floatup 1.6s ease-out infinite', pointerEvents: 'none' }}>
      +1
    </span>
  );
}

function Pollen({ x, y, dur, delay }: { x: number; y: number; dur: number; delay: number }) {
  return <span aria-hidden="true" style={{ position: 'absolute', left: x, top: y, width: 8, height: 8, borderRadius: '50%', background: '#E8C95A', boxShadow: '0 0 8px #E8C95A', animation: `drift ${dur}s ease-out ${delay}s infinite`, pointerEvents: 'none' }} />;
}

/** Fronds hanging from the greenhouse roof down to `bottom` (world px), centred on gx. Owner, 2026-12-10: "the top
 *  is drawn in HTML, the bottom from Figma, use Figma": the same fern art as the floor (Ferns), turned upside down,
 *  instead of an SVG stick with leaves. */
function Branch({ gx, bottom }: { gx: number; bottom: number }) {
  const h = Math.max(1, bottom + 30);
  return <FernStack testId="pollinator-branch" gx={gx} top={bottom - h} h={h} hang />;
}

function FernStack({ gx, top, h, hang, testId }: { gx: number; top: number; h: number; hang?: boolean; testId: string }) {
  const fronds = [];
  for (let y = -12, k = 0; y < h; y += 72, k++) fronds.push({ y, flip: k % 2 === 1 });
  return (
    <div aria-hidden="true" data-testid={testId} style={{ position: 'absolute', left: gx - 42, top, width: 84, height: h, pointerEvents: 'none', transform: hang ? 'rotate(180deg)' : undefined }}>
      <span style={{ position: 'absolute', left: 37, top: 30, width: 10, bottom: 0, borderRadius: 5, background: '#2F7D4A', border: '3px solid #0E2419' }} />
      {fronds.map((f, i) => (
        <img key={i} src={IMG.fern} alt="" draggable={false} style={{ position: 'absolute', left: 0, top: f.y, width: 84, height: 108, objectFit: 'contain', transform: f.flip ? 'scaleX(-1)' : undefined }} />
      ))}
    </div>
  );
}

/** Fern fronds growing from the floor up to `top` (world px), centred on gx. */
function Ferns({ gx, top, floor }: { gx: number; top: number; floor: number }) {
  return <FernStack testId="pollinator-ferns" gx={gx} top={top} h={Math.max(1, floor - top + 30)} />;
}

export function PollinatorGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const seconds = num(p.params.seconds, 60);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const course = useMemo(() => new Course(cfg, seed.current), [cfg]);
  const sim = useRef<State>(initState(cfg));
  const carry = useRef(0);
  const [, setFrame] = useState(0);
  const [pops, setPops] = useState<Pop[]>([]);
  const [say, setSay] = useState('');
  const [over, setOver] = useState(false);
  const ended = useRef(false);
  const digest = useRef(new EventDigest());
  const field = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 364, h: WORLD_H });
  const pointers = useRef(new Set<number>());
  const keyDown = useRef(false);
  const popId = useRef(0);

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    const s = sim.current;
    p.onEnd({
      rawScore: s.flowers,
      livesLeft: s.lives,
      durationMs: Math.round(clock.elapsedMs()),
      events: digest.current.digest(),
      extra: { flowers: cfg.target, lives: cfg.lives, hits: s.hits, missed: s.missed, time_up: timeUp ? 1 : 0 },
    });
  };
  const clock = useCountdown(seconds, !p.paused && !over, () => finish(true), design ? DESIGN.clock : undefined);

  // playfield size → world scale (the world is as tall as the design playfield)
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth || 364, h: el.clientHeight || WORLD_H });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hold = (on: boolean) => {
    if (on) {
      if (p.paused || ended.current || sim.current.over || design) return;
      if (!sim.current.holding) digest.current.tap();
      sim.current = press(cfg, sim.current);
    } else sim.current = release(sim.current);
  };

  // let go of everything while the pause overlay is up
  useEffect(() => {
    if (!p.paused) return;
    pointers.current.clear();
    keyDown.current = false;
    sim.current = release(sim.current);
  }, [p.paused]);

  // simulation loop (t is read through a ref: its identity may change while the language loads, and restarting
  // the loop on every render would never let it advance)
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  });
  useEffect(() => {
    if (design || p.paused || over) return;
    let raf = 0;
    let last: number | null = null;
    const loop = (now: number) => {
      if (last != null) {
        const r = advance(cfg, course, sim.current, carry.current, Math.min(250, now - last));
        sim.current = r.state;
        carry.current = r.carryMs;
        if (r.events.length) {
          const add: Pop[] = [];
          for (const e of r.events) {
            if (e.kind === 'flower') {
              digest.current.add('hits');
              hapticGood();
              playSound('good');
              add.push({ id: ++popId.current, kind: 'flower', x: e.x, y: e.y, at: now });
              setSay(tRef.current('gamepollinator_flowers_n', { n: r.state.flowers, total: cfg.target }));
            } else if (e.kind === 'hit') {
              digest.current.add('misses');
              hapticBad();
              playSound('bad');
              add.push({ id: ++popId.current, kind: 'hit', x: e.x, y: e.y, at: now });
              setSay(tRef.current('gamepollinator_lives_left_n', { n: r.state.lives, total: cfg.lives }));
            } else digest.current.add('skipped');
          }
          setPops((ps) => [...ps.filter((q) => now - q.at < POP_MS), ...add]);
        }
        if (r.state.over) {
          if (r.state.over === 'won') playSound('win');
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

  // flowers reached or lives gone: show the last moment, then report
  useEffect(() => {
    if (!over) return;
    const id = setTimeout(() => finish(false), END_DELAY_MS);
    return () => clearTimeout(id);
  }, [over]);

  // keyboard: Space / ↑ held = fly (not while a button has focus: Space presses the button there)
  useEffect(() => {
    if (design) return;
    const isKey = (e: KeyboardEvent) => e.code === 'Space' || e.key === 'ArrowUp';
    const onDown = (e: KeyboardEvent) => {
      if (!isKey(e) || (e.target instanceof HTMLElement && e.target.closest('button, a, input, select, textarea'))) return;
      e.preventDefault();
      if (e.repeat || keyDown.current) return;
      keyDown.current = true;
      hold(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (!isKey(e) || !keyDown.current) return;
      keyDown.current = false;
      if (!pointers.current.size) hold(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }); // re-bound each render: hold() reads the latest props

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events have no capture */
    }
    pointers.current.add(e.pointerId);
    hold(true);
  };
  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (!pointers.current.size && !keyDown.current) hold(false);
  };

  const s = sim.current;
  const scale = box.h / WORLD_H;
  const viewW = box.w / scale;
  const gates: Gate[] = design ? [] : visibleGates(course, s, -60, viewW + 60);
  const grace = !design && s.t < s.graceUntil;
  const tilt = Math.max(-18, Math.min(24, s.vy / 14));
  const now = performance.now();
  const flowers = design ? DESIGN.flowers : s.flowers;
  const lives = design ? DESIGN.lives : s.lives;
  const urgent = design || clock.left <= 10;

  return (
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
      <GameHUD score={`${flowers}/${cfg.target}`} time={fmtClock(clock.left)} icon="flower" lives={lives} maxlives={cfg.lives} urgent={urgent} onPause={p.onPause} style={HUD_STYLE} />
      <div
        ref={field}
        data-testid="pollinator-field"
        role="application"
        aria-label={t('gamepollinator_hold_fly')}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
        style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#CFE6DA', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', cursor: 'pointer' }}
      >
        <img src={IMG.bg_orchid_house} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', left: 0, top: 0, width: viewW, height: WORLD_H, transform: scale === 1 ? undefined : `scale(${scale})`, transformOrigin: '0 0', pointerEvents: 'none' }}>
          {gates.map((g) => {
            const gx = g.x - s.dist;
            const c = gapCenter(cfg, g, s.t);
            return (
              <div key={`g${g.i}`} data-testid="pollinator-gate">
                <Branch gx={gx} bottom={c - cfg.gap / 2} />
                <Ferns gx={gx} top={c + cfg.gap / 2} floor={WORLD_H} />
              </div>
            );
          })}
          {design
            ? DESIGN.orchids.map((o, i) => <Orchid key={i} x={o.x} y={o.y} delay={o.delay} label={t('gamepollinator_target_orchid')} />)
            : gates.map((g) => {
                const o = orchidPos(cfg, g, s.t, s.dist);
                return <Orchid key={`o${g.i}`} x={o.x - 32} y={o.y - 32} delay={(g.i % 3) * 0.4} label={t('gamepollinator_target_orchid')} done={s.collected.includes(g.i) || g.i < s.next - 2} />;
              })}
          {design ? (
            <div role="img" aria-label={t('gamepollinator_your_bee')} style={{ position: 'absolute', left: DESIGN.bee.x, top: DESIGN.bee.y, width: 72, height: 60, animation: 'fly 4.2s ease-in-out infinite' }}>
              <img src={IMG.bee} alt="" aria-hidden="true" draggable={false} style={{ width: 72, height: 64, objectFit: 'contain' }} />
            </div>
          ) : (
            <div
              role="img"
              aria-label={t('gamepollinator_your_bee')}
              data-testid="pollinator-bee"
              style={{ position: 'absolute', left: cfg.beeX - 36, top: s.y - 30, width: 72, height: 60, transform: `rotate(${tilt.toFixed(1)}deg)`, opacity: grace ? 0.5 : 1 }}
            >
              <img src={IMG.bee} alt="" aria-hidden="true" draggable={false} style={{ width: 72, height: 64, objectFit: 'contain' }} />
            </div>
          )}
          {design ? (
            <>
              <PlusOne x={DESIGN.plusOne.x} y={DESIGN.plusOne.y} />
              {DESIGN.pollen.map((q, i) => (
                <Pollen key={i} {...q} />
              ))}
            </>
          ) : (
            pops
              .filter((q) => now - q.at < POP_MS)
              .map((q) =>
                q.kind === 'flower' ? (
                  <div key={q.id}>
                    <PlusOne x={q.x + 18} y={q.y - 36} />
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <Pollen key={i} x={q.x - 12 + i * 18 - 45} y={q.y - 30 + (i % 3) * 30} dur={1.2 + (i % 3) * 0.3} delay={i * 0.05} />
                    ))}
                  </div>
                ) : (
                  <span key={q.id} aria-hidden="true" style={{ position: 'absolute', left: q.x + 24, top: q.y - 40, fontWeight: 900, fontSize: 26, color: '#E8546B', textShadow: '0 3px 0 #0E2419, 2px 0 0 #0E2419, -2px 0 0 #0E2419', animation: 'floatup 1.2s ease-out both', pointerEvents: 'none' }}>
                    −1
                  </span>
                ),
              )
          )}
        </div>
        <div aria-live="polite" style={srOnly}>
          {say}
        </div>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {t('gamepollinator_hold_fly')}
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
