// DuelPick (design/screens/DuelPick.dc.html): the rival's card back once they locked, the pick countdown ring,
// the hand (used cards grey, the chosen one lifted), quick stickers and "ลงการ์ด!". Also the waiting variant
// (turn not open yet, e.g. right after the tiebreak intro): a card chosen now is played when the turn opens.
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DuelHandCard, DuelRulesView } from '@bcq/shared';
import { currentLang } from '@/i18n';
import { GameImage } from '@/components/GameImage';
import { buttonGreen, cream, forest, forestA, gold, goldDeep, goldPill, purple } from '@/theme/themeA';
import { CardBack, ELEMENT_BG, FONT, HitArea, PICK_STICKERS, Shine, TIER_FRAME_MINI, bigButton, fitClamp, cardImg, cardName, fmt, pageStyle } from './ui';

export interface PickTurn {
  no: number;
  sudden: boolean;
  /** local ms (server deadline − clock offset) */
  deadline: number | null;
  pickable: number[];
  youPicked: number | null;
  oppPicked: boolean;
}

export function PickView(p: {
  header: ReactNode;
  /** null = the turn is not open yet */
  turn: PickTurn | null;
  hand: DuelHandCard[];
  rules: DuelRulesView;
  sel: number | null;
  onSelect: (slot: number) => void;
  queued: number | null;
  onPlay: (slot: number) => void;
  now: number;
  stickerCooling: boolean;
  onSticker: (id: number) => void;
  /** the coming turn is a tiebreak (every card allowed) */
  suddenNext?: boolean;
}) {
  const { t } = useTranslation();
  const lang = currentLang();
  const { turn, hand, rules, now } = p;
  const total = rules.pick_seconds * 1000;
  const left = turn?.deadline != null ? Math.max(0, turn.deadline - now) : total;
  const secs = Math.ceil(left / 1000);
  // the ring empties over pick_seconds: start it where the server clock is (negative delay), once per turn
  const ringDelay = useMemo(() => (turn?.deadline != null ? -Math.max(0, total - (turn.deadline - Date.now())) / 1000 : 0), [turn?.no, turn?.deadline, total]);
  const sudden = turn ? turn.sudden : !!p.suddenNext;
  const allowed = turn ? turn.pickable : hand.map((c, i) => (sudden || !c.used ? i : -1)).filter((i) => i >= 0);
  const picked = turn ? turn.youPicked : p.queued;
  const lockedIn = picked != null;
  const chosen = lockedIn ? picked : p.sel;
  const canPlay = !lockedIn && chosen != null && allowed.includes(chosen);
  const line = turn?.oppPicked ? t('duelpick_rival_has_picked_time_out_random') : turn ? t('duel_live_rival_picking') : t('duel_live_get_ready');

  return (
    <div style={pageStyle('10px 14px 14px', 8)}>
      {p.header}
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 18, height: fitClamp(150, 24, 230) }}>
        {turn?.oppPicked ? (
          <CardBack w={130} h={182} style={{ height: '88%' }} inner={{ width: 'auto', height: '100%', aspectRatio: '130 / 182', transform: 'rotate(-4deg)', animation: 'bob 2s ease-in-out infinite', borderColor: purple }} />
        ) : (
          <div aria-hidden="true" style={{ height: '88%', aspectRatio: '130 / 182', borderRadius: 16, border: `4px dashed ${purple}` }} />
        )}
        <div role="timer" aria-label={t('duel_live_seconds_left', { s: secs })} style={{ position: 'relative', width: 120, height: 120 }}>
          <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="48" fill={cream} stroke={gold} strokeWidth="5" />
            <circle
              key={turn?.no ?? 0}
              cx="60"
              cy="60"
              r="48"
              fill="none"
              stroke={buttonGreen}
              strokeWidth="10"
              strokeDasharray="302"
              transform="rotate(-90 60 60)"
              style={turn?.deadline != null ? { animation: `ring ${rules.pick_seconds}s linear 1 forwards`, animationDelay: `${ringDelay}s` } : undefined}
            />
          </svg>
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 52, color: forest, animation: turn ? 'beat 1s ease-in-out infinite' : 'none' }}>
            {secs}
          </span>
        </div>
      </div>
      <p style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: cream }}>{line}</p>
      <div role="group" aria-label={t('duel_live_hand')} style={{ position: 'relative', height: 190, display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: 6 }}>
        {hand.map((c, i) => {
          const used = !allowed.includes(i);
          const on = chosen === i;
          const usable = !used && !lockedIn;
          const name = cardName(c, lang, t);
          return (
            <button
              key={i}
              type="button"
              disabled={!usable}
              aria-pressed={on}
              aria-label={`${t('duel_live_card_aria', { name, atk: fmt(c.atk) })}${used ? ` · ${t('duelpick_used')}` : ''}`}
              onClick={() => p.onSelect(i)}
              style={{
                position: 'relative',
                width: 72,
                height: on ? 150 : 124,
                borderRadius: 14,
                overflow: 'hidden',
                background: cream,
                color: forest,
                border: `4px solid ${on ? gold : TIER_FRAME_MINI[c.tier ?? 'none']}`,
                boxShadow: `0 6px 0 ${goldDeep}`,
                opacity: used ? 0.6 : 1,
                animation: on ? 'lift 1.2s ease-in-out infinite' : 'none',
                display: 'flex',
                flexDirection: 'column',
                padding: 0,
                boxSizing: 'content-box',
                fontFamily: FONT,
                cursor: usable ? 'pointer' : 'default',
              }}
            >
              <GameImage src={cardImg(c)} alt="" style={{ width: '100%', flex: 1, minHeight: 0, objectFit: 'cover' }} />
              <span style={{ height: 26, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 14, background: ELEMENT_BG[c.element ?? 'none'], color: cream }}>{fmt(c.atk)}</span>
              {used && (
                <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: forestA(0.72), color: cream, fontWeight: 900, fontSize: 14 }}>{t('duelpick_used')}</span>
              )}
            </button>
          );
        })}
      </div>
      <div role="group" aria-label={t('duelpick_stickers')} style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
        {PICK_STICKERS.filter(([id]) => rules.stickers.includes(id)).map(([id, key, label]) => (
          <button
            key={id}
            type="button"
            disabled={p.stickerCooling}
            onClick={() => p.onSticker(id)}
            style={{ position: 'relative', height: 48, padding: '0 16px', borderRadius: 999, ...goldPill, color: forest, fontFamily: FONT, fontWeight: 900, fontSize: 16, cursor: 'pointer', opacity: p.stickerCooling ? 0.6 : 1 }}
          >
            <HitArea />
            {key ? t(key) : label}
          </button>
        ))}
      </div>
      <button type="button" disabled={!canPlay} onClick={() => chosen != null && p.onPlay(chosen)} style={bigButton(canPlay)}>
        {canPlay && <Shine />}
        {lockedIn ? t('duel_live_waiting_rival') : t('duelpick_play_card')}
      </button>
    </div>
  );
}
