// The popup of a station tapped on the map (owner, 2026-12-08: "the map fills its frame; tapping a point opens a
// popup instead, with a cross at the top right to close it"). It says what the station is (greenhouse, its star
// plant with the card art or the station's own picture, game, state), how far and which way from the player (arrow on the map's orientation;
// the map also draws a line), and has the buttons: scan this station's QR (→ /scan?station=N), open the station
// when it is checked in / played (then the main button, with scanning again as an icon), and in mock mode "จำลอง" (= "จำลองสแกนจุด N": today's QR of N through the same
// check-in as a camera scan; a tester's tool, Thai only). ✕ / Escape close it.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@bcq/shared';
import { IMG, cardArt, type ImageName } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { P } from '@/app/paths';
import { fmtNum } from '@/i18n';
import { contentFor, gameTitle } from '../Station/stationContent';
import { pickText } from './mapGeo';
import { buttonGreen, cream, forest, forestA, gold, goldDeep, lime, lineOnCream, mutedOnCream, saleRed } from '@/theme/themeA';
import { canOpen, roundDistance, type MapStation } from './stations';

const INK = forest;

export interface StationCardProps {
  s: MapStation;
  lang: Lang;
  /** metres from the player, null without a position */
  distance: number | null;
  /** direction on the map in degrees (0 = up, clockwise), null without a position */
  bearing: number | null;
  /** ✕, Escape */
  onClose: () => void;
  arrived?: boolean;
  /** mock mode: send today's QR of this station */
  onMockScan?: () => void;
  mockBusy?: boolean;
}

