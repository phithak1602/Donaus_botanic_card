// <StatusScreen> from design/screens/StatusScreen.dc.html — used by every Err* page, PayFailed and ShopError.
import { useEffect } from 'react';
import { Link } from 'react-router';
import { playSound } from '@/games/_shared/sound';
import { useTranslation } from 'react-i18next';
import { IMG, mascotSrc, type MascotId } from '@/assets/manifest';
import { GameImage } from './GameImage';
import { currentLang } from '@/i18n';
import { LANG_TAG } from '@/i18n';

export type StatusIcon = 'qr' | 'replay' | 'clock' | 'wifi' | 'closed' | 'card';
export type StatusTone = 'warn' | 'err' | 'info';

const ICON_IMG: Record<StatusIcon, string> = {
  qr: IMG.st_qr,
  replay: IMG.st_replay,
  clock: IMG.st_clock,
  wifi: IMG.st_offline,
  closed: IMG.st_closed,
  card: IMG.st_card,
};
const TONES: Record<StatusTone, string> = { warn: '#E8C95A', err: '#E8A08F', info: '#BFE3B4' };

let rays = '';
for (let i = 0; i < 18; i++) {
  const a = (i * 20 * Math.PI) / 180;
  const b = a + (8 * Math.PI) / 180;
  rays += `M0 0L${(380 * Math.cos(a)).toFixed(0)} ${(380 * Math.sin(a)).toFixed(0)}L${(380 * Math.cos(b)).toFixed(0)} ${(380 * Math.sin(b)).toFixed(0)}Z`;
}

export interface StatusScreenProps {
  heading?: string;
  sub?: string;
  icon?: StatusIcon;
  tone?: StatusTone;
  mascot?: MascotId;
  primary?: string;
  primaryHref?: string;
  onPrimary?: () => void;
  secondary?: string;
  secondaryHref?: string;
  onSecondary?: () => void;
  children?: React.ReactNode;
}

const btnBase: React.CSSProperties = {
  position: 'relative',
  alignSelf: 'stretch',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  border: '3px solid #0E2419',
  textDecoration: 'none',
  fontWeight: 900,
  fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
  // the design uses <a>: keep its content-box sizing and no padding when we render a <button>
  boxSizing: 'content-box',
  padding: 0,
};
const primaryStyle: React.CSSProperties = { ...btnBase, height: 68, borderRadius: 22, background: '#2F7D4A', boxShadow: '0 7px 0 #0E2419', color: '#FFFFFF', fontSize: 24 };
const secondaryStyle: React.CSSProperties = { ...btnBase, height: 56, borderRadius: 20, background: '#FFFDF8', boxShadow: '0 6px 0 #0E2419', color: '#1B3B2B', fontSize: 19 };

export function StatusScreen(p: StatusScreenProps) {
  // a short low sound when something went wrong (not for the friendly "info" screens)
  const sad = (p.tone ?? 'warn') !== 'info';
  useEffect(() => {
    if (sad) playSound('error');
  }, [sad]);
  const { t } = useTranslation();
  const tone = TONES[p.tone ?? 'warn'];
  const primary = p.primary || t('common_try_again');
  return (
    <div
      lang={LANG_TAG[currentLang()]}
      style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px 18px 26px', gap: 16, position: 'relative', overflow: 'hidden' }}
    >
      <svg aria-hidden="true" width="760" height="760" viewBox="-380 -380 760 760" style={{ position: 'absolute', left: -185, top: -150, opacity: 0.25 }}>
        <g>
          <animateTransform attributeName="transform" type="rotate" values="0;360" dur="30s" repeatCount="indefinite" />
          <path d={rays} fill={tone} />
        </g>
      </svg>
      <div style={{ position: 'relative', width: 168, height: 168, borderRadius: '50%', background: tone, border: '5px solid #0E2419', boxShadow: '0 8px 0 #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <GameImage src={ICON_IMG[p.icon ?? 'qr']} alt="" aria-hidden="true" style={{ width: 130, height: 130, objectFit: 'contain' }} />
      </div>
      <h1 style={{ position: 'relative', margin: '6px 0 0', fontWeight: 900, fontSize: 36, lineHeight: 1.15, textAlign: 'center', color: '#FFFDF8', textShadow: '0 3px 0 #0E2419, 3px 0 0 #0E2419, -3px 0 0 #0E2419, 0 -3px 0 #0E2419, 0 6px 0 #000' }}>
        {p.heading || t('statusscreen_something_went_wrong')}
      </h1>
      <p style={{ position: 'relative', margin: 0, fontWeight: 800, fontSize: 20, lineHeight: 1.35, textAlign: 'center', color: '#CFE0D2' }}>{p.sub ?? ''}</p>
      {p.children}
      <svg width="200" height="190" viewBox="0 0 200 190" aria-hidden="true" style={{ position: 'relative', marginTop: 'auto' }}>
        <image href={mascotSrc(p.mascot ?? 'pruk')} x="0" y="0" width="200" height="190" preserveAspectRatio="xMidYMax meet">
          <animateTransform attributeName="transform" type="translate" values="0 0;0 -8;0 0" dur="2.4s" repeatCount="indefinite" />
        </image>
      </svg>
      {p.onPrimary ? (
        <button type="button" onClick={p.onPrimary} style={primaryStyle}>
          {primary}
        </button>
      ) : (
        <Link to={p.primaryHref ?? '/map'} style={primaryStyle}>
          {primary}
        </Link>
      )}
      {p.secondary ? (
        p.onSecondary ? (
          <button type="button" onClick={p.onSecondary} style={secondaryStyle}>
            {p.secondary}
          </button>
        ) : (
          <Link to={p.secondaryHref ?? '/map'} style={secondaryStyle}>
            {p.secondary}
          </Link>
        )
      ) : null}
    </div>
  );
}
