// Fallback for station 9 · จับคู่กล้วยไม้และเฟิน (design/screens/FBOrchidMatch.dc.html): memory pairs.
// Cards are buttons: tap / click, or Tab + Enter / Space; arrow keys move between cards.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import { DESIGN, columnsFor, configFor, deal, designState, flip, hide, isComplete, resultOf, type MatchState } from './logic';
import { faceImage } from './assets';

/** two different cards stay up this long */
const SHOW_MS = 900;
const END_DELAY_MS = 700;

export function FbOrchidMatchGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const pairs = design ? DESIGN.pairs : cfg.pairs;
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [st, setSt] = useState<MatchState>(() => (design ? designState() : deal(cfg, seed.current)));
  const stRef = useRef(st);
  const [cleared, setCleared] = useState(false);
  const ended = useRef(false);
  const alive = useRef(true);
  const digest = useRef(new EventDigest());
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);

  const finish = (timeUp: boolean) => {
    if (ended.current || !alive.current) return;
    ended.current = true;
    setCleared(true);
    p.onEnd(resultOf(cfg, stRef.current, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  const clock = useCountdown(cfg.seconds, !p.paused && !cleared, () => finish(true), design ? DESIGN.clock : undefined);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  const set = (s: MatchState) => {
    stRef.current = s;
    setSt(s);
  };

  const onCard = (i: number) => {
    if (design || p.paused || ended.current || cleared) return;
    digest.current.tap();
    const r = flip(stRef.current, i);
    if (r.outcome === 'ignored') return;
    if (hideTimer.current) clearTimeout(hideTimer.current);
    set(r.state);
    if (r.outcome === 'match') {
      hapticGood();
      playSound('good');
      digest.current.add('hits');
      if (isComplete(r.state, cfg)) {
        setCleared(true);
        playSound('win');
        setTimeout(() => finish(false), END_DELAY_MS);
      }
    } else if (r.outcome === 'mismatch') {
      hapticBad();
      digest.current.add('misses');
      hideTimer.current = setTimeout(() => alive.current && set(hide(stRef.current)), SHOW_MS);
    } else hapticTap();
  };

  const cols = columnsFor(st.cards.length);
  const onKey = (e: RKeyboardEvent, i: number) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    if (!d) return;
    e.preventDefault();
    const j = i + d;
    if (j >= 0 && j < st.cards.length) btns.current[j]?.focus();
  };

  const urgent = !design && clock.left <= 10;
  const label = (s: string) => (s === 'down' ? t('fborchidmatch_face_down_card') : s === 'done' ? t('fborchidmatch_matched') : t('fborchidmatch_open_card'));

  return (
    <div lang={{ th: 'th', en: 'en', zh: 'zh-Hans' }[p.lang] ?? 'th'} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <GameHUD score={`${st.pairsFound}/${pairs}`} time={fmtClock(clock.left)} extra={t('fborchidmatch_moves_n', { n: st.flips })} icon="flower" urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, background: 'rgba(247, 242, 230, 0.14)', color: '#F7F2E6', border: '3px solid #0E2419', fontWeight: 900, fontSize: 14 }}>
          {t('fborchidmatch_backup_game_station_9')}
        </span>
      </div>
      <div data-testid="match-grid" style={{ position: 'relative', flex: 1, minHeight: 0, margin: '0 12px', display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: '1fr', gap: 10, perspective: 600 }}>
        {st.cards.map((c, i) => {
          const up = c.state !== 'down';
          return (
            <button
              key={i}
              ref={(el) => {
                btns.current[i] = el;
              }}
              type="button"
              data-testid="match-card"
              data-state={c.state}
              aria-label={`${t('fborchidmatch_card_n', { n: i + 1 })} · ${label(c.state)}`}
              aria-disabled={c.state !== 'down' || undefined}
              onClick={() => onCard(i)}
              onKeyDown={(e) => onKey(e, i)}
              style={{
                position: 'relative',
                minWidth: 0,
                minHeight: 0,
                padding: 0,
                margin: 0,
                borderRadius: 20,
                border: `3px solid ${c.state === 'open' ? '#E8C95A' : '#0E2419'}`,
                background: c.state === 'down' ? '#2F7D4A' : c.state === 'done' ? '#BFE3B4' : '#FFFDF8',
                boxShadow: '0 5px 0 #0E2419',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation: c.state === 'open' ? 'flip .6s ease-in-out 1' : 'none',
                opacity: c.state === 'done' ? 0.6 : 1,
                cursor: c.state === 'down' ? 'pointer' : 'default',
                overflow: 'visible',
              }}
            >
              {up ? (
                <img src={faceImage(p.plant, c.face)} alt="" aria-hidden="true" draggable={false} style={{ width: '78%', height: '78%', objectFit: 'contain' }} />
              ) : (
                <img src={IMG.cardback} alt="" aria-hidden="true" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: 16 }} />
              )}
            </button>
          );
        })}
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {t('fborchidmatch_find_the_pairs')}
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
