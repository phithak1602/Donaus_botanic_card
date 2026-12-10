// Overlay shown when the clock runs out (design/screens/GameTimeUp.dc.html).
import { useTranslation } from 'react-i18next';
import { IMG } from '@/assets/manifest';

export function GameTimeUp({ score, onNext, busy }: { score?: string; onNext(): void; busy?: boolean }) {
  const { t } = useTranslation();
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="tu-h" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 480, minHeight: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 26px' }}>
        <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 360, width: 760, height: 760, margin: '-380px 0 0 -380px', borderRadius: '50%', background: 'repeating-conic-gradient(rgba(232, 201, 90, 0.35) 0 8deg, rgba(232, 201, 90, 0) 8deg 20deg)', WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)', maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)', animation: 'spin 22s linear infinite' }} />
        <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
          <div style={{ position: 'relative', width: 190, height: 190, animation: 'shake .5s ease-in-out 3' }}>
            <img src={IMG.stopwatch} alt="" aria-hidden="true" style={{ width: 190, height: 190, objectFit: 'contain' }} />
          </div>
          <h1 id="tu-h" style={{ margin: 0, fontWeight: 900, fontSize: 54, lineHeight: 1.1, textAlign: 'center', color: '#E8C95A', textShadow: '0 3px 0 #0E2419, 3px 0 0 #0E2419, -3px 0 0 #0E2419, 0 -3px 0 #0E2419, 0 6px 0 #000', animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both' }}>
            {t('gametimeup_time_s_up')}
          </h1>
          {score ? (
            <div style={{ display: 'flex', gap: 10, animation: 'rise .5s ease-out .4s both' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 60, padding: '0 18px', borderRadius: 20, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', boxShadow: '0 5px 0 #0E2419', fontWeight: 900, fontSize: 28 }}>
                <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z" fill="#E8C95A" stroke="#1B3B2B" strokeWidth="2" />
                </svg>
                {score}
              </span>
            </div>
          ) : null}
          {busy ? (
            <>
              <div style={{ display: 'flex', gap: 6, animation: 'rise .5s ease-out .6s both' }} aria-label={t('gametimeup_calculating_score')}>
                {[0, 0.15, 0.3].map((d) => (
                  <span key={d} style={{ width: 16, height: 16, borderRadius: '50%', background: '#E8C95A', animation: `bob .9s ease-in-out ${d}s infinite` }} />
                ))}
              </div>
              <span style={{ fontWeight: 800, fontSize: 18, color: '#CFE0D2' }}>{t('gametimeup_calculating_score_2')}</span>
            </>
          ) : null}
        </div>
        <button type="button" onClick={onNext} style={{ boxSizing: 'content-box', padding: 0, position: 'relative', overflow: 'hidden', display: 'flex', justifyContent: 'center', alignItems: 'center', height: 68, borderRadius: 22, background: '#2F7D4A', border: '3px solid #0E2419', boxShadow: '0 7px 0 #0E2419', color: '#FFFFFF', fontWeight: 900, fontSize: 26, textShadow: '0 2px 0 #1B5A33', animation: 'pulse 1.6s ease-in-out infinite', fontFamily: 'inherit' }}>
          <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' }} />
          {t('gametimeup_see_results')}
        </button>
      </div>
    </div>
  );
}
