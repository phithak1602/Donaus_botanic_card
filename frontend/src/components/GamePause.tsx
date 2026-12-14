// Overlay on top of a running game (design/screens/GamePause.dc.html). reason="walking" = GamePauseWalk.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IMG } from '@/assets/manifest';
import { getPrefs, savePrefs } from '@/app/prefs';

export interface GamePauseProps {
  reason?: 'walking';
  onResume(): void;
  onRestart?(): void;
  onQuit(): void;
}

const toggle: React.CSSProperties = { height: 64, borderRadius: 18, border: '3px solid #0E2419', fontWeight: 900, fontSize: 18, color: '#1B3B2B', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: 'inherit' };

export function GamePause({ reason, onResume, onRestart, onQuit }: GamePauseProps) {
  const { t } = useTranslation();
  const walking = reason === 'walking';
  const [prefs, setPrefs] = useState(getPrefs());
  const flip = (k: 'sound' | 'vibration') => setPrefs(savePrefs({ [k]: !prefs[k] }));
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="gp-h" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 480, minHeight: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: `url(${IMG.bg_orchid_house}) center/cover`, filter: 'blur(6px) brightness(.45)' }} />
        <div style={{ position: 'relative', margin: 'auto 20px', background: '#FFFDF8', color: '#1B3B2B', border: '4px solid #0E2419', borderRadius: 30, boxShadow: '0 10px 0 #0E2419', padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 14, animation: 'pop .45s cubic-bezier(.3,1.6,.5,1) both' }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <span style={{ width: 84, height: 84, borderRadius: '50%', background: '#E8C95A', border: '4px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="34" height="34" viewBox="0 0 24 24" fill="#1B3B2B" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            </span>
          </div>
          {walking ? <img src={IMG.mascot_bua} alt="" style={{ display: 'block', margin: '0 auto', height: 110, objectFit: 'contain', animation: 'bob 2.4s ease-in-out infinite' }} /> : null}
          <h1 id="gp-h" style={{ margin: 0, textAlign: 'center', fontWeight: 900, fontSize: 36 }}>
            {t(walking ? 'gamepause_walking' : 'gamepause_paused')}
          </h1>
          {walking ? <p style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 18 }}>{t('gamepause_walking_sub')}</p> : null}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button type="button" aria-pressed={prefs.sound} onClick={() => flip('sound')} style={{ ...toggle, background: prefs.sound ? '#E4EFE3' : '#FFFDF8', opacity: prefs.sound ? 1 : 0.75 }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d={prefs.sound ? 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12' : 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6'} />
              </svg>
              {t('common_sound')}
            </button>
            <button type="button" aria-pressed={prefs.vibration} onClick={() => flip('vibration')} style={{ ...toggle, background: prefs.vibration ? '#E4EFE3' : '#FFFDF8', opacity: prefs.vibration ? 1 : 0.75 }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M8 4h8v16H8zM4 8v8M20 8v8" />
              </svg>
              {t('common_vibration')}
            </button>
          </div>
          <button type="button" onClick={onResume} style={{ boxSizing: 'content-box', padding: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 68, borderRadius: 22, background: '#2F7D4A', border: '3px solid #0E2419', boxShadow: '0 6px 0 #0E2419', color: '#FFFFFF', fontWeight: 900, fontSize: 26, animation: 'pulse 1.6s ease-in-out infinite', fontFamily: 'inherit' }}>
            {t('gamepause_resume')}
          </button>
          {onRestart ? (
            <button type="button" onClick={onRestart} style={{ boxSizing: 'content-box', padding: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 56, borderRadius: 18, background: '#FFFDF8', border: '3px solid #0E2419', boxShadow: '0 5px 0 #0E2419', color: '#1B3B2B', fontWeight: 900, fontSize: 20, fontFamily: 'inherit' }}>
              {t('gamepause_restart')}
            </button>
          ) : null}
          <button type="button" onClick={onQuit} style={{ boxSizing: 'content-box', padding: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 48, color: '#C8553D', fontWeight: 900, fontSize: 18, background: 'none', border: 'none', fontFamily: 'inherit' }}>
            {t('gamepause_quit_game')}
          </button>
          <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 14, color: '#55685C' }}>{t('gamepause_quit_now_this_try_won_t_count')}</p>
        </div>
      </div>
    </div>
  );
}
