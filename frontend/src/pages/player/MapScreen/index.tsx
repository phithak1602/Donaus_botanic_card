// MapScreen (/map), design: handoff/design/screens/MapScreen.dc.html (docs/02, docs/03 §3).
// GET /me/run/current → progress x/10, GP and the state of the 10 stations (locked / ready / passed / perfect);
// GET /stations → names, open/closed, lat/lng. Geolocation → "you are here" dot + accuracy circle and the
// nearest open station (yellow marker + arrow). Marker geometry: ./mapGeo.ts.
// Owner, 2026-12-08: the map fills its frame; tapping a station opens its popup (StationCard: what it is, how far
// and which way + a dashed line from "you are here", scan its QR), closed with its ✕, Escape or a tap on the map.
// The popup opens on the half of the map away from the station, so the station and the line stay in sight.
// The first visit of an app version also downloads the walk's files in a popup (PreloadPopup; was /preload).
// One screen, no scrolling: the map takes the height left between the header and the tab bar and the artwork zooms
// to fill it with all 10 stations in it (mapGeo `mapView`); the markers follow the zoom (`markerSize`). Top left:
// back to the first page (HomeButton).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { TabBar } from '@/components/TabBar';
import { HomeButton } from '@/components/HomeButton';
import RenameNotice from '@/components/RenameNotice';
import { R } from '@/app/paths';
import { FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { HANDOFF_PARAM } from '@bcq/shared';
import { useHandoffCode } from '@/app/handoff';
import { useInstallState } from '@/offline/installPrompt';
import { DESIGN_PROGRESS, preloadedBefore } from '@/offline/preload';
import { LANGS, LANG_TAG, fmtNum } from '@/i18n';
import { useCurrentRun, useMe } from '@/api/onboarding';
import { useMockStationQrs, useStations } from '@/api/walk';
import { useScanSubmit } from '../Scanner/useScanSubmit';
import { PreloadPopup } from './PreloadPopup';
import { StationCard } from './StationCard';
import { HeadingLayer } from './HeadingLayer';
import {
  ART_BOX,
  DESIGN_BOX,
  LANDMARKS,
  MAP_CALIBRATION,
  MARKER,
  PARKING_PX,
  STATION_IDS,
  mapView,
  markerSize,
  pickText,
  stationCentre,
} from './mapGeo';
import { distanceM } from './mapGeo';
import { ARRIVE_M, arrivedStation, isDone, mapStations, nearestStation, type MapStation } from './stations';
import { useGeo } from './useGeo';
import { ExplorerAlert } from '../ExplorerAR/ExplorerAlert';
import { DemoSlot } from '@/demo';
import MapTour from './MapTour';
import {
  cream,
  creamA,
  forest,
  forestGround,
  gold,
  goldA,
  goldDeep,
  goldPill,
  goldRim,
  goldRimInner,
  leaf,
  lineOnCream,
  mutedOnCream,
  saleRed,
} from '@/theme/themeA';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const INK = forest;
const IDS = STATION_IDS;
/** space around the station popup inside the map */
const CARD_GAP = 8;

export default function MapScreen() {
  const { t, i18n } = useTranslation();
  const lang = (LANGS.includes(i18n.language as Lang) ? i18n.language : 'th') as Lang;
  const account = useMe();
  const current = useCurrentRun(true, true);
  const [qs] = useSearchParams();
  const stationsQ = useStations();
  const { pos } = useGeo();

  // map box size (content box of the bordered frame) → zoom of the artwork
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: DESIGN_BOX.w, h: DESIGN_BOX.h });
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const read = () =>
      setBox((b) =>
        b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight },
      );
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // the station whose popup is open (null = none)
  const [picked, setPicked] = useState<number | null>(null);
  const [arrivedAt, setArrivedAt] = useState<number | null>(null);
  const closePopup = useCallback(() => setPicked(null), []);
  const mockQr = useMockStationQrs(import.meta.env.DEV && !VISUAL_MODE && !FIXTURE_MODE);
  const scan = useScanSubmit();

  // download popup: once per app version (fixture / demo: ?preload=1 shows the design's frozen state)
  const [preload, setPreload] = useState(() =>
    FIXTURE_MODE ? qs.get('preload') === '1' : !VISUAL_MODE && !preloadedBefore(),
  );
  const closePreload = useCallback(() => setPreload(false), []);

  // iPhone Safari: "add to home screen" may save this address, so it carries the sign-in code (app/handoff.tsx)
  const install = useInstallState();
  const handoff = useHandoffCode();
  useEffect(() => {
    if (install !== 'ios') return;
    const u = new URL(location.href);
    if (handoff) u.searchParams.set(HANDOFF_PARAM, handoff);
    else if (u.searchParams.has(HANDOFF_PARAM)) u.searchParams.delete(HANDOFF_PARAM);
    else return;
    history.replaceState(history.state, '', `${u.pathname}${u.search}${u.hash}`);
  }, [install, handoff]);

  const run = current.data?.run ?? null;
  const list = useMemo(() => mapStations(stationsQ.data, run?.stations, IDS), [stationsQ.data, run?.stations]);
  const nearest = useMemo(() => nearestStation(list, pos), [list, pos]);
  const arrived = useMemo(() => (VISUAL_MODE ? null : arrivedStation(list, pos)), [list, pos]);
  const stillNear = useMemo(() => arrivedStation(list, pos, ARRIVE_M + 15), [list, pos]);
  const prompted = useRef<Set<number>>(new Set());
  useEffect(() => {
    for (const id of [...prompted.current]) if (id !== stillNear) prompted.current.delete(id);
    if (arrived == null || prompted.current.has(arrived) || preload) return;
    if (picked != null && picked !== arrived) return;
    prompted.current.add(arrived);
    setPicked(arrived);
    setArrivedAt(arrived);
    navigator.vibrate?.(80);
  }, [arrived, stillNear, picked, preload]);

  if (current.isSuccess && !current.isFetching && !run) return <Navigate to={R.Mode} replace />;
  if (run?.status === 'expired') return <Navigate to={R.ErrRunExpired} replace />;
  if (run?.status === 'refunded') return <Navigate to={R.Mode} replace />;

  const done = run?.stations_done ?? 0;
  const total = run?.stations_total ?? 10;
  const gp = current.data?.gp_balance ?? 0;
  const view = mapView(box.w, box.h);
  const at = (x: number, y: number): [number, number] => [x * view.s + view.ox, y * view.s + view.oy];
  const mk = markerSize(view.s);
  // labels shrink with the map, a little less than it (still readable)
  const labelScale = Math.min(1.1, Math.max(0.75, view.s));

  // the station in the popup
  const shown: MapStation | null = picked != null ? (list.find((s) => s.id === picked) ?? null) : null;

  // "you are here" (map px, may be off the map) and the dot only when it falls on the map; off the map a notice
  // says so (owner, 2026-12-09: tell the player, never lock the game)
  let mePx: [number, number] | null = null;
  let me: { x: number; y: number; r: number } | null = null;
  if (pos) {
    const [dx, dy] = MAP_CALIBRATION.toPx(pos);
    mePx = at(dx, dy);
    const [x, y] = mePx;
    if (x >= -12 && y >= -12 && x <= box.w + 12 && y <= box.h + 12)
      me = { x, y, r: pos.accuracy * MAP_CALIBRATION.pxPerM * view.s };
  }
  const offMap = !!pos && !me;

  // way to the shown station: distance (GPS) and the direction on the map (0° = up, clockwise)
  const shownAt = shown ? at(...stationCentre(shown.id, shown.view)) : null;
  const shownLatLng =
    shown?.view?.lat != null && shown.view.lng != null ? { lat: shown.view.lat, lng: shown.view.lng } : null;
  const distance = pos && shownLatLng ? distanceM(pos, shownLatLng) : null;
  const bearing =
    mePx && shownAt && distance != null
      ? (Math.atan2(shownAt[0] - mePx[0], -(shownAt[1] - mePx[1])) * 180) / Math.PI
      : null;

  const tap = (s: MapStation) => {
    setPicked(s.id);
    setArrivedAt(s.id === arrived ? s.id : null);
  };
  // the popup goes to the half of the map away from the station
  const popupAtTop = shownAt ? shownAt[1] > box.h / 2 : false;
  const mockCode = shown ? mockQr.data?.stations.find((x) => x.id === shown.id)?.qr : undefined;

  // the ▼ over the nearest station, left out when it would sit on another station (the west row: houses 12 m
  // apart); the nearest marker still pulses yellow
  const arrowCenter = nearest ? at(...stationCentre(nearest.id, list.find((s) => s.id === nearest.id)?.view)) : null;
  const arrowLift = mk / 2 + Math.round(31 * (mk / MARKER));
  const arrowBlocked =
    !!arrowCenter &&
    list.some((o) => {
      if (o.id === nearest?.id) return false;
      const [x, y] = at(...stationCentre(o.id, o.view));
      return (
        Math.abs(x - arrowCenter[0]) < mk * 0.9 && Math.abs(y - (arrowCenter[1] - arrowLift + mk * 0.2)) < mk * 0.8
      );
    });
  const arrowAt = arrowBlocked ? null : arrowCenter;

  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        ...forestGround,
        fontFamily: FONT,
        color: INK,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ padding: '18px 14px 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <HomeButton
          style={{
            borderRadius: 14,
            background: cream,
            border: `3px solid ${gold}`,
            boxShadow: `0 3px 0 ${goldDeep}`,
            color: INK,
          }}
        />
        <div
          data-tour="map-progress"
          style={{
            ...goldPill,
            flex: 1,
            minWidth: 0,
            height: 48,
            borderRadius: 24,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 12px 6px',
            position: 'relative',
          }}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill={gold}
            stroke={goldDeep}
            strokeWidth="1.6"
            strokeLinejoin="round"
            aria-hidden="true"
            style={{ flexShrink: 0 }}
          >
            <path d={STAR} />
          </svg>
          <span
            style={{
              fontWeight: 800,
              fontSize: 18,
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            }}
          >
            {done}/{total}
          </span>
          <span
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-label={`${done}/${total}`}
            style={{
              overflow: 'hidden',
              position: 'absolute',
              left: 14,
              right: 14,
              bottom: 5,
              height: 5,
              borderRadius: 999,
              background: lineOnCream,
            }}
          >
            <span
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: `${total ? Math.min(100, (done / total) * 100) : 0}%`,
                background: leaf,
              }}
            />
            <span
              style={
                {
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: '20%',
                  background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.7), transparent)',
                  animation: 'shine 2.4s ease-in-out infinite',
                  ['--shine-from' as string]: '-300%',
                  ['--shine-to' as string]: '650%',
                } as CSSProperties
              }
            />
          </span>
        </div>
        <span
          data-tour="map-gp"
          style={{
            ...goldPill,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 48,
            padding: '0 12px 0 8px',
            borderRadius: 24,
            fontWeight: 800,
            fontSize: 18,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <GameImage src={IMG.coin} alt="" aria-hidden="true" style={{ width: 26, height: 26, objectFit: 'contain' }} />
          {fmtNum(gp, lang)}
        </span>
        <Link
          to={R.Leaderboard}
          data-tour="map-rank"
          aria-label={t('common_ranks')}
          style={{
            width: 48,
            height: 48,
            flexShrink: 0,
            borderRadius: 14,
            background: gold,
            border: `3px solid ${cream}`,
            boxShadow: `0 3px 0 ${goldDeep}`,
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: INK,
          }}
        >
          <GameImage
            src={IMG.trophy}
            alt=""
            aria-hidden="true"
            style={{ width: 30, height: 30, objectFit: 'contain' }}
          />
        </Link>
      </div>

      {/* the map takes the height that is left; the artwork zooms so the stations fit above the card */}
      <div
        data-tour="map-area"
        style={{ ...goldRim(28), display: 'flex', flex: '1 1 0', minHeight: 360, margin: '6px 12px 0' }}
      >
        <div
          ref={boxRef}
          style={{ ...goldRimInner(28), position: 'relative', flex: 1, minWidth: 0, background: '#C9DDBD' }}
        >
          {/* beside the artwork (wide boxes): the same picture, blurred */}
          <GameImage
            src={IMG.map_greenhouse}
            alt=""
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: -24,
              width: 'calc(100% + 48px)',
              height: 'calc(100% + 48px)',
              objectFit: 'cover',
              filter: 'blur(14px) saturate(0.85) brightness(0.92)',
            }}
          />
          <GameImage
            src={IMG.map_greenhouse}
            alt=""
            aria-hidden="true"
            onClick={shown ? closePopup : undefined}
            style={{
              position: 'absolute',
              left: view.ox + ART_BOX.x * view.s,
              top: view.oy + ART_BOX.y * view.s,
              width: ART_BOX.w * view.s,
              height: ART_BOX.h * view.s,
              maxWidth: 'none',
              boxShadow: '0 0 18px rgba(14, 36, 25, 0.35)',
            }}
          />
          {LANDMARKS.map((l) => {
            const [x, y] = at(l.x, l.y);
            return (
              <span
                key={l.key}
                style={{
                  position: 'absolute',
                  left: x,
                  top: y,
                  transform: `scale(${labelScale})`,
                  transformOrigin: '0 0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontWeight: 800,
                  fontSize: 12,
                  color: INK,
                  background: cream,
                  border: `2px solid ${gold}`,
                  borderRadius: 999,
                  padding: '2px 8px 2px 4px',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 12,
                    height: 12,
                    background: saleRed,
                    border: `2px solid ${INK}`,
                    boxSizing: 'border-box',
                    animation: 'spin__MapScreen 3s ease-in-out infinite',
                  }}
                />
                {t(l.key)}
              </span>
            );
          })}
          {me && shownAt ? (
            <svg
              aria-hidden="true"
              width={box.w}
              height={box.h}
              style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}
            >
              <line
                x1={me.x}
                y1={me.y}
                x2={shownAt[0]}
                y2={shownAt[1]}
                stroke={cream}
                strokeWidth="9"
                strokeLinecap="round"
              />
              <line
                x1={me.x}
                y1={me.y}
                x2={shownAt[0]}
                y2={shownAt[1]}
                stroke="#2B7FAE"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray="2 11"
                style={{ animation: 'dash__MapScreen 1s linear infinite' }}
              />
            </svg>
          ) : null}
          {list.map((s) => (
            <StationMarker
              key={s.id}
              s={s}
              lang={lang}
              size={mk}
              nearest={nearest?.id === s.id}
              picked={shown?.id === s.id}
              at={at}
              onTap={tap}
            />
          ))}
          {arrowAt && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: arrowAt[0],
                top: arrowAt[1] - arrowLift,
                transform: 'translateX(-50%)',
                fontWeight: 900,
                fontSize: Math.round(22 * Math.max(0.8, mk / MARKER)),
                lineHeight: 1.4,
                color: gold,
                textShadow: `0 2px 0 ${INK}, 2px 0 0 ${INK}, -2px 0 0 ${INK}`,
                animation: 'arrow 1s ease-in-out infinite',
              }}
            >
              ▼
            </span>
          )}
          <HeadingLayer me={me} enabled={!VISUAL_MODE} showButton={!(shown && popupAtTop)} />
          {me && (
            <>
              {me.r * 2 > 24 && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: me.x - me.r,
                    top: me.y - me.r,
                    width: me.r * 2,
                    height: me.r * 2,
                    boxSizing: 'border-box',
                    borderRadius: '50%',
                    background: 'rgba(43, 127, 174, 0.16)',
                    border: '2px solid rgba(43, 127, 174, 0.55)',
                    pointerEvents: 'none',
                  }}
                />
              )}
              <div
                role="img"
                aria-label={t('mapscreen_your_location')}
                style={{ position: 'absolute', left: me.x - 12, top: me.y - 12, width: 24, height: 24 }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    background: '#2B7FAE',
                    animation: 'ping__MapScreen 1.8s ease-out infinite',
                  }}
                />
                <span
                  style={{
                    position: 'absolute',
                    inset: 2,
                    borderRadius: '50%',
                    background: '#2B7FAE',
                    border: `4px solid ${cream}`,
                    boxShadow: `0 2px 0 ${INK}`,
                  }}
                />
              </div>
            </>
          )}
          {PARKING_PX &&
            (() => {
              const [x, y] = at(PARKING_PX[0], PARKING_PX[1]);
              return (
                <span
                  style={{
                    position: 'absolute',
                    left: x,
                    top: y,
                    transform: `scale(${labelScale})`,
                    transformOrigin: '0 0',
                    fontWeight: 900,
                    fontSize: 13,
                    color: cream,
                    background: INK,
                    borderRadius: 8,
                    padding: '2px 8px',
                  }}
                >
                  P
                </span>
              );
            })()}

          {/* map data © OpenStreetMap contributors (ODbL): the picture is drawn from it (tools/greenhouse-map.mjs) */}
          <span
            style={{
              position: 'absolute',
              right: 6,
              top: 4,
              fontSize: 11,
              lineHeight: 1.3,
              color: INK,
              background: creamA(0.8),
              borderRadius: 6,
              padding: '0 5px',
              pointerEvents: 'none',
            }}
          >
            © OpenStreetMap
          </span>
          {offMap && !(shown && popupAtTop) ? (
            <p
              role="status"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 24,
                width: 'fit-content',
                marginInline: 'auto',
                marginBlock: 0,
                maxWidth: 'calc(100% - 24px)',
                boxSizing: 'border-box',
                padding: '6px 14px',
                borderRadius: 999,
                background: cream,
                border: `2px solid ${gold}`,
                boxShadow: `0 3px 0 ${goldDeep}`,
                fontWeight: 800,
                fontSize: 16,
                textAlign: 'center',
                pointerEvents: 'none',
              }}
            >
              {t('mapscreen_off_map')}
            </p>
          ) : null}
          {shown ? (
            <div
              style={{
                position: 'absolute',
                left: CARD_GAP + 4,
                right: CARD_GAP + 4,
                ...(popupAtTop ? { top: CARD_GAP + 6 } : { bottom: CARD_GAP + 2 }),
              }}
            >
              <StationCard
                key={shown.id}
                s={shown}
                lang={lang}
                distance={distance}
                bearing={bearing}
                onClose={closePopup}
                arrived={arrivedAt === shown.id}
                onMockScan={mockCode ? () => scan.submit(mockCode) : undefined}
                mockBusy={scan.status === 'checking'}
              />
            </div>
          ) : (
            <p
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 10,
                width: 'fit-content',
                marginInline: 'auto',
                marginBlock: 0,
                maxWidth: 'calc(100% - 24px)',
                boxSizing: 'border-box',
                padding: '6px 14px',
                borderRadius: 999,
                background: cream,
                border: `2px solid ${gold}`,
                boxShadow: `0 3px 0 ${goldDeep}`,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                fontWeight: 800,
                fontSize: 16,
                pointerEvents: 'none',
                animation: 'rise .5s ease-out .4s both, hint-out__MapScreen .6s ease-in 6s forwards',
              }}
            >
              {t('mapscreen_pick_station')}
            </p>
          )}
        </div>
      </div>
      {/* room for the tab bar's raised button */}
      <div style={{ flexShrink: 0, height: 30 }} />
      <TabBar active="map" />
      <ExplorerAlert />
      <DemoSlot page="map" float />
      <MapTour ready={!preload && !account.isLoading && !account.data?.rename_notice} />
      {preload ? (
        <PreloadPopup onClose={closePreload} frozen={FIXTURE_MODE ? DESIGN_PROGRESS : undefined} />
      ) : (
        <RenameNotice />
      )}
    </div>
  );
}

