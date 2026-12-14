// Station 4 · ภูมิปัญญาพื้นบ้าน (design/screens/G4FolkSwipe.dc.html)
// Drag/flick the card toward a bin, or tap a bin, or use the keyboard (arrow keys pick a bin, Enter drops,
// 1–5 drop straight into bin n).
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import { itemImage } from './assets';
import {
  CATEGORY_KEY,
  DEFAULT_DECK,
  deckFromPlant,
  DESIGN_SECONDS_LEFT,
  binForDrag,
  designState,
  initialState,
  isDone,
  itemAt,
  moveSelection,
  rawScore,
  setup,
  swipe,
  type Category,
  type FolkItem,
  type PlayState,
} from './logic';

/** Bin colours, design order (G4FolkSwipe.dc.html `_vals().bins`). */
const BIN_BG: Record<Category, string> = { beauty: '#F3D9E3', clothing: '#E4EFE3', folk_remedy: '#FFFDF8', food: '#F7E6B8', tools: '#CFE6DA' };
const OK_MS = 320;
const BAD_MS = 850;

interface Feedback {
  item: FolkItem;
  bin: number;
  ok: boolean;
  /** bin of the right answer (shown after a wrong swipe) */
  answer: number;
  /** where the card flies (px from its resting place) */
  to: { x: number; y: number };
}

