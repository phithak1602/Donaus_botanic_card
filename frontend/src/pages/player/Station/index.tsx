// Station (/station/:id) — design/screens/Station.dc.html. Shown after a station check-in (Scanner → here):
// house name, the station card as a mystery cover (front once the player has it), the game, 3 facts, time / lives /
// max ATK of the run's mode, plays left today, +GP toast of the first check-in, then the check-in countdown.
// Start → GameIntro. No valid check-in → the button scans the QR instead. Errors → /err/… pages (docs/03 §8).
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Lang, StationBrief } from '@bcq/shared';
import { P, R } from '@/app/paths';
import { VISUAL_MODE } from '@/app/env';
import { LANG_TAG, currentLang } from '@/i18n';
import { useFixtures } from '@/api/client';
import { useStationBrief } from '@/api/walk';
import { usePublicSettings } from '@/api/settings';
import { contentFor, gameTitle, livesOf, timeLabel } from './stationContent';
import { routeForError } from './errors';
import StationScreen, { stationRoot } from './StationScreen';
import { secondaryButton } from '@/theme/themeA';

const ff = "Prompt, 'Noto Sans SC', sans-serif";
/** the +GP toast shows this long after a check-in, then the pill turns into the check-in countdown */
const TOAST_MS = 4000;

export default function Station() {
  const { id } = useParams();
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid < 1) return <Navigate to={R.ErrNotFound} replace />;
  return <StationPage id={sid} />;
}

function StationPage({ id }: { id: number }) {
  const { t } = useTranslation();
  const brief = useStationBrief(id);
  const lang = currentLang();

  const errRoute = brief.error ? routeForError(brief.error) : null;
  if (errRoute) return <Navigate to={errRoute} replace />;
  if (brief.data && !brief.data.station.active) return <Navigate to={R.ErrStationClosed} replace />;
  if (!brief.data)
    return (
      <div lang={LANG_TAG[lang]} style={{ ...stationRoot, justifyContent: 'center', alignItems: 'center' }}>
        {brief.error ? (
          <button
            type="button"
            onClick={() => brief.refetch()}
            style={{ ...secondaryButton, padding: '0 28px', fontFamily: ff, fontSize: 18 }}
          >
            {t('common_try_again')}
          </button>
        ) : null}
      </div>
    );
  return <StationView b={brief.data} lang={lang} />;
}

function StationView({ b, lang }: { b: StationBrief; lang: Lang }) {
  const { t } = useTranslation();
  const tt = (k: string, o?: Record<string, unknown>) => String(t(k, o ?? {}));
  const nav = useNavigate();
  const loc = useLocation();
  const fixtures = useFixtures();
  const settings = usePublicSettings();
  const s = b.station;
  const c = contentFor(s.game);
  const pr = b.progress;

  // +GP of this check-in: Scanner passes the POST /checkins answer in the route state
  // Scanner passes { checkin: CheckinResponse }; older callers may pass { gp_awarded }
  const navState = loc.state as {
    gp_awarded?: number;
    checkin?: { gp_awarded?: number };
  } | null;
  const gpAwarded = Number(navState?.checkin?.gp_awarded ?? navState?.gp_awarded ?? (fixtures ? 20 : 0)) || 0;
  const [toast, setToast] = useState(gpAwarded > 0);
  useEffect(() => {
    if (!toast || VISUAL_MODE) return;
    const h = window.setTimeout(() => setToast(false), TOAST_MS);
    return () => window.clearTimeout(h);
  }, [toast]);

  // check-in countdown (token 30 min)
  const expires = pr.checkin ? Date.parse(pr.checkin.expires_at) : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (expires == null || VISUAL_MODE) return;
    const h = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(h);
  }, [expires]);
  const left = expires == null ? null : expires - now;
  const checkedIn = left != null && left > 0;
  useEffect(() => {
    if (left != null && left <= 0) nav(R.ErrCheckinExpired, { replace: true });
  }, [left, nav]);

  const name = s.name[lang] ?? s.name.th ?? '';
  const time = timeLabel(tt, b.params, c.timeUnit);
  const lives = livesOf(b.params);
  const maxAtk = settings.data?.max_atk[b.mode];
  const perDay = settings.data?.replays_per_day ?? pr.plays_today + pr.plays_left;
  const facts = b.facts[lang]?.length ? b.facts[lang] : b.facts.th;
  const line = b.mascot_lines?.[lang]?.[0] ?? b.mascot_lines?.th?.[0] ?? null;

  // main action: play (valid check-in) · replay limit reached · scan the station QR first
  const action =
    checkedIn && pr.plays_left > 0
      ? { to: P.intro(s.id), label: t('common_start'), aria: undefined, icon: <path d="M7 4.5v15l12-7.5z" /> }
      : checkedIn
        ? { to: R.ErrReplay, label: t('common_start'), aria: undefined, icon: <path d="M7 4.5v15l12-7.5z" /> }
        : {
            to: R.Scanner,
            label: t('mapscreen_scan_qr'),
            aria: t('station_scan_to_play'),
            icon: <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3z" />,
          };

  return (
    <StationScreen
      t={tt}
      lang={lang}
      no={s.id}
      name={name}
      title={gameTitle(tt, lang, s.game, b.intro?.title)}
      bg={c.bg}
      mascot={b.mascot}
      line={line}
      facts={facts}
      time={time}
      lives={lives}
      maxAtk={maxAtk}
      playsLeft={pr.plays_left}
      perDay={perDay}
      card={b.card}
      bestStep={pr.best_step}
      gpToast={toast ? gpAwarded : 0}
      left={left}
      back={R.MapScreen}
      action={action}
    />
  );
}
