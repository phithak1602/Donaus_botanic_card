// FallbackNotice (/station/:id/fallback) — design/screens/FallbackNotice.dc.html. Tells the player why the station's
// backup game is used (no camera / no motion sensor / no 3D, or staff set "use the fallback game" in AdminStations)
// and that the card and ATK table stay the same (docs/05). "เล่นเลย" → /station/:id/play?fallback=1.
// "ลองเปิดกล้องอีกครั้ง" asks for the camera (+ iOS motion permission) right here and goes back to the main game.
// The design's "ต้นแบบ: เกมสำรองทั้ง 8" box is prototype-only (docs/11 A): its slot holds the retry error line.
import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { StationBrief } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { useStationBrief } from '@/api/walk';
import { LANG_TAG, currentLang } from '@/i18n';
import { GameImage } from '@/components/GameImage';
import { PageFallback } from '@/app/PageFallback';
import { probeCamera } from '@/games/_shared/camera';
import { requestGyro } from '@/games/_shared/gyro';
import { missingCapabilities } from '@/games/_shared/capabilities';
import { contentFor } from '../Station/stationContent';
import { routeForError } from '../Station/errors';
import { fallbackKind, type FallbackKind, type FallbackState } from '../GamePlay/state';
import { DemoSlot } from '@/demo';

const DARK = '#0E2419';
const ff = "Prompt, 'Noto Sans SC', sans-serif";

const TITLE: Record<FallbackKind, string> = {
  camera: 'fallbacknotice_camera_unavailable',
  gyro: 'play_fb_title_gyro',
  webgl: 'play_fb_title_3d',
  staff: 'play_fb_title_staff',
  other: 'play_fb_title_generic',
};

const pill: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, border: `3px solid ${DARK}`, fontWeight: 900 };

export default function FallbackNotice() {
  const { id } = useParams();
  const sid = Number(id);
  const brief = useStationBrief(Number.isInteger(sid) && sid > 0 ? sid : null);
  if (!Number.isInteger(sid) || sid < 1) return <Navigate to={R.ErrNotFound} replace />;
  if (brief.error) return <Navigate to={routeForError(brief.error) ?? P.station(sid)} replace />;
  if (!brief.data) return <PageFallback />;
  return <Notice b={brief.data} />;
}

