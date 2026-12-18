// Scanner (/scan) · design: handoff/design/screens/Scanner.dc.html (docs/02, docs/03 §3 §8).
// Back camera: the app's shared one (ScanCamera: kept open 3 min after leaving, so the next scan does not ask for the
// camera again), read by BarcodeDetector when the browser reads QR natively, else ZXing. Torch when the camera track
// supports it. Typed code = same path. POST /checkins {qr} → station / plant sign / status page.
// The design's "ต้นแบบ: จำลองผลสแกน" panel is not built (docs/11 A). Camera only (owner, 2026-12-08): the station is
// chosen on the map first (?station=N names it at the top); a mock scan is a button on the map's station card.
// The page sizes to the screen: the frame takes the free height, no fixed-height slot under the code field.
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import type { QrScanError } from '@/components/QrScanner';
import { R } from '@/app/paths';
import { VISUAL_MODE } from '@/app/env';
import { DemoSlot } from '@/demo';
import { LANGS, LANG_TAG } from '@/i18n';
import { useStations } from '@/api/walk';
import { pickText } from '../MapScreen/mapGeo';
import { ScanCamera, nativeQrSupported } from './ScanCamera';
import { useScanSubmit } from './useScanSubmit';
import { PAGE_TITLE, backButtonStyle } from '@/components/PageHeader';
import { cream, forest, forestA, gold, goldA, goldPill, inputField, primaryButton } from '@/theme/themeA';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";

type Engine = 'native' | 'lib' | null;

