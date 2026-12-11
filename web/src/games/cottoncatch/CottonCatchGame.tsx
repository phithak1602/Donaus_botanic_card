import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as RKeyboardEvent,
  type PointerEvent as RPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import { ITEM_IMG } from './assets';
import {
  activeEvent,
  applyCatch,
  applyMiss,
  BASKET_BOTTOM,
  BASKET_H,
  BASKET_W,
  basketWidth,
  crossAt,
  DESIGN,
  endSwarm,
  isCaught,
  itemPos,
  makeSchedule,
  multiplier,
  SPRITE,
  start,
  tuning,
  upcomingEvent,
  type EventKind,
  type Field,
  type Outcome,
  type Score,
} from './logic';

const FX_MS = 900;
const END_DELAY_MS = 700;
const KEY_STEP = 28;
const EVENT_KEY: Record<EventKind, string> = {
  double: 'g3catch_ev_double',
  swarm: 'g3catch_ev_swarm',
  burst: 'g3catch_ev_burst',
  wind: 'g3catch_ev_wind',
  big: 'g3catch_ev_big',
};
const EVENT_BG: Record<EventKind, string> = {
  double: '#E8C95A',
  swarm: '#C8553D',
  burst: '#FFFDF8',
  wind: '#BFE3F2',
  big: '#BFE3B4',
};

interface Fx {
  id: string;
  x: number;
  y: number;
  at: number;
  text: string;
  bad: boolean;
}

const fmtScore = (n: number) => n.toLocaleString('en-US');

