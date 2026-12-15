// Overlay on top of a running game (design/screens/GamePause.dc.html). reason="walking" = GamePauseWalk.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IMG } from '@/assets/manifest';
import { getPrefs, savePrefs } from '@/app/prefs';
import { buttonGreen, cream, forest, forestGround, gold, goldDeep, goldRim, goldRimInner, lineOnCream, mutedOnCream, primaryButton, saleRed, secondaryButton } from '@/theme/themeA';

export interface GamePauseProps {
  reason?: 'walking';
  onResume(): void;
  onRestart?(): void;
  onQuit(): void;
}

const toggle: React.CSSProperties = { height: 64, borderRadius: 18, borderWidth: 3, borderStyle: 'solid', fontWeight: 800, fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: 'inherit', boxSizing: 'border-box' };
const toggleOn: React.CSSProperties = { background: buttonGreen, borderColor: gold, color: cream };
const toggleOff: React.CSSProperties = { background: cream, borderColor: lineOnCream, color: mutedOnCream };

export function GamePause({ reason, onResume, onRestart, onQuit }: GamePauseProps) {
  const { t } = useTranslation();
  const walking = reason === 'walking';
  const [prefs, setPrefs] = useState(getPrefs());
  const flip = (k: 'sound' | 'vibration') => setPrefs(savePrefs({ [k]: !prefs[k] }));
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="gp-h" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 480, minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: cream, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: `url(${IMG.bg_orchid_house}) center/cover`, filter: 'blur(6px) brightness(.45)' }} />
        <div style={{ position: 'relative', margin: 'auto 20px', ...goldRim(32), animation: 'pop .45s cubic-bezier(.3,1.6,.5,1) both' }}>
          <div style={{ ...goldRimInner(32), background: cream, color: forest, padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <span style={{ width: 84, height: 84, borderRadius: '50%', background: gold, border: `4px solid ${goldDeep}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="34" height="34" viewBox="0 0 24 24" fill={forest} aria-hidden="true">
                  <rect x="6" y="5" width="4" height="14" rx="1" />
                  <rect x="14" y="5" width="4" height="14" rx="1" />
                </svg>
              </span>
            </div>
            {walking ? <img src={IMG.mascot_bua} alt="" style={{ display: 'block', margin: '0 auto', height: 110, objectFit: 'contain', animation: 'bob 2.4s ease-in-out infinite' }} /> : null}
            <h1 id="gp-h" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 36 }}>
              {t(walking ? 'gamepause_walking' : 'gamepause_paused')}
            </h1>
            {walking ? <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 18 }}>{t('gamepause_walking_sub')}</p> : null}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button type="button" aria-pressed={prefs.sound} onClick={() => flip('sound')} style={{ ...toggle, ...(prefs.sound ? toggleOn : toggleOff) }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d={prefs.sound ? 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12' : 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6'} />
                </svg>
                {t('common_sound')}
              </button>
              <button type="button" aria-pressed={prefs.vibration} onClick={() => flip('vibration')} style={{ ...toggle, ...(prefs.vibration ? toggleOn : toggleOff) }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d="M8 4h8v16H8zM4 8v8M20 8v8" />
                </svg>
                {t('common_vibration')}
              </button>
            </div>
            <button type="button" onClick={onResume} style={{ ...primaryButton, padding: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 68, fontSize: 26, animation: 'pulse 1.6s ease-in-out infinite', fontFamily: 'inherit' }}>
              {t('gamepause_resume')}
            </button>
            {onRestart ? (
              <button type="button" onClick={onRestart} style={{ ...secondaryButton, padding: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 56, fontSize: 20, fontFamily: 'inherit' }}>
                {t('gamepause_restart')}
              </button>
            ) : null}
            <button type="button" onClick={onQuit} style={{ boxSizing: 'border-box', padding: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 48, color: saleRed, fontWeight: 800, fontSize: 18, background: 'none', border: 'none', fontFamily: 'inherit' }}>
              {t('gamepause_quit_game')}
            </button>
            <p style={{ margin: 0, textAlign: 'center', fontWeight: 500, fontSize: 14, color: mutedOnCream }}>{t('gamepause_quit_now_this_try_won_t_count')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
