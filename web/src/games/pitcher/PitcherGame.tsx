// Station 1 · ตีแมลงลงหม้อ (design/screens/G1Pitcher.dc.html). React DOM + requestAnimationFrame: positions come
// from logic.ts as a function of the game clock, so pausing the clock freezes the insects.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import { BUG_IMG } from './assets';
import {
  applyHit,
  bugPos,
  DESIGN,
  fallPos,
  FALL_MS,
  hitTest,
  isGood,
  lidOpen,
  makeSchedule,
  multiplier,
  SPRITE,
  START,
  tuning,
  type Bug,
  type BugKind,
  type Field,
  type Pos,
  type Score,
} from './logic';

const FX_MS = 1000;
/** images face right except the ant (head on the left) */
const FACES_LEFT: Partial<Record<BugKind, boolean>> = { ant: true };
const LABEL: Record<BugKind, string> = {
  ant: 'g1pitcher_ant',
  fly: 'g1pitcher_fly',
  bee: 'g1pitcher_bee_don_t_hit',
  // the butterfly names with "not a target" come from station 10 (no new sentence for station 1)
  bfly_blue: 'g10butterfly_blue_butterfly_not_a_target',
  bfly_yellow: 'g10butterfly_yellow_butterfly_not_a_target',
};

interface Falling {
  id: number;
  kind: BugKind;
  from: Pos;
  at: number;
  blocked: boolean;
}
interface Fx {
  id: number;
  x: number;
  y: number;
  at: number;
  delta: number;
  outcome: 'good' | 'bad' | 'blocked';
}

const fmtScore = (n: number) => n.toLocaleString('en-US');