function Notice({ b }: { b: StationBrief }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const loc = useLocation();
  const lang = currentLang();
  const s = b.station;
  const mainNeeds = contentFor(s.game).needs;
  // GameIntro / GamePlay say why ({ missing, forced } / { reason }); opened directly or reloaded: check the device
  const routed = loc.state as FallbackState | null;
  const kind = fallbackKind(routed?.missing || routed?.forced || routed?.reason ? routed : { missing: missingCapabilities(mainNeeds) }, s.force_fallback);
  const isAr = mainNeeds.includes('camera');
  const canRetry = kind === 'camera' || kind === 'gyro';
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const play = () => nav(P.play(s.id, true), { replace: true });

  async function retry() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    // both prompts inside this tap (iOS): camera first, then motion sensors when the game needs them
    const cam = mainNeeds.includes('camera') ? await probeCamera() : null;
    const gyro = cam == null && mainNeeds.includes('gyro') ? await requestGyro() : true;
    setBusy(false);
    if (cam == null && gyro) nav(P.play(s.id), { replace: true });
    else setFailed(true);
  }

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: ff, color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 26px', gap: 0 }}>
      <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 300, width: 760, height: 760, margin: '-380px 0 0 -380px', borderRadius: '50%', background: 'repeating-conic-gradient(rgba(232, 201, 90, 0.25) 0 8deg, rgba(232, 201, 90, 0) 8deg 20deg)', WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)', maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)', animation: 'spin 22s linear infinite' }} />
      <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
        <div style={{ position: 'relative', width: 170, height: 170, borderRadius: '50%', background: '#FFFDF8', border: `5px solid ${DARK}`, boxShadow: `0 8px 0 ${DARK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'pop .5s cubic-bezier(.3,1.6,.5,1) both' }}>
          <GameImage src={kind === 'staff' || kind === 'other' ? IMG.magnifier : IMG.camera} alt="" aria-hidden="true" style={{ width: 120, height: 110, objectFit: 'contain' }} />
          {kind === 'staff' || kind === 'other' ? null : (
            <span aria-hidden="true" style={{ position: 'absolute', width: 150, height: 10, borderRadius: 5, background: '#C8553D', border: `3px solid ${DARK}`, transform: 'rotate(-40deg)' }} />
          )}
        </div>
        <h1 style={{ margin: 0, fontWeight: 900, fontSize: 38, lineHeight: 1.1, textAlign: 'center', color: '#FFFDF8', textShadow: `0 3px 0 ${DARK}, 3px 0 0 ${DARK}, -3px 0 0 ${DARK}, 0 -3px 0 ${DARK}, 0 6px 0 #000`, animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both' }}>
          {t(TITLE[kind])}
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, animation: 'rise .5s ease-out .3s both' }}>
          <span style={{ ...pill, background: '#3A5446', color: '#CFE0D2', fontSize: 18 }}>{t(isAr ? 'fallbacknotice_ar_game' : 'play_fb_main_game')}</span>
          <svg width="40" height="24" viewBox="0 0 40 24" aria-hidden="true" style={{ animation: 'bob 1s ease-in-out infinite' }}>
            <path d="M2 12h32M24 3l10 9-10 9" stroke="#E8C95A" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span style={{ ...pill, background: '#E8C95A', color: '#1B3B2B', fontSize: 18 }}>{t('fallbacknotice_backup_game')}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, animation: 'rise .5s ease-out .5s both' }}>
          <span style={{ ...pill, background: '#BFE3B4', color: '#1B3B2B', fontSize: 16 }}>{t('fallbacknotice_same_card')}</span>
          <span style={{ ...pill, background: '#BFE3B4', color: '#1B3B2B', fontSize: 16 }}>{t('fallbacknotice_same_atk')}</span>
        </div>
      </div>
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
          <GameImage src={IMG.mascot_bua} alt="" style={{ height: 96, objectFit: 'contain', flexShrink: 0, animation: 'bob 2.4s ease-in-out infinite' }} />
          <div style={{ position: 'relative', flex: 1, background: '#FFFDF8', color: '#1B3B2B', border: `3px solid ${DARK}`, borderRadius: 22, padding: '12px 14px', fontWeight: 800, fontSize: 20, lineHeight: 1.3, boxShadow: `0 5px 0 ${DARK}`, marginBottom: 18 }}>
            {t('fallbacknotice_no_worries_play_this_instead')}
          </div>
        </div>
        <button
          type="button"
          onClick={play}
          style={{ boxSizing: 'content-box', padding: 0, position: 'relative', overflow: 'hidden', marginTop: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 68, borderRadius: 22, background: '#2F7D4A', border: `3px solid ${DARK}`, boxShadow: `0 7px 0 ${DARK}`, color: '#FFFFFF', fontFamily: ff, fontWeight: 900, fontSize: 26, textShadow: '0 2px 0 #1B5A33', animation: 'pulse 1.6s ease-in-out infinite' }}
        >
          <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' }} />
          {t('fallbacknotice_play_now')}
        </button>
        {canRetry ? (
          <button
            type="button"
            onClick={() => void retry()}
            aria-busy={busy}
            style={{ boxSizing: 'content-box', padding: 0, marginTop: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 54, borderRadius: 20, background: '#FFFDF8', border: `3px solid ${DARK}`, boxShadow: `0 6px 0 ${DARK}`, color: '#1B3B2B', fontFamily: ff, fontWeight: 900, fontSize: 18, opacity: busy ? 0.7 : 1 }}
          >
            {t('fallbacknotice_try_camera_again')}
          </button>
        ) : null}
      </div>
      {/* slot of the design's prototype box (not built, docs/11 A): keeps the layout, shows the retry error */}
      <div data-visual-mask style={{ boxSizing: 'border-box', minHeight: SLOT_H, marginTop: 0, padding: '10px 4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {failed ? (
          <p role="alert" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, lineHeight: 1.35, color: '#F6C9BE' }}>
            {t('play_fb_still_no_camera')}
          </p>
        ) : (
          <DemoSlot page="fallback" />
        )}
      </div>
    </div>
  );
}

/** height of the design's "ต้นแบบ:" box (2 px border + 10 px padding + label + 3 rows of chips) */
const SLOT_H = 177;
