// Station (/station/:id) — design/screens/Station.dc.html. Shown after a station check-in (Scanner → here):
// house name, the station card as a mystery cover (front once the player has it), the game, 3 facts, time / lives /
// max ATK of the run's mode, plays left today, +GP toast of the first check-in, then the check-in countdown.
// Start → GameIntro. No valid check-in → the button scans the QR instead. Errors → /err/… pages (docs/03 §8).
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Lang, StationBrief } from '@bcq/shared';
import { IMG, cardArt } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { VISUAL_MODE } from '@/app/env';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { useFixtures } from '@/api/client';
import { useStationBrief } from '@/api/walk';
import { usePublicSettings } from '@/api/settings';
import { PlantCard } from '@/components/PlantCard';
import { TIER_LABEL_KEY } from '@/components/PlantCard/cardAssets';
import { GameImage } from '@/components/GameImage';
import { MASCOT_NAME_KEY, contentFor, livesOf, mascotImg, timeLabel } from './stationContent';
import { mmss, routeForError } from './errors';

const INK = '#1B3B2B';
const ff = "Prompt, 'Noto Sans SC', sans-serif";
/** the +GP toast shows this long after a check-in, then the pill turns into the check-in countdown */
const TOAST_MS = 4000;
/** countdown pill turns red under this */
const WARN_MS = 5 * 60_000;