export function FolkSwipeGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const game = useMemo(() => setup(p.params, design ? DEFAULT_DECK : deckFromPlant(p.plant)), [p.params, p.plant, design]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [st, setSt] = useState<PlayState>(() => (design ? designState() : initialState()));
  const [fb, setFb] = useState<Feedback | null>(null);
  const [drag, setDrag] = useState<{ id: number; x0: number; y0: number; dx: number; dy: number; aim: number | null } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [ended, setEnded] = useState(false);
  const endedRef = useRef(false);
  const stRef = useRef(st);
  stRef.current = st;
  const digest = useRef(new EventDigest());
  const binRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const stackRef = useRef<HTMLDivElement>(null);
  // the card follows the room left between the HUD and the bins (owner, 2026-12-08: the page still scrolled):
  // design size 230 × 300 when it fits, smaller on short screens
  const [cardH, setCardH] = useState(300);
  useEffect(() => {
    const el = stackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setCardH(Math.max(150, Math.min(300, Math.floor(el.clientHeight - 24)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cardW = Math.round((cardH * 230) / 300);

  const finish = (timeUp: boolean) => {
    if (endedRef.current) return;
    endedRef.current = true;
    setEnded(true);
    const s = stRef.current;
    p.onEnd({
      rawScore: rawScore(s, game.target),
      durationMs: Math.round(clock.elapsedMs()),
      events: { ...digest.current.digest(), hits: s.correct, misses: s.wrong },
      extra: { correct: s.correct, wrong: s.wrong, items_for_max: game.target, categories: game.categories.length, best_streak: s.bestStreak, time_up: timeUp ? 1 : 0 },
    });
  };
  const clock = useCountdown(game.seconds, !p.paused && !ended, () => finish(true), design ? DESIGN_SECONDS_LEFT : undefined);

  const item = fb?.item ?? (design ? DEFAULT_DECK[0] : itemAt(game.items, st.index, seed.current));
  const label = (it: FolkItem) => it.label ?? t(it.labelKey ?? it.id);
  const catLabel = (c: Category) => t(CATEGORY_KEY[c]);
  const locked = p.paused || ended || !!fb || design;

  const drop = (bin: number, how: 'swipe' | 'tap' | 'key') => {
    if (locked) return;
    const cat = game.categories[bin];
    if (!cat) return;
    digest.current.tap();
    digest.current.add(how);
    const cur = itemAt(game.items, stRef.current.index, seed.current);
    const { state, ok } = swipe(stRef.current, cur, cat);
    stRef.current = state;
    setSt(state);
    setTouched(true);
    setDrag(null);
    if (ok) {
      hapticGood();
      playSound('good');
    } else {
      hapticBad();
      playSound('bad');
    }
    // fly toward the bin centre (from the card's resting centre)
    const stack = stackRef.current?.getBoundingClientRect();
    const b = binRefs.current[bin]?.getBoundingClientRect();
    const to = stack && b ? { x: b.left + b.width / 2 - (stack.left + stack.width / 2), y: b.top + b.height / 2 - (stack.top + cardH / 2 + 3) } : { x: 0, y: 160 };
    setFb({ item: cur, bin, ok, answer: game.categories.indexOf(cur.category), to });
  };

  // after the feedback: next item, or the end when the full-marks count is reached
  useEffect(() => {
    if (!fb) return;
    const id = setTimeout(() => {
      setFb(null);
      if (isDone(stRef.current, game.target)) finish(false);
    }, fb.ok ? OK_MS : BAD_MS);
    return () => clearTimeout(id);
  }, [fb]);

  // keyboard: arrows pick a bin (and focus it), Enter/Space drops on it, 1–5 drop directly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (locked) return;
      const n = game.categories.length;
      if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) {
        e.preventDefault();
        drop(Number(e.key) - 1, 'key');
      } else if ((e.key === 'Enter' || e.key === ' ') && sel != null && !(document.activeElement instanceof HTMLButtonElement)) {
        e.preventDefault();
        drop(sel, 'key');
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const next = moveSelection(sel, e.key, n);
        setSel(next);
        if (next != null) binRefs.current[next]?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const rects = () =>
    binRefs.current.slice(0, game.categories.length).map((el) => {
      const r = el?.getBoundingClientRect();
      return { left: r?.left ?? 0, top: r?.top ?? 0, width: r?.width ?? 0, height: r?.height ?? 0 };
    });

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (locked || drag) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    hapticTap();
    setTouched(true);
    setDrag({ id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, aim: null });
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    setDrag({ ...drag, dx, dy, aim: binForDrag({ x: drag.x0, y: drag.y0 }, dx, dy, rects()) });
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag || e.pointerId !== drag.id) return;
    const bin = binForDrag({ x: drag.x0, y: drag.y0 }, e.clientX - drag.x0, e.clientY - drag.y0, rects());
    setDrag(null);
    if (bin != null) drop(bin, 'swipe');
  };

  const hot = design ? 0 : drag ? drag.aim : sel;
  const urgent = !design && clock.left <= 10;
  const cardTransform = fb
    ? fb.ok
      ? `translate(${fb.to.x}px, ${fb.to.y}px) scale(.3) rotate(${fb.to.x > 0 ? 10 : -10}deg)`
      : 'none'
    : drag
      ? `translate(${drag.dx}px, ${drag.dy}px) rotate(${Math.max(-18, Math.min(18, drag.dx / 10))}deg)`
      : 'none';
  const status = fb ? (fb.ok ? `✓ ${catLabel(game.categories[fb.bin])}` : `✗ ${catLabel(game.categories[fb.bin])}  ✓ ${catLabel(game.categories[fb.answer])}`) : '';

  return (
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
      <GameHUD score={`${st.correct}/${game.target}`} time={fmtClock(clock.left)} icon="leaf" extra={st.streak >= 2 ? `x${st.streak}` : undefined} urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', flex: '1 1 0', minHeight: 0, margin: '0 10px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div ref={stackRef} style={{ position: 'relative', flex: '1 1 0', minHeight: 174, maxHeight: 330, display: 'flex', justifyContent: 'center' }}>
          <div aria-hidden="true" style={{ position: 'absolute', top: 18, width: cardW, height: cardH, borderRadius: 26, background: '#E4EFE3', border: '3px solid #0E2419', transform: 'rotate(6deg)' }} />
          <div aria-hidden="true" style={{ position: 'absolute', top: 10, width: cardW, height: cardH, borderRadius: 26, background: '#F7F2E6', border: '3px solid #0E2419', transform: 'rotate(-4deg)' }} />
          <div
            key={`card-${fb ? st.index - 1 : st.index}`}
            role="img"
            aria-label={label(item)}
            data-testid="folk-card"
            data-state={fb ? (fb.ok ? 'right' : 'wrong') : 'ready'}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => setDrag(null)}
            style={{
              position: 'absolute',
              top: 0,
              width: cardW,
              height: cardH,
              borderRadius: 26,
              background: '#FFFDF8',
              color: '#1B3B2B',
              border: `3px solid ${fb && !fb.ok ? '#C8553D' : '#0E2419'}`,
              boxShadow: '0 8px 0 #0E2419',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: Math.round(cardH / 22),
              touchAction: 'none',
              userSelect: 'none',
              cursor: locked ? 'default' : drag ? 'grabbing' : 'grab',
              transform: cardTransform,
              opacity: fb?.ok ? 0 : 1,
              transition: drag ? 'none' : fb?.ok ? `transform ${OK_MS}ms ease-in, opacity ${OK_MS}ms ease-in` : 'transform .2s ease-out',
              animation: design ? 'swipe 1.8s ease-in 1s infinite' : fb && !fb.ok ? 'shake .4s ease-in-out' : touched ? 'pop .25s ease-out' : 'none',
            }}
          >
            {item.emoji ? (
              <span aria-hidden="true" style={{ height: Math.round(cardH * 0.5), display: 'flex', alignItems: 'center', fontSize: Math.round(cardH * 0.36), lineHeight: 1, pointerEvents: 'none', filter: 'drop-shadow(0 4px 0 rgba(14, 36, 25, 0.25))' }}>
                {item.emoji}
              </span>
            ) : (
              <img src={itemImage(item)} alt="" aria-hidden="true" draggable={false} style={{ width: Math.round(cardW * 0.74), height: Math.round(cardH * 0.5), objectFit: 'contain', pointerEvents: 'none' }} />
            )}
            <span style={{ fontWeight: 900, fontSize: cardH < 240 ? 22 : 26, lineHeight: 1.2, textAlign: 'center', padding: '0 10px' }}>{label(item)}</span>
          </div>
          {design || (!touched && st.index === 0) ? (
            <svg aria-hidden="true" width="80" height="120" viewBox="0 0 80 120" style={{ position: 'absolute', left: 30, top: Math.round(cardH * 0.7), animation: 'bob 1s ease-in-out infinite', pointerEvents: 'none' }}>
              <path d="M70 10 Q20 40 20 100" stroke="#E8C95A" strokeWidth="8" fill="none" strokeLinecap="round" strokeDasharray="14 10" />
              <path d="M6 86l14 20 16-18" stroke="#E8C95A" strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : null}
        </div>
        <div role="group" aria-label={t('g4folkswipe_swipe_to_a_group')} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '16px 14px' }}>
          {game.categories.map((c, i) => {
            const isHot = hot === i;
            const flash = fb ? (i === fb.bin ? (fb.ok ? 'ok' : 'bad') : !fb.ok && i === fb.answer ? 'ok' : null) : null;
            const border = flash === 'ok' ? '#2F7D4A' : flash === 'bad' ? '#C8553D' : isHot ? '#E8C95A' : '#0E2419';
            return (
              <button
                key={c}
                ref={(el) => {
                  binRefs.current[i] = el;
                }}
                type="button"
                onClick={() => drop(i, 'tap')}
                onFocus={(e) => e.currentTarget.matches(':focus-visible') && setSel(i)}
                onBlur={() => setSel((s) => (s === i ? null : s))}
                aria-keyshortcuts={String(i + 1)}
                style={{
                  // not positioned (as in the design): the card slides over the bins, the bin it aims at
                  // (animated → own layer) shows over the card
                  position: fb?.ok && i === fb.bin ? 'relative' : undefined,
                  width: '100%',
                  height: 'clamp(60px, 11dvh, 104px)',
                  boxSizing: 'border-box',
                  margin: 0,
                  padding: 0,
                  borderRadius: 20,
                  background: BIN_BG[c],
                  border: `3px solid ${border}`,
                  boxShadow: '0 5px 0 #0E2419',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  color: '#1B3B2B',
                  fontFamily: 'inherit',
                  animation: flash === 'bad' ? 'shake .4s ease-in-out' : flash === 'ok' ? 'beat .5s ease-in-out' : isHot ? 'beat .9s ease-in-out infinite' : 'none',
                }}
              >
                <span style={{ fontWeight: 900, fontSize: 18, textAlign: 'center', lineHeight: 1.15, padding: '0 4px' }}>{catLabel(c)}</span>
                {fb?.ok && i === fb.bin ? (
                  <span aria-hidden="true" style={{ position: 'absolute', top: 6, right: 10, fontWeight: 900, fontSize: 20, color: '#2F7D4A', animation: 'floatup .8s ease-out both' }}>
                    +1
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 13, color: '#CFE0D2' }}>{t('g4folkswipe_folk_wisdom_not_medical_advice')}</p>
        <span role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>
          {status}
        </span>
      </div>
      <div style={{ flexShrink: 0, padding: '10px 14px max(14px, env(safe-area-inset-bottom))', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 12h12M12 8l4 4-4 4M20 5v14" />
            </svg>
          </span>
          {t('g4folkswipe_swipe_to_a_group')}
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
