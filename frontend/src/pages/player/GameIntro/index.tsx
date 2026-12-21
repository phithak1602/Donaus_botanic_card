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
import { IMG } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang } from '@/i18n';
import { useFixtures } from '@/api/client';
import { useStationBrief } from '@/api/walk';
import { GameImage } from '@/components/GameImage';
import { hasGame, loadGame } from '@/games/registry';
import { missingCapabilities } from '@/games/_shared/capabilities';
import type { Capability } from '@/games/types';
import { contentFor, isMode, mascotImg, timeLabel, MASCOT_NAME_KEY } from '../Station/stationContent';
import { routeForError } from '../Station/errors';
import { BackButton } from '@/components/GameButton';
import {
  cream,
  creamA,
  forest,
  forestA,
  forestGround,
  gold,
  goldA,
  goldDeep,
  goldPill,
  lime,
  listRow,
  lineOnCream,
  primaryButton,
  purple,
  saleRed,
  secondaryButton,
} from '@/theme/themeA';

const RULE_TILE = [lime, gold, purple] as const;
const ff = "Prompt, 'Noto Sans SC', sans-serif";
/** seconds counted down after Start */
const COUNT_FROM = 3;

const root: React.CSSProperties = {
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  ...forestGround,
  fontFamily: ff,
  color: cream,
  display: 'flex',
  flexDirection: 'column',
  position: 'relative',
  overflow: 'hidden',
  padding: '16px 16px 26px',
  gap: 14,
};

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
      <div lang={LANG_TAG[lang]} style={{ ...root, justifyContent: 'center', alignItems: 'center' }}>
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
  const pill: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 40, borderRadius: 999 };

  return (
    <div lang={LANG_TAG[lang]} style={root}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
        <BackButton to={P.station(s.id)} label={t('common_back')} />
        <span
          style={{
            ...pill,
            ...goldPill,
            background: gold,
            padding: '0 14px',
            color: forest,
            fontWeight: 800,
            fontSize: 17,
          }}
        >
          {t('gameintro_station_n', { n: s.id })}
        </span>
        <span
          style={{
            ...pill,
            ...goldPill,
            marginLeft: 'auto',
            padding: '0 12px',
            color: forest,
            fontWeight: 800,
            fontSize: 16,
          }}
        >
          {t(`gameintro_${mode}`)}
          {time ? ` ${time}` : ''}
        </span>
      </div>
      <h1
        style={{
          position: 'relative',
          margin: 0,
          fontWeight: 800,
          fontSize: 36,
          lineHeight: 1.1,
          textAlign: 'center',
          color: cream,
          textShadow: `0 3px 0 ${forest}, 3px 0 0 ${forest}, -3px 0 0 ${forest}, 0 -3px 0 ${forest}, 0 6px 0 ${forest}`,
          animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both',
        }}
      >
        {t(`gameintro_${c.s}_title`)}
      </h1>
      <ol
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 8,
          margin: 0,
          padding: 0,
          listStyle: 'none',
        }}
      >
        {c.rules.map((r, i) => (
          <li
            key={r.key}
            style={{
              ...listRow,
              minHeight: 150,
              padding: '8px 4px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              animation: `rise .5s ease-out ${(0.1 + i * 0.1).toFixed(1)}s both`,
            }}
          >
            <span
              style={{
                position: 'relative',
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: r.no ? lineOnCream : RULE_TILE[i],
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              <GameImage
                src={IMG[r.img]}
                alt=""
                aria-hidden="true"
                style={{ width: 58, height: 58, objectFit: 'contain' }}
              />
              {r.no ? (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 4,
                    borderRadius: '50%',
                    border: `4px solid ${saleRed}`,
                    background: `linear-gradient(45deg, transparent 46%, ${saleRed} 46%, ${saleRed} 54%, transparent 54%)`,
                  }}
                />
              ) : null}
            </span>
            <span style={{ fontWeight: 800, fontSize: 16, textAlign: 'center', lineHeight: 1.15 }}>
              {r.param ? t(r.key, { n: params[r.param] ?? '' }) : t(r.key)}
            </span>
          </li>
        ))}
      </ol>
      {/* the stage: the game's scene faded in a circle, sun rays, the host standing in the middle, the tip above */}
      <div
        style={{
          position: 'relative',
          flex: '1 0 230px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          animation: 'rise .5s ease-out .35s both',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '62%',
            width: 640,
            height: 640,
            margin: '-320px 0 0 -320px',
            borderRadius: '50%',
            background: `repeating-conic-gradient(${goldA(0.28)} 0 8deg, ${goldA(0)} 8deg 20deg)`,
            WebkitMaskImage: 'radial-gradient(circle, #000 12%, transparent 56%)',
            maskImage: 'radial-gradient(circle, #000 12%, transparent 56%)',
            animation: 'spin 22s linear infinite',
            pointerEvents: 'none',
          }}
        />
        <GameImage
          src={IMG[c.bg]}
          alt=""
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '62%',
            width: 300,
            height: 300,
            margin: '-150px 0 0 -150px',
            borderRadius: '50%',
            objectFit: 'cover',
            opacity: 0.5,
            WebkitMaskImage: 'radial-gradient(circle, #000 35%, transparent 70%)',
            maskImage: 'radial-gradient(circle, #000 35%, transparent 70%)',
            pointerEvents: 'none',
          }}
        />
        <div
          style={{
            position: 'relative',
            maxWidth: 330,
            padding: '10px 18px',
            boxSizing: 'border-box',
            borderRadius: 22,
            background: cream,
            color: forest,
            border: `3px solid ${gold}`,
            boxShadow: `0 4px 0 ${goldDeep}`,
            fontWeight: 700,
            fontSize: 18,
            lineHeight: 1.3,
            textAlign: 'center',
            animation: 'pop .5s cubic-bezier(.3,1.6,.5,1) .5s both',
          }}
        >
          {t(`gameintro_${c.s}_tip`)}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              bottom: -11,
              width: 18,
              height: 18,
              marginLeft: -9,
              background: cream,
              borderRight: `3px solid ${gold}`,
              borderBottom: `3px solid ${gold}`,
              transform: 'rotate(45deg)',
              borderBottomRightRadius: 4,
            }}
          />
        </div>
        <div
          style={{
            position: 'relative',
            flex: '1 1 0',
            minHeight: 130,
            width: '100%',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-end',
            paddingTop: 10,
            boxSizing: 'border-box',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 0,
              width: 190,
              height: 34,
              marginLeft: -95,
              borderRadius: '50%',
              background: `radial-gradient(closest-side, ${goldA(0.55)}, ${goldA(0.18)} 60%, transparent)`,
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 6,
              width: 120,
              height: 16,
              marginLeft: -60,
              borderRadius: '50%',
              background: `radial-gradient(closest-side, ${forestA(0.6)}, transparent)`,
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 'calc(50% - 110px)',
              top: '28%',
              fontSize: 22,
              color: gold,
              animation: 'twinkle 1.6s ease-in-out infinite',
            }}
          >
            ✦
          </span>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 'calc(50% + 92px)',
              top: '48%',
              fontSize: 16,
              color: cream,
              animation: 'twinkle 1.3s ease-in-out .5s infinite',
            }}
          >
            ✦
          </span>
          <GameImage
            src={mascotImg(b.mascot)}
            alt={t(MASCOT_NAME_KEY[b.mascot])}
            style={{
              position: 'relative',
              height: '100%',
              maxHeight: 300,
              maxWidth: '86%',
              marginBottom: 12,
              objectFit: 'contain',
              objectPosition: '50% 100%',
              WebkitMaskImage: 'linear-gradient(180deg, #000 88%, transparent)',
              maskImage: 'linear-gradient(180deg, #000 88%, transparent)',
              animation: 'bob 2.4s ease-in-out infinite',
            }}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={start}
        aria-disabled={count != null}
        data-sfx="none"
        style={{
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          width: '100%',
          padding: 0,
          ...primaryButton,
          height: 74,
          fontFamily: ff,
          fontSize: 26,
          cursor: 'pointer',
          animation: 'pulse 1.6s ease-in-out infinite',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: '40%',
            background: `linear-gradient(105deg, transparent, ${creamA(0.5)}, transparent)`,
            animation: 'shine 2.6s ease-in-out infinite',
          }}
        />
        {t('common_start')}
      </button>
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
    </div>
  );
}
