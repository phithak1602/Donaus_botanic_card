// GameIntro (/station/:id/intro) — design/screens/GameIntro.dc.html (Intro01–Intro10 = this page for stations 1–10).
// One template for every station × mode: the station's game (GET /stations/:id/brief) picks title, 3 how-to-play
// tiles and tip from stationContent.ts; time and the numbers inside the tiles come from the run's difficulty params.
// Start → 3-2-1 countdown (docs/03 §4) → /station/:id/play. Owner, 2026-12-08: no big "3" waiting on the page;
// the countdown appears over the page only after "เริ่ม!". The free space is a stage (owner, 2026-12-08: no framed box;
// the host stands in the middle, the tip above it, centred): the station host on a glow, its tip in a speech bubble,
// the game's scene faded in a circle behind. A camera/AR game on a device without the needed
// capabilities, or a station set to "use the fallback game", goes to /station/:id/fallback instead.
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { playSound } from '@/games/_shared/sound';
import { DEFAULT_SETTINGS, type Lang, type Mode, type StationBrief } from '@bcq/shared';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang } from '@/i18n';
import { useFixtures } from '@/api/client';
import { useStationBrief } from '@/api/walk';
import { hasGame, loadGame } from '@/games/registry';
import { missingCapabilities } from '@/games/_shared/capabilities';
import type { Capability } from '@/games/types';
import { contentFor, introContent, isMode, timeLabel } from '../Station/stationContent';
import { routeForError } from '../Station/errors';
import IntroScreen, { introRoot } from './IntroScreen';
import { cream, forest, forestA, gold, goldDeep, secondaryButton } from '@/theme/themeA';

const ff = "Prompt, 'Noto Sans SC', sans-serif";
/** seconds counted down after Start */
const COUNT_FROM = 3;

export default function GameIntro() {
  const { id } = useParams();
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid < 1) return <Navigate to={R.ErrNotFound} replace />;
  return <IntroPage id={sid} />;
}

function IntroPage({ id }: { id: number }) {
  const { t } = useTranslation();
  const brief = useStationBrief(id);
  const lang = currentLang();
  const errRoute = brief.error ? routeForError(brief.error) : null;
  if (errRoute) return <Navigate to={errRoute} replace />;
  if (brief.data && !brief.data.station.active) return <Navigate to={R.ErrStationClosed} replace />;
  if (!brief.data)
    return (
      <div lang={LANG_TAG[lang]} style={{ ...introRoot, justifyContent: 'center', alignItems: 'center' }}>
        {brief.error ? (
          <button
            type="button"
            onClick={() => brief.refetch()}
            style={{ ...secondaryButton, height: 56, padding: '0 24px', fontFamily: ff, fontSize: 18 }}
          >
            {t('common_try_again')}
          </button>
        ) : null}
      </div>
    );
  // no valid check-in (never scanned here, or the 30 min token ran out): Station asks to scan the QR
  const exp = brief.data.progress.checkin ? Date.parse(brief.data.progress.checkin.expires_at) : 0;
  if (exp <= Date.now()) return <Navigate to={P.station(id)} replace />;
  return <Intro b={brief.data} lang={lang} />;
}

function Intro({ b, lang }: { b: StationBrief; lang: Lang }) {
  const { t } = useTranslation();
  const tt = (k: string, o?: Record<string, unknown>) => String(t(k, o ?? {}));
  const nav = useNavigate();
  const [qs] = useSearchParams();
  const fixtures = useFixtures();
  const s = b.station;
  const c = contentFor(s.game);

  // the run's mode; ?mode= (design props of Intro01–10) only in fixture mode
  const qMode = qs.get('mode');
  const mode: Mode = fixtures && isMode(qMode) ? qMode : b.mode;
  const params = mode === b.mode ? b.params : (DEFAULT_SETTINGS.difficulty[s.game]?.[mode] ?? b.params);
  const time = timeLabel(tt, params, c.timeUnit);

  // capabilities the game needs: the built game module says it, else the content table
  const [needs, setNeeds] = useState<Capability[]>(c.needs);
  useEffect(() => {
    let on = true;
    if (hasGame(s.game))
      loadGame(s.game)
        .then((g) => on && setNeeds(g.needs))
        .catch(() => {});
    return () => {
      on = false;
    };
  }, [s.game]);

  const [count, setCount] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearInterval(timer.current), []);

  function start() {
    if (count != null) return;
    const missing = missingCapabilities(needs);
    if (s.force_fallback || missing.length) {
      nav(P.fallback(s.id), { state: { missing, forced: s.force_fallback } });
      return;
    }
    let n = COUNT_FROM;
    setCount(n);
    playSound('count');
    timer.current = window.setInterval(() => {
      n -= 1;
      if (n > 0) {
        setCount(n);
        playSound('count');
      } else {
        window.clearInterval(timer.current);
        playSound('go');
        nav(P.play(s.id));
      }
    }, 1000);
  }

  const shown = count ?? COUNT_FROM;

  return (
    <IntroScreen
      t={tt}
      lang={lang}
      no={s.id}
      mode={mode}
      time={time}
      content={introContent(tt, lang, s.game, params, b.intro)}
      bg={c.bg}
      mascot={b.mascot}
      back={P.station(s.id)}
      starting={count != null}
      onStart={start}
    >
      {count != null ? (
        <div
          role="timer"
          aria-live="assertive"
          aria-label={t('gameintro_countdown_n', { n: shown })}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: forestA(0.85),
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              width: 200,
              height: 200,
              borderRadius: '50%',
              border: `8px solid ${gold}`,
              animation: 'ping 1s ease-out infinite',
            }}
          />
          <span
            key={shown}
            style={{
              position: 'relative',
              width: 212,
              height: 212,
              borderRadius: '50%',
              background: gold,
              border: `6px solid ${cream}`,
              boxShadow: `0 10px 0 ${goldDeep}`,
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 128,
              color: forest,
              lineHeight: 1,
              animation: 'pop .5s cubic-bezier(.3,1.6,.5,1) both',
            }}
          >
            {shown}
          </span>
        </div>
      ) : null}
    </IntroScreen>
  );
}
