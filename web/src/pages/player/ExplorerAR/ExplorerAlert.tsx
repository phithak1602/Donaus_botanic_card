// ExplorerAlert · design/screens/ExplorerAlert.dc.html (docs/02 row 70). Shown over the map when the player walks
// within a spot's radius (useExplorerProximity): mystery plant silhouette, distance, "explorer card", Pruk's bubble,
// "เปิดแว่นขยาย" → /explore/:spotId, "ไว้ก่อน" closes it (it does not come back for that spot this session).
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Lang, PlantContent } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { P } from '@/app/paths';
import { LANGS, LANG_TAG, fmtNum } from '@/i18n';
import { plantImage } from '@/games/explorer_lens/assets';
import { useExplorerProximity } from './proximity';

const DARK = '#0E2419';
const INK = '#1B3B2B';
const FONT = "Prompt, 'Noto Sans SC', sans-serif";

export function ExplorerAlert() {
  const { alert, dismiss } = useExplorerProximity();
  if (!alert) return null;
  return <AlertView key={alert.spot.id} spotId={alert.spot.id} plantId={alert.spot.plant.id} art={alert.spot.plant.art} distance={alert.distance} onLater={dismiss} />;
}

function AlertView({ spotId, plantId, art, distance, onLater }: { spotId: number; plantId: number; art: string | null; distance: number | null; onLater(): void }) {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const lang = (LANGS.includes(i18n.language as Lang) ? i18n.language : 'th') as Lang;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  const src = plantImage({ plantId, art } as PlantContent);

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="explorer-alert-h" style={{ position: 'fixed', inset: 0, zIndex: 45, display: 'flex', justifyContent: 'center' }}>
      <div
        ref={box}
        tabIndex={-1}
        lang={LANG_TAG[lang]}
        style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: INK, fontFamily: FONT, color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0, outline: 'none' }}
      >
        <GameImage src={IMG.map_greenhouse} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(.45)' }} />
        <div style={{ position: 'relative', margin: '20px 16px 0', background: '#FFFDF8', color: INK, border: `4px solid ${DARK}`, borderRadius: 30, boxShadow: `0 8px 0 ${DARK}`, padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, animation: 'drop .6s cubic-bezier(.3,1.4,.5,1) both' }}>
          <div style={{ position: 'relative', width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#BFE3B4', border: `3px solid ${DARK}` }} />
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '5px solid #2F7D4A', animation: 'ping 1.6s ease-out infinite' }} />
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '5px solid #2F7D4A', animation: 'ping 1.6s ease-out .8s infinite' }} />
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'conic-gradient(rgba(47, 125, 74, 0.55) 0deg, transparent 70deg)', animation: 'spin 2.4s linear infinite' }} />
            <span style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'bob 2s ease-in-out infinite' }}>
              <GameImage src={src} alt={t('exploreralert_mystery_plant_silhouette')} style={{ height: 150, objectFit: 'contain', filter: 'brightness(0) opacity(.8)' }} />
              <span aria-hidden="true" style={{ position: 'absolute', fontWeight: 900, fontSize: 46, color: '#E8C95A', textShadow: `0 3px 0 ${DARK}` }}>
                ?
              </span>
            </span>
          </div>
          <div id="explorer-alert-h" style={{ fontWeight: 900, fontSize: 34, textAlign: 'center', lineHeight: 1.1 }}>
            {t('exploreralert_plant_nearby')}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {distance != null ? (
              <span style={{ height: 44, padding: '0 16px', borderRadius: 999, background: '#E8C95A', border: `3px solid ${DARK}`, display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 22 }}>
                {t('exploreralert_dist_m', { m: fmtNum(Math.round(distance), lang) })}
              </span>
            ) : null}
            <span style={{ height: 44, padding: '0 16px', borderRadius: 999, background: '#E4EFE3', border: `3px solid ${DARK}`, display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 18 }}>
              {t('exploreralert_explorer_card')}
            </span>
          </div>
        </div>
        <div style={{ position: 'relative', marginTop: 'auto', padding: '0 16px 26px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
            <GameImage src={IMG.mascot_pruk} alt="" style={{ height: 96, objectFit: 'contain', flexShrink: 0, animation: 'bob 2.4s ease-in-out infinite' }} />
            <div style={{ position: 'relative', flex: 1, background: '#FFFDF8', color: INK, border: `3px solid ${DARK}`, borderRadius: 22, padding: '12px 14px', fontWeight: 800, fontSize: 20, lineHeight: 1.3, boxShadow: `0 5px 0 ${DARK}`, marginBottom: 18 }}>
              {t('exploreralert_let_s_use_the_magnifier')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onLater();
              nav(P.explore(spotId));
            }}
            style={{ boxSizing: 'content-box', padding: 0, position: 'relative', overflow: 'hidden', marginTop: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 68, borderRadius: 22, background: '#2F7D4A', border: `3px solid ${DARK}`, boxShadow: `0 7px 0 ${DARK}`, color: '#FFFFFF', fontFamily: FONT, fontWeight: 900, fontSize: 26, textShadow: '0 2px 0 #1B5A33', animation: 'pulse 1.6s ease-in-out infinite' }}
          >
            <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' }} />
            {t('exploreralert_open_magnifier')}
          </button>
          <button
            type="button"
            onClick={onLater}
            style={{ boxSizing: 'content-box', padding: 0, marginTop: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 54, borderRadius: 20, background: '#FFFDF8', border: `3px solid ${DARK}`, boxShadow: `0 6px 0 ${DARK}`, color: INK, fontFamily: FONT, fontWeight: 900, fontSize: 18 }}
          >
            {t('exploreralert_later')}
          </button>
        </div>
      </div>
    </div>
  );
}
