// DuelReveal (design/screens/DuelReveal.dc.html): both cards locked by the server, 3-2-1 until turn:reveal.
// The flips / shakes / lightning are CSS animations, so "reduce motion" leaves two still card backs.
// The design's "ดูผลตา ▶" link is a prototype shortcut (the reveal comes from the server); its slot holds the
// "a random card was played for you" note.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { CardBack, pageStyle } from './ui';
import { cream, forest, gold, goldDeep, goldPill } from '@/theme/themeA';

const CARD_H = 'clamp(120px, 20dvh, 210px)';
const RING = 'clamp(112px, 17dvh, 150px)';

export function RevealView({ header, revealAt, youRandom, now }: { header: ReactNode; revealAt: number | null; youRandom: boolean; now: number }) {
  const { t } = useTranslation();
  const n = revealAt != null ? Math.max(1, Math.ceil((revealAt - now) / 1000)) : 3;
  return (
    <div style={pageStyle('10px 14px 14px', 8)}>
      <GameImage src={IMG.bolt} alt="" aria-hidden="true" style={{ position: 'absolute', left: 95, top: 220, width: 200, height: 300, objectFit: 'contain', opacity: 0, animation: 'flash 1s linear infinite' }} />
      {header}
      <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, perspective: 800 }}>
        <CardBack w={150} h={210} style={{ animation: 'shake .4s ease-in-out infinite' }} inner={{ width: 'auto', height: CARD_H, aspectRatio: '150 / 210', animation: 'flip__DuelReveal 1s ease-in-out infinite', borderColor: cream }} />
        <div style={{ position: 'relative', width: RING, height: RING, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `6px solid ${gold}`, animation: 'ping 1s ease-out infinite' }} />
          <span role="timer" aria-live="polite" style={{ position: 'absolute', inset: 5, borderRadius: '50%', boxSizing: 'border-box', background: gold, border: `5px solid ${cream}`, boxShadow: `0 8px 0 ${goldDeep}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 'clamp(56px, 10dvh, 88px)', color: forest, animation: 'beat 1s ease-in-out infinite' }}>
            {n}
          </span>
        </div>
        <CardBack w={150} h={210} style={{ animation: 'shake .4s ease-in-out .2s infinite' }} inner={{ width: 'auto', height: CARD_H, aspectRatio: '150 / 210', animation: 'flip__DuelReveal 1s ease-in-out .5s infinite', borderColor: gold }} />
      </div>
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', gap: 8 }}>
        <span style={{ height: 42, padding: '0 14px', borderRadius: 999, ...goldPill, color: forest, display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 900, fontSize: 16 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={forest} strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
            <path d="M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5z" />
          </svg>
          {t('duelreveal_cards_locked')}
        </span>
      </div>
      <p data-reveal-note="" style={{ position: 'relative', margin: 0, minHeight: 24, textAlign: 'center', fontWeight: 900, fontSize: 16, color: cream }}>
        {youRandom ? t('duel_live_you_random') : ''}
      </p>
    </div>
  );
}
