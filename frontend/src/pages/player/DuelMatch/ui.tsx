// Pieces shared by the live duel pages (DuelRoom, DuelMatching, DuelMatch states, DuelOutcome): the dark page
// frame, the score header (rival left, me right), mini hand cards, colours from the design files.
import { useEffect, useState, type CSSProperties, type FocusEvent, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { DUEL_BOTS, type DuelCardView, type DuelOpponentView, type Element, type Lang, type Tier } from '@bcq/shared';
import { IMG, cardArt } from '@/assets/manifest';
import { VISUAL_MODE } from '@/app/env';
import { GameImage } from '@/components/GameImage';
import { buttonGreen, cream, creamA, forest, forestA, forestGround, gold, goldA, goldDeep, goldPill, goldRim, goldRimInner, habitatDry, habitatNone, habitatWater, lime, purple, tierHeritage, tierRare, tierSeedling } from '@/theme/themeA';

const VH = typeof CSS !== 'undefined' && CSS.supports('height', '1dvh') ? 'dvh' : 'vh';
export const fitClamp = (min: number, vh: number, max: number) => `clamp(${min}px, ${vh}${VH}, ${max}px)`;

export const FONT = "Prompt, 'Noto Sans SC', sans-serif";
export const INK = forest;

/** the design frame of every duel screen (390 wide, dark green) */
export const pageStyle = (padding: string, gap: number, extra?: CSSProperties): CSSProperties => ({
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  ...forestGround,
  fontFamily: FONT,
  color: cream,
  display: 'flex',
  flexDirection: 'column',
  position: 'relative',
  overflow: 'hidden',
  padding,
  gap,
  ...extra,
});

/** habitat colour of the ATK strip (DuelPick.dc.html EL) */
export const ELEMENT_BG: Record<Element | 'none', string> = { forest: buttonGreen, water: habitatWater, dry: habitatDry, none: habitatNone };
export const ELEMENT_KEY: Record<Element, string> = { forest: 'duelpick_forest', water: 'common_water', dry: 'common_dry' };
/** hand-card frame per tier (DuelPick / DuelSuddenDeath samples) */
export const TIER_FRAME_MINI: Record<Tier | 'none', string> = {
  seedling: tierSeedling,
  common: lime,
  rare: tierRare,
  epic: gold,
  legend: purple,
  heritage: tierHeritage,
  none: tierSeedling,
};

/** quick stickers of DuelPick (labels duelpick_*) → the sticker ids of DuelArena (duelarena_st1..6) */
export const PICK_STICKERS: [id: number, key: string | null, label?: string][] = [
  [3, 'duelpick_go_go'],
  [2, 'duelpick_wow'],
  [5, 'duelpick_thanks'],
  [4, null, '555'],
];

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export function cardName(c: DuelCardView | null | undefined, lang: Lang, t: TFunction): string {
  if (!c) return '—';
  if (c.seedling || !c.name) return t('common_seedling_loan');
  return c.name[lang] || c.name.th || c.name.en || '—';
}

export const cardImg = (c: DuelCardView | null | undefined) => (!c || c.seedling ? IMG.pot : cardArt(c.art));

export function opponentName(o: Pick<DuelOpponentView, 'nickname' | 'is_bot' | 'bot_level'> | null | undefined, t: TFunction): string {
  if (!o) return '?';
  if (o.is_bot && o.bot_level) return t(DUEL_BOTS[o.bot_level].name_key);
  return o.nickname ?? t('duel_live_hidden_name');
}

/** Short name for an avatar circle: the first word of the nickname (Thai has no spaces: Intl.Segmenter). */
export function shortName(name: string | null | undefined): string {
  const n = (name ?? '').trim().replace(/^น้อง/, '');
  if (!n) return '?';
  try {
    const Seg = (Intl as any).Segmenter;
    if (Seg) {
      for (const s of new Seg(undefined, { granularity: 'word' }).segment(n)) if (s.isWordLike) return Array.from(s.segment as string).slice(0, 3).join('');
    }
  } catch {
    /* no Segmenter */
  }
  return Array.from(n).slice(0, 2).join('');
}

/** Date.now() that re-renders every `ms` (no ticking in visual tests, so countdowns stay at the design value) */
export function useNow(ms = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (VISUAL_MODE) return;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return VISUAL_MODE ? Date.now() : now;
}

const LIGHT_AVATAR = new Set<string>([purple, gold, lime, cream]);

export function Avatar({ label, bg, size = 44, fontSize = 15, border = 3 }: { label: string; bg: string; size?: number; fontSize?: number; border?: number }) {
  return (
    <span aria-hidden="true" style={{ width: size, height: size, borderRadius: '50%', background: bg, color: LIGHT_AVATAR.has(bg) ? forest : cream, border: `${border}px solid ${cream}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize, flexShrink: 0, overflow: 'hidden', whiteSpace: 'nowrap' }}>
      {label}
    </span>
  );
}

type ScoreSide = { init: string; score: number; name?: string };

const scoreShadow = `0 2px 0 ${forest}, 1px 0 0 ${forest}, -1px 0 0 ${forest}`;

const sideCaption: CSSProperties = { textShadow: `0 1px 0 ${forest}`, maxWidth: 104, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 800, fontSize: 14, lineHeight: 1.6, color: cream };

/** rival avatar + score · centre · my score + avatar (DuelPick / DuelReveal / DuelArena / DuelSuddenDeath) */
export function ScoreHeader({ opp, mine, center, scoreAria, scrim }: { opp: ScoreSide; mine: ScoreSide; center: ReactNode; scoreAria: string; scrim?: boolean }) {
  const scrimStyle: CSSProperties = scrim ? { background: forestA(0.6), borderRadius: 18, padding: '2px 8px' } : {};
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <span className="sr-only">{scoreAria}</span>
      <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', ...scrimStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Avatar label={opp.init} bg={purple} size={46} fontSize={19} />
          <span style={{ fontWeight: 900, fontSize: 32, lineHeight: 1.3, textShadow: scoreShadow }}>{opp.score}</span>
        </div>
        {opp.name && <span style={sideCaption}>{opp.name}</span>}
      </div>
      {center}
      <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', ...scrimStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 900, fontSize: 32, lineHeight: 1.3, color: gold, textShadow: scoreShadow }}>{mine.score}</span>
          <Avatar label={mine.init} bg={gold} size={46} fontSize={19} />
        </div>
        {mine.name && <span style={sideCaption}>{mine.name}</span>}
      </div>
    </div>
  );
}

/** face-down card (cardback art) */
export function CardBack({ w, h, style, inner, rim }: { w: number; h: number; style?: CSSProperties; inner?: CSSProperties; rim?: boolean }) {
  if (rim) {
    return (
      <div style={{ ...goldRim(16), width: w, height: h, ...style, ...inner }}>
        <div style={{ ...goldRimInner(16), position: 'relative', width: '100%', height: '100%', background: forest }}>
          <GameImage src={IMG.cardback} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
      </div>
    );
  }
  return (
    <div style={style}>
      <div style={{ width: w, height: h, borderRadius: 16, position: 'relative', overflow: 'hidden', background: forest, border: `4px solid ${gold}`, boxShadow: `0 6px 0 ${goldDeep}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...inner }}>
        <GameImage src={IMG.cardback} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    </div>
  );
}

/** the big green pulsing button with the shine (DuelPick "ลงการ์ด!", DuelSuddenDeath, DuelRoom) */
export const bigButton = (enabled: boolean, h = 68, fontSize = 26): CSSProperties => ({
  position: 'relative',
  overflow: 'hidden',
  marginTop: 'auto',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  height: h,
  borderRadius: 22,
  background: buttonGreen,
  border: `3px solid ${gold}`,
  boxShadow: `0 6px 0 ${forest}`,
  color: cream,
  fontFamily: FONT,
  fontWeight: 900,
  fontSize,
  animation: enabled ? 'pulse 1.6s ease-in-out infinite' : 'none',
  opacity: enabled ? 1 : 0.6,
  cursor: enabled ? 'pointer' : 'default',
  padding: 0,
  boxSizing: 'content-box',
});

/** a 48-px-tall invisible hit area inside a smaller design button (the button needs position: relative) */
export function HitArea() {
  return <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 54, marginTop: -27 }} />;
}

