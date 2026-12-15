// Permissions (/permissions) — design/screens/Permissions.dc.html. Camera (getUserMedia; iOS motion sensors are
// asked in the same tap for the AR / tilt games), location (one geolocation fix) and sound (prefs.sound).
// Every switch is optional ("ไม่ให้ก็เล่นได้"): camera games fall back, the map shows no dot. → the map (which
// readies the games in a popup). "ยอมรับทั้งหมด" (owner, 2026-12-08: fewer taps) asks for all of them in one tap,
// then goes on to the map by itself; "ไปแผนที่" goes on with the switches as they are. Either way the opening video
// plays first (owner, 2026-12-15), then the map.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { DEMO_MODE, FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { getPrefs, savePrefs } from '@/app/prefs';
import { LANG_TAG, currentLang } from '@/i18n';
import { GameImage } from '@/components/GameImage';
import { IntroVideo } from './IntroVideo';
import { canPlayMp4, shouldShowIntro } from './intro';
import { getPerms, queryPermission, requestCamera, requestLocation, requestMotion, savePerms, type PermResult, type Perms } from './perms';

const ff = "Prompt, 'Noto Sans SC', sans-serif";
const mainBtn: React.CSSProperties = { position: 'relative', overflow: 'hidden', margin: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 68, borderRadius: 22, background: '#2F7D4A', border: '3px solid #0E2419', boxShadow: '0 7px 0 #0E2419', color: '#FFFFFF', fontWeight: 900, fontSize: 26, textShadow: '0 2px 0 #1B5A33', animation: 'pulse 1.6s ease-in-out infinite', boxSizing: 'border-box' };
const shineStyle: React.CSSProperties = { position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' };
const ICON = {
  camera: 'M3 8h3l2-3h8l2 3h3v11H3zM12 9a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  location: 'M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 6a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6',
};

function Row({ icon, title, sub, on, denied, busy, delay, onFlip, deniedText }: { icon: string; title: string; sub: string; on: boolean; denied?: boolean; busy?: boolean; delay: string; onFlip: () => void; deniedText: string }) {
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 14, padding: 16, borderRadius: 24, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', boxShadow: '0 6px 0 #0E2419', animation: `rise .5s ease-out ${delay} both` }}>
      <span style={{ width: 64, height: 64, flexShrink: 0, borderRadius: 18, background: '#E8C95A', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icon} />
        </svg>
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 900, fontSize: 22 }}>{title}</span>
        <span style={{ fontWeight: 700, fontSize: 15, color: denied ? '#C8553D' : '#55685C' }}>{denied ? deniedText : sub}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        aria-busy={busy}
        onClick={onFlip}
        style={{ position: 'relative', width: 66, height: 38, flexShrink: 0, borderRadius: 999, border: '3px solid #0E2419', background: on ? '#2F7D4A' : '#55685C', padding: 0, boxSizing: 'border-box', opacity: busy ? 0.7 : 1 }}
      >
        <span style={{ position: 'absolute', top: 4, width: 24, height: 24, borderRadius: '50%', border: '2px solid #0E2419', left: on ? 32 : 4, background: '#FFFDF8', boxSizing: 'content-box' }} />
      </button>
    </div>
  );
}