const root: React.CSSProperties = {
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  background: '#F7F2E6',
  fontFamily: ff,
  color: INK,
  display: 'flex',
  flexDirection: 'column',
  padding: '18px 18px 26px',
  gap: 14,
};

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
      <div lang={LANG_TAG[lang]} style={{ ...root, justifyContent: 'center', alignItems: 'center' }}>
        {brief.error ? (
          <button type="button" onClick={() => brief.refetch()} style={{ height: 56, padding: '0 24px', borderRadius: 18, border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}`, background: '#FFFDF8', color: INK, fontFamily: ff, fontWeight: 900, fontSize: 18 }}>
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
  const navState = loc.state as { gp_awarded?: number; checkin?: { gp_awarded?: number } } | null;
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
  const owned = pr.best_step != null;

  const pill: React.CSSProperties = { marginLeft: 'auto', height: 40, padding: '0 14px', borderRadius: 999, border: `3px solid ${INK}`, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 18 };
  const tile: React.CSSProperties = { background: '#FFFDF8', border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}`, borderRadius: 18, padding: '10px 4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 };
  const factRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 14, background: '#FFFDF8', border: `2px solid ${INK}`, fontWeight: 800, fontSize: 15, lineHeight: 1.3 };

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
    <div lang={LANG_TAG[lang]} style={root}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Link to={R.MapScreen} aria-label={t('common_back_to_map')} style={{ width: 50, height: 50, borderRadius: 16, background: '#FFFDF8', border: `3px solid ${INK}`, boxSizing: 'border-box', boxShadow: `0 4px 0 ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: INK }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <span style={{ height: 40, padding: '0 14px', borderRadius: 999, background: INK, color: '#F7F2E6', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 18 }}>{t('station_no_n', { n: s.id })}</span>
        {toast ? (
          <span role="status" style={{ ...pill, background: '#E8C95A', animation: 'toast 1.2s ease-out both' }}>
            +{fmtNum(gpAwarded)} GP
          </span>
        ) : checkedIn ? (
          <span role="timer" aria-label={t('station_checkin_left', { time: mmss(left) })} style={{ ...pill, gap: 6, background: left < WARN_MS ? '#F6C9BE' : '#FFFDF8', fontVariantNumeric: 'tabular-nums' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
              <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
            </svg>
            {mmss(left)}
          </span>
        ) : null}
      </div>

      <div style={{ position: 'relative', height: 270, flexShrink: 0, borderRadius: 28, border: `3px solid ${INK}`, boxShadow: `0 6px 0 ${INK}`, overflow: 'hidden', background: '#CFE6DA' }}>
        <GameImage src={IMG[c.bg]} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '58%', width: 480, height: 480, margin: '-240px 0 0 -240px', borderRadius: '50%', background: 'repeating-conic-gradient(rgba(255, 253, 248, 0.6) 0 10deg, rgba(255, 253, 248, 0) 10deg 24deg)', WebkitMaskImage: 'radial-gradient(circle, #000 15%, transparent 62%)', maskImage: 'radial-gradient(circle, #000 15%, transparent 62%)', animation: 'spin 22s linear infinite' }} />
        <h1 style={{ position: 'absolute', left: 0, right: 0, top: 14, margin: 0, textAlign: 'center', fontWeight: 900, fontSize: 38, color: '#FFFDF8', textShadow: `0 3px 0 ${INK}, 3px 0 0 ${INK}, -3px 0 0 ${INK}, 0 -3px 0 ${INK}, 2px 2px 0 ${INK}, -2px -2px 0 ${INK}, 2px -2px 0 ${INK}, -2px 2px 0 ${INK}, 0 6px 0 #0E2419` }}>{name}</h1>
        <div aria-label={owned ? undefined : t('station_mystery_card')} role={owned ? undefined : 'img'} style={{ position: 'absolute', right: 26, top: 92, perspective: 600 }}>
          <div style={{ borderRadius: 6, boxShadow: '0 5px 0 #0E2419', animation: 'flip__Station 4s ease-in-out infinite' }}>
            {owned ? (
              <PlantCard {...cardProps(b)} width={110} effects={false} />
            ) : (
              <PlantCard cardName={t('station_mystery_card')} tier="common" side="cover" width={110} />
            )}
          </div>
        </div>
        <span aria-hidden="true" style={{ position: 'absolute', right: 18, top: 82, fontSize: 22, color: '#E8C95A', animation: 'twinkle 1.6s ease-in-out infinite' }}>
          ✦
        </span>
        <span aria-hidden="true" style={{ position: 'absolute', right: 124, top: 220, fontSize: 16, color: '#FFFDF8', animation: 'twinkle 1.3s ease-in-out .5s infinite' }}>
          ✦
        </span>
        <GameImage src={mascotImg(b.mascot)} alt={t(MASCOT_NAME_KEY[b.mascot])} style={{ position: 'absolute', left: 14, bottom: 6, width: 176, height: 196, objectFit: 'contain', animation: 'bob__Station 2.4s ease-in-out infinite' }} />
      </div>

      <div style={{ textAlign: 'center' }}>
        <div style={{ fontWeight: 900, fontSize: 30, lineHeight: 1.15 }}>{t(`gameintro_${c.s}_title`)}</div>
        {owned ? (
          <div style={{ marginTop: 4, fontWeight: 800, fontSize: 16, color: '#55685C' }}>
            {t('station_best_n', { n: pr.best_step, tier: t(TIER_LABEL_KEY[b.card.tier]) })}
          </div>
        ) : null}
      </div>

      {line ? (
        <div style={{ ...factRow, background: '#E8F3EA' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="#2F7D4A" aria-hidden="true" style={{ flexShrink: 0 }}>
            <path d="M4 4h16v12H9l-5 4z" />
          </svg>
          <span>
            {t(MASCOT_NAME_KEY[b.mascot])}: {line}
          </span>
        </div>
      ) : null}

      {facts.length ? (
        <div role="list" aria-label={t('station_facts')} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {facts.slice(0, 3).map((f, i) => (
            <div key={i} role="listitem" style={factRow}>
              <span aria-hidden="true" style={{ color: '#2F7D4A', fontSize: 18 }}>
                ✦
              </span>
              {f}
            </div>
          ))}
        </div>
      ) : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
        <div style={tile}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#2B7FAE" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
            <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
          </svg>
          <span style={{ fontWeight: 900, fontSize: 22 }}>{time ?? '–'}</span>
        </div>
        <div style={tile} role="img" aria-label={lives != null ? t('station_lives_n', { n: lives }) : t('station_no_lives')}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="#C8553D" stroke={INK} strokeWidth="1.6" aria-hidden="true">
            <path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z" />
          </svg>
          <span aria-hidden="true" style={{ fontWeight: 900, fontSize: 22 }}>{lives != null ? `× ${lives}` : '∞'}</span>
        </div>
        <div style={{ ...tile, background: '#E8C95A' }}>
          <span style={{ fontWeight: 900, fontSize: 15, lineHeight: '28px' }}>{t('station_max_atk')}</span>
          <span style={{ fontWeight: 900, fontSize: 22 }}>{maxAtk != null ? fmtNum(maxAtk) : '–'}</span>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16, color: '#55685C' }}>
        {t('station_plays')}
        <span role="img" aria-label={t('station_plays_left_n', { n: pr.plays_left, total: perDay })} style={{ display: 'inline-flex', gap: 8 }}>
          {Array.from({ length: Math.max(perDay, pr.plays_left) }, (_, i) => (
            <svg key={i} width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" style={{ opacity: i < pr.plays_left ? 1 : 0.3 }}>
              <path d="M4 20C4 10 10 4 20 4c0 10-6 16-16 16z" fill={i < pr.plays_left ? '#2F7D4A' : '#FFFDF8'} stroke={INK} strokeWidth="1.5" />
            </svg>
          ))}
        </span>
      </div>

      <Link to={action.to} aria-label={action.aria} style={{ position: 'relative', overflow: 'hidden', marginTop: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, height: 72, borderRadius: 24, background: '#2F7D4A', border: `3px solid ${INK}`, boxShadow: `0 7px 0 ${INK}`, color: '#FFFFFF', fontWeight: 900, fontSize: 30, textShadow: '0 2px 0 #1B5A33', textDecoration: 'none', animation: 'pulse__Station 1.4s ease-in-out infinite' }}>
        <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.4s ease-in-out infinite' }} />
        <svg width="28" height="28" viewBox="0 0 24 24" fill="#FFFFFF" aria-hidden="true">
          {action.icon}
        </svg>
        {action.label}
      </Link>
    </div>
  );
}

/** PlantCard props from the brief's CardView (front, once the player owns the card) */
function cardProps(b: StationBrief) {
  const c = b.card;
  return { cardName: c.cardName, sci: c.sci, status: c.status, cites: c.cites, station: c.station, fact: c.fact, tier: c.tier, atk: c.atk, step: c.step, no: c.no, art: c.art ? cardArt(c.art) : null, element: c.element };
}