export function Shine({ dur = '2.6s' }: { dur?: string }) {
  return <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%', background: `linear-gradient(105deg, transparent, ${creamA(0.22)}, transparent)`, animation: `shine ${dur} ease-in-out infinite` }} />;
}

/** spinning gold rays behind a scene */
export function Rays({ top, alpha }: { top: number; alpha: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: '50%',
        top,
        width: 760,
        height: 760,
        margin: '-380px 0 0 -380px',
        borderRadius: '50%',
        background: `repeating-conic-gradient(${goldA(alpha)} 0 8deg, ${goldA(0)} 8deg 20deg)`,
        WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
        maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
        animation: 'spin 22s linear infinite',
      }}
    />
  );
}

/** back arrow tile (DuelRoom / DuelMatching header) */
export function BackTile({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} style={{ width: 48, height: 48, flexShrink: 0, borderRadius: 16, ...goldPill, display: 'flex', alignItems: 'center', justifyContent: 'center', color: forest, padding: 0, cursor: 'pointer' }}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  );
}

/** mm:ss */
export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function focusRingOnCream(e: FocusEvent<HTMLElement>) {
  if (e.currentTarget.matches(':focus-visible')) {
    e.currentTarget.style.outline = `3px solid ${buttonGreen}`;
    e.currentTarget.style.outlineOffset = '2px';
  }
}

export function clearFocusRing(e: FocusEvent<HTMLElement>) {
  e.currentTarget.style.outline = '';
  e.currentTarget.style.outlineOffset = '';
}
