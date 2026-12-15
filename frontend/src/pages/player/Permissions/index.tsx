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
import { buttonGreen, cream, forest, forestA, forestGround, goldA, goldPill, gold, iconTile, leaf, lineOnCream, listRow, mutedOnCream, primaryButton, purple, saleRed, secondaryButton } from '@/theme/themeA';
import { getPerms, queryPermission, requestCamera, requestLocation, requestMotion, savePerms, type PermResult, type Perms } from './perms';

const ff = "Prompt, 'Noto Sans SC', sans-serif";
const mainBtn: React.CSSProperties = { position: 'relative', overflow: 'hidden', margin: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', ...primaryButton, height: 68, fontSize: 26, animation: 'pulse 1.6s ease-in-out infinite' };
const shineStyle: React.CSSProperties = { position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' };
const ICON = {
  camera: 'M3 8h3l2-3h8l2 3h3v11H3zM12 9a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  location: 'M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 6a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6',
};

function Row({ icon, tile, title, sub, on, denied, busy, delay, onFlip, deniedText }: { icon: string; tile: string; title: string; sub: string; on: boolean; denied?: boolean; busy?: boolean; delay: string; onFlip: () => void; deniedText: string }) {
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 14, padding: 16, ...listRow, animation: `rise .5s ease-out ${delay} both` }}>
      <span style={{ ...iconTile(tile), width: 56, height: 56, borderRadius: 16 }}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icon} />
        </svg>
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 800, fontSize: 22 }}>{title}</span>
        <span style={{ fontWeight: 500, fontSize: 16, color: denied ? saleRed : mutedOnCream }}>{denied ? deniedText : sub}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        aria-busy={busy}
        onClick={onFlip}
        style={{ position: 'relative', width: 66, height: 48, flexShrink: 0, borderRadius: 999, border: `3px solid ${on ? forest : mutedOnCream}`, background: on ? buttonGreen : lineOnCream, padding: 0, boxSizing: 'border-box', opacity: busy ? 0.7 : 1 }}
      >
        <span style={{ position: 'absolute', top: 8, width: 26, height: 26, borderRadius: '50%', border: `2px solid ${forest}`, left: on ? 30 : 4, background: cream, boxSizing: 'border-box' }} />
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
    <div lang={LANG_TAG[currentLang()]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: ff, color: cream, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '24px 16px 26px', gap: 14 }}>
      <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 180, width: 760, height: 760, margin: '-380px 0 0 -380px', borderRadius: '50%', background: `repeating-conic-gradient(${goldA(0.15)} 0 8deg, ${goldA(0)} 8deg 20deg)`, WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)', maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)', animation: 'spin 22s linear infinite' }} />
      <h1 style={{ position: 'relative', margin: '-6px 0', padding: '6px 0', fontWeight: 800, fontSize: 38, lineHeight: 1.2, textAlign: 'center', color: cream, backgroundImage: `radial-gradient(ellipse 62% 150% at 50% 50%, ${forestA(0.62)} 60%, ${forestA(0)})`, animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both' }}>
        {t('permissions_get_ready')}
      </h1>
      <Row tile={leaf} icon={ICON.camera} title={t('permissions_camera')} sub={t('permissions_scan_qr_ar_games')} on={perms.camera === 'granted'} denied={perms.camera === 'denied'} busy={busy === 'camera'} delay=".1s" onFlip={() => void flipCamera()} deniedText={denied} />
      <Row tile={gold} icon={ICON.location} title={t('permissions_location')} sub={t('permissions_my_spot_on_the_map')} on={perms.location === 'granted'} denied={perms.location === 'denied'} busy={busy === 'location'} delay=".2s" onFlip={() => void flipLocation()} deniedText={denied} />
      <Row tile={purple} icon={ICON.sound} title={t('common_sound')} sub={t('permissions_game_sound_and_host_voice')} on={sound} delay=".3s" onFlip={flipSound} deniedText={denied} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', height: 44, padding: '0 16px', borderRadius: 999, ...goldPill, color: forest, fontWeight: 800, fontSize: 16 }}>{t('permissions_optional')}</span>
      </div>
      <div style={{ position: 'relative', marginTop: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
          <GameImage src={IMG.mascot_bua} alt="" style={{ height: 96, objectFit: 'contain', flexShrink: 0, animation: 'bob 2.4s ease-in-out infinite' }} />
          <div style={{ position: 'relative', flex: 1, ...goldPill, color: forest, borderRadius: 22, padding: '12px 14px', fontWeight: 800, fontSize: 20, lineHeight: 1.4, marginBottom: 18 }}>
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
            style={{ position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center', ...secondaryButton, height: 'auto', minHeight: 56, fontSize: 19 }}>
            {t('permissions_to_the_map')}
          </Link>
        </>
      )}
    </div>
  );
}
