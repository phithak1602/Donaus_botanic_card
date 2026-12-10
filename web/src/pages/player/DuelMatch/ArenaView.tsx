// DuelArena (design/screens/DuelArena.dc.html): one turn's result — both cards (owner's PlantCard template),
// ATK after the habitat bonus (+bonus_pct %, "ป่า ชนะ น้ำ"), the 5-turn result bar, and the bottom bar: stickers,
// the card for the next turn (tap to change) and "ลง!" (plays it as soon as the next turn opens).
// The design's "ต้นแบบ: จบ ชนะ / จบ แพ้ / เสมอครบ 5 ตา" chips are not built (docs/11 A: match:end /
// match:sudden_death do that); their slot shows when the next turn starts.
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DuelOutcome, DuelRulesView, DuelTurnSide, Element, Lang, TurnRevealEvent } from '@bcq/shared';
import { PlantCard } from '@/components/PlantCard';
import { GameImage } from '@/components/GameImage';
import { cardArt, IMG } from '@/assets/manifest';
import { ELEMENT_KEY, FONT, INK, cardImg, cardName, fmt, pageStyle } from './ui';

const LABEL_ON_DARK: Record<Element | 'none', string> = { forest: '#BFE3B4', water: '#B9D9EA', dry: '#F2C2B5', none: '#CFE0D2' };
const BAR: Record<DuelOutcome, string> = { win: '#6FBF73', lose: '#C8553D', draw: '#A9B8AE' };
const RESULT_WORD: Record<DuelOutcome, string> = { win: 'duel_live_r_win', lose: 'duel_live_r_lose', draw: 'duel_live_r_draw' };

function Side({ side, lang, w }: { side: DuelTurnSide; lang: Lang; w: number }) {
  const { t } = useTranslation();
  const c = side.card;
  if (!c) {
    return (
      <div style={{ width: w, height: w * 1.4, boxSizing: 'border-box', borderRadius: 13, border: '4px dashed #CFE0D2', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontWeight: 900, fontSize: 16, color: '#CFE0D2', padding: 10 }}>
        {t('duel_live_missed')}
      </div>
    );
  }
  return (
    <PlantCard
      width={w}
      cardName={cardName(c, lang, t)}
      sci={c.sci ?? undefined}
      tier={c.tier ?? 'seedling'}
      atk={c.atk}
      no={c.no ?? undefined}
      art={c.seedling ? IMG.pot : cardArt(c.art)}
      element={c.element}
      effects={false}
    />
  );
}