export default function Permissions() {
  const { t } = useTranslation();
  // fixture/visual mode shows the design's state: camera on, location off, sound on
  const [perms, setPerms] = useState<Perms>(() => (FIXTURE_MODE ? { camera: 'granted', location: 'off' } : getPerms()));
  const [sound, setSound] = useState(() => (FIXTURE_MODE ? true : getPrefs().sound));
  const [busy, setBusy] = useState<'camera' | 'location' | 'all' | null>(null);
  const navigate = useNavigate();
  const [intro, setIntro] = useState(false);
  const goOn = () => {
    const show = shouldShowIntro({
      fixture: FIXTURE_MODE || DEMO_MODE,
      visual: VISUAL_MODE,
      online: navigator.onLine !== false,
      canPlayMp4: canPlayMp4(),
      automated: navigator.webdriver === true,
    });
    if (show) setIntro(true);
    else void navigate(R.MapScreen);
  };
  const allOn = perms.camera === 'granted' && perms.location === 'granted' && sound;

  // what the browser already allows (no prompt) fills the switches the player has not touched yet
  useEffect(() => {
    if (FIXTURE_MODE) return;
    let on = true;
    (async () => {
      const cur = getPerms();
      const patch: Perms = {};
      const cam = await queryPermission('camera');
      const geo = await queryPermission('geolocation');
      if (!cur.camera && cam === 'granted') patch.camera = 'granted';
      if (cam === 'denied') patch.camera = 'denied';
      if (!cur.location && geo === 'granted') patch.location = 'granted';
      if (geo === 'denied') patch.location = 'denied';
      if (on && Object.keys(patch).length) setPerms(savePerms(patch));
    })();
    return () => {
      on = false;
    };
  }, []);

  function set(key: keyof Perms, v: PermResult) {
    setPerms(FIXTURE_MODE ? (p) => ({ ...p, [key]: v }) : savePerms({ [key]: v }));
  }

  async function flipCamera() {
    if (perms.camera === 'granted') return set('camera', 'off');
    if (FIXTURE_MODE) return set('camera', 'granted');
    setBusy('camera');
    // motion first, synchronously inside the tap (iOS), then the camera prompt
    const [motion, cam] = await Promise.all([requestMotion(), requestCamera()]);
    setPerms(savePerms({ camera: cam, motion }));
    setBusy(null);
  }
  async function flipLocation() {
    if (perms.location === 'granted') return set('location', 'off');
    if (FIXTURE_MODE) return set('location', 'granted');
    setBusy('location');
    set('location', await requestLocation());
    setBusy(null);
  }
  /** one tap: motion + camera + location prompts (motion synchronously inside the tap for iOS), sound on, then the
   *  map whatever the answers were (refusing is fine, 02 Permissions) */
  async function acceptAll() {
    if (busy) return;
    setSound(true);
    if (!FIXTURE_MODE) savePrefs({ sound: true });
    if (FIXTURE_MODE) {
      setPerms((p) => ({ ...p, camera: 'granted', location: 'granted' }));
    } else {
      setBusy('all');
      const want = getPerms();
      const [motion, cam, loc] = await Promise.all([
        requestMotion(),
        want.camera === 'granted' ? Promise.resolve<PermResult>('granted') : requestCamera(),
        want.location === 'granted' ? Promise.resolve<PermResult>('granted') : requestLocation(),
      ]);
      setPerms(savePerms({ camera: cam, motion, location: loc }));
      setBusy(null);
    }
    goOn();
  }
  function flipSound() {
    const next = !sound;
    setSound(next);
    if (!FIXTURE_MODE) savePrefs({ sound: next });
  }

  const denied = t('permissions_denied');
  if (intro) return <IntroVideo autoPlay onDone={() => void navigate(R.MapScreen)} />;
  return (
    <div lang={LANG_TAG[currentLang()]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: ff, color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '24px 16px 26px', gap: 14 }}>
      <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 180, width: 760, height: 760, margin: '-380px 0 0 -380px', borderRadius: '50%', background: 'repeating-conic-gradient(rgba(232, 201, 90, 0.3) 0 8deg, rgba(232, 201, 90, 0) 8deg 20deg)', WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)', maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)', animation: 'spin 22s linear infinite' }} />
      <h1 style={{ margin: 0, fontWeight: 900, fontSize: 38, lineHeight: 1.1, textAlign: 'center', color: '#FFFDF8', textShadow: '0 3px 0 #0E2419, 3px 0 0 #0E2419, -3px 0 0 #0E2419, 0 -3px 0 #0E2419, 0 6px 0 #000', animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both' }}>
        {t('permissions_get_ready')}
      </h1>
      <Row icon={ICON.camera} title={t('permissions_camera')} sub={t('permissions_scan_qr_ar_games')} on={perms.camera === 'granted'} denied={perms.camera === 'denied'} busy={busy === 'camera'} delay=".1s" onFlip={() => void flipCamera()} deniedText={denied} />
      <Row icon={ICON.location} title={t('permissions_location')} sub={t('permissions_my_spot_on_the_map')} on={perms.location === 'granted'} denied={perms.location === 'denied'} busy={busy === 'location'} delay=".2s" onFlip={() => void flipLocation()} deniedText={denied} />
      <Row icon={ICON.sound} title={t('common_sound')} sub={t('permissions_game_sound_and_host_voice')} on={sound} delay=".3s" onFlip={flipSound} deniedText={denied} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', height: 40, padding: '0 16px', borderRadius: 999, background: '#BFE3B4', color: '#1B3B2B', border: '3px solid #0E2419', fontWeight: 900, fontSize: 16 }}>{t('permissions_optional')}</span>
      </div>
      <div style={{ position: 'relative', marginTop: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
          <GameImage src={IMG.mascot_bua} alt="" style={{ height: 96, objectFit: 'contain', flexShrink: 0, animation: 'bob 2.4s ease-in-out infinite' }} />
          <div style={{ position: 'relative', flex: 1, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', borderRadius: 22, padding: '12px 14px', fontWeight: 800, fontSize: 20, lineHeight: 1.3, boxShadow: '0 5px 0 #0E2419', marginBottom: 18 }}>
            {t('permissions_watch_your_step')}
          </div>
        </div>
      </div>
      {allOn ? (
        <Link
          to={R.MapScreen}
          onClick={(e) => {
            e.preventDefault();
            goOn();
          }}
          style={mainBtn}
        >
          <span aria-hidden="true" style={shineStyle} />
          {t('permissions_to_the_map')}
        </Link>
      ) : (
        <>
          <button type="button" onClick={() => void acceptAll()} aria-busy={busy === 'all'} disabled={busy === 'all'} style={{ ...mainBtn, width: '100%', fontFamily: ff, cursor: 'pointer', opacity: busy === 'all' ? 0.8 : 1 }}>
            <span aria-hidden="true" style={shineStyle} />
            {t('permissions_accept_all')}
          </button>
          <Link
            to={R.MapScreen}
            onClick={(e) => {
              e.preventDefault();
              goOn();
            }}
            style={{ position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 52, borderRadius: 18, border: '3px solid #F7F2E6', color: '#F7F2E6', fontWeight: 800, fontSize: 19 }}>
            {t('permissions_to_the_map')}
          </Link>
        </>
      )}
    </div>
  );
}
