// <GameHUD score time lives maxlives extra icon urgent> + pause button (design/screens/GameHUD.dc.html)
import { useTranslation } from 'react-i18next';

const ICONS = {
  star: 'M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z',
  bug: 'M12 6a4 4 0 0 1 4 4v5a4 4 0 0 1-8 0v-5a4 4 0 0 1 4-4zM12 6V3',
  drop: 'M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12z',
  leaf: 'M5 19C5 9 11 4 20 4c0 9-5 15-15 15z',
  flower: 'M12 8a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 2a3 3 0 0 1 0 6 3 3 0 0 1 0-6zM12 14a3 3 0 0 1 0 6 3 3 0 0 1 0-6zM6 8a3 3 0 0 1 0 6 3 3 0 0 1 0-6zM18 8a3 3 0 0 1 0 6 3 3 0 0 1 0-6z',
} as const;
export type HudIcon = keyof typeof ICONS;

export interface GameHUDProps {
  score: string | number;
  time: string;
  lives?: number;
  maxlives?: number;
  extra?: string;
  icon?: HudIcon;
  urgent?: boolean;
  onPause?: () => void;
  style?: React.CSSProperties;
}

/** seconds → "1:05" */
export const fmtClock = (s: number) => {
  const v = Math.max(0, Math.ceil(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

export function GameHUD({ score, time, lives = 0, maxlives = 0, extra, icon = 'star', urgent, onPause, style }: GameHUDProps) {
  const { t } = useTranslation();
  // design shows 3 hearts at 24px; easy modes with 4–5 lives shrink them so the timer keeps room for "0:59"
  const heart = maxlives > 3 ? 18 : 24;
  return (
    <div style={{ width: '100%', height: 76, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 8, padding: '14px 12px 10px', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", ...style }}>
      <button
        type="button"
        onClick={onPause}
        aria-label={t('common_pause')}
        style={{ width: 48, height: 48, flexShrink: 0, boxSizing: 'border-box', borderRadius: 14, border: '3px solid #0E2419', background: '#FFFDF8', boxShadow: '0 4px 0 #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="#1B3B2B" aria-hidden="true">
          <rect x="6" y="5" width="4" height="14" rx="1" />
          <rect x="14" y="5" width="4" height="14" rx="1" />
        </svg>
      </button>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 48, padding: '0 12px', borderRadius: 14, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', boxSizing: 'border-box', fontWeight: 900, fontSize: 21, whiteSpace: 'nowrap' }}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path d={ICONS[icon]} fill="#E8C95A" stroke="#1B3B2B" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        {score}
      </span>
      <span
        role="timer"
        style={{ flex: 1, minWidth: 74, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4, height: 48, borderRadius: 14, background: urgent ? '#C8553D' : '#2F7D4A', color: '#FFFFFF', border: '3px solid #0E2419', boxSizing: 'border-box', fontWeight: 900, fontSize: 21 }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true">
          <g>
            <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
            <animateTransform attributeName="transform" type="rotate" values={urgent ? '-12 12 12;12 12 12;-12 12 12' : '0 12 12;0 12 12'} dur=".5s" repeatCount="indefinite" />
          </g>
        </svg>
        {time}
      </span>
      {extra ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', height: 48, padding: '0 10px', borderRadius: 14, background: '#E8C95A', color: '#1B3B2B', border: '3px solid #0E2419', boxSizing: 'border-box', fontWeight: 900, fontSize: 16, whiteSpace: 'nowrap' }}>
          {extra}
        </span>
      ) : null}
      {maxlives > 0 ? (
        <span style={{ display: 'flex', gap: 1 }} aria-label={`${t('gamehud_lives_left')} ${lives} ${t('gamehud_of')} ${maxlives}`}>
          {Array.from({ length: maxlives }, (_, i) => (
            <svg key={i} width={heart} height={heart} viewBox="0 0 24 24" fill={i < lives ? '#E8546B' : '#3A5446'} stroke="#0E2419" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z" />
            </svg>
          ))}
        </span>
      ) : null}
    </div>
  );
}