export function StationCard({ s, lang, distance, bearing, onClose, arrived = false, onMockScan, mockBusy }: StationCardProps) {
  const { t } = useTranslation();
  const v = s.view;
  const game = v ? gameTitle((k) => t(k), lang, v.game, v.title) : '';
  const plant = v ? pickText(v.plant.name, lang) : '';
  const house = v ? pickText(v.name, lang) : '';
  const dist = distance != null ? roundDistance(distance) : null;
  const badge = s.closed
    ? { key: 'mapscreen_badge_closed', bg: lineOnCream, fg: mutedOnCream }
    : s.state === 'perfect'
      ? { key: 'mapscreen_badge_perfect', bg: gold, fg: INK }
      : s.state === 'passed'
        ? { key: 'mapscreen_badge_played', bg: buttonGreen, fg: cream }
        : s.state === 'ready'
          ? { key: 'mapscreen_badge_ready', bg: lime, fg: INK }
          : null;
  const open = canOpen(s);
  const line: CSSProperties = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  // narrow phones / long names (en, zh): two lines before the "…"
  const two: CSSProperties = { minWidth: 0, overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflowWrap: 'anywhere' };
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  return (
    <section
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label={t('mapscreen_station_n', { n: s.id })}
      data-testid="station-card"
      data-station={s.id}
      style={{ position: 'relative', outline: 'none', background: cream, border: `3px solid ${gold}`, boxShadow: `0 4px 0 ${goldDeep}, 0 12px 28px ${forestA(0.35)}`, borderRadius: 24, padding: 12, display: 'flex', flexDirection: 'column', gap: 10, animation: 'pop .35s cubic-bezier(.3,1.6,.5,1) both' }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={t('common_close')}
        data-sfx="close"
        style={{ position: 'absolute', right: -10, top: -12, width: 44, height: 44, padding: 0, borderRadius: '50%', border: `3px solid ${cream}`, background: saleRed, boxShadow: `0 3px 0 ${forest}`, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1 }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingRight: 8 }}>
        <StationThumb key={s.id} art={v?.plant.art ?? null} icon={v ? contentFor(v.game) : null} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 2, minWidth: 0 }}>
            <span style={{ fontWeight: 900, fontSize: 19, lineHeight: 1.2, whiteSpace: 'nowrap' }}>{t('mapscreen_station_n', { n: s.id })}</span>
            {badge ? (
              <span style={{ ...line, maxWidth: '100%', display: 'inline-block', height: 22, lineHeight: '20px', padding: '0 8px', borderRadius: 999, background: badge.bg, color: badge.fg, border: `2px solid ${INK}`, boxSizing: 'border-box', fontWeight: 800, fontSize: 16 }}>
                {t(badge.key)}
              </span>
            ) : null}
          </div>
          {house ? <div style={{ ...two, fontWeight: 800, fontSize: 16, lineHeight: 1.25 }}>{t('mapscreen_house', { name: house })}</div> : null}
          {plant ? (
            <div style={{ minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 5, fontWeight: 700, fontSize: 16, lineHeight: 1.25, color: mutedOnCream }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill={lime} stroke={buttonGreen} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }}>
                <path d="M12 21v-9M12 12c-3 0-7-2-7-7 4 0 7 2 7 7zM12 12c3 0 7-2 7-7-4 0-7 2-7 7z" />
              </svg>
              <span style={two}>{t('mapscreen_station_plant', { name: plant })}</span>
            </div>
          ) : null}
          {game ? (
            <div style={{ minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 5, fontWeight: 700, fontSize: 16, lineHeight: 1.25, color: mutedOnCream }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill={gold} stroke={goldDeep} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }}>
                <path d="M6 8h12a4 4 0 0 1 4 4v1a4 4 0 0 1-7 2.6L14 14h-4l-1 1.6A4 4 0 0 1 2 13v-1a4 4 0 0 1 4-4zM7 11v3M5.5 12.5h3M16 11.5h.01M18 13.5h.01" />
              </svg>
              <span style={two}>{t('mapscreen_station_game', { name: game })}</span>
            </div>
          ) : null}
        </div>
        <div style={{ width: 'clamp(54px, 17vw, 64px)', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          {bearing != null && dist ? (
            <>
              <span
                role="img"
                aria-label={t('mapscreen_direction_aria', { n: s.id })}
                style={{ width: 40, height: 40, borderRadius: '50%', background: gold, border: `3px solid ${INK}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" style={{ transform: `rotate(${Math.round(bearing)}deg)`, transition: 'transform .4s' }} aria-hidden="true">
                  <path d="M12 2l7 18-7-4-7 4z" fill={INK} />
                </svg>
              </span>
              <span style={{ fontWeight: 900, fontSize: 16, whiteSpace: 'nowrap' }}>
                {dist.unit === 'm' ? t('mapscreen_dist_m', { m: fmtNum(dist.value, lang) }) : t('mapscreen_dist_km', { km: fmtNum(dist.value, lang) })}
              </span>
            </>
          ) : (
            <span style={{ fontWeight: 700, fontSize: 16, lineHeight: 1.15, color: mutedOnCream, textAlign: 'center' }}>{t('mapscreen_turn_on_location')}</span>
          )}
        </div>
      </div>

      {arrived ? (
        <p role="status" data-testid="station-arrived" style={{ margin: 0, fontWeight: 800, fontSize: 17, lineHeight: 1.6, color: buttonGreen }}>
          {t('mapscreen_arrived', { n: s.id })}
        </p>
      ) : null}
      <div style={{ display: 'flex', gap: 8 }}>
        {open ? (
          <>
            <Link to={P.station(s.id)} style={{ ...BTN, ...GREEN, flex: 1, fontSize: 18 }}>
              <span style={line}>{t('mapscreen_open_station')}</span>
            </Link>
            {/* already checked in: scanning again is the second button, an icon (the two labels did not fit side by side) */}
            <Link to={P.scanAt(s.id)} aria-label={t('mapscreen_scan_here')} title={t('mapscreen_scan_here')} style={{ ...BTN, width: 50, flexShrink: 0, padding: 0, background: cream }}>
              <ScanIcon color={INK} />
            </Link>
          </>
        ) : (
          <Link
            to={P.scanAt(s.id)}
            style={{ ...BTN, ...GREEN, position: 'relative', overflow: 'hidden', flex: 1, fontSize: 18 }}
          >
            <ScanIcon color={cream} />
            <span style={line}>{t('mapscreen_scan_here')}</span>
          </Link>
        )}
        {onMockScan ? (
          <button
            type="button"
            onClick={onMockScan}
            disabled={mockBusy}
            aria-label={`จำลองสแกนจุด ${s.id}`}
            data-testid="mock-scan"
            style={{ flexShrink: 0, minHeight: 50, padding: '0 8px', borderRadius: 16, border: `2px dashed ${buttonGreen}`, background: cream, color: INK, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", fontWeight: 800, fontSize: 16, cursor: 'pointer', whiteSpace: 'nowrap', opacity: mockBusy ? 0.7 : 1 }}
          >
            จำลอง
          </button>
        ) : null}
      </div>
    </section>
  );
}

const BTN: CSSProperties = { minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, padding: '0 12px', borderRadius: 16, border: `3px solid ${gold}`, boxShadow: `0 4px 0 ${goldDeep}`, boxSizing: 'border-box', color: INK, fontWeight: 900, whiteSpace: 'nowrap' };
const GREEN: CSSProperties = { background: buttonGreen, color: cream, boxShadow: `0 4px 0 ${forest}` };

function ScanIcon({ color }: { color: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10" />
    </svg>
  );
}

/** The plant card's art, or (no art yet / it does not load) the station's own picture on its colour, so every
 *  station looks different (owner, 2026-12-08: the stations all showed the same pot). */
function StationThumb({ art, icon }: { art: string | null; icon: { icon: ImageName; tint: string } | null }) {
  const [broken, setBroken] = useState(false);
  const box: CSSProperties = { width: 'clamp(54px, 17vw, 66px)', height: 'clamp(54px, 17vw, 66px)', flexShrink: 0, borderRadius: 14, border: `3px solid ${INK}`, boxSizing: 'border-box' };
  if (art && !broken) {
    return <GameImage src={cardArt(art)} alt="" onError={() => setBroken(true)} style={{ ...box, objectFit: 'cover', background: lineOnCream }} />;
  }
  return (
    <span aria-hidden="true" style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: 'center', background: icon?.tint ?? lineOnCream, overflow: 'hidden' }}>
      <GameImage src={icon ? IMG[icon.icon] : IMG.placeholder_card_art} alt="" style={{ width: '78%', height: '78%', objectFit: 'contain', filter: `drop-shadow(0 2px 0 ${forestA(0.25)})` }} />
    </span>
  );
}
