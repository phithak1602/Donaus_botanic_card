// DuelSuddenDeath (design/screens/DuelSuddenDeath.dc.html): 5 turns tied → tiebreak, any card of the deck.
// Shown from match:sudden_death until the tiebreak turn:start (then DuelPick); "เลือกการ์ด" opens the pick early.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DuelHandCard } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { cream, forest, forestA, gold, goldA, goldDeep, goldPill } from '@/theme/themeA';
import { Rays, ScoreHeader, Shine, TIER_FRAME_MINI, bigButton, cardImg, fmt, pageStyle } from './ui';

export function SuddenView(p: {
  oppAvatar: { init: string; score: number; name?: string };
  mine: { init: string; score: number; name?: string };
  scoreAria: string;
  center: ReactNode;
  score: { you: number; opponent: number };
  hand: DuelHandCard[];
  onPick: () => void;
}) {
  const { t } = useTranslation();
  const deck = p.hand.slice().sort((a, b) => b.atk - a.atk || a.slot - b.slot);
  return (
    <div style={pageStyle('14px 14px 26px', 10)}>
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 50% 35%, ${goldA(0.3)} 0%, ${forestA(0)} 70%)` }} />
      <Rays top={260} alpha={0.25} />
      <ScoreHeader opp={p.oppAvatar} mine={p.mine} scoreAria={p.scoreAria} center={p.center} scrim />
      <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <GameImage src={IMG.swords} alt="" aria-hidden="true" style={{ width: 120, height: 120, objectFit: 'contain', animation: 'clash 1s ease-in-out infinite' }} />
        <h1 style={{ margin: 0, fontWeight: 900, fontSize: 54, lineHeight: 1.1, textAlign: 'center', color: gold, textShadow: `0 3px 0 ${forest}, 3px 0 0 ${forest}, -3px 0 0 ${forest}, 0 -3px 0 ${forest}, 0 6px 0 ${forest}`, animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both' }}>
          {t('duelsuddendeath_tiebreaker')}
        </h1>
        <div style={{ display: 'flex', gap: 8, animation: 'rise .5s ease-out .4s both' }}>
          <span style={{ height: 46, padding: '0 16px', borderRadius: 999, ...goldPill, color: forest, display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 19 }}>
            {t('duel_live_tied', { a: p.score.you, b: p.score.opponent })}
          </span>
          <span style={{ height: 46, padding: '0 16px', borderRadius: 999, background: gold, color: forest, border: `3px solid ${cream}`, boxShadow: `0 3px 0 ${goldDeep}`, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 19 }}>
            {t('duelsuddendeath_any_card_allowed')}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, maxWidth: '100%', animation: 'rise .5s ease-out .6s both' }}>
          {deck.map((c, i) => (
            <div key={c.slot} style={{ flex: '0 1 64px', minWidth: 0, boxSizing: 'border-box', height: 92, borderRadius: 12, overflow: 'hidden', background: cream, border: `3px solid ${TIER_FRAME_MINI[c.tier ?? 'none']}`, boxShadow: `0 5px 0 ${goldDeep}`, display: 'flex', flexDirection: 'column', animation: `bob 2s ease-in-out ${(i * 0.15).toFixed(2)}s infinite` }}>
              <GameImage src={cardImg(c)} alt="" style={{ width: '100%', flex: 1, minHeight: 0, objectFit: 'cover' }} />
              <span style={{ height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 13, background: cream, color: forest }}>{fmt(c.atk)}</span>
            </div>
          ))}
        </div>
      </div>
      <button type="button" onClick={p.onPick} style={bigButton(true)}>
        <Shine />
        {t('duelsuddendeath_pick_a_card')}
      </button>
    </div>
  );
}