export function CottonCatchGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const tu = useMemo(() => tuning(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const fieldEl = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<Field | null>(null);
  const plan = useMemo(
    () => (field && !design ? makeSchedule(p.params, seed.current, field) : { items: [], events: [] }),
    [field, design, p.params],
  );
  const [now, setNow] = useState(0);
  const [score, setScore] = useState<Score>(() => start(tu));
  const scoreRef = useRef<Score>(start(tu));
  const [bx, setBx] = useState(0);
  const bxRef = useRef(0);
  const resolved = useRef(new Map<number, boolean>());
  const swarmsDone = useRef(new Set<number>());
  const [fx, setFx] = useState<Fx[]>([]);
  const [over, setOver] = useState(false);
  const ended = useRef(false);
  const stopped = useRef(false);
  const digest = useRef(new EventDigest());

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    const s = scoreRef.current;
    p.onEnd({
      rawScore: s.score,
      durationMs: Math.round(clock.elapsedMs()),
      events: digest.current.digest(),
      livesLeft: s.lives,
      extra: {
        caught: s.caught,
        missed: s.missed,
        worms: s.worms,
        greens: s.greens,
        dodged: s.dodged,
        max_combo: s.maxCombo,
        time_up: timeUp ? 1 : 0,
      },
    });
  };
  const clock = useCountdown(
    tu.seconds,
    !p.paused && !!field && !over,
    () => finish(true),
    design ? DESIGN.left : undefined,
  );

  useLayoutEffect(() => {
    const el = fieldEl.current;
    if (!el || field) return;
    const f = { w: el.clientWidth, h: el.clientHeight };
    setField(f);
    bxRef.current = f.w * (design ? DESIGN.basketX : 0.5);
    setBx(bxRef.current);
  }, [field, design]);

  const setScoreBoth = (s: Score) => {
    scoreRef.current = s;
    setScore(s);
  };
  const addFx = (id: string, x: number, y: number, at: number, text: string, bad: boolean) =>
    setFx((a) => [...a, { id, x, y, at, text, bad }]);

  useEffect(() => {
    if (design || !field || over) return;
    let raf = 0;
    const loop = () => {
      const tt = clock.elapsedMs();
      if (!ended.current && !stopped.current) {
        for (const it of plan.items) {
          if (it.spawnAt > tt) break;
          if (resolved.current.has(it.id)) continue;
          const at = crossAt(it, field);
          if (at > tt) continue;
          const pos = itemPos(it, at, field);
          if (!pos) continue;
          const ev = activeEvent(plan.events, at)?.kind ?? null;
          const got = isCaught(pos.x, bxRef.current, basketWidth(plan.events, at, tu.bigScale));
          resolved.current.set(it.id, got);
          if (got) {
            const r = applyCatch(scoreRef.current, it.kind, ev, tu);
            setScoreBoth(r.s);
            digest.current.add(r.outcome);
            feedback(r.outcome);
            const text =
              r.outcome === 'green'
                ? t('g3catch_not_ripe')
                : r.delta > 0
                  ? `+${r.delta}`
                  : r.delta < 0
                    ? `−${-r.delta}`
                    : '';
            if (text || r.outcome === 'worm')
              addFx(`c${it.id}`, pos.x, pos.y, tt, text || t('g3catch_ouch'), r.outcome !== 'good');
            if (r.s.lives <= 0) {
              stopped.current = true;
              setOver(true);
              break;
            }
          } else if (it.kind === 'puff') {
            setScoreBoth(applyMiss(scoreRef.current, it.kind));
            digest.current.add('missed');
          }
        }
        plan.events.forEach((e, i) => {
          if (e.kind !== 'swarm' || e.until > tt || swarmsDone.current.has(i)) return;
          swarmsDone.current.add(i);
          const r = endSwarm(scoreRef.current, tu);
          setScoreBoth(r.s);
          if (r.delta > 0) {
            playSound('good');
            addFx(`s${i}`, field.w / 2, field.h * 0.4, tt, `${t('g3catch_dodged')} +${r.delta}`, false);
          }
        });
      }
      setNow(tt);
      setFx((a) => (a.some((f) => tt - f.at > FX_MS) ? a.filter((f) => tt - f.at <= FX_MS) : a));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [design, field, plan, over]);

  useEffect(() => {
    if (!over) return;
    const id = setTimeout(() => finish(false), END_DELAY_MS);
    return () => clearTimeout(id);
  }, [over]);

  const feedback = (o: Outcome) => {
    if (o === 'good') {
      hapticGood();
      playSound('good');
    } else {
      hapticBad();
      playSound('bad');
    }
  };

  const moveTo = (x: number) => {
    if (!field) return;
    const w = basketWidth(plan.events, clock.elapsedMs(), tu.bigScale);
    bxRef.current = Math.min(field.w - w / 2, Math.max(w / 2, x));
    setBx(bxRef.current);
  };
  const fieldX = (e: RPointerEvent<HTMLDivElement>) => {
    const el = fieldEl.current!;
    return e.clientX - el.getBoundingClientRect().left - el.clientLeft;
  };
  const live = () => !design && !p.paused && !ended.current && !stopped.current && !!field;
  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!live()) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    digest.current.tap();
    hapticTap();
    moveTo(fieldX(e));
  };
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!live()) return;
    if (e.pointerType !== 'mouse' && e.buttons === 0) return;
    moveTo(fieldX(e));
  };
  const onKeyDown = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (!live()) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      moveTo(bxRef.current + (e.key === 'ArrowLeft' ? -KEY_STEP : KEY_STEP));
    }
  };

  const ev = design ? null : activeEvent(plan.events, now);
  const soon = design ? null : upcomingEvent(plan.events, now);
  const banner: { kind: EventKind; left: number; soon: boolean } | null = design
    ? { kind: DESIGN.event, left: DESIGN.eventLeft, soon: false }
    : ev
      ? { kind: ev.kind, left: Math.ceil((ev.until - now) / 1000), soon: false }
      : soon
        ? { kind: soon.kind, left: 0, soon: true }
        : null;
  const bw = design ? BASKET_W : basketWidth(plan.events, now, tu.bigScale);
  const bh = (BASKET_H * bw) / BASKET_W;
  const combo = multiplier(tu, design ? DESIGN.streak : score.streak);
  const urgent = design || clock.left <= 10;

  return (
    <div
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
      }}
    >
      <GameHUD
        score={fmtScore(design ? DESIGN.score : score.score)}
        time={fmtClock(clock.left)}
        icon="flower"
        urgent={urgent}
        lives={design ? tu.lives : score.lives}
        maxlives={tu.lives}
        onPause={p.onPause}
      />
      <div
        ref={fieldEl}
        data-testid="cottoncatch-field"
        role="application"
        aria-label={t('g3catch_field_aria')}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
        style={{
          position: 'relative',
          flex: 1,
          margin: '0 10px',
          borderRadius: 26,
          border: '3px solid #0E2419',
          overflow: 'hidden',
          background: '#9CCBEA',
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          outline: 'none',
        }}
      >
        <img
          src={IMG.bg_cottonsoil}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center 6%',
          }}
        />
        <img
          src={IMG.cotton_plant}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ position: 'absolute', left: -34, top: -22, width: 150, pointerEvents: 'none' }}
        />
        <img
          src={IMG.cotton_plant}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            position: 'absolute',
            right: -34,
            top: -12,
            width: 150,
            transform: 'scaleX(-1)',
            pointerEvents: 'none',
          }}
        />

        {design && field
          ? DESIGN.items.map((d, i) => (
              <img
                key={i}
                data-kind={d.kind}
                src={ITEM_IMG[d.kind]}
                alt=""
                aria-hidden="true"
                draggable={false}
                style={{
                  position: 'absolute',
                  left: d.x * field.w - SPRITE / 2,
                  top: d.y * field.h - SPRITE / 2,
                  width: SPRITE,
                  height: SPRITE,
                  objectFit: 'contain',
                  pointerEvents: 'none',
                }}
              />
            ))
          : null}
        {!design && field
          ? plan.items.map((it) => {
              if (it.spawnAt > now || resolved.current.get(it.id) === true) return null;
              const pos = itemPos(it, now, field);
              if (!pos || pos.y > field.h + SPRITE) return null;
              const tilt = Math.round(Math.sin(((now - it.spawnAt) / 1000) * 2 * Math.PI * it.freq + it.phase) * 14);
              return (
                <img
                  key={it.id}
                  data-kind={it.kind}
                  src={ITEM_IMG[it.kind]}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: SPRITE,
                    height: SPRITE,
                    objectFit: 'contain',
                    pointerEvents: 'none',
                    willChange: 'transform',
                    transform: `translate(${pos.x - SPRITE / 2}px, ${pos.y - SPRITE / 2}px) rotate(${tilt}deg)`,
                  }}
                />
              );
            })
          : null}

        {field ? (
          <img
            data-testid="cottoncatch-basket"
            src={IMG.basket}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: bw,
              height: bh,
              pointerEvents: 'none',
              transform: `translate(${bx - bw / 2}px, ${field.h - BASKET_BOTTOM - bh}px)`,
              transition: 'width .2s ease-out, height .2s ease-out',
              filter: ev?.kind === 'double' || design ? 'drop-shadow(0 0 10px #E8C95A)' : undefined,
            }}
          />
        ) : null}

        {fx.map((f) => (
          <span
            key={f.id}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: f.x,
              top: f.y - 40,
              transform: 'translateX(-50%)',
              fontWeight: 900,
              fontSize: 26,
              lineHeight: 1.6,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              color: f.bad ? '#FFFDF8' : '#E8C95A',
              textShadow: `0 3px 0 ${f.bad ? '#C8553D' : '#1B3B2B'}, 2px 0 0 ${f.bad ? '#C8553D' : '#1B3B2B'}, -2px 0 0 ${f.bad ? '#C8553D' : '#1B3B2B'}`,
              animation: 'floatup 0.9s ease-out both',
            }}
          >
            {f.text}
          </span>
        ))}

        <span
          role="status"
          data-testid="cottoncatch-event"
          data-event={banner?.kind ?? ''}
          style={{
            position: 'absolute',
            left: '50%',
            top: 12,
            transform: 'translateX(-50%)',
            minWidth: 200,
            maxWidth: 'calc(100% - 24px)',
            height: 44,
            boxSizing: 'border-box',
            padding: '0 14px',
            borderRadius: 999,
            background: banner ? EVENT_BG[banner.kind] : 'transparent',
            color: banner?.kind === 'swarm' ? '#FFFFFF' : '#1B3B2B',
            border: banner ? '3px solid #0E2419' : '3px solid transparent',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontWeight: 900,
            fontSize: 17,
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
            pointerEvents: 'none',
            opacity: banner ? 1 : 0,
            transition: 'opacity .2s',
          }}
        >
          {banner
            ? banner.soon
              ? t('g3catch_ev_soon', { name: t(EVENT_KEY[banner.kind]) })
              : t('g3catch_ev_left', { name: t(EVENT_KEY[banner.kind]), n: banner.left })
            : ''}
        </span>

        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 12,
            top: 64,
            height: 40,
            padding: '0 12px',
            borderRadius: 999,
            background: '#E8C95A',
            color: '#1B3B2B',
            border: '3px solid #0E2419',
            display: 'inline-flex',
            alignItems: 'center',
            fontWeight: 900,
            fontSize: 18,
            pointerEvents: 'none',
            opacity: combo >= 2 ? 1 : 0,
            transition: 'opacity .15s',
          }}
        >
          {t('g1pitcher_combo', { n: combo })}
        </span>
      </div>
      <div
        style={{
          padding: '12px 14px 22px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span
            style={{
              width: 48,
              height: 48,
              flexShrink: 0,
              borderRadius: '50%',
              background: '#FFFDF8',
              border: '3px solid #0E2419',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#1B3B2B"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12h18M3 12l4-4M3 12l4 4M21 12l-4-4M21 12l-4 4" />
            </svg>
          </span>
          {t('g3catch_drag_basket')}
        </span>
        <button
          type="button"
          onClick={() => !design && !stopped.current && finish(false)}
          style={{
            boxSizing: 'content-box',
            height: 48,
            flexShrink: 0,
            padding: '0 16px',
            borderRadius: 14,
            background: '#E8C95A',
            border: '3px solid #0E2419',
            boxShadow: '0 4px 0 #0E2419',
            color: '#1B3B2B',
            display: 'inline-flex',
            alignItems: 'center',
            fontWeight: 900,
            fontSize: 16,
          }}
        >
          {t('common_result')}
        </button>
      </div>
    </div>
  );
}