export function PitcherGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const tu = useMemo(() => tuning(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const fieldEl = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<Field | null>(null);
  const bugs = useMemo(() => (field && !design ? makeSchedule(p.params, seed.current, field) : []), [field, design, p.params]);
  const [now, setNow] = useState(0);
  const [score, setScore] = useState<Score>(START);
  const scoreRef = useRef<Score>(START);
  const gone = useRef(new Set<number>());
  const [falling, setFalling] = useState<Falling[]>([]);
  const [fx, setFx] = useState<Fx[]>([]);
  const ended = useRef(false);
  const digest = useRef(new EventDigest());

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    const s = scoreRef.current;
    p.onEnd({
      rawScore: s.score,
      durationMs: Math.round(clock.elapsedMs()),
      events: digest.current.digest(),
      extra: { hits: s.hits, bad: s.bad, blocked: s.blocked, max_combo: s.maxCombo, time_up: timeUp ? 1 : 0 },
    });
  };
  const clock = useCountdown(tu.seconds, !p.paused && !!field, () => finish(true), design ? DESIGN.left : undefined);

  // the flight paths need the field size (100dvh minus HUD and footer); measured once before the clock starts
  useLayoutEffect(() => {
    const el = fieldEl.current;
    if (!el || field) return;
    setField({ w: el.clientWidth, h: el.clientHeight });
  }, [field]);

  useEffect(() => {
    if (design || !field) return;
    let raf = 0;
    const loop = () => {
      const tt = clock.elapsedMs();
      setNow(tt);
      setFalling((a) => (a.some((f) => tt - f.at > FALL_MS) ? a.filter((f) => tt - f.at <= FALL_MS) : a));
      setFx((a) => (a.some((f) => tt - f.at > FX_MS) ? a.filter((f) => tt - f.at <= FX_MS) : a));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [design, field]);

  const swat = (b: Bug, at: number) => {
    if (!field) return;
    const pos = bugPos(b, at, field);
    if (!pos) return;
    gone.current.add(b.id);
    const open = lidOpen(tu, at);
    const r = applyHit(scoreRef.current, b.kind, open, tu);
    scoreRef.current = r.s;
    setScore(r.s);
    digest.current.add(r.outcome);
    if (r.outcome === 'bad') {
      hapticBad();
      playSound('bad');
    } else if (r.outcome === 'good') {
      hapticGood();
      playSound('good');
    } else playSound('tap');
    if (isGood(b.kind)) setFalling((a) => [...a, { id: b.id, kind: b.kind, from: pos, at, blocked: r.outcome === 'blocked' }]);
    setFx((a) => [...a, { id: b.id, x: pos.x + SPRITE / 2, y: pos.y + SPRITE / 2, at, delta: r.delta, outcome: r.outcome }]);
  };

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (design || p.paused || ended.current || !field || !fieldEl.current) return;
    const el = fieldEl.current;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left - el.clientLeft;
    const y = e.clientY - rect.top - el.clientTop;
    const at = clock.elapsedMs();
    digest.current.tap();
    const b = hitTest(bugs, at, field, x, y, gone.current);
    if (b) swat(b, at);
    else hapticTap();
  };

  const open = design || lidOpen(tu, now);
  const combo = design ? DESIGN.combo : multiplier(tu, score.streak);
  const urgent = design || clock.left <= 10;

  const live = design || !field
    ? []
    : bugs.filter((b) => b.spawnAt <= now && now - b.spawnAt <= b.life && !gone.current.has(b.id));

  return (
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
      <GameHUD score={fmtScore(design ? DESIGN.score : score.score)} time={fmtClock(clock.left)} icon="bug" urgent={urgent} extra={`x${combo}`} onPause={p.onPause} />
      <div
        ref={fieldEl}
        data-testid="pitcher-field"
        onPointerDown={onPointerDown}
        style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#1B3B2B', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
      >
        <img src={IMG.bg_greenhouse} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <div style={{ position: 'absolute', left: '50%', bottom: 8, width: 220, marginLeft: -110, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, pointerEvents: 'none' }}>
          <span style={{ height: 34, padding: '0 12px', borderRadius: 999, background: '#E8C95A', color: '#1B3B2B', border: '3px solid #0E2419', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 15, animation: 'beat 1s ease-in-out infinite', visibility: open ? 'visible' : 'hidden' }}>
            {t('g1pitcher_lid_open')}
          </span>
          <div style={{ position: 'relative', width: 220, height: 250, transformOrigin: '50% 100%', animation: 'bob 3s ease-in-out infinite' }}>
            <img src={IMG.pitcher} alt="" aria-hidden="true" draggable={false} style={{ width: 220, height: 250, objectFit: 'contain', display: 'block' }} />
            {open ? null : (
              <svg data-testid="pitcher-lid" width="220" height="250" viewBox="0 0 220 250" aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, animation: 'pop .25s ease-out both' }}>
                <ellipse cx="136" cy="70" rx="40" ry="17" fill="#9BC04A" stroke="#0E2419" strokeWidth="3" />
                <circle cx="120" cy="66" r="4" fill="#C8553D" />
                <circle cx="140" cy="74" r="5" fill="#C8553D" />
                <circle cx="156" cy="64" r="3.5" fill="#C8553D" />
              </svg>
            )}
          </div>
        </div>

        {design
          ? DESIGN.bugs.map((b, i) => (
              <div key={i} style={{ position: 'absolute', left: b.x, top: b.y, width: 64, height: 64 }}>
                <svg width="64" height="64" viewBox="0 0 64 64" aria-label={t(LABEL[b.kind])} style={{ overflow: 'visible' }}>
                  <g>
                    <animateTransform attributeName="transform" type="translate" values={b.path} dur={b.dur} repeatCount="indefinite" />
                    <image href={BUG_IMG[b.kind]} x="0" y="0" width="64" height="64" />
                  </g>
                </svg>
                {b.danger ? <span aria-hidden="true" style={{ position: 'absolute', inset: -8, borderRadius: '50%', border: '4px solid #C8553D', animation: 'pulse .8s ease-in-out infinite' }} /> : null}
              </div>
            ))
          : live.map((b) => {
              const pos = bugPos(b, now, field!)!;
              const flip = (b.dir === 1) === !!FACES_LEFT[b.kind];
              const bad = !isGood(b.kind);
              return (
                <button
                  key={b.id}
                  type="button"
                  data-kind={b.kind}
                  aria-label={t(LABEL[b.kind])}
                  // pointer taps are handled by the field (generous radius); this is for keyboard / switch access
                  onClick={(e) => e.detail === 0 && !p.paused && !ended.current && swat(b, clock.elapsedMs())}
                  style={{ position: 'absolute', left: 0, top: 0, width: SPRITE, height: SPRITE, padding: 0, border: 0, background: 'none', transform: `translate(${pos.x}px, ${pos.y}px)`, willChange: 'transform' }}
                >
                  <img src={BUG_IMG[b.kind]} alt="" aria-hidden="true" draggable={false} style={{ width: SPRITE, height: SPRITE, objectFit: 'contain', display: 'block', pointerEvents: 'none', transform: flip ? 'scaleX(-1)' : undefined }} />
                  {bad ? <span aria-hidden="true" style={{ position: 'absolute', inset: -8, borderRadius: '50%', border: '4px solid #C8553D', animation: 'pulse .8s ease-in-out infinite', pointerEvents: 'none' }} /> : null}
                </button>
              );
            })}

        {field && !design
          ? falling.map((f) => {
              const q = fallPos(f.from, field, now - f.at, f.blocked);
              return (
                <img
                  key={`f${f.id}`}
                  src={BUG_IMG[f.kind]}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  style={{ position: 'absolute', left: 0, top: 0, width: SPRITE, height: SPRITE, objectFit: 'contain', pointerEvents: 'none', opacity: q.opacity, transform: `translate(${q.x}px, ${q.y}px) scale(${q.scale}) rotate(${Math.round((now - f.at) * 0.5)}deg)` }}
                />
              );
            })
          : null}

        {design ? (
          <>
            <div aria-hidden="true" style={{ position: 'absolute', left: DESIGN.sparkle.x, top: DESIGN.sparkle.y, width: 70, height: 70 }}>
              <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '5px solid #FFFDF8', animation: 'ping .7s ease-out infinite' }} />
              <img src={IMG.sparkle} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: 70, height: 70, objectFit: 'contain', animation: 'pop .4s ease-out infinite' }} />
            </div>
            <span aria-hidden="true" style={{ position: 'absolute', left: DESIGN.plus.x, top: DESIGN.plus.y, fontWeight: 900, fontSize: 30, color: '#E8C95A', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', animation: 'floatup 1.6s ease-out 0s infinite' }}>
              +{DESIGN.plus.delta}
            </span>
          </>
        ) : (
          fx.map((f) => (
            <div key={`x${f.id}`} aria-hidden="true" style={{ position: 'absolute', left: f.x - 35, top: f.y - 35, width: 70, height: 70, pointerEvents: 'none' }}>
              <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `5px solid ${f.outcome === 'bad' ? '#C8553D' : '#FFFDF8'}`, animation: 'ping .7s ease-out both' }} />
              {f.outcome === 'good' ? <img src={IMG.sparkle} alt="" style={{ position: 'absolute', inset: 0, width: 70, height: 70, objectFit: 'contain', animation: 'pop .4s ease-out both' }} /> : null}
              {f.delta !== 0 ? (
                <span style={{ position: 'absolute', left: 36, top: -30, fontWeight: 900, fontSize: 30, whiteSpace: 'nowrap', color: f.delta > 0 ? '#E8C95A' : '#FFFDF8', textShadow: `0 3px 0 ${f.delta > 0 ? '#1B3B2B' : '#C8553D'}, 2px 0 0 ${f.delta > 0 ? '#1B3B2B' : '#C8553D'}, -2px 0 0 ${f.delta > 0 ? '#1B3B2B' : '#C8553D'}`, animation: 'floatup 1s ease-out both' }}>
                  {f.delta > 0 ? `+${f.delta}` : `−${-f.delta}`}
                </span>
              ) : null}
            </div>
          ))
        )}

        {combo >= 2 ? (
          <span key={combo} role="status" style={{ position: 'absolute', right: 12, top: 12, height: 40, padding: '0 12px', borderRadius: 999, background: '#E8C95A', color: '#1B3B2B', border: '3px solid #0E2419', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 18, animation: 'beat .8s ease-in-out infinite', pointerEvents: 'none' }}>
            {t('g1pitcher_combo', { n: combo })}
          </span>
        ) : null}
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {t('g1pitcher_tap_to_swat')}
        </span>
        <button
          type="button"
          onClick={() => !design && finish(false)}
          style={{ boxSizing: 'content-box', height: 48, flexShrink: 0, padding: '0 16px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16 }}
        >
          {t('common_result')}
        </button>
      </div>
    </div>
  );
}