export function ArenaView(p: {
  header: ReactNode;
  reveal: TurnRevealEvent;
  rules: DuelRulesView;
  lang: Lang;
  nextSlot: number | null;
  onNext: (slot: number) => void;
  queued: number | null;
  onPlay: (slot: number) => void;
  /** local ms when the next turn starts */
  nextAt: number | null;
  now: number;
  stickerCooling: boolean;
  onSticker: (id: number) => void;
}) {
  const { t } = useTranslation();
  const { reveal: r, rules, lang } = p;
  const [menu, setMenu] = useState(false);
  const result = r.result;
  const youWin = result === 'win';
  const oppWin = result === 'lose';

  const elName = (s: DuelTurnSide) => (s.forfeit || !s.card ? t('duel_live_missed') : s.card.element ? t(ELEMENT_KEY[s.card.element]) : t('duel_live_no_element'));
  const boxLabel = (s: DuelTurnSide, o: DuelTurnSide) => (s.bonus && s.card?.element && o.card?.element ? t('duel_live_beats', { a: t(ELEMENT_KEY[s.card.element]), b: t(ELEMENT_KEY[o.card.element]) }) : elName(s));

  // 5-turn bar (more when tiebreaks were played): this turn gold, played ones by result, the rest empty
  const count = Math.max(rules.turns, r.history.length);
  const bars = Array.from({ length: count }, (_, i) => r.history[i]);
  const barsAria = t('duel_live_turns_aria', { list: r.history.map((h) => t(RESULT_WORD[h.result])).join(' ') });

  // the card for the next turn
  const left = r.hand.filter((c) => !c.used);
  const candidates = (left.length ? left : r.hand).map((c) => c.slot);
  const next = p.nextSlot != null && candidates.includes(p.nextSlot) ? p.nextSlot : candidates[0] ?? null;
  const nextCard = next != null ? r.hand.find((c) => c.slot === next) ?? null : null;
  const canQueue = !r.match_over && nextCard != null;
  const isQueued = p.queued != null && p.queued === next;
  const cycle = () => {
    if (!candidates.length || next == null) return;
    p.onNext(candidates[(candidates.indexOf(next) + 1) % candidates.length]);
  };
  const secs = p.nextAt != null ? Math.max(0, Math.ceil((p.nextAt - p.now) / 1000)) : null;

  const box = (s: DuelTurnSide, o: DuelTurnSide, win: boolean) => (
    <div
      style={
        win
          ? { position: 'relative', background: '#E8C95A', color: '#1B3B2B', border: `3px solid ${INK}`, borderRadius: 18, padding: 8, animation: 'pop .5s cubic-bezier(.3, 1.6, .5, 1) 1.1s both' }
          : { position: 'relative', background: 'rgba(247, 242, 230, 0.12)', border: `3px solid ${INK}`, borderRadius: 18, padding: 8 }
      }
    >
      {s.bonus && (
        <span style={{ position: 'absolute', right: -10, top: -14, background: '#C8553D', color: '#FFFFFF', border: `3px solid ${INK}`, borderRadius: 999, padding: '2px 10px', fontWeight: 900, fontSize: 15, animation: 'beat__DuelArena 1s ease-in-out 1.5s infinite' }}>
          +{rules.bonus_pct}%
        </span>
      )}
      <div style={{ fontWeight: 900, fontSize: 30, lineHeight: 1.1 }}>{fmt(s.atk_final)}</div>
      <div style={{ fontWeight: 800, fontSize: 14, color: win ? undefined : LABEL_ON_DARK[s.card?.element ?? 'none'] }}>{boxLabel(s, o)}</div>
    </div>
  );

  const title = youWin ? t('duelarena_you_won_this_turn') : oppWin ? t('duel_live_turn_lost') : t('duel_live_turn_draw');

  return (
    <div style={pageStyle('14px 14px 22px', 12)}>
      <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '50%', background: '#3A2420', clipPath: 'polygon(0 0, 100% 0, 100% 70%, 0 100%)' }} />
      {p.header}
      <div role="img" aria-label={barsAria} style={{ position: 'relative', display: 'flex', justifyContent: 'center', gap: 6 }}>
        {bars.map((h, i) => {
          const current = h && h.no === r.no;
          return (
            <span
              key={i}
              style={{ width: count > 5 ? Math.max(24, Math.floor(256 / count)) : 46, height: 12, borderRadius: 999, background: current ? '#E8C95A' : h ? BAR[h.result] : '#3A5446', border: `2px solid ${INK}`, animation: current ? 'beat 1s ease-in-out infinite' : undefined }}
            />
          );
        })}
      </div>
      <div style={{ position: 'relative', height: 250, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4 }}>
        <div style={{ animation: 'inleft .7s cubic-bezier(.2, .9, .3, 1) both' }}>
          <div style={oppWin ? { width: 150, height: 210, borderRadius: 13, animation: 'glow__DuelArena 1.4s ease-in-out 1s infinite' } : { width: 150, height: 210, overflow: 'visible', animation: youWin ? 'hit .5s ease-in-out .9s both' : undefined }}>
            <div style={{ opacity: youWin ? 0.85 : 1 }}>
              <Side side={r.opponent} lang={lang} w={150} />
            </div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: '50%', top: '50%', width: 70, height: 70, margin: '-35px 0 0 -35px', zIndex: 2 }}>
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#E8C95A', animation: 'boom 1s ease-out .7s both' }} />
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#E8C95A', border: `4px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 26, color: '#1B3B2B', animation: 'vs 1s ease-in-out infinite' }}>
            VS
          </span>
        </div>
        <div style={{ animation: 'inright .7s cubic-bezier(.2, .9, .3, 1) .1s both' }}>
          <div style={youWin ? { width: 150, height: 210, borderRadius: 13, animation: 'glow__DuelArena 1.4s ease-in-out 1s infinite' } : { width: 150, height: 210, overflow: 'visible', animation: oppWin ? 'hit .5s ease-in-out .9s both' : undefined }}>
            <div style={{ opacity: oppWin ? 0.85 : 1 }}>
              <Side side={r.you} lang={lang} w={150} />
            </div>
          </div>
        </div>
      </div>
      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, textAlign: 'center' }}>
        {box(r.opponent, r.you, oppWin)}
        {box(r.you, r.opponent, youWin)}
      </div>
      <div
        role="status"
        style={{
          position: 'relative',
          textAlign: 'center',
          fontWeight: 900,
          fontSize: 34,
          color: youWin ? '#E8C95A' : oppWin ? '#E8A08F' : '#FFFDF8',
          textShadow: '0 3px 0 #0E2419, 2px 0 0 #0E2419, -2px 0 0 #0E2419, 0 6px 0 #000',
          animation: 'pop .6s cubic-bezier(.3, 1.6, .5, 1) 1.3s both',
        }}
      >
        {title}
      </div>

      <div style={{ position: 'relative', marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(247, 242, 230, 0.1)', border: `3px solid ${INK}`, borderRadius: 20, padding: 10 }}>
        <button
          type="button"
          onClick={() => setMenu((m) => !m)}
          aria-expanded={menu}
          aria-label={t('duelarena_stickers')}
          style={{ width: 48, height: 60, flexShrink: 0, borderRadius: 14, border: `3px solid ${INK}`, background: '#E8C95A', fontSize: 26, lineHeight: 1, cursor: 'pointer' }}
        >
          💬
        </button>
        <button
          type="button"
          disabled={!canQueue}
          onClick={cycle}
          aria-label={nextCard ? t('duel_live_next_card', { name: cardName(nextCard, lang, t), atk: fmt(nextCard.atk) }) : t('duel_live_match_over')}
          style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, height: 60, padding: 4, borderRadius: 14, border: '3px solid #E8C95A', background: '#FFFDF8', color: '#1B3B2B', fontFamily: FONT, boxShadow: `0 4px 0 ${INK}`, cursor: canQueue ? 'pointer' : 'default', minWidth: 0, opacity: canQueue ? 1 : 0.6 }}
        >
          {nextCard && <GameImage src={cardImg(nextCard)} alt="" style={{ width: 46, height: 46, objectFit: 'cover', borderRadius: 10 }} />}
          <span style={{ fontWeight: 900, fontSize: 19 }}>{nextCard ? fmt(nextCard.atk) : ''}</span>
        </button>
        <button
          type="button"
          disabled={!canQueue}
          aria-pressed={isQueued}
          onClick={() => next != null && p.onPlay(next)}
          style={{ height: 60, padding: '0 14px', borderRadius: 14, background: isQueued ? '#2F7D4A' : '#C8553D', border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}`, color: '#FFFFFF', display: 'inline-flex', alignItems: 'center', fontFamily: FONT, fontWeight: 900, fontSize: 18, boxSizing: 'content-box', cursor: canQueue ? 'pointer' : 'default', opacity: canQueue ? 1 : 0.6 }}
        >
          {isQueued ? t('duel_live_queued') : t('duelarena_play')}
        </button>
      </div>
      <div data-arena-status="" style={{ position: 'relative', minHeight: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 16, color: '#CFE0D2' }}>
        {r.match_over ? t('duel_live_match_over') : secs != null ? t('duel_live_next_in', { s: secs }) : ''}
      </div>

      {menu && (
        <div role="menu" aria-label={t('duelarena_stickers')} style={{ position: 'absolute', left: 14, right: 14, bottom: 150, padding: 10, borderRadius: 22, background: '#FFFDF8', border: `3px solid ${INK}`, boxShadow: `0 6px 0 ${INK}`, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, animation: 'rise .25s ease-out both', zIndex: 5 }}>
          {rules.stickers.map((id) => (
            <button
              key={id}
              type="button"
              role="menuitem"
              disabled={p.stickerCooling}
              onClick={() => {
                setMenu(false);
                p.onSticker(id);
              }}
              style={{ height: 56, borderRadius: 16, border: '2px solid #1B3B2B', background: '#F7F2E6', color: '#1B3B2B', fontFamily: FONT, fontWeight: 900, fontSize: 15, cursor: 'pointer', opacity: p.stickerCooling ? 0.6 : 1 }}
            >
              {t(`duelarena_st${id}`)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
