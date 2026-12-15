// Main (/), design: handoff/design/screens/Main.dc.html (docs/02, docs/03 §1). The two cards beside the mascot are
// real season cards (GET /cards/showcase) on the card template; no season chip (owner, 2026-12-08).
// Signed in with an active run → "x/10 เล่นต่อ" tile and "เล่นเลย" goes to the map; otherwise → /start/mode.
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { CardView, Lang } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { R } from '@/app/paths';
import { LANGS, LANG_LABEL, LANG_TAG, setLang } from '@/i18n';
import { useEffect, useRef, useState } from 'react';
import { useCurrentRun, useMe } from '@/api/onboarding';
import { useShowcase } from '@/api/cards';
import { PlantCard } from '@/components/PlantCard';
import { plantCardProps } from '@/pages/player/CardDetail/cardProps';
import { usePublicSettings } from '@/api/settings';
import { usePrefsSync } from '@/api/me';
import { getPrefs, savePrefs } from '@/app/prefs';
import { runInUse } from '@/app/runInUse';
import { passEndLabel } from '@/app/dayPass';
import { playSound, unlockAudio } from '@/games/_shared/sound';
import { DEMO_MODE, FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { IntroVideo } from './IntroVideo';
import { canPlayMp4, introSeen, shouldShowIntro } from './intro';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
/** the design's mini cards were 84 × 118 (the template's 1 : 1.4) */
const SHOWCASE_W = 88;
// falling leaves (design _vals: 7 leaves, x / size / duration / delay)
const LEAF_X = [30, 90, 160, 220, 280, 330, 120];
const LEAVES = LEAF_X.map((x, i) => ({
  x: x + 'px',
  size: 16 + (i % 3) * 6,
  dur: 9 + (i % 4) * 2 + 's',
  delay: -i * 1.7 + 's',
}));

const tile: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'center',
  gap: 2,
  height: 74,
  borderRadius: 18,
  background: '#FFFDF8',
  border: '3px solid #1B3B2B',
  boxSizing: 'border-box',
  color: '#1B3B2B',
  fontWeight: 800,
  fontSize: 16,
  boxShadow: '0 4px 0 #1B3B2B',
};