const CHECK = 'M5 12l5 5 9-10';
const STAR = 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z';
const CROSS = 'M6 6l12 12M18 6L6 18';

function StationMarker({
  s,
  lang,
  size,
  nearest,
  picked,
  at,
  onTap,
}: {
  s: MapStation;
  lang: Lang;
  size: number;
  nearest: boolean;
  picked: boolean;
  at: (x: number, y: number) => [number, number];
  onTap: (s: MapStation) => void;
}) {
  const { t } = useTranslation();
  const [cx, cy] = at(...stationCentre(s.id, s.view));
  const done = isDone(s.state);
  const next = nearest && !done && !s.closed;
  const look: { bg: string; fg: string; bd: string } = s.closed
    ? { bg: lineOnCream, fg: mutedOnCream, bd: INK }
    : next
      ? { bg: gold, fg: INK, bd: cream }
      : done
        ? { bg: leaf, fg: cream, bd: gold }
        : { bg: cream, fg: INK, bd: INK };
  const badge: { path: string; color: string; bg: string; fill?: string } | null = s.closed
    ? { path: CROSS, color: saleRed, bg: cream }
    : s.state === 'perfect'
      ? { path: STAR, color: goldDeep, bg: gold, fill: cream }
      : null;
  const suffix = s.closed
    ? t('mapscreen_closed')
    : s.state === 'perfect'
      ? t('mapscreen_perfect')
      : s.state === 'passed'
        ? t('mapscreen_played')
        : s.state === 'ready'
          ? t('mapscreen_ready')
          : nearest
            ? t('mapscreen_nearest')
            : '';
  const label = `${t('common_station')} ${s.id} ${pickText(s.view?.name, lang)}${suffix ? ' ' + suffix : ''}`;
  const k = size / MARKER;
  const ring = Math.max(4, Math.round(7 * k));
  const tag = Math.max(18, Math.round(24 * k));
  const grow = next ? Math.round(size * 0.14) : 0;
  const btn: CSSProperties = {
    position: 'absolute',
    left: cx - size / 2,
    top: cy - size / 2,
    width: size,
    height: size,
    padding: 0,
    margin: 0,
    border: 0,
    background: 'transparent',
    boxSizing: 'content-box',
    fontFamily: 'inherit',
    color: 'inherit',
  };
  return (
    <button type="button" aria-label={label} aria-pressed={picked} data-sfx="open" onClick={() => onTap(s)} style={btn}>
      {picked ? (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: -ring,
            borderRadius: '50%',
            border: `${k < 0.8 ? 3 : 4}px solid #2B7FAE`,
            background: creamA(0.6),
          }}
        />
      ) : null}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: '50%',
          background: gold,
          opacity: nearest ? 1 : 0,
          animation: 'ping__MapScreen 1.4s ease-out infinite',
        }}
      />
      <span
        style={{
          position: 'absolute',
          inset: -grow,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 800,
          fontSize: Math.max(14, Math.round((next ? 24 : 18) * k)),
          background: look.bg,
          color: look.fg,
          border: `${k < 0.8 ? 2.5 : 3}px solid ${look.bd}`,
          boxSizing: 'border-box',
          boxShadow: next
            ? `0 0 0 ${Math.max(4, Math.round(6 * k))}px ${goldA(0.45)}, 0 ${Math.max(2, Math.round(4 * k))}px 0 ${goldDeep}`
            : `0 ${k < 0.8 ? 2 : 3}px 0 ${INK}`,
          animation: nearest && !s.closed ? 'pulse 1s ease-in-out infinite' : 'none',
        }}
      >
        {done ? (
          <svg
            width={Math.round(22 * k)}
            height={Math.round(22 * k)}
            viewBox="0 0 24 24"
            fill="none"
            stroke={cream}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={CHECK} />
          </svg>
        ) : (
          s.id
        )}
      </span>
      {badge && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: -Math.round(6 * k),
            top: -Math.round(6 * k),
            width: tag,
            height: tag,
            boxSizing: 'border-box',
            borderRadius: '50%',
            background: badge.bg,
            border: `2px solid ${INK}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill={badge.fill ?? 'none'}
            stroke={badge.color}
            strokeWidth={badge.fill ? 2.5 : 4}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={badge.path} />
          </svg>
        </span>
      )}
    </button>
  );
}
