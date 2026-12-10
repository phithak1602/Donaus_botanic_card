// Fallback for stations 4 / 5 · พาพืชกลับบ้าน (design/screens/FBPlantHome.dc.html): drag the plant card onto its
// habitat. Tapping a habitat tile (or keys 1–4, Tab + Enter) sends the card there too.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import type { GameProps } from '../_shared/mountReact';
import {
  HABITAT_BG,
  HABITAT_KEY,
  comboOf,
  current,
  deckFromPlant,
  designState,
  drop,
  emptyState,
  isComplete,
  resultOf,
  setup as makeSetup,
  type Habitat,
  type HomeState,
} from './logic';
import { HABITAT_IMG, cardImage } from './assets';

const FX_MS = 700;
const plusText: CSSProperties = { position: 'absolute', fontWeight: 900, fontSize: 30, color: '#E8C95A', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', pointerEvents: 'none' };

export function FbPlantHomeGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [game] = useState(() => (design ? designState() : null));
  const play = useMemo(() => game?.setup ?? makeSetup(p.params, deckFromPlant(p.plant), seed.current), []);
  const [st, setSt] = useState<HomeState>(game?.st ?? emptyState());
  const stRef = useRef(st);
  const [drag, setDrag] = useState<{ dx: number; dy: number; over: Habitat | null } | null>(null);
  const dragStart = useRef<{ id: number; x: number; y: number } | null>(null);
  const tiles = useRef(new Map<Habitat, HTMLButtonElement>());
  const [fx, setFx] = useState<{ key: number; h: Habitat; ok: boolean } | null>(null);
  const fxKey = useRef(0);
  const [touched, setTouched] = useState(false);
  const [cleared, setCleared] = useState(false);
  const ended = useRef(false);
  const alive = useRef(true);
  const digest = useRef(new EventDigest());

  const finish = (timeUp: boolean) => {
    if (ended.current || !alive.current || design) return;
    ended.current = true;
    setCleared(true);
    p.onEnd(resultOf(stRef.current, play, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  const clock = useCountdown(play.seconds, !design && !p.paused && !cleared, () => finish(true), game?.left);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const place = (h: Habitat) => {
    if (design || p.paused || ended.current || cleared) return;
    digest.current.tap();
    const r = drop(stRef.current, play, h);
    if (r.outcome === 'ignored') return;
    stRef.current = r.st;
    setSt(r.st);
    setTouched(true);
    const key = ++fxKey.current;
    setFx({ key, h, ok: r.outcome === 'right' });
    setTimeout(() => alive.current && setFx((f) => (f?.key === key ? null : f)), FX_MS);
    if (r.outcome === 'right') {
      hapticGood();
      digest.current.add('right');
    } else {
      hapticBad();
      digest.current.add('wrong');
    }
    if (isComplete(r.st, play)) {
      setCleared(true);
      setTimeout(() => finish(false), 600);
    }
  };

  // keyboard: 1–4 = the tiles in screen order
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= play.habitats.length) place(play.habitats[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // a pause in the middle of a drag drops nothing: the card goes back
  useEffect(() => {
    if (p.paused) {
      dragStart.current = null;
      setDrag(null);
    }
  }, [p.paused]);

  const tileAt = (x: number, y: number): Habitat | null => {
    for (const [h, el] of tiles.current) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return h;
    }
    return null;
  };
  const onDown = (e: ReactPointerEvent) => {
    if (design || p.paused || cleared || dragStart.current) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    dragStart.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setDrag({ dx: 0, dy: 0, over: null });
    hapticTap();
  };
  const onMove = (e: ReactPointerEvent) => {
    const s = dragStart.current;
    if (!s || s.id !== e.pointerId) return;
    setDrag({ dx: e.clientX - s.x, dy: e.clientY - s.y, over: tileAt(e.clientX, e.clientY) });
  };
  const onUp = (e: ReactPointerEvent) => {
    const s = dragStart.current;
    if (!s || s.id !== e.pointerId) return;
    dragStart.current = null;
    setDrag(null);
    const h = e.type === 'pointerup' ? tileAt(e.clientX, e.clientY) : null;
    if (h) place(h);
  };

  const card = current(st, play);
  const combo = comboOf(st);
  const hot = game?.hot ?? drag?.over ?? null;
  const urgent = !design && clock.left <= 10;
  const label = card ? (card.labelKey ? t(card.labelKey) : (card.label ?? '')) : '';
  const hint = design || (!touched && !drag && !p.paused);

  return (
    <div lang={{ th: 'th', en: 'en', zh: 'zh-Hans' }[p.lang] ?? 'th'} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <GameHUD
        score={`${st.correct}/${play.deal.length}`}
        time={fmtClock(clock.left)}
        extra={combo ? t('fbplanthome_combo_n', { n: combo }) : undefined}
        icon="leaf"
        urgent={urgent}
        onPause={p.onPause}
      />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, background: 'rgba(247, 242, 230, 0.14)', color: '#F7F2E6', border: '3px solid #0E2419', fontWeight: 900, fontSize: 14 }}>
          {t('fbplanthome_backup_game_stations_4_5')}
        </span>
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0, margin: '0 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ position: 'relative', height: 230, flexShrink: 0, display: 'flex', justifyContent: 'center', zIndex: drag ? 2 : undefined }}>
          {card ? (
            <div
              key={st.i}
              role="img"
              aria-label={label}
              data-testid="fbplanthome-card"
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              style={{
                position: 'absolute',
                top: 0,
                width: 180,
                height: 220,
                borderRadius: 24,
                background: '#FFFDF8',
                color: '#1B3B2B',
                border: '3px solid #0E2419',
                boxShadow: '0 7px 0 #0E2419',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                touchAction: 'none',
                userSelect: 'none',
                cursor: drag ? 'grabbing' : 'grab',
                transform: drag ? `translate(${drag.dx}px, ${drag.dy}px) scale(${drag.over ? 0.6 : 0.9})` : undefined,
                opacity: drag?.over ? 0.85 : 1,
                transition: drag ? 'transform .08s linear' : undefined,
                animation: hint ? 'dragto 2s ease-in 1s infinite' : drag ? 'none' : 'rise .25s ease-out both',
              }}
            >
              <img src={cardImage(card)} alt="" draggable={false} style={{ width: '100%', height: 160, objectFit: 'cover', pointerEvents: 'none' }} />
              <span style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: label.length > 12 ? 17 : 22, textAlign: 'center', lineHeight: 1.1, padding: '0 6px' }}>{label}</span>
            </div>
          ) : null}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, flex: 1, minHeight: 0 }}>
          {play.habitats.map((h, i) => {
            const isHot = hot === h;
            const f = fx?.h === h ? fx : null;
            return (
              <button
                key={h}
                type="button"
                ref={(el) => {
                  if (el) tiles.current.set(h, el);
                  else tiles.current.delete(h);
                }}
                data-testid={`fbplanthome-home-${h}`}
                aria-keyshortcuts={String(i + 1)}
                onClick={() => place(h)}
                style={{
                  position: 'relative',
                  gridColumn: play.habitats.length === 3 && i === 2 ? '1 / span 2' : undefined,
                  borderRadius: 22,
                  border: `3px solid ${f && !f.ok ? '#C8553D' : isHot || f?.ok ? '#E8C95A' : '#0E2419'}`,
                  background: HABITAT_BG[h],
                  boxShadow: '0 5px 0 #0E2419',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  gap: 6,
                  overflow: 'hidden',
                  color: '#1B3B2B',
                  padding: 0,
                  animation: f ? (f.ok ? 'beat .6s ease-in-out both' : 'shake .5s ease-in-out both') : isHot ? 'beat .9s ease-in-out infinite' : 'none',
                }}
              >
                <img src={HABITAT_IMG[h]} alt="" aria-hidden="true" draggable={false} style={{ width: '100%', height: 86, objectFit: 'cover', borderRadius: '14px 14px 0 0', display: 'block', flexShrink: 0 }} />
                <span style={{ fontWeight: 900, fontSize: 19 }}>{t(HABITAT_KEY[h])}</span>
                {f ? (
                  <span key={f.key} aria-hidden="true" style={{ ...plusText, left: 'calc(50% - 18px)', top: 40, color: f.ok ? '#E8C95A' : '#C8553D', animation: `floatup ${FX_MS}ms ease-out both` }}>
                    {f.ok ? '+1' : '✗'}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, boxSizing: 'border-box', borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M12 5v14M8 8l-3 4 3 4M16 8l3 4-3 4" />
            </svg>
          </span>
          {t('fbplanthome_drag_to_the_plant_s_home')}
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