export default function Main() {
  const { t, i18n } = useTranslation();
  const lang = (LANGS.includes(i18n.language as Lang) ? i18n.language : 'th') as Lang;
  const settings = usePublicSettings();
  const me = useMe();
  const signedIn = !!me.data;
  const current = useCurrentRun(signedIn);
  const run = signedIn && runInUse(current.data?.run) ? current.data?.run ?? null : null;
  const passEnd = run ? passEndLabel(run.valid_until) : null;
  // two real cards of the season beside the mascot (owner, 2026-12-08), drawn with the card template
  const showcase = useShowcase().data?.cards.slice(0, 2) ?? [];
  const [intro, setIntro] = useState(() =>
    shouldShowIntro({
      fixture: FIXTURE_MODE || DEMO_MODE,
      visual: VISUAL_MODE,
      online: typeof navigator === 'undefined' || navigator.onLine !== false,
      seen: introSeen(),
      canPlayMp4: canPlayMp4(),
      automated: typeof navigator !== 'undefined' && navigator.webdriver === true,
    }),
  );
  const enabled = settings.data?.languages?.enabled?.length
    ? LANGS.filter((l) => settings.data!.languages.enabled.includes(l))
    : LANGS;

  if (intro) return <IntroVideo onDone={() => setIntro(false)} />;

  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        background: '#F7F2E6',
        fontFamily: FONT,
        color: '#1B3B2B',
        display: 'flex',
        flexDirection: 'column',
        padding: '24px 22px 26px',
        gap: 14,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <GameImage
        src={IMG.bg_start}
        alt=""
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center bottom',
          transformOrigin: '50% 85%',
          animation: 'kb 18s ease-in-out infinite alternate',
        }}
      />
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        {LEAVES.map((l, i) => (
          <GameImage
            key={i}
            src={IMG.leaf}
            alt=""
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: -40,
              left: l.x,
              width: l.size,
              height: l.size,
              objectFit: 'contain',
              animation: `fall__Main ${l.dur} linear ${l.delay} infinite`,
            }}
          />
        ))}
      </div>

      <div
        style={{
          position: 'relative',
          // above the title: the language list drops over it (the animation makes this box its own layer)
          zIndex: 5,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          animation: 'drop__Main .6s ease-out both',
        }}
      >
        <SoundToggle me={me.data} label={t('common_sound')} />
        <LangMenu lang={lang} enabled={enabled} label={t('main_change_language')} />
      </div>

      <div
        style={{
          position: 'relative',
          textAlign: 'center',
          marginTop: 6,
          animation: 'bob__Main 4s ease-in-out infinite',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 22,
            top: 4,
            fontSize: 26,
            color: '#E8C95A',
            animation: 'twinkle__Main 1.8s ease-in-out infinite',
          }}
        >
          ✦
        </span>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 28,
            top: 54,
            fontSize: 20,
            color: '#E8C95A',
            animation: 'twinkle__Main 2.2s ease-in-out .6s infinite',
          }}
        >
          ✦
        </span>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 70,
            top: -6,
            fontSize: 14,
            color: '#FFFDF8',
            animation: 'twinkle__Main 1.6s ease-in-out 1s infinite',
          }}
        >
          ✦
        </span>
        <h1
          style={{
            margin: 0,
            fontWeight: 900,
            fontSize: 56,
            lineHeight: 1.02,
            color: '#FFFDF8',
            textShadow:
              '0 3px 0 #1B3B2B, 3px 0 0 #1B3B2B, -3px 0 0 #1B3B2B, 0 -3px 0 #1B3B2B, 2px 2px 0 #1B3B2B, -2px -2px 0 #1B3B2B, 2px -2px 0 #1B3B2B, -2px 2px 0 #1B3B2B, 0 9px 0 #0E2419',
          }}
        >
          {t('main_botanic')}
          <br />
          <span style={{ color: '#E8C95A' }}>{t('main_card_quest')}</span>
        </h1>
      </div>

      <div style={{ position: 'relative', height: 300, display: 'flex', justifyContent: 'center' }}>
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '40%',
            width: 420,
            height: 420,
            margin: '-210px 0 0 -210px',
            borderRadius: '50%',
            background: 'repeating-conic-gradient(rgba(255, 249, 220, 0.75) 0 9deg, rgba(255, 249, 220, 0) 9deg 22deg)',
            WebkitMaskImage: 'radial-gradient(circle, #000 18%, transparent 68%)',
            maskImage: 'radial-gradient(circle, #000 18%, transparent 68%)',
            animation: 'spin 28s linear infinite',
          }}
        />
        {showcase.map((c, i) => (
          <ShowcaseCard
            key={`${c.templateId}-${i}`}
            card={c}
            style={i === 0 ? { left: 16, top: 36, transform: 'rotate(-16deg)' } : { right: 16, top: 26, transform: 'rotate(15deg)' }}
            anim={i === 0 ? 'bob__Main 3.2s ease-in-out .4s infinite' : 'bob__Main 3.6s ease-in-out 1s infinite'}
          />
        ))}
        <GameImage
          src={IMG.mascot_pruk}
          alt={t('main_pruk_waving')}
          style={{
            position: 'relative',
            width: 206,
            height: 278,
            objectFit: 'contain',
            marginTop: 22,
            animation: 'bob__Main 2.6s ease-in-out infinite',
          }}
        />
      </div>

      <div style={{ position: 'relative', marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Link
          to={run ? R.MapScreen : R.Mode}
          data-sfx="go"
          style={{
            position: 'relative',
            overflow: 'hidden',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 10,
            height: 70,
            borderRadius: 22,
            background: '#2F7D4A',
            color: '#FFFFFF',
            fontWeight: 900,
            fontSize: 28,
            border: '3px solid #1B3B2B',
            boxShadow: '0 7px 0 #1B3B2B',
            textShadow: '0 2px 0 #1B5A33',
            animation: 'pulse 1.6s ease-in-out infinite',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              width: '40%',
              background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)',
              animation: 'shine 2.6s ease-in-out infinite',
            }}
          />
          <svg width="26" height="26" viewBox="0 0 24 24" fill="#FFFFFF" aria-hidden="true">
            <path d="M7 4.5v15l12-7.5z" />
          </svg>
          {t('main_play_now')}
        </Link>
        <Link
          to={R.JoinGroup}
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: 56,
            borderRadius: 18,
            background: '#FFFDF8',
            border: '3px solid #1B3B2B',
            boxSizing: 'border-box',
            color: '#1B3B2B',
            fontWeight: 800,
            fontSize: 20,
            boxShadow: '0 5px 0 #1B3B2B',
          }}
        >
          {t('common_join_team')}
        </Link>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${run ? 3 : 2}, minmax(0, 1fr))`, gap: 10 }}>
          <Link to={R.Leaderboard} style={tile}>
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="#E8C95A"
              stroke="#1B3B2B"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />
            </svg>
            {t('common_ranks')}
          </Link>
          <Link to={R.DuelLobby} style={tile}>
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#C8553D"
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M9.5 17.5 21 6V3h-3L6.5 14.5M5 14l6 6M8 16l-4 4" />
            </svg>
            {t('common_duel')}
          </Link>
          {run ? (
            <Link to={R.MapScreen} style={{ ...tile, gap: 0, background: '#E8C95A' }}>
              <span style={{ fontWeight: 900, fontSize: 22, lineHeight: 1.1 }}>
                {run.stations_done}/{run.stations_total}
              </span>
              {t('main_continue')}
            </Link>
          ) : null}
        </div>
        <div data-testid="main-day-pass-slot" style={{ minHeight: 26, display: 'flex', justifyContent: 'center' }}>
          {passEnd ? (
            <p data-testid="main-day-pass" style={{ margin: 0, padding: '0 12px', borderRadius: 999, background: 'rgba(255, 253, 248, 0.9)', color: '#1B3B2B', fontWeight: 800, fontSize: 16, lineHeight: 1.6, textAlign: 'center' }}>
              {passEnd.key === 'main_day_pass_until_t' ? t(passEnd.key, { time: passEnd.time }) : t(passEnd.key)}
            </p>
          ) : null}
        </div>
        <div style={{ minHeight: 48, display: 'flex', justifyContent: 'center' }}>
          {me.isFetched ? (
            <Link
              to={signedIn ? R.Profile : R.Login}
              data-testid={signedIn ? 'main-playing-as' : 'main-sign-in'}
              style={{
                minHeight: 48,
                display: 'flex',
                alignItems: 'center',
                padding: '0 18px',
                borderRadius: 999,
                background: 'rgba(255, 253, 248, 0.9)',
                color: '#1B3B2B',
                fontWeight: 800,
                fontSize: 17,
                lineHeight: 1.6,
                textDecoration: 'underline',
              }}
            >
              {me.data ? t('main_playing_as', { name: me.data.nickname }) : t('main_have_an_account_sign_in')}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** a season card drawn with the owner's template, small and tilted beside the mascot (decoration only) */
function ShowcaseCard({ card, style, anim }: { card: CardView; style: React.CSSProperties; anim: string }) {
  return (
    <div aria-hidden="true" style={{ position: 'absolute', pointerEvents: 'none', ...style }}>
      <div style={{ borderRadius: 7, boxShadow: '0 6px 14px rgba(27, 59, 43, 0.3)', animation: anim }}>
        <PlantCard {...plantCardProps(card)} width={SHOWCASE_W} />
      </div>
    </div>
  );
}

/** language as a small dropdown (owner, 2026-12-08): the current language + ▾; tap → the list drops down */
function LangMenu({ lang, enabled, label }: { lang: Lang; enabled: Lang[]; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const pill: React.CSSProperties = { border: '3px solid #1B3B2B', background: '#FFFDF8', boxShadow: '0 3px 0 #1B3B2B', fontFamily: FONT, color: '#1B3B2B' };
  return (
    <div ref={ref} style={{ position: 'relative', zIndex: 5 }}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${LANG_LABEL[lang]}`}
        onClick={() => setOpen((o) => !o)}
        style={{ ...pill, height: 48, minWidth: 92, padding: '0 14px', borderRadius: 16, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 900, fontSize: 16 }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
        </svg>
        <span lang={LANG_TAG[lang]}>{LANG_LABEL[lang]}</span>
        <span aria-hidden="true" style={{ fontSize: 12, transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }}>▼</span>
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label={label}
          style={{ ...pill, position: 'absolute', right: 0, top: 56, margin: 0, padding: 6, listStyle: 'none', borderRadius: 16, minWidth: 132, display: 'flex', flexDirection: 'column', gap: 4, animation: 'pop .25s ease-out both' }}
        >
          {enabled.map((code) => {
            const on = code === lang;
            return (
              <li key={code} role="option" aria-selected={on}>
                <button
                  type="button"
                  lang={LANG_TAG[code]}
                  onClick={() => {
                    setOpen(false);
                    void setLang(code);
                  }}
                  style={{ width: '100%', minHeight: 48, padding: '0 12px', border: 'none', borderRadius: 12, background: on ? '#E8C95A' : 'transparent', fontFamily: FONT, fontWeight: 900, fontSize: 16, color: '#1B3B2B', textAlign: 'left', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                >
                  {LANG_NAME[code]}
                  {on ? <span aria-hidden="true">✓</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

const LANG_NAME: Record<Lang, string> = { th: 'ไทย', en: 'English', zh: '中文' };

/** Sound on / off (owner, 2026-12-08: sound on every button and for the game's moments). Off by default (docs/05);
 *  "ยอมรับทั้งหมด" on Permissions and Settings turn it on too. Saved on this device and in the account. */
function SoundToggle({ me, label }: { me: Parameters<typeof usePrefsSync>[0]; label: string }) {
  const { change } = usePrefsSync(me);
  const [on, setOn] = useState(() => getPrefs().sound);
  const flip = () => {
    const next = !on;
    setOn(next);
    savePrefs({ sound: next });
    void change({ sound: next });
    if (next) {
      unlockAudio();
      playSound('success');
    }
  };
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={flip}
      data-testid="sound-toggle"
      style={{ width: 48, height: 48, padding: 0, borderRadius: 999, border: '3px solid #1B3B2B', background: on ? '#E8C95A' : '#FFFDF8', boxShadow: '0 3px 0 #1B3B2B', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1B3B2B' }}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
        {on ? <path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
      </svg>
    </button>
  );
}
