// Tutorial (/tutorial) — design/screens/Tutorial.dc.html. Three slides with น้องพฤกษ์ (cards · ATK · GP),
// skippable (docs/02). Slide 3 can already turn on the camera / location; Skip and "Let's go!" → Permissions.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { FIXTURE_MODE } from '@/app/env';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { GameImage } from '@/components/GameImage';
import { buttonGreen, cream, creamA, forest, forestGround, gold, goldA, goldDeep, goldPill, goldRim, goldRimGradient, goldRimInner, lime, primaryButton, purple, secondaryButton, withAlpha } from '@/theme/themeA';
import { getPerms, requestCamera, requestLocation, requestMotion, savePerms, type Perms } from '../Permissions/perms';

const SLIDES = [
  { title: 'tutorial_find_10_cards', sub: 'tutorial_scan_qr_play', tint: lime, icon: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14' },
  { title: 'tutorial_play_well_strong_cards', sub: 'tutorial_duel_with_friends', tint: purple, icon: 'M4 6h11v14H4zM8 3h12v14' },
  { title: 'tutorial_points_for_discounts', sub: 'tutorial_use_at_garden_shops', tint: gold, icon: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0' },
] as const;
const LAST = SLIDES.length - 1;
/** sample ATK on the little card of slide 2 (decoration from the design) */
const SAMPLE_ATK = 1750;

const ff = "Prompt, 'Noto Sans SC', sans-serif";
const permBtn: React.CSSProperties = { ...secondaryButton, height: 'auto', minHeight: 62, fontFamily: ff, fontSize: 18, padding: '0 6px', minWidth: 0 };
const RIM_R = 34;

export default function Tutorial() {
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  const fromMe = useSearchParams()[0].get('from') === 'me';
  const exit = fromMe ? R.Profile : R.Permissions;
  // the design shows the camera button already on (green) and location off
  const [perms, setPerms] = useState<Perms>(() => (FIXTURE_MODE ? { camera: 'granted' } : getPerms()));
  const s = SLIDES[i];
  const isCards = i === 1;
  const isPerm = i === LAST;

  async function camera() {
    if (FIXTURE_MODE) return setPerms((p) => ({ ...p, camera: 'granted' }));
    const [motion, cam] = await Promise.all([requestMotion(), requestCamera()]);
    setPerms(savePerms({ camera: cam, motion }));
  }
  async function location() {
    if (FIXTURE_MODE) return setPerms((p) => ({ ...p, location: 'granted' }));
    setPerms(savePerms({ location: await requestLocation() }));
  }

  return (
    <div lang={LANG_TAG[currentLang()]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: ff, color: cream, display: 'flex', flexDirection: 'column', padding: '20px 20px 26px', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div role="img" style={{ display: 'flex', gap: 8 }} aria-label={t('tutorial_step_n', { n: i + 1, total: SLIDES.length })}>
          {SLIDES.map((_, k) => (
            <span key={k} style={{ width: k === i ? 40 : 14, height: 14, borderRadius: 999, background: k === i ? gold : creamA(0.25), border: `2px solid ${k === i ? goldDeep : creamA(0.4)}`, transition: 'width .3s' }} />
          ))}
        </div>
        <Link to={exit} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, boxSizing: 'border-box', fontWeight: 800, fontSize: 18, padding: '0 16px', borderRadius: 999, ...goldPill, color: forest }}>
          {t('tutorial_skip')}
        </Link>
      </div>

      <div style={goldRim(RIM_R)}>
      <div style={{ ...goldRimInner(RIM_R), position: 'relative', height: 332, background: `linear-gradient(${withAlpha(s.tint, 0.4)}, ${withAlpha(s.tint, 0.4)}), ${cream}`, display: 'flex', justifyContent: 'center', alignItems: 'flex-end' }}>
        <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', width: 520, height: 520, margin: '-260px 0 0 -260px', borderRadius: '50%', background: `repeating-conic-gradient(${goldA(0.35)} 0 10deg, ${goldA(0)} 10deg 24deg)`, animation: 'spin 24s linear infinite' }} />
        <span aria-hidden="true" style={{ position: 'absolute', left: 30, top: 110, fontSize: 22, color: goldDeep, animation: 'twinkle 1.6s ease-in-out infinite' }}>
          ✦
        </span>
        <span aria-hidden="true" style={{ position: 'absolute', right: 36, top: 70, fontSize: 28, color: goldDeep, animation: 'twinkle 2s ease-in-out .5s infinite' }}>
          ✦
        </span>
        <span aria-hidden="true" style={{ position: 'absolute', right: 90, top: 200, fontSize: 16, color: buttonGreen, animation: 'twinkle 1.4s ease-in-out .9s infinite' }}>
          ✦
        </span>
        <span key={i} style={{ position: 'absolute', top: 18, left: 18, width: 76, height: 76, borderRadius: 24, ...goldPill, display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'pop__Tutorial .6s cubic-bezier(.3, 1.6, .5, 1) both' }}>
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke={buttonGreen} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={s.icon} />
          </svg>
        </span>
        {isCards ? (
          <div aria-hidden="true" style={{ position: 'absolute', right: 18, top: 26, transform: 'rotate(12deg)' }}>
            <div style={{ width: 78, height: 108, borderRadius: 12, padding: 4, boxSizing: 'border-box', background: goldRimGradient, border: `2px solid ${forest}`, animation: 'bob__Tutorial 2.6s ease-in-out infinite' }}>
              <GameImage src={IMG.card_golden_barrel} alt="" style={{ display: 'block', width: '100%', height: 66, objectFit: 'cover', borderRadius: 8, background: cream }} />
              <div style={{ marginTop: 4, textAlign: 'center', fontWeight: 900, fontSize: 13, color: forest }}>{fmtNum(SAMPLE_ATK)}</div>
            </div>
          </div>
        ) : null}
        {isPerm ? (
          <>
            <img src={IMG.coin} alt="" aria-hidden="true" style={{ width: 46, height: 46, objectFit: 'contain', position: 'absolute', right: 30, top: 40 }} />
            <img src={IMG.coin} alt="" aria-hidden="true" style={{ width: 30, height: 30, objectFit: 'contain', position: 'absolute', right: 86, top: 108 }} />
          </>
        ) : null}
        <GameImage src={IMG.mascot_pruk} alt={t('common_pruk')} style={{ position: 'relative', height: 296, objectFit: 'contain', animation: 'bob__Tutorial 2.4s ease-in-out infinite' }} />
      </div>
      </div>

      <div aria-live="polite" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h1 style={{ margin: 0, fontWeight: 800, fontSize: 34, lineHeight: 1.3, color: cream }}>{t(s.title)}</h1>
        <p style={{ margin: 0, fontWeight: 500, fontSize: 20, lineHeight: 1.6, color: cream }}>{t(s.sub)}</p>
      </div>

      {isPerm ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <button type="button" onClick={() => void camera()} aria-pressed={perms.camera === 'granted'} style={{ ...permBtn, ...(perms.camera === 'granted' ? { background: buttonGreen, color: cream } : null) }}>
            {t('tutorial_turn_on_camera')}
          </button>
          <button type="button" onClick={() => void location()} aria-pressed={perms.location === 'granted'} style={{ ...permBtn, ...(perms.location === 'granted' ? { background: buttonGreen, color: cream } : null) }}>
            {t('tutorial_turn_on_location')}
          </button>
        </div>
      ) : null}

      <div style={{ marginTop: 'auto', display: 'flex', gap: 10 }}>
        {i > 0 ? (
          <button type="button" onClick={() => setI(i - 1)} aria-label={t('tutorial_previous')} style={{ ...secondaryButton, width: 68, height: 68, flexShrink: 0, color: forest, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        ) : null}
        {!isPerm ? (
          <button type="button" onClick={() => setI(Math.min(LAST, i + 1))} style={{ position: 'relative', overflow: 'hidden', flex: 1, ...primaryButton, height: 68, fontFamily: ff, fontSize: 26 }}>
            <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' }} />
            {t('common_next')}
          </button>
        ) : (
          <Link to={exit} style={{ position: 'relative', overflow: 'hidden', flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', ...primaryButton, height: 68, fontSize: 26, animation: 'pulse 1.6s ease-in-out infinite' }}>
            <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' }} />
            {fromMe ? t('tutorial_got_it') : t('tutorial_let_s_go')}
          </Link>
        )}
      </div>
    </div>
  );
}