export default function Scanner() {
  const { t, i18n } = useTranslation();
  const lang = (LANGS.includes(i18n.language as Lang) ? i18n.language : 'th') as Lang;
  const [code, setCode] = useState('');
  // the station chosen on the map (?station=N): its number and name at the top
  const [qs] = useSearchParams();
  const targetId = Number(qs.get('station')) || null;
  const { submit, status, wrong } = useScanSubmit(targetId);
  const stations = useStations(!!targetId);
  const target = targetId ? stations.data?.find((x) => x.id === targetId) : undefined;

  // camera: off in visual tests (the design shows the background photo, no video)
  const cameraOn = !VISUAL_MODE;
  const [engine, setEngine] = useState<Engine>(null);
  const [camErr, setCamErr] = useState<QrScanError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cameraOn) return;
    let live = true;
    nativeQrSupported().then((ok) => live && setEngine(ok ? 'native' : 'lib'));
    return () => {
      live = false;
    };
  }, [cameraOn]);

  // torch: only when the running track says it can
  const [track, setTrack] = useState<MediaStreamTrack | null>(null);
  const [torch, setTorch] = useState(false);
  const torchOk = !!track && !!(track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch;
  const toggleTorch = () => {
    if (!track) return;
    const next = !torch;
    track
      .applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
      .then(() => setTorch(next))
      .catch(() => setTorch(false));
  };
  const onCamError = (c: QrScanError) => {
    setCamErr(c);
    setTrack(null);
    setTorch(false);
  };
  const retryCamera = () => {
    setCamErr(null);
    setAttempt((n) => n + 1);
  };

  const message =
    status === 'checking'
      ? t('scanner_checking')
      : status === 'wrong' && wrong
        ? t('scanner_wrong_station', { n: wrong.scanned, chosen: wrong.chosen })
        : status === 'failed'
          ? t('common_try_again')
          : camErr
            ? t('fallbacknotice_camera_unavailable')
            : null;

  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
        ['--scan-size' as string]: `max(110px, min(250px, 64vw, 100dvh - ${message ? 470 : 350}px))`,
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        background: forest,
        fontFamily: FONT,
        color: cream,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        padding: '14px 16px 16px',
        gap: 12,
      }}
    >
      <GameImage
        src={IMG.bg_orchid_house}
        alt=""
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          filter: 'blur(2px) brightness(.55)',
        }}
      />
      {cameraOn && engine && !camErr && (
        <div key={attempt} style={{ position: 'absolute', inset: 0 }}>
          <ScanCamera
            native={engine === 'native'}
            onResult={submit}
            onError={onCamError}
            onTrack={setTrack}
            paused={status === 'checking'}
            frame={frame}
          />
        </div>
      )}

      {/* header and target above the dimmed area around the frame (the frame's shadow covers the page) */}
      <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}>
        <Link to={R.MapScreen} aria-label={t('common_back_to_map')} style={backButtonStyle}>
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <h1
          style={{
            ...PAGE_TITLE,
            flex: '0 1 auto',
            marginRight: 'auto',
            padding: '8px 16px',
            borderRadius: 16,
            background: forestA(0.85),
            border: `3px solid ${gold}`,
            boxSizing: 'border-box',
          }}
        >
          {t('scanner_title')}
        </h1>
        {torchOk && (
          <button
            type="button"
            aria-pressed={torch}
            onClick={toggleTorch}
            style={{
              ...goldPill,
              height: 48,
              padding: '0 14px',
              borderRadius: 14,
              background: torch ? gold : cream,
              color: forest,
              fontWeight: 800,
              fontSize: 15,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M8 2h8l-1 6H9zM9 8h6v12a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2zM12 12v3" />
            </svg>
            {t('scanner_torch')}
          </button>
        )}
      </div>

      {targetId ? (
        <p
          data-testid="scan-target"
          style={{
            position: 'relative',
            zIndex: 1,
            margin: 0,
            alignSelf: 'center',
            maxWidth: '100%',
            boxSizing: 'border-box',
            padding: '8px 16px',
            borderRadius: 999,
            background: forestA(0.85),
            color: cream,
            border: `3px solid ${gold}`,
            fontWeight: 800,
            fontSize: 17,
            textAlign: 'center',
          }}
        >
          {t('scanner_target_n', { n: targetId, name: pickText(target?.name, lang) })}
        </p>
      ) : null}

      {/* the camera picture covers the whole page (object-fit: cover), so what shows inside the frame is exactly what
          the camera sees there (owner, 2026-12-08: the camera did not line up with the frame; the page is no longer
          CSS-zoomed, see app/routes.tsx). The frame takes the room left in the middle and its size follows the
          screen height (--scan-size), so the page never scrolls. */}
      <div
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
        }}
      >
        <div
          ref={frame}
          role="img"
          aria-label={t('scanner_frame')}
          style={{
            position: 'relative',
            flexShrink: 0,
            width: 'var(--scan-size)',
            height: 'var(--scan-size)',
            borderRadius: 28,
            boxShadow: `0 0 0 2000px ${forestA(0.35)}`,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 50,
              height: 50,
              borderLeft: `7px solid ${gold}`,
              borderTop: `7px solid ${gold}`,
              borderRadius: '24px 0 0 0',
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              width: 50,
              height: 50,
              borderRight: `7px solid ${gold}`,
              borderTop: `7px solid ${gold}`,
              borderRadius: '0 24px 0 0',
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              bottom: 0,
              width: 50,
              height: 50,
              borderLeft: `7px solid ${gold}`,
              borderBottom: `7px solid ${gold}`,
              borderRadius: '0 0 0 24px',
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: 0,
              bottom: 0,
              width: 50,
              height: 50,
              borderRight: `7px solid ${gold}`,
              borderBottom: `7px solid ${gold}`,
              borderRadius: '0 0 24px 0',
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 16,
              right: 16,
              height: 4,
              borderRadius: 2,
              background: gold,
              boxShadow: `0 0 14px 4px ${goldA(0.7)}`,
              animation: 'scanline__Scanner 2s ease-in-out infinite alternate',
            }}
          />
        </div>
        <p
          style={{
            position: 'relative',
            margin: 0,
            padding: '6px 16px',
            borderRadius: 20,
            background: forestA(0.85),
            border: `3px solid ${gold}`,
            boxSizing: 'border-box',
            fontWeight: 800,
            fontSize: 18,
            lineHeight: 1.3,
            textAlign: 'center',
          }}
        >
          {t('scanner_hint')}
        </p>
      </div>

      <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 8 }}>
        <GameImage
          src={IMG.mascot_pruk}
          alt=""
          style={{ height: 70, objectFit: 'contain', animation: 'bob 2.4s ease-in-out infinite' }}
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(code);
          }}
          style={{ flex: 1, minWidth: 0, display: 'flex', gap: 6, marginBottom: 6 }}
        >
          <label htmlFor="scan-code" style={{ position: 'absolute', left: -9999 }}>
            {t('scanner_manual')}
          </label>
          <input
            id="scan-code"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={t('scanner_manual')}
            style={{
              ...inputField,
              flex: 1,
              minWidth: 0,
              height: 56,
              borderRadius: 18,
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 17,
            }}
          />
          <button
            type="submit"
            aria-label={t('scanner_go')}
            disabled={status === 'checking'}
            style={{
              ...primaryButton,
              width: 56,
              height: 56,
              flexShrink: 0,
              padding: 0,
              borderRadius: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke={cream}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </form>
      </div>

      {/* what is happening (checking, camera unavailable, try again); no fixed height, so the page fits the screen */}
      <div
        aria-live="polite"
        data-scan-status=""
        style={{
          position: 'relative',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
        }}
      >
        {message && (
          <span
            style={{
              maxWidth: '100%',
              boxSizing: 'border-box',
              padding: '10px 16px',
              borderRadius: 20,
              background: forestA(0.85),
              border: `3px solid ${gold}`,
              color: cream,
              fontWeight: 800,
              fontSize: 16,
              textAlign: 'center',
            }}
          >
            {message}
          </span>
        )}
        {camErr && status !== 'checking' && (
          <button
            type="button"
            onClick={retryCamera}
            style={{
              ...goldPill,
              height: 48,
              padding: '0 18px',
              borderRadius: 14,
              color: forest,
              fontWeight: 800,
              fontSize: 16,
            }}
          >
            {t('fallbacknotice_try_camera_again')}
          </button>
        )}
      </div>
      <DemoSlot page="scanner" api={{ submit }} style={{ position: 'relative' }} />
    </div>
  );
}
